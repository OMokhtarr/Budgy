import '@/test/setup-db';
import { beforeEach, describe, expect, it } from 'vitest';
import { BudgyDB, noteIdOf } from '@/core/db/db';
import { buildTxRecord, type TxDraft } from '@/features/transactions/txRecord';
import { confirmDraft, findNoteDuplicate, linkEntry, saveNoteText, setNotMoney, updateAmount } from './store';

const database = new BudgyDB('t-notes-store');
const DAY = '2026-12-12';
const draft: TxDraft = {
  type: 'expense', amount: 45, currency: 'EGP', accountId: 'cash', categoryId: 'coffee', note: 'coffee',
  date: new Date(2026, 11, 12, 10, 0).toISOString(), noteEntry: { day: DAY, key: 'coffee#1' },
};
const plain = async (over: Partial<TxDraft> = {}): Promise<string> =>
  (await database.transactions.add(buildTxRecord({ ...draft, noteEntry: undefined, ...over })))!;

beforeEach(async () => {
  await database.notes.clear();
  await database.transactions.clear();
});

describe('notes store', () => {
  it("text is saved under the day's fixed id", async () => {
    await saveNoteText(DAY, 'coffee 45', database);
    await saveNoteText(DAY, 'coffee 45, uber 120', database);
    const all = await database.notes.toArray();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: await noteIdOf(DAY), day: DAY, text: 'coffee 45, uber 120' });
  });

  it('not money toggles', async () => {
    await setNotMoney(DAY, 'meeting at#1', true, database);
    await setNotMoney(DAY, 'meeting at#1', true, database);
    expect((await database.notes.get(await noteIdOf(DAY)))?.notMoney).toEqual(['meeting at#1']);
    await setNotMoney(DAY, 'meeting at#1', false, database);
    expect((await database.notes.get(await noteIdOf(DAY)))?.notMoney).toEqual([]);
  });

  it('confirm saves with the entry', async () => {
    const tx = await confirmDraft(draft, database);
    expect(await database.transactions.get(tx.id!)).toMatchObject({ amount: 45, categoryId: 'coffee', noteEntry: { day: DAY, key: 'coffee#1' } });
  });

  it('link only once', async () => {
    const id = await plain();
    expect(await linkEntry(id, { day: DAY, key: 'coffee#1' }, database)).toBe(true);
    expect((await database.transactions.get(id))?.noteEntry).toEqual({ day: DAY, key: 'coffee#1' });
    expect(await linkEntry(id, { day: DAY, key: 'coffee#2' }, database)).toBe(false);
    expect((await database.transactions.get(id))?.noteEntry?.key).toBe('coffee#1');
  });

  it('update amount', async () => {
    const tx = await confirmDraft(draft, database);
    await updateAmount(tx.id!, 60, database);
    expect(await database.transactions.get(tx.id!)).toMatchObject({ amount: 60, noteEntry: draft.noteEntry, categoryId: 'coffee', accountId: 'cash' });
  });

  it('duplicates include bank texts, not other note entries', async () => {
    const query = { type: 'expense' as const, amount: 45, currency: 'EGP', accountId: 'cash', date: draft.date };
    const fromText = await plain({ smsFingerprint: 'fp-1' });
    expect((await findNoteDuplicate(query, database))?.id).toBe(fromText);
    await database.transactions.clear();
    await confirmDraft(draft, database);
    expect(await findNoteDuplicate(query, database)).toBeUndefined();
    await plain({ date: new Date(2026, 11, 11, 10, 0).toISOString() });
    expect(await findNoteDuplicate(query, database)).toBeUndefined();
  });
});
