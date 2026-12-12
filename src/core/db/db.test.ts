import '@/test/setup-db';
import Dexie from 'dexie';
import { describe, expect, it, vi } from 'vitest';
import { alive, db, eraseAll, exportBackup, importBackup, noteIdOf, openData, softDelete } from './db';
import { idFromKey } from '@/core/utils/id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const SETTINGS = { currency: 'EGP', rates: {}, balanceView: 'sum' as const, weekStart: 6, profileName: '', profileColor: '#10b981' };

// One flow, in order: an existing install is migrated, then used. (Tests in a file share the database.)
describe('move to UUID ids (budgy → budgy2)', () => {
  it('copies the old database, rewriting links and stored ids', async () => {
    const legacy = new Dexie('budgy');
    legacy.version(3).stores({
      accounts: '++id, order, archived',
      categories: '++id, kind, order, archived',
      transactions: '++id, date, type, accountId, toAccountId, categoryId, [type+date]',
    });
    await legacy.open();
    await legacy.table('accounts').bulkAdd([
      { id: 1, name: 'Cash', type: 'cash', icon: 'cash', color: '#000', currency: 'EGP', initialBalance: 100, order: 0, createdAt: 'x' },
      { id: 2, name: 'Bank', type: 'bank', icon: 'bank', color: '#111', currency: 'EGP', initialBalance: 0, order: 1, group: 'savings', createdAt: 'x' },
    ]);
    await legacy.table('categories').bulkAdd([
      { id: 1, key: 'groceries', name: '', kind: 'expense', icon: 'cart', color: '#0f0', order: 0 },
      { id: 2, name: 'Rent', kind: 'expense', icon: 'home', color: '#0a0', order: 1 },
    ]);
    await legacy.table('transactions').bulkAdd([
      { id: 1, type: 'expense', amount: 30, currency: 'EGP', accountId: 1, categoryId: 1, date: '2026-10-01T10:00:00.000Z', createdAt: 'x' },
      { id: 2, type: 'transfer', amount: 50, currency: 'EGP', accountId: 2, toAccountId: 1, date: '2026-10-03T10:00:00.000Z', createdAt: 'x' },
    ]);
    legacy.close();
    localStorage.setItem('budgy-account-filter', JSON.stringify({ add: [2], remove: [1] }));
    localStorage.setItem('budgy-last-account', '2');

    expect(await openData()).toBe(false); // not a fresh install

    const accounts = await db.accounts.toArray();
    const categories = await db.categories.toArray();
    const txs = await db.transactions.toArray();
    expect([accounts.length, categories.length, txs.length]).toEqual([2, 2, 2]);
    for (const r of [...accounts, ...categories, ...txs]) {
      expect(r.id).toMatch(UUID);
      expect(r.updatedAt).toBeTruthy();
    }
    const cash = accounts.find((a) => a.name === 'Cash')!;
    const bank = accounts.find((a) => a.name === 'Bank')!;
    const groceries = categories.find((c) => c.key === 'groceries')!;
    expect(groceries.id).toBe('00000000-0000-4000-8000-000000000100'); // built-in → fixed id
    const expense = txs.find((t) => t.type === 'expense')!;
    const transfer = txs.find((t) => t.type === 'transfer')!;
    expect([expense.accountId, expense.categoryId]).toEqual([cash.id, groceries.id]);
    expect([transfer.accountId, transfer.toAccountId, transfer.categoryId]).toEqual([bank.id, cash.id, undefined]);
    expect([cash.initialBalance, bank.group]).toEqual([100, 'savings']);

    expect(JSON.parse(localStorage.getItem('budgy-account-filter')!)).toEqual({ add: [bank.id], remove: [cash.id] });
    expect(localStorage.getItem('budgy-last-account')).toBe(bank.id);
    expect(await Dexie.exists('budgy')).toBe(true); // kept as a safety copy
  });

  it("doesn't copy twice on the next start", async () => {
    localStorage.removeItem('budgy-migrated-to-budgy2');
    await openData();
    expect(await db.transactions.count()).toBe(2);
  });

  it('keeps the old database for 30 days after copying it, then removes it', async () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    localStorage.setItem('budgy-migrated-to-budgy2', daysAgo(29));
    await openData();
    expect(await Dexie.exists('budgy')).toBe(true);

    localStorage.setItem('budgy-migrated-to-budgy2', daysAgo(31));
    await openData();
    await vi.waitFor(async () => expect(await Dexie.exists('budgy')).toBe(false));
    expect(await db.transactions.count()).toBe(2);
  });
});

