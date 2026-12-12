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

/** Saves a row's draft as a transaction that carries its note entry. */
export function confirmDraft(draft: TxDraft, database: BudgyDB = db): Promise<Transaction> {
  return saveTx(buildTxRecord(draft), undefined, database);
}

/** Puts the entry on an existing transaction, unless it already carries one (then false). */
export function linkEntry(txId: string, ref: NoteEntryRef, database: BudgyDB = db): Promise<boolean> {
  return database.transaction('rw', database.transactions, async () => {
    const tx = await database.transactions.get(txId);
    if (!tx || !alive(tx) || tx.noteEntry) return false;
    await database.transactions.update(txId, { noteEntry: ref });
    return true;
  });
}

/** "Update": the saved transaction takes the note's amount (same currency only; other changes go through the editor). */
export async function updateAmount(txId: string, amount: number, database: BudgyDB = db): Promise<void> {
  await database.transactions.update(txId, { amount });
}

/**
 * A live transaction with the same type, amount, currency and account on the same local day that isn't from a note:
 * entered by hand or added from a bank text.
 */
export function findNoteDuplicate(d: DupeQuery, database: BudgyDB = db): Promise<Transaction | undefined> {
  const start = parseDayKey(dayKey(new Date(d.date)));
  const end = addDays(start, 1);
  return database.transactions
    .where('date')
    .between(start.toISOString(), end.toISOString(), true, false)
    .filter(
      (x) =>
        alive(x) &&
        !x.noteEntry &&
        x.type === d.type &&
        x.amount === d.amount &&
        x.currency === d.currency &&
        x.accountId === d.accountId,
    )
    .first();
}
