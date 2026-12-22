import '@/test/setup-db';
import { beforeEach, describe, expect, it } from 'vitest';
import { BudgyDB, noteIdOf } from '@/core/db/db';
import { buildTxRecord, type TxDraft } from '@/features/transactions/txRecord';
import { confirmDraft, findNoteDuplicate, linkEntry, saveNoteText, setNotMoney, updateFromEntry } from './store';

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
    const keys = new Set(['coffee#1', 'coffee#2']);
    expect(await linkEntry(id, { day: DAY, key: 'coffee#1' }, keys, database)).toBe(true);
    expect((await database.transactions.get(id))?.noteEntry).toEqual({ day: DAY, key: 'coffee#1' });
    expect(await linkEntry(id, { day: DAY, key: 'coffee#2' }, keys, database)).toBe(false);
    expect((await database.transactions.get(id))?.noteEntry?.key).toBe('coffee#1');
  });

  it('update amount', async () => {
    const tx = await confirmDraft(draft, database);
    await updateFromEntry(tx.id!, { amount: 60 }, database);
    expect(await database.transactions.get(tx.id!)).toMatchObject({ amount: 60, noteEntry: draft.noteEntry, categoryId: 'coffee', accountId: 'cash' });
  });

  it("update takes the line's words, account and category, and forgets what it was saved as", async () => {
    await saveNoteText(DAY, 'coffee 45', database);
    const tx = await confirmDraft(draft, database);
    await saveNoteText(DAY, 'juice 50 visa', database);
    expect((await database.transactions.get(tx.id!))?.noteEntry).toEqual({ day: DAY, key: 'juice visa#1', savedAs: 'coffee#1' });
    await updateFromEntry(tx.id!, { amount: 50, note: 'juice', accountId: 'visa', categoryId: 'drinks', subcategoryId: undefined }, database);
    expect(await database.transactions.get(tx.id!)).toMatchObject({
      amount: 50, note: 'juice', accountId: 'visa', categoryId: 'drinks', noteEntry: { day: DAY, key: 'juice visa#1' },
    });
    expect((await database.transactions.get(tx.id!))?.noteEntry?.savedAs).toBeUndefined();
  });

  it('duplicates: bank texts and entries reworded out of the note, not entries still in it', async () => {
    const query = { type: 'expense' as const, amount: 45, currency: 'EGP', accountId: 'cash', date: draft.date };
    const inNote = { day: DAY, keys: new Set(['coffee#1']) };
    const fromText = await plain({ smsFingerprint: 'fp-1' });
    expect((await findNoteDuplicate(query, inNote, database))?.id).toBe(fromText);
    await database.transactions.clear();
    const confirmed = await confirmDraft(draft, database);
    expect(await findNoteDuplicate(query, inNote, database)).toBeUndefined();
    // "coffee 45" reworded to "coffee 45 to work": the saved one is no longer in the note, so it may be the same money.
    expect((await findNoteDuplicate(query, { day: DAY, keys: new Set(['coffee to work#1']) }, database))?.id).toBe(confirmed.id);
    // Another day's note keeps its own.
    expect(await findNoteDuplicate(query, { day: '2026-12-11', keys: new Set() }, database)).toBeUndefined();
    await database.transactions.clear();
    await plain({ date: new Date(2026, 11, 11, 10, 0).toISOString() });
    expect(await findNoteDuplicate(query, inNote, database)).toBeUndefined();
  });

  it("link moves an entry that's no longer in the note, never one that still is", async () => {
    const tx = await confirmDraft(draft, database);
    const to = { day: DAY, key: 'coffee to work#1' };
    expect(await linkEntry(tx.id!, to, new Set(['coffee#1', 'coffee to work#1']), database)).toBe(false);
    expect(await linkEntry(tx.id!, to, new Set(['coffee to work#1']), database)).toBe(true);
    expect((await database.transactions.get(tx.id!))?.noteEntry).toEqual(to);
  });

  it('confirming the same entry twice saves it once', async () => {
    const [a, b] = await Promise.all([confirmDraft(draft, database), confirmDraft(draft, database)]);
    expect(b.id).toBe(a.id);
    expect(await database.transactions.count()).toBe(1);
  });

  describe('editing a saved line keeps its transaction', () => {
    it('a reworded line: same transaction, nothing new saved', async () => {
      await saveNoteText(DAY, 'coffee 45\nuber 120', database);
      const tx = await confirmDraft({ ...draft, amount: 120, note: 'uber', noteEntry: { day: DAY, key: 'uber#1' } }, database);
      await saveNoteText(DAY, 'coffee 45\nuber to work 150', database);
      expect(await database.transactions.count()).toBe(1);
      expect(await database.transactions.get(tx.id!)).toMatchObject({ amount: 120, note: 'uber', noteEntry: { day: DAY, key: 'uber to work#1', savedAs: 'uber#1' } });
    });

    it('a line taken out lets go of the key the next line now has', async () => {
      await saveNoteText(DAY, 'coffee 20\ncoffee 30', database);
      const first = await confirmDraft({ ...draft, amount: 20 }, database);
      const second = await confirmDraft({ ...draft, amount: 30, noteEntry: { day: DAY, key: 'coffee#2' } }, database);
      await saveNoteText(DAY, 'coffee 30', database);
      expect((await database.transactions.get(second.id!))?.noteEntry?.key).toBe('coffee#1');
      expect((await database.transactions.get(first.id!))?.noteEntry?.key).not.toBe('coffee#1');
    });

    it('"not money" stays on the line', async () => {
      await saveNoteText(DAY, 'meeting at 3', database);
      await setNotMoney(DAY, 'meeting at#1', true, database);
      await saveNoteText(DAY, 'meeting with sara at 3', database);
      expect((await database.notes.get(await noteIdOf(DAY)))?.notMoney).toEqual(['meeting with sara at#1']);
    });

    it("another day's transactions are not touched", async () => {
      await saveNoteText(DAY, 'coffee 45', database);
      const other = await confirmDraft({ ...draft, noteEntry: { day: '2026-12-11', key: 'coffee#1' } }, database);
      await saveNoteText(DAY, 'coffee to go 45', database);
      expect((await database.transactions.get(other.id!))?.noteEntry).toEqual({ day: '2026-12-11', key: 'coffee#1' });
    });
  });

  describe('a saved line given another account', () => {
    // "coffee 45" saved on cash, then the line is edited to "coffee 45 visa": a new entry, on another account.
    const query = { type: 'expense' as const, amount: 45, currency: 'EGP', accountId: 'visa', date: draft.date, note: 'coffee' };
    const edited = { day: DAY, keys: new Set(['coffee visa#1']) };

    it('is found, so it is asked about before a second one is saved', async () => {
      const saved = await confirmDraft(draft, database);
      expect((await findNoteDuplicate(query, edited, database))?.id).toBe(saved.id);
      // Still in the note: the line kept its words, so it isn't this one.
      expect(await findNoteDuplicate(query, { day: DAY, keys: new Set(['coffee#1', 'coffee visa#1']) }, database)).toBeUndefined();
    });

    it('another line with the same amount is not it', async () => {
      // "coffee 45" saved on cash, then taken out of the note; "juice 45 visa" written.
      await confirmDraft(draft, database);
      expect(await findNoteDuplicate({ ...query, note: 'juice' }, { day: DAY, keys: new Set(['juice visa#1']) }, database)).toBeUndefined();
      // Reworded a little is still the line.
      expect(await findNoteDuplicate({ ...query, note: 'coffee to work' }, edited, database)).toBeDefined();
      // Without the line's words, only the same account is asked about.
      expect(await findNoteDuplicate({ ...query, note: undefined }, edited, database)).toBeUndefined();
    });

    it('a hand-entered one on another account is not the same money', async () => {
      await plain();
      expect(await findNoteDuplicate(query, edited, database)).toBeUndefined();
    });

    it('one on the same account comes first', async () => {
      await confirmDraft(draft, database);
      const same = await plain({ accountId: 'visa' });
      expect((await findNoteDuplicate(query, edited, database))?.id).toBe(same);
    });

    it('a loan is only found on its own accounts', async () => {
      await confirmDraft({ ...draft, type: 'transfer', categoryId: undefined, toAccountId: 'ahmed' }, database);
      expect(await findNoteDuplicate({ ...query, type: 'transfer' }, edited, database)).toBeUndefined();
    });

    it('linking moves it to the account on the line', async () => {
      const saved = await confirmDraft(draft, database);
      const to = { day: DAY, key: 'coffee visa#1' };
      expect(await linkEntry(saved.id!, to, edited.keys, database, 'visa')).toBe(true);
      expect(await database.transactions.get(saved.id!)).toMatchObject({ accountId: 'visa', noteEntry: to, amount: 45, categoryId: 'coffee' });
    });

    it('linking never moves a loan', async () => {
      const saved = await confirmDraft({ ...draft, type: 'transfer', categoryId: undefined, toAccountId: 'ahmed' }, database);
      await linkEntry(saved.id!, { day: DAY, key: 'coffee visa#1' }, edited.keys, database, 'visa');
      expect(await database.transactions.get(saved.id!)).toMatchObject({ accountId: 'cash', toAccountId: 'ahmed' });
    });
  });
});
