import { describe, expect, it } from 'vitest';
import type { Account, Category, Transaction } from '@/shared/models';
import { buildIndex, type GuessContext } from './guess';
import { draftOf, rowsOf, txDateFor, waitingCount, waitingCounter } from './rows';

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

describe('a saved line edited since', () => {
  const reworded = (key: string, savedAs: string, over: Partial<Transaction> = {}) =>
    saved(DAY, key, 120, { note: 'uber', categoryId: 'transport', ...over, noteEntry: { day: DAY, key, savedAs } });

  it('keeps its transaction; a new amount is changed, the words left alone are done', () => {
    const [row] = rowsOf(note('uber 150'), [saved(DAY, 'uber#1', 120, { note: 'uber', categoryId: 'transport' })], ctx);
    expect(row.state).toBe('changed');
    expect(row.changes).toEqual({ amount: 150 });
  });

  it("new words: Update takes the line's description and the category read from it", () => {
    const [row] = rowsOf(note('coffee to go 120'), [reworded('coffee to go#1', 'uber#1')], ctx);
    expect(row.state).toBe('changed');
    expect(row.tx?.id).toBe('tx-coffee to go#1');
    expect(row.changes).toEqual({ note: 'coffee to go', categoryId: 'coffee' });
    expect(waitingCount([row])).toBe(1);
  });

  it('another account written on the line moves it; no category read keeps the saved one', () => {
    const [row] = rowsOf(note('uber 120 visa'), [reworded('uber visa#1', 'uber#1')], ctx);
    expect(row.changes).toEqual({ accountId: 'visa' });
    const [plain] = rowsOf(note('xyz 120'), [reworded('xyz#1', 'uber#1')], ctx);
    expect(plain.changes).toEqual({ note: 'xyz' });
  });

  it('reworded to what it already says is done', () => {
    const [row] = rowsOf(note('uber 120 cash out'), [reworded('uber cash out#1', 'uber#1')], ctx);
    expect(row.state).toBe('done');
  });

  it("a loan takes only the words and the amount", () => {
    const loan = reworded('lent ahmed back#1', 'lent ahmed#1', { type: 'transfer', note: 'lent ahmed', categoryId: undefined, accountId: 'cash-out', toAccountId: 'ahmed' });
    const [row] = rowsOf(note('lent ahmed back 200 visa'), [{ ...loan, noteEntry: { day: DAY, key: 'lent ahmed back visa#1', savedAs: 'lent ahmed#1' } }], ctx);
    expect(row.changes).toEqual({ amount: 200, note: row.guess.note });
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

  it("each line is saved on the account written on it", () => {
    const rows = rowsOf(note('uber 120 visa\ncoffee 45 cash\nuber 80 cib visa\ncoffee 30'), [], ctx);
    expect(rows.map((r) => draftOf(r, DAY, conv, ACCOUNTS, NOW)).map((d) => [d?.accountId, d?.currency, d?.note])).toEqual([
      ['visa', 'USD', 'uber'],
      ['cash-out', 'EGP', 'coffee'],
      ['visa', 'USD', 'uber'],
      ['cash-out', 'EGP', 'coffee'],
    ]);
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

describe('fixes from review', () => {
  it('a row saved as an instalment plan is done (the plan is the whole amount)', () => {
    const plan = saved(DAY, 'phone#1', 1000, { instalment: { planId: 'p', n: 1, of: 12 } });
    const [row] = rowsOf(note('phone 12000'), [plan], ctx);
    expect(row.state).toBe('done');
    expect(waitingCount([row])).toBe(0);
  });

  it("a lending word without one clear person waits, even when a category matched", () => {
    const OMAR = acc('omar', 'Omar', { group: 'debt' });
    const two: GuessContext = { ...ctx, accounts: [...ACCOUNTS, OMAR], accountNames: [...ctx.accountNames, { id: 'omar', names: ['Omar'] }] };
    const [row] = rowsOf(note('lent ahmed and omar coffee 500'), [], two);
    expect(row.guess.personId).toBeUndefined();
    expect(row.ready).toBe(false);
  });

  it('waiting counts are worked out again only for the days that changed', () => {
    let calls = 0;
    const counter = waitingCounter((n, txs, c) => {
      calls++;
      return waitingCount(rowsOf(n, txs, c));
    });
    const a = { day: '2026-12-10', text: 'coffee 45' };
    const b = { day: '2026-12-11', text: 'uber 120' };
    expect([...counter([a, b], new Map(), ctx)]).toEqual([['2026-12-10', 1], ['2026-12-11', 1]]);
    expect(calls).toBe(2);
    // Typing on one day: only that day.
    expect(counter([{ ...a }, { ...b, text: 'uber 120\ncoffee 45' }], new Map(), ctx).get('2026-12-11')).toBe(2);
    expect(calls).toBe(3);
    // A confirmation on a day: only that day.
    const txs = new Map([[a.day, [saved(a.day, 'coffee#1', 45)]]]);
    expect(counter([a, { ...b, text: 'uber 120\ncoffee 45' }], txs, ctx).has(a.day)).toBe(false);
    expect(calls).toBe(4);
    // New names or history: every day.
    counter([a, { ...b, text: 'uber 120\ncoffee 45' }], txs, { ...ctx });
    expect(calls).toBe(6);
  });
});
