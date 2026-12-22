import { alive, db, noteIdOf, type BudgyDB } from '@/core/db/db';
import { addDays, dayKey, parseDayKey } from '@/core/utils/period';
import type { DupeQuery } from '@/features/sms/duplicate';
import { buildTxRecord, saveTx, type TxDraft } from '@/features/transactions/txRecord';
import type { NoteEntryRef, Transaction } from '@/shared/models';
import { carryRef, isLetGo, keyCarrier, wordsOf } from './read';

/**
 * Saves what the user typed as the day's note; the first non-empty text creates it. Only typing calls this. Each line
 * keeps what it had as it is edited: its saved transactions and its "not money" mark move to its new key.
 */
export async function saveNoteText(day: string, text: string, database: BudgyDB = db): Promise<void> {
  const id = await noteIdOf(day);
  await database.transaction('rw', database.notes, database.transactions, async () => {
    const note = await database.notes.get(id);
    if (!note) {
      if (text) await database.notes.add({ id, day, text });
      return;
    }
    // A deleted note written again starts over: there are no lines to carry.
    if (note.deletedAt) return void (await database.notes.update(id, { text, deletedAt: undefined }));
    if (note.text === text) return;
    const carry = keyCarrier(note.text, text);
    const notMoney = note.notMoney?.map(carry).filter((k) => !isLetGo(k));
    await database.notes.update(id, { text, ...(notMoney ? { notMoney } : {}) });
    const txs = await database.transactions.where('noteEntry.day').equals(day).toArray();
    for (const t of txs) {
      const ref = carryRef(t.noteEntry!, carry);
      if (ref !== t.noteEntry) await database.transactions.update(t.id!, { noteEntry: ref });
    }
  });
}

/** Marks an entry "Not money" (or back to money). The note's text is not touched. */
export async function setNotMoney(day: string, key: string, on: boolean, database: BudgyDB = db): Promise<void> {
  const id = await noteIdOf(day);
  await database.transaction('rw', database.notes, async () => {
    const note = await database.notes.get(id);
    const keys = new Set(note?.notMoney ?? []);
    if (on) keys.add(key);
    else keys.delete(key);
    if (!note) await database.notes.add({ id, day, text: '', notMoney: [...keys] });
    else await database.notes.update(id, { notMoney: [...keys] });
  });
}

/** Saves a row's draft as a transaction that carries its note entry. Already saved (a double tap): that one. */
export function confirmDraft(draft: TxDraft, database: BudgyDB = db): Promise<Transaction> {
  const ref = draft.noteEntry;
  if (!ref) return saveTx(buildTxRecord(draft), undefined, database);
  return database.transaction('rw', database.transactions, async () => {
    const saved = await database.transactions
      .where('noteEntry.day')
      .equals(ref.day)
      .filter((t) => alive(t) && t.noteEntry!.key === ref.key)
      .first();
    return saved ?? saveTx(buildTxRecord(draft), undefined, database);
  });
}

/** The day's note as it is now: its day and the keys of its entries. */
export interface NoteKeys {
  day: string;
  keys: ReadonlySet<string>;
}

/** A transaction's entry was in this day's note but isn't any more (its words changed, or the line went). */
const orphanOf = (t: Transaction, note: NoteKeys) => !!t.noteEntry && t.noteEntry.day === note.day && !note.keys.has(t.noteEntry.key);

/**
 * Puts the entry on an existing transaction (false when it can't): one with no entry, or whose entry has left the
 * note (`keys`: the entries now in the note). `moveTo`: the account written on the entry's line, which an income or
 * expense moves to (a line saved before and since given another account). A loan keeps its accounts.
 */
export function linkEntry(txId: string, ref: NoteEntryRef, keys: ReadonlySet<string>, database: BudgyDB = db, moveTo?: string): Promise<boolean> {
  return database.transaction('rw', database.transactions, async () => {
    const tx = await database.transactions.get(txId);
    if (!tx || !alive(tx) || (tx.noteEntry && !orphanOf(tx, { day: ref.day, keys }))) return false;
    const move = moveTo && tx.type !== 'transfer' && tx.accountId !== moveTo ? { accountId: moveTo } : {};
    await database.transactions.update(txId, { noteEntry: ref, ...move });
    return true;
  });
}

/** What "Update" puts on a saved transaction from its line as it is now. */
export type LineChanges = Partial<Pick<Transaction, 'amount' | 'note' | 'accountId' | 'categoryId' | 'subcategoryId'>>;

/** "Update": the saved transaction takes its line's changes (same currency only), and is up to date with its words. */
export async function updateFromEntry(txId: string, changes: LineChanges, database: BudgyDB = db): Promise<void> {
  await database.transaction('rw', database.transactions, async () => {
    const tx = await database.transactions.get(txId);
    if (!tx || !alive(tx)) return;
    const noteEntry = tx.noteEntry && { day: tx.noteEntry.day, key: tx.noteEntry.key };
    await database.transactions.update(txId, { ...changes, ...(noteEntry ? { noteEntry } : {}) });
  });
}

/** The same line, reworded a little: the words of one note hold all the words of the other. */
function sameLine(a: string | undefined, b: string | undefined): boolean {
  const [x, y] = [new Set(wordsOf(a ?? '')), new Set(wordsOf(b ?? ''))];
  if (!x.size || !y.size) return false;
  const [small, big] = x.size <= y.size ? [x, y] : [y, x];
  return [...small].every((w) => big.has(w));
}

/**
 * A live transaction with the same type, amount, currency and account on the same local day that no entry in a note
 * holds: entered by hand, added from a bank text, or saved from an entry since reworded or removed from this note.
 * One saved from this note may be on another account when it's the same line (`d.note`: the line's words) given an
 * account since: "uber 120" saved, then "uber 120 visa". Never a loan. Same account first.
 */
export async function findNoteDuplicate(d: DupeQuery & { note?: string }, note: NoteKeys, database: BudgyDB = db): Promise<Transaction | undefined> {
  const start = parseDayKey(dayKey(new Date(d.date)));
  const end = addDays(start, 1);
  const found = await database.transactions
    .where('date')
    .between(start.toISOString(), end.toISOString(), true, false)
    .filter((x) => {
      if (!alive(x) || x.type !== d.type || x.amount !== d.amount || x.currency !== d.currency) return false;
      if (x.accountId === d.accountId) return !x.noteEntry || orphanOf(x, note);
      return orphanOf(x, note) && x.type !== 'transfer' && sameLine(x.note, d.note);
    })
    .toArray();
  return found.find((x) => x.accountId === d.accountId) ?? found[0];
}
