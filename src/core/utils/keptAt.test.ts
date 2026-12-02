import { describe, expect, it } from 'vitest';
import type { Account, Amounts } from '@/shared/models';
import { canKeep, canPlace, keepersOf, keptFromOutside, keptIn, keptShares, shownAmounts } from './keptAt';

const acc = (id: string, over: Partial<Account> = {}): Account =>
  ({ id, name: id, type: 'bank', icon: 'bank', color: '#000', currency: 'EGP', initialBalance: 0, order: 0, createdAt: 'x', ...over }) as Account;

const cib = acc('cib');
const nbe = acc('nbe');
const sadaqah = acc('sadaqah', { group: 'savings', type: 'savings', keptParts: [{ accountId: 'cib', amount: 5000 }] });
const car = acc('car', { group: 'savings', type: 'savings', keptParts: [{ accountId: 'cib', amount: 20000 }] });

describe('canKeep', () => {
  it('lets an everyday account holding the currency keep it', () => {
    expect(canKeep(cib, sadaqah)).toBe(true);
    expect(canKeep(acc('wallet', { type: 'wallet', currency: 'USD', currency2: 'EGP' }), sadaqah)).toBe(true);
  });

  it('refuses credit cards, archived, deleted, savings and debt accounts, and the account itself', () => {
    expect(canKeep(acc('cc', { type: 'card', credit: { statementDay: 1, dueDay: 20 } }), sadaqah)).toBe(false);
    expect(canKeep(acc('old', { archived: true }), sadaqah)).toBe(false);
    expect(canKeep(acc('gone', { deletedAt: 'x' }), sadaqah)).toBe(false);
    expect(canKeep(acc('s2', { group: 'savings' }), sadaqah)).toBe(false);
    expect(canKeep(acc('p', { group: 'debt' }), sadaqah)).toBe(false);
    expect(canKeep(acc('sadaqah'), sadaqah)).toBe(false);
  });

  it('needs the account to hold the currency kept: the main one unless another is given', () => {
    const both = { id: 'x', currency: 'EGP', currency2: 'USD' };
    expect(canKeep(cib, both)).toBe(true);
    expect(canKeep(cib, both, 'USD')).toBe(false);
    expect(canKeep(acc('usd', { currency: 'USD' }), both)).toBe(false);
    expect(canKeep(acc('usd', { currency: 'USD' }), both, 'USD')).toBe(true);
  });

  it('lets a debit card keep it', () => {
    expect(canKeep(acc('debit', { type: 'card' }), sadaqah)).toBe(true);
  });
});

describe('keptShares', () => {
  const split = acc('gold', { group: 'savings', type: 'savings', keptParts: [{ accountId: 'nbe', amount: 10000 }] });

  it('puts each part at its account and leaves the rest with the savings account', () => {
    expect(keptShares(split, [cib, nbe, split], { EGP: 18500 })).toEqual(new Map([['nbe', { EGP: 10000 }]]));
  });

  it('ignores where the rest was kept before', () => {
    const old = { ...split, keptAt: 'cib', keptRest: { EGP: 'cib' } };
    expect(keptShares(old, [cib, nbe, old], { EGP: 18500 })).toEqual(new Map([['nbe', { EGP: 10000 }]]));
    const whole = acc('car', { group: 'savings', keptAt: 'cib' });
    expect(keptShares(whole, [cib, whole], { EGP: 20000 })).toEqual(new Map());
  });

  it('never keeps more than the balance: parts are cut to what is left, in order', () => {
    const two = { ...split, keptParts: [{ accountId: 'nbe', amount: 10000 }, { accountId: 'cib', amount: 10000 }] };
    expect(keptShares(two, [cib, nbe, two], { EGP: 12000 })).toEqual(new Map([['nbe', { EGP: 10000 }], ['cib', { EGP: 2000 }]]));
    expect(keptShares(two, [cib, nbe, two], { EGP: -50 })).toEqual(new Map());
  });

  it('splits each currency on its own', () => {
    const dollars = acc('dollars', { currency: 'USD' });
    const both = acc('both', {
      group: 'savings',
      currency2: 'USD',
      keptParts: [{ accountId: 'nbe', amount: 3000 }, { accountId: 'dollars', amount: 40, currency: 'USD' }],
    });
    expect(keptShares(both, [cib, nbe, dollars, both], { EGP: 5000, USD: 100 })).toEqual(
      new Map([['nbe', { EGP: 3000 }], ['dollars', { USD: 40 }]]),
    );
  });

  it('skips a part in a currency the account doesn’t hold, or at an account not holding it', () => {
    const both = acc('both', {
      group: 'savings',
      currency2: 'USD',
      keptParts: [{ accountId: 'cib', amount: 10, currency: 'USD' }, { accountId: 'cib', amount: 10, currency: 'EUR' }],
    });
    expect(keptShares(both, [cib, both], { EGP: 50, USD: 50, EUR: 50 })).toEqual(new Map());
  });

  it('skips a part at an account that no longer fits', () => {
    expect(keptShares(split, [cib, { ...nbe, archived: true }, split], { EGP: 18500 })).toEqual(new Map());
  });
});

