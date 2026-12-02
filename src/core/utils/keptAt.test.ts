import { describe, expect, it } from 'vitest';
import type { Account, Amounts } from '@/shared/models';
import { canKeep, canKeepPart, canPlace, keepersOf, keptAtOf, keptIn, keptShares, shownAmounts } from './keptAt';

const acc = (id: string, over: Partial<Account> = {}): Account =>
  ({ id, name: id, type: 'bank', icon: 'bank', color: '#000', currency: 'EGP', initialBalance: 0, order: 0, createdAt: 'x', ...over }) as Account;

const cib = acc('cib');
const nbe = acc('nbe');
const sadaqah = acc('sadaqah', { group: 'savings', type: 'savings', keptAt: 'cib' });
const car = acc('car', { group: 'savings', type: 'savings', keptAt: 'cib' });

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

  it('refuses an account missing one of the savings account’s currencies, which a part only needs the main one of', () => {
    const both = { id: 'x', currency: 'EGP', currency2: 'USD' };
    expect(canKeep(cib, both)).toBe(false);
    expect(canKeepPart(cib, both)).toBe(true);
    expect(canKeepPart(acc('usd', { currency: 'USD' }), both)).toBe(false);
  });

  it('lets a debit card keep it', () => {
    expect(canKeep(acc('debit', { type: 'card' }), sadaqah)).toBe(true);
  });
});

describe('keptAtOf', () => {
  it('finds the account a savings account is kept at', () => {
    expect(keptAtOf(sadaqah, [cib, sadaqah])?.id).toBe('cib');
  });

  it('stands alone when the account no longer fits, or it isn’t savings', () => {
    expect(keptAtOf(sadaqah, [{ ...cib, archived: true }, sadaqah])).toBeUndefined();
    expect(keptAtOf(sadaqah, [sadaqah])).toBeUndefined();
    expect(keptAtOf({ ...sadaqah, group: undefined, type: 'bank' }, [cib])).toBeUndefined();
    expect(keptAtOf({ ...sadaqah, group: 'debt' }, [cib])).toBeUndefined();
    expect(keptAtOf({ ...sadaqah, archived: true }, [cib])).toBeUndefined();
  });
});

describe('keptShares', () => {
  const split = acc('gold', { group: 'savings', type: 'savings', keptParts: [{ accountId: 'nbe', amount: 10000 }], keptAt: 'cib' });

  it('keeps all of it at keptAt without parts', () => {
    expect(keptShares(car, [cib, car], { EGP: 20000, USD: 10 })).toEqual(new Map([['cib', { EGP: 20000, USD: 10 }]]));
  });

  it('puts each part at its account, and the rest at keptAt', () => {
    expect(keptShares(split, [cib, nbe, split], { EGP: 18500 })).toEqual(new Map([['nbe', { EGP: 10000 }], ['cib', { EGP: 8500 }]]));
  });

  it('leaves the rest with the savings account when nothing keeps it', () => {
    expect(keptShares({ ...split, keptAt: undefined }, [cib, nbe, split], { EGP: 18500 })).toEqual(new Map([['nbe', { EGP: 10000 }]]));
  });

  it('never keeps more than the balance: parts are cut to what is left, in order', () => {
    const two = { ...split, keptParts: [{ accountId: 'nbe', amount: 10000 }, { accountId: 'cib', amount: 10000 }], keptAt: undefined };
    expect(keptShares(two, [cib, nbe, two], { EGP: 12000 })).toEqual(new Map([['nbe', { EGP: 10000 }], ['cib', { EGP: 2000 }]]));
    expect(keptShares(two, [cib, nbe, two], { EGP: -50 })).toEqual(new Map());
  });

  it('skips a part at an account that no longer fits', () => {
    expect(keptShares(split, [cib, { ...nbe, archived: true }, split], { EGP: 18500 })).toEqual(new Map([['cib', { EGP: 18500 }]]));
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
  it('lists the accounts of the parts, then the one keeping the rest, once each', () => {
    const s = acc('s', { group: 'savings', keptParts: [{ accountId: 'nbe', amount: 5 }, { accountId: 'cib', amount: 5 }], keptAt: 'cib' });
    expect(keepersOf(s, [cib, nbe, s]).map((a) => a.id)).toEqual(['nbe', 'cib']);
    expect(keepersOf({ ...s, group: 'debt' }, [cib, nbe])).toEqual([]);
  });
});

describe('keptIn and shownAmounts', () => {
  const balances = new Map<string, Amounts>([
    ['cib', { EGP: 25000 }],
    ['nbe', { EGP: 1000 }],
    ['sadaqah', { EGP: 5000 }],
    ['car', { EGP: 20000, USD: 10 }],
  ]);
  const gold = acc('gold', { group: 'savings', keptParts: [{ accountId: 'nbe', amount: 3000 }], keptAt: 'cib' });
  balances.set('gold', { EGP: 4000 });
  const all = [cib, nbe, sadaqah, car, gold, acc('cash')];

  it('lists the savings kept at an account, with how much', () => {
    expect(keptIn(cib, all, balances)).toEqual([
      { saving: sadaqah, amounts: { EGP: 5000 } },
      { saving: car, amounts: { EGP: 20000, USD: 10 } },
      { saving: gold, amounts: { EGP: 1000 } },
    ]);
    expect(keptIn(nbe, all, balances)).toEqual([{ saving: gold, amounts: { EGP: 3000 } }]);
  });

  it('adds the kept amounts to the account’s own, per currency', () => {
    expect(shownAmounts(cib, all, balances)).toEqual({ EGP: 51000, USD: 10 });
    expect(shownAmounts(nbe, all, balances)).toEqual({ EGP: 4000 });
  });

  it('leaves an account keeping nothing, and a savings account, as they are', () => {
    expect(shownAmounts(acc('cash'), all, balances)).toEqual({});
    expect(shownAmounts(sadaqah, all, balances)).toEqual({ EGP: 5000 });
  });
});