describe('writes', () => {
  it('stamp ids, updatedAt and the upload mark; updates move updatedAt forward', async () => {
    const accountId = (await db.accounts.toCollection().first())!.id!;
    const id = await db.transactions.add({ type: 'expense', amount: 5, currency: 'EGP', accountId, date: '2026-11-01T09:00:00.000Z', createdAt: 'x' });
    const added = (await db.transactions.get(id))!;
    expect(id).toMatch(UUID);
    expect(added.dirty).toBe(1);
    // Even when the stored stamp is in the future (another device's clock), an edit is newer.
    await db.transactions.update(id, { updatedAt: '2099-01-01T00:00:00.000Z' });
    await db.transactions.update(id, { amount: 6 });
    expect((await db.transactions.get(id))!.updatedAt! > '2099-01-01T00:00:00.000Z').toBe(true);
  });

  it('soft-delete keeps the record, marked, and alive() skips it', async () => {
    const [first] = await db.transactions.toArray();
    await softDelete(db.transactions, [first.id!]);
    expect((await db.transactions.get(first.id!))!.deletedAt).toBeTruthy();
    expect(await db.transactions.filter(alive).count()).toBe((await db.transactions.count()) - 1);
  });
});

describe('notes', () => {
  it('notes: one record per day, same id on every device', async () => {
    const id = await noteIdOf('2026-12-12');
    expect(id).toBe(await idFromKey('note|2026-12-12'));
    await db.notes.put({ id, day: '2026-12-12', text: 'coffee 45' });
    const note = (await db.notes.where('day').equals('2026-12-12').first())!;
    expect(note.text).toBe('coffee 45');
    expect(note.dirty).toBe(1);
  });

  it('transactions are found by their note day', async () => {
    const accountId = (await db.accounts.toCollection().first())!.id!;
    const base = { type: 'expense' as const, amount: 5, currency: 'EGP', accountId, date: '2026-12-12T09:00:00.000Z', createdAt: 'x' };
    await db.transactions.add({ ...base, noteEntry: { day: '2026-12-12', key: 'uber#1' } });
    await db.transactions.add(base);
    expect(await db.transactions.where('noteEntry.day').equals('2026-12-12').count()).toBe(1);
  });
});

