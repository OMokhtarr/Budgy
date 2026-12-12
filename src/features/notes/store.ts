import { alive, db, noteIdOf, type BudgyDB } from '@/core/db/db';
import { addDays, dayKey, parseDayKey } from '@/core/utils/period';
import type { DupeQuery } from '@/features/sms/duplicate';
import { buildTxRecord, saveTx, type TxDraft } from '@/features/transactions/txRecord';
import type { NoteEntryRef, Transaction } from '@/shared/models';

/** Saves what the user typed as the day's note; the first non-empty text creates it. Only typing calls this. */
export async function saveNoteText(day: string, text: string, database: BudgyDB = db): Promise<void> {
  const id = await noteIdOf(day);
  await database.transaction('rw', database.notes, async () => {
    const note = await database.notes.get(id);
    if (!note) {
      if (text) await database.notes.add({ id, day, text });
    } else if (note.text !== text || note.deletedAt) {
      await database.notes.update(id, { text, deletedAt: undefined });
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
 * note (`keys`: the entries now in the note).
 */
export function linkEntry(txId: string, ref: NoteEntryRef, keys: ReadonlySet<string>, database: BudgyDB = db): Promise<boolean> {
  return database.transaction('rw', database.transactions, async () => {
    const tx = await database.transactions.get(txId);
    if (!tx || !alive(tx) || (tx.noteEntry && !orphanOf(tx, { day: ref.day, keys }))) return false;
    await database.transactions.update(txId, { noteEntry: ref });
    return true;
  });
}

/** "Update": the saved transaction takes the note's amount (same currency only; other changes go through the editor). */
export async function updateAmount(txId: string, amount: number, database: BudgyDB = db): Promise<void> {
  await database.transactions.update(txId, { amount });
}

/**
 * A live transaction with the same type, amount, currency and account on the same local day that no entry in a note
 * holds: entered by hand, added from a bank text, or saved from an entry since reworded or removed from this note.
 */
export function findNoteDuplicate(d: DupeQuery, note: NoteKeys, database: BudgyDB = db): Promise<Transaction | undefined> {
  const start = parseDayKey(dayKey(new Date(d.date)));
  const end = addDays(start, 1);
  return database.transactions
    .where('date')
    .between(start.toISOString(), end.toISOString(), true, false)
    .filter(
      (x) =>
        alive(x) &&
        (!x.noteEntry || orphanOf(x, note)) &&
        x.type === d.type &&
        x.amount === d.amount &&
        x.currency === d.currency &&
        x.accountId === d.accountId,
    )
    .first();
}
