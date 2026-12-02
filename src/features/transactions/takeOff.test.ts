import '@/test/setup-db';
import { beforeEach, describe, expect, it } from 'vitest';
import { BudgyDB } from '@/core/db/db';
import { totalsOf } from '@/core/db/hooks';
import type { Transaction } from '@/shared/models';
import { buildTxRecord } from './txRecord';
import { saveTakenOff } from './takeOff';

const database = new BudgyDB('t-takeoff');
const conv = { base: 'EGP', toBase: (n: number, c: string) => (c === 'USD' ? n * 50 : n) };

async function purchase(over: Partial<Transaction> = {}): Promise<Transaction> {
  const id = await database.transactions.add({
    type: 'expense', amount: 1000, currency: 'EGP', accountId: 'card', categoryId: 'work', subcategoryId: 'travel', note: 'Hotel',
    date: '2026-11-20T10:00:00.000Z', createdAt: 'x', ...over,
  });
  return (await database.transactions.get(id))!;
}

const reimbursement = (over: Partial<Parameters<typeof buildTxRecord>[0]> = {}) =>
  buildTxRecord({ type: 'income', amount: 600, currency: 'EGP', accountId: 'cash', categoryId: 'salary', date: '2026-11-25T10:00:00.000Z', ...over });

beforeEach(async () => {
  await database.transactions.clear();
});

describe('saveTakenOff', () => {
  it("saves income as money back in the purchase's category, both in one new group", async () => {
    const target = await purchase();

    const saved = await saveTakenOff(reimbursement(), target, undefined, database);

    expect(saved).toMatchObject({ type: 'income', moneyBack: true, categoryId: 'work', subcategoryId: 'travel', accountId: 'cash', amount: 600 });
    const groupId = (await database.transactions.get(target.id!))?.groupId;
    expect(groupId).toBeTruthy();
    expect(saved.groupId).toBe(groupId);
    // Spending in the category is what was paid minus what came back; nothing counts as income.
    const totals = totalsOf(await database.transactions.toArray(), conv);
    expect(totals.byCategory.expense.get('work')).toBe(400);
    expect(totals.income).toBe(0);
  });

  it("joins the purchase's group when it already has one", async () => {
    const target = await purchase({ groupId: 'g1' });
    const saved = await saveTakenOff(reimbursement(), target, undefined, database);
    expect(saved.groupId).toBe('g1');
    expect((await database.transactions.get(target.id!))?.groupId).toBe('g1');
  });

  it('turns an income being edited into money back, keeping its id', async () => {
    const target = await purchase();
    const id = await database.transactions.add({ ...reimbursement(), createdAt: 'old' });

    const saved = await saveTakenOff(reimbursement({ createdAt: 'old' }), target, id, database);

    expect(saved.id).toBe(id);
    expect(await database.transactions.count()).toBe(2);
    expect(await database.transactions.get(id)).toMatchObject({ moneyBack: true, categoryId: 'work', createdAt: 'old' });
  });

  it('refuses anything but income, and a purchase that is not a saved expense', async () => {
    const target = await purchase();
    await expect(saveTakenOff({ ...reimbursement(), type: 'expense' }, target, undefined, database)).rejects.toThrow();
    await expect(saveTakenOff(reimbursement(), { ...target, type: 'income' }, undefined, database)).rejects.toThrow();
    await expect(saveTakenOff(reimbursement(), { ...target, deletedAt: 'now' }, undefined, database)).rejects.toThrow();
  });
});
