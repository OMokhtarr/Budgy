import { describe, expect, it } from 'vitest';
import type { Account, Amounts } from '@/shared/models';
import { canKeep, keptAtOf, keptIn, shownAmounts } from './keptAt';

const acc = (id: string, over: Partial<Account> = {}): Account =>
  ({ id, name: id, type: 'bank', icon: 'bank', color: '#000', currency: 'EGP', initialBalance: 0, order: 0, createdAt: 'x', ...over }) as Account;

const cib = acc('cib');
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

  it('refuses an account missing one of the savings account’s currencies', () => {
    expect(canKeep(cib, { id: 'x', currency: 'EGP', currency2: 'USD' })).toBe(false);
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
    expect(keptAtOf({ ...sadaqah, group: undefined }, [cib])).toBeUndefined();
    expect(keptAtOf({ ...sadaqah, archived: true }, [cib])).toBeUndefined();
  });
});

describe('keptIn and shownAmounts', () => {
  const balances = new Map<string, Amounts>([
    ['cib', { EGP: 25000 }],
    ['sadaqah', { EGP: 5000 }],
    ['car', { EGP: 20000, USD: 10 }],
  ]);
  const all = [cib, sadaqah, car, acc('cash')];

  it('lists the savings kept at an account', () => {
    expect(keptIn(cib, all).map((a) => a.id)).toEqual(['sadaqah', 'car']);
  });

  it('adds the kept balances to the account’s own, per currency', () => {
    expect(shownAmounts(cib, all, balances)).toEqual({ EGP: 50000, USD: 10 });
  });

  it('leaves an account keeping nothing, and a savings account, as they are', () => {
    expect(shownAmounts(acc('cash'), all, balances)).toEqual({});
    expect(shownAmounts(sadaqah, all, balances)).toEqual({ EGP: 5000 });
  });
});