describe('backups', () => {
  it('no deleted records and no upload marks; restores with the same ids', async () => {
    const backup = await exportBackup(SETTINGS);
    expect(backup.transactions.every((t) => !t.deletedAt && t.dirty === undefined)).toBe(true);
    const someId = backup.transactions[0].id;
    await importBackup(JSON.parse(JSON.stringify(backup)));
    expect(await db.transactions.get(someId!)).toBeTruthy();
  });

  it('restores subcategories and the transactions that use them', async () => {
    const subcategories = [{ id: 'akl', name: 'Akl', icon: 'restaurant' }];
    const categoryId = await db.categories.add({ name: 'Food', kind: 'expense', icon: 'restaurant', color: '#f00', order: 9, subcategories });
    const txId = await db.transactions.add({
      type: 'expense', amount: 5, currency: 'EGP', accountId: 'cash', categoryId, subcategoryId: 'akl', date: '2026-11-01T10:00:00.000Z', createdAt: 'x',
    });
    const backup = JSON.parse(JSON.stringify(await exportBackup(SETTINGS)));
    await db.categories.clear();
    await db.transactions.clear();
    await importBackup(backup);
    expect((await db.categories.get(categoryId))?.subcategories).toEqual(subcategories);
    expect((await db.transactions.get(txId))?.subcategoryId).toBe('akl');
  });

  it('version 4 (numbered ids) restores with new UUIDs and links rewritten', async () => {
    await importBackup({
      app: 'budgy', version: 4, exportedAt: 'x',
      accounts: [{ id: 7, name: 'Wallet', type: 'wallet', icon: 'wallet', color: '#222', currency: 'USD', initialBalance: 10, order: 0, createdAt: 'x' }],
      categories: [{ id: 3, name: 'Fun', kind: 'expense', icon: 'other', color: '#333', order: 0 }],
      transactions: [{ id: 9, type: 'expense', amount: 2, currency: 'USD', accountId: 7, categoryId: 3, date: 'x', createdAt: 'x' }],
    });
    const [wallet] = await db.accounts.toArray();
    const [fun] = await db.categories.toArray();
    const [tx] = await db.transactions.toArray();
    expect([wallet.id, fun.id, tx.id].every((id) => UUID.test(id!))).toBe(true);
    expect([tx.accountId, tx.categoryId]).toEqual([wallet.id, fun.id]);
  });

  it('backs up links, rules and recurring transactions, never pending or seen texts', async () => {
    const body = 'Your card **4821 was charged EGP 120.00 at Carrefour';
    const linkId = await db.smsLinks.add({ address: 'CIB', digits: '4821', accountId: 'acc-1' });
    const ruleId = await db.merchantRules.add({ merchant: 'carrefour', flow: 'expense', categoryId: 'cat-1' });
    await db.smsPending.add({ fingerprint: 'fp-1', smsId: '1', address: 'CIB', date: '2026-11-07T10:00:00.000Z', body, status: 'understood', amount: 120, currency: 'EGP', direction: 'out', merchant: 'Carrefour', digits: '4821' });
    await db.smsSeen.add({ fingerprint: 'fp-2', outcome: 'dismissed', at: '2026-11-07T10:00:00.000Z' });
    const recurringId = await db.recurring.add({
      tx: { type: 'expense', amount: 5000, currency: 'EGP', accountId: 'acc-1', categoryId: 'cat-1' },
      unit: 'month', every: 1, start: '2026-11-01', next: '2026-12-01', createdAt: 'x',
    });

    const backup = JSON.parse(JSON.stringify(await exportBackup(SETTINGS)));
    expect(backup.version).toBe(8);
    expect([backup.smsLinks.length, backup.merchantRules.length, backup.recurring.length]).toEqual([1, 1, 1]);
    const text = JSON.stringify(backup);
    expect(text).not.toMatch(/"[^"]*(pending|seen|body)[^"]*":/i);
    expect(text).not.toContain(body);

    await db.smsLinks.clear();
    await db.merchantRules.clear();
    await db.recurring.clear();
    await importBackup(backup);
    expect((await db.recurring.get(recurringId))?.next).toBe('2026-12-01');
    expect((await db.smsLinks.get(linkId))?.accountId).toBe('acc-1');
    expect((await db.merchantRules.get(ruleId))?.categoryId).toBe('cat-1');
    // Restores leave the texts waiting for review, and the dismissed ones, as they were.
    expect([await db.smsPending.count(), await db.smsSeen.count()]).toEqual([1, 1]);

    const { recurring: _recurring, ...v6 } = backup;
    await importBackup({ ...v6, version: 6 });
    expect(await db.recurring.count()).toBe(0);

    const { smsLinks: _links, merchantRules: _rules, ...v5 } = v6;
    await importBackup({ ...v5, version: 5 });
    expect([await db.smsLinks.count(), await db.merchantRules.count()]).toEqual([0, 0]);
  });

  it('backup v8 round-trips notes; v7 backups load without them', async () => {
    const id = await noteIdOf('2026-12-11');
    await db.notes.put({ id, day: '2026-12-11', text: 'lunch 200', notMoney: ['call mom#1'] });
    const backup = JSON.parse(JSON.stringify(await exportBackup(SETTINGS)));
    expect(backup.version).toBe(8);
    expect(backup.notes.find((n: { id: string }) => n.id === id)?.text).toBe('lunch 200');
    await db.notes.clear();
    await importBackup(backup);
    expect((await db.notes.get(id))?.notMoney).toEqual(['call mom#1']);
    const { notes: _notes, ...v7 } = backup;
    await importBackup({ ...v7, version: 7 });
    expect(await db.notes.count()).toBe(0);
  });

  it('eraseAll empties the SMS tables', async () => {
    await db.smsLinks.add({ address: 'CIB', digits: '4821', accountId: 'acc-1' });
    await db.merchantRules.add({ merchant: 'carrefour', flow: 'expense', categoryId: 'cat-1' });
    await db.smsPending.put({ fingerprint: 'fp-3', smsId: '3', address: 'CIB', date: '2026-11-07T10:00:00.000Z', body: 'x', status: 'unreadable' });
    await db.smsSeen.put({ fingerprint: 'fp-4', outcome: 'duplicate', at: '2026-11-07T10:00:00.000Z' });
    await eraseAll();
    const counts = await Promise.all([db.smsLinks.count(), db.merchantRules.count(), db.smsPending.count(), db.smsSeen.count()]);
    expect(counts).toEqual([0, 0, 0, 0]);
  });
});