describe('canPlace', () => {
  it('places savings accounts and investments, even an everyday one, but no other account', () => {
    expect(canPlace(sadaqah)).toBe(true);
    expect(canPlace(acc('inv', { type: 'savings' }))).toBe(true);
    expect(canPlace(cib)).toBe(false);
    expect(canPlace(acc('p', { type: 'savings', group: 'debt' }))).toBe(false);
    expect(canPlace({ ...sadaqah, archived: true })).toBe(false);
  });

  it('never lets an investment keep another account', () => {
    expect(canKeep(acc('inv', { type: 'savings' }), sadaqah)).toBe(false);
  });
});

describe('keepersOf', () => {
  it('lists the accounts of the parts, once each', () => {
    const s = acc('s', {
      group: 'savings',
      keptParts: [{ accountId: 'nbe', amount: 5 }, { accountId: 'cib', amount: 5 }, { accountId: 'nbe', amount: 3 }],
    });
    expect(keepersOf(s, [cib, nbe, s]).map((a) => a.id)).toEqual(['nbe', 'cib']);
    expect(keepersOf({ ...s, group: 'debt' }, [cib, nbe])).toEqual([]);
  });

  it('leaves out where the rest was kept before', () => {
    const old = acc('old', { group: 'savings', keptAt: 'cib', keptRest: { EGP: 'nbe' } });
    expect(keepersOf(old, [cib, nbe, old])).toEqual([]);
  });
});

describe('keptIn and shownAmounts', () => {
  const balances = new Map<string, Amounts>([
    ['cib', { EGP: 25000 }],
    ['nbe', { EGP: 1000 }],
    ['sadaqah', { EGP: 5000 }],
    ['car', { EGP: 20000 }],
    ['gold', { EGP: 4000 }],
  ]);
  const gold = acc('gold', { group: 'savings', keptParts: [{ accountId: 'nbe', amount: 3000 }] });
  const all = [cib, nbe, sadaqah, car, gold, acc('cash')];

  it('lists the savings kept at an account, with how much', () => {
    expect(keptIn(cib, all, balances)).toEqual([
      { saving: sadaqah, amounts: { EGP: 5000 } },
      { saving: car, amounts: { EGP: 20000 } },
    ]);
    expect(keptIn(nbe, all, balances)).toEqual([{ saving: gold, amounts: { EGP: 3000 } }]);
  });

  it('adds the kept amounts to the account’s own, per currency', () => {
    expect(shownAmounts(cib, all, balances)).toEqual({ EGP: 50000 });
    expect(shownAmounts(nbe, all, balances)).toEqual({ EGP: 4000 });
  });

  it('leaves an account keeping nothing, and a savings account, as they are', () => {
    expect(shownAmounts(acc('cash'), all, balances)).toEqual({});
    expect(shownAmounts(sadaqah, all, balances)).toEqual({ EGP: 5000 });
  });
});

describe('keptFromOutside', () => {
  const balances = new Map<string, Amounts>([
    ['nbe', { EGP: 3000 }],
    ['cib', { EGP: 12000 }],
    ['gold', { EGP: 5000 }],
  ]);
  const gold = acc('gold', {
    group: 'savings',
    type: 'savings',
    keptParts: [{ accountId: 'nbe', amount: 3000 }, { accountId: 'cib', amount: 1000 }],
  });
  const all = [cib, nbe, gold];

  it('adds what a savings account left out keeps at the accounts picked', () => {
    expect(keptFromOutside(new Set(['nbe']), all, balances)).toEqual([{ saving: gold, amounts: { EGP: 3000 } }]);
    expect(keptFromOutside(new Set(['nbe', 'cib']), all, balances)).toEqual([{ saving: gold, amounts: { EGP: 4000 } }]);
  });

  it('adds nothing when the savings account is picked too, or keeps nothing there', () => {
    expect(keptFromOutside(new Set(['nbe', 'gold']), all, balances)).toEqual([]);
    expect(keptFromOutside(new Set(['gold']), all, balances)).toEqual([]);
    expect(keptFromOutside(new Set(['cash']), [...all, acc('cash')], balances)).toEqual([]);
  });
});
