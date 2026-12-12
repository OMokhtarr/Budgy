import { describe, expect, it } from 'vitest';
import type { Account, Category, Transaction } from '@/shared/models';
import { buildIndex, type GuessContext } from './guess';
import { draftOf, rowsOf, txDateFor, waitingCount } from './rows';

const NOW = new Date(2026, 11, 12, 18, 30);
const cat = (id: string, name: string): Category => ({ id, name, kind: 'expense', icon: 'other', color: '#000', order: 0 });
const acc = (id: string, name: string, over: Partial<Account> = {}): Account => ({
  id, name, type: 'card', icon: 'card', color: '#000', currency: 'EGP', initialBalance: 0, order: 0, createdAt: 'x', ...over,
});
const CASH_OUT = acc('cash-out', 'Cash Out', { type: 'cash', defaultFor: 'expense' });
const VISA = acc('visa', 'CIB Visa', { currency: 'USD' });
const AHMED = acc('ahmed', 'Ahmed', { group: 'debt' });
const ACCOUNTS = [CASH_OUT, VISA, AHMED];
const CATEGORIES = [cat('transport', 'Transport'), cat('coffee', 'Coffee')];

const ctx: GuessContext = {
  accounts: ACCOUNTS,
  categories: CATEGORIES,
  accountNames: ACCOUNTS.map((a) => ({ id: a.id!, names: [a.name] })),
  categoryNames: CATEGORIES.map((c) => ({ id: c.id!, names: [c.name] })),
  index: buildIndex(
    [{ id: 'h1', type: 'expense', amount: 1, currency: 'EGP', accountId: 'cash-out', categoryId: 'transport', note: 'uber', date: NOW.toISOString(), createdAt: 'x' }],
    NOW,
  ),
};
const conv = { base: 'EGP', rate: () => undefined };

const saved = (day: string, key: string, amount: number, over: Partial<Transaction> = {}): Transaction => ({
  id: `tx-${key}`, type: 'expense', amount, currency: 'EGP', accountId: 'cash-out', date: 'x', createdAt: 'x', noteEntry: { day, key }, ...over,
});
const DAY = '2026-12-12';
const note = (text: string, notMoney?: string[]) => ({ day: DAY, text, notMoney });

describe('rowsOf', () => {
  it('states', () => {
    const rows = rowsOf(note('coffee 45\nuber 150\ncall mom\nmeeting at 3', ['meeting at#1']), [saved(DAY, 'coffee#1', 45), saved(DAY, 'uber#1', 120)], ctx);
    expect(rows.map((r) => r.state)).toEqual(['done', 'changed', 'notRead', 'notMoney']);
    expect(rows[1].tx?.amount).toBe(120);
  });

  it('two coffees', () => {
    const rows = rowsOf(note('coffee 45\ncoffee 45'), [saved(DAY, 'coffee#1', 45)], ctx);
    expect(rows.map((r) => r.state)).toEqual(['done', 'waiting']);
    expect(waitingCount(rows)).toBe(1);
  });

  it('deleted transaction means waiting again', () => {
    expect(rowsOf(note('coffee 45'), [], ctx)[0].state).toBe('waiting');
    expect(rowsOf(note('coffee 45'), [saved(DAY, 'coffee#1', 45, { deletedAt: 'x' })], ctx)[0].state).toBe('waiting');
  });

  it('a different currency written means changed', () => {
    expect(rowsOf(note('coffee 45 usd'), [saved(DAY, 'coffee#1', 45)], ctx)[0].state).toBe('changed');
  });

  it('loans and Pick category are not ready', () => {
    const [loan, unknown, coffee] = rowsOf(note('lent ahmed 500\nxyz 10\ncoffee 45'), [], ctx);
    expect([loan.state, loan.ready]).toEqual(['waiting', false]);
    expect(unknown.ready).toBe(false);
    expect(coffee.ready).toBe(true);
    expect(waitingCount([loan, unknown, coffee])).toBe(3);
  });
});

describe('draftOf', () => {
  it('drafts', () => {
    const [row] = rowsOf({ day: '2026-12-05', text: 'uber 120 visa' }, [], ctx);
    expect(draftOf(row, '2026-12-05', conv, ACCOUNTS, NOW)).toMatchObject({
      type: 'expense', amount: 120, currency: 'USD', accountId: 'visa', categoryId: 'transport', note: 'uber',
      noteEntry: { day: '2026-12-05', key: 'uber visa#1' }, date: new Date(2026, 11, 5, 12, 0).toISOString(),
    });
  });

  it('a loan goes from the account to the person, or back', () => {
    const [out, back] = rowsOf(note('lent ahmed 500\nahmed paid back 200'), [], ctx);
    expect(draftOf(out, DAY, conv, ACCOUNTS, NOW)).toMatchObject({ type: 'transfer', accountId: 'cash-out', toAccountId: 'ahmed', amount: 500 });
    expect(draftOf(back, DAY, conv, ACCOUNTS, NOW)).toMatchObject({ type: 'transfer', accountId: 'ahmed', toAccountId: 'cash-out' });
  });

  it('nothing to save while something is missing', () => {
    const [noAmount, noCategory] = rowsOf(note('call mom\nxyz 10'), [], ctx);
    expect(draftOf(noAmount, DAY, conv, ACCOUNTS, NOW)).toBeUndefined();
    expect(draftOf(noCategory, DAY, conv, ACCOUNTS, NOW)).toBeUndefined();
    const [usdLoan] = rowsOf(note('lent ahmed 50 usd'), [], ctx);
    expect(draftOf(usdLoan, DAY, conv, ACCOUNTS, NOW)).toBeUndefined();
  });
});

describe('txDateFor', () => {
  it('dates', () => {
    expect(txDateFor('2026-12-12', NOW)).toBe(NOW.toISOString());
    expect(txDateFor('2026-12-05', NOW)).toBe(new Date(2026, 11, 5, 12, 0).toISOString());
  });
});
