import { describe, expect, it } from 'vitest';
import type { Account, Amounts } from '@/shared/models';
import { canKeep, canPlace, keepersOf, keptFromOutside, keptIn, keptShares, restAt, shownAmounts } from './keptAt';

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

describe('restAt', () => {
  it('finds the account a savings account is kept at', () => {
    expect(restAt(sadaqah, [cib, sadaqah])?.id).toBe('cib');
  });

  it('stands alone when the account no longer fits, or it isn’t savings', () => {
    expect(restAt(sadaqah, [{ ...cib, archived: true }, sadaqah])).toBeUndefined();
    expect(restAt(sadaqah, [sadaqah])).toBeUndefined();
    expect(restAt({ ...sadaqah, group: undefined, type: 'bank' }, [cib])).toBeUndefined();
    expect(restAt({ ...sadaqah, group: 'debt' }, [cib])).toBeUndefined();
    expect(restAt({ ...sadaqah, archived: true }, [cib])).toBeUndefined();
  });

  it('picks the account set for each currency, which replaces keptAt', () => {
    const dollars = acc('dollars', { currency: 'USD' });
    const both = acc('both', { group: 'savings', currency2: 'USD', keptAt: 'cib', keptRest: { USD: 'dollars' } });
    const all = [cib, dollars, both];
    expect(restAt(both, all, 'EGP')).toBeUndefined();
    expect(restAt(both, all, 'USD')?.id).toBe('dollars');
    expect(restAt({ ...both, keptRest: { USD: 'cib' } }, all, 'USD')).toBeUndefined();
  });

  it('keeps an older keptAt for the currencies its account holds, and any other currency with the main one', () => {
    const both = acc('both', { group: 'savings', currency2: 'USD', keptAt: 'cib' });
    expect(restAt(both, [cib, both], 'EGP')?.id).toBe('cib');
    expect(restAt(both, [cib, both], 'USD')).toBeUndefined();
    expect(restAt(both, [cib, both], 'EUR')?.id).toBe('cib');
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

  it('splits each currency on its own, with its parts and the account keeping its rest', () => {
    const dollars = acc('dollars', { currency: 'USD' });
    const both = acc('both', {
      group: 'savings',
      currency2: 'USD',
      keptParts: [{ accountId: 'nbe', amount: 3000 }, { accountId: 'dollars', amount: 40, currency: 'USD' }],
      keptRest: { EGP: 'cib', USD: 'dollars' },
    });
    expect(keptShares(both, [cib, nbe, dollars, both], { EGP: 5000, USD: 100 })).toEqual(
      new Map([['nbe', { EGP: 3000 }], ['dollars', { USD: 100 }], ['cib', { EGP: 2000 }]]),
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

  it('lists the account keeping each currency’s rest', () => {
    const dollars = acc('dollars', { currency: 'USD' });
    const both = acc('both', { group: 'savings', currency2: 'USD', keptRest: { EGP: 'cib', USD: 'dollars' } });
    expect(keepersOf(both, [cib, dollars, both]).map((a) => a.id)).toEqual(['cib', 'dollars']);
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

describe('keptFromOutside', () => {
  const balances = new Map<string, Amounts>([
    ['nbe', { EGP: 3000 }],
    ['cib', { EGP: 12000 }],
    ['gold', { EGP: 5000 }],
  ]);
  const gold = acc('gold', { group: 'savings', type: 'savings', keptParts: [{ accountId: 'nbe', amount: 3000 }], keptAt: 'cib' });
  const all = [cib, nbe, gold];

  it('adds what a savings account left out keeps at the accounts picked', () => {
    expect(keptFromOutside(new Set(['nbe']), all, balances)).toEqual([{ saving: gold, amounts: { EGP: 3000 } }]);
    expect(keptFromOutside(new Set(['nbe', 'cib']), all, balances)).toEqual([{ saving: gold, amounts: { EGP: 5000 } }]);
  });

  it('adds nothing when the savings account is picked too, or keeps nothing there', () => {
    expect(keptFromOutside(new Set(['nbe', 'gold']), all, balances)).toEqual([]);
    expect(keptFromOutside(new Set(['gold']), all, balances)).toEqual([]);
    expect(keptFromOutside(new Set(['cash']), [...all, acc('cash')], balances)).toEqual([]);
  });
});
