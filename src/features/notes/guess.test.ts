import { describe, expect, it } from 'vitest';
import type { Account, Category, Transaction } from '@/shared/models';
import { buildIndex, CASH_WORDS, guessEntry, type GuessContext, type Named } from './guess';
import { readNote } from './read';

const NOW = new Date(2026, 11, 12, 18, 0);
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const cat = (id: string, name: string, kind: Category['kind'] = 'expense', over: Partial<Category> = {}): Category => ({
  id, name, kind, icon: 'other', color: '#000', order: 0, ...over,
});
const acc = (id: string, name: string, over: Partial<Account> = {}): Account => ({
  id, name, type: 'card', icon: 'card', color: '#000', currency: 'EGP', initialBalance: 0, order: 0, createdAt: 'x', ...over,
});
const tx = (note: string, categoryId: string, date = daysAgo(1), over: Partial<Transaction> = {}): Transaction => ({
  id: Math.random().toString(36), type: 'expense', amount: 10, currency: 'EGP', accountId: 'cash', categoryId, note, date, createdAt: 'x', ...over,
});

const TRANSPORT = cat('transport', 'Transport');
const RESTAURANTS = cat('restaurants', 'Restaurants');
const GROCERIES = cat('groceries', 'Groceries');
const FOOD = cat('food', 'Food');
const SALARY = cat('salary', '', 'income', { key: 'salary' });
const CASH_IN = acc('cash-in', '', { key: 'cashIn', type: 'cash', defaultFor: 'income' });
const CASH_OUT = acc('cash-out', '', { key: 'cashOut', type: 'cash', defaultFor: 'expense' });
const VISA = acc('visa', 'CIB Visa');

const named = (list: { id?: string; name: string }[], extra: Record<string, string[]> = {}): Named[] =>
  list.map((x) => ({ id: x.id!, names: [x.name, ...(extra[x.id!] ?? [])].filter(Boolean) }));

function ctx(over: Partial<GuessContext> & { history?: Transaction[] } = {}): GuessContext {
  const categories = over.categories ?? [TRANSPORT, RESTAURANTS, GROCERIES, FOOD, SALARY];
  const accounts = over.accounts ?? [CASH_IN, CASH_OUT, VISA];
  return {
    categories,
    accounts,
    categoryNames: over.categoryNames ?? named(categories, { salary: ['Salary', 'راتب'] }),
    accountNames: over.accountNames ?? named(accounts, { 'cash-in': ['Cash In', 'النقد الوارد', ...CASH_WORDS], 'cash-out': ['Cash Out', 'النقد الصادر', ...CASH_WORDS] }),
    index: buildIndex(over.history ?? [], NOW),
    lastAccountId: over.lastAccountId,
  };
}
const guess = (text: string, c: GuessContext) => guessEntry(readNote(text)[0], c);

describe('guessEntry', () => {
  it('learns words from history', () => {
    const c = ctx({ history: [tx('Uber to work', 'transport'), tx('uber', 'transport')] });
    expect(guess('uber 120', c).categoryId).toBe('transport');
  });

  it('category names count from day one', () => {
    expect(guess('food 50', ctx()).categoryId).toBe('food');
    expect(guess('راتب 12000', ctx())).toMatchObject({ categoryId: 'salary', type: 'income' });
  });

  it('close call means Pick category', () => {
    const c = ctx({ history: [tx('coffee', 'restaurants', daysAgo(3)), tx('coffee', 'groceries', daysAgo(3))] });
    expect(guess('coffee 45', c).categoryId).toBeUndefined();
  });

  it('recent history wins', () => {
    const c = ctx({
      history: [tx('coffee', 'groceries', daysAgo(400)), tx('coffee', 'groceries', daysAgo(400)), tx('coffee', 'restaurants', daysAgo(1))],
    });
    expect(guess('coffee 45', c).categoryId).toBe('restaurants');
  });

  it('account word picks the account and leaves the note', () => {
    expect(guess('uber 120 visa', ctx())).toMatchObject({ accountId: 'visa', note: 'uber' });
  });

  it('cash picks the spending cash account when spending', () => {
    expect(guess('lunch 200 cash', ctx()).accountId).toBe('cash-out');
  });

  it('two matching accounts ask', () => {
    const g = guess('uber 120 visa', ctx({ accounts: [VISA, acc('nbe', 'NBE Visa')] }));
    expect(g.accountId).toBeUndefined();
    expect(g.accountChoices?.sort()).toEqual(['nbe', 'visa']);
  });

  it('no account word uses the default', () => {
    expect(guess('coffee 45', ctx({ accounts: [VISA, acc('wallet', 'Wallet', { defaultFor: 'expense' })] })).accountId).toBe('wallet');
  });

  it('a name alone is not a loan', () => {
    const c = ctx({ accounts: [CASH_OUT, acc('ahmed', 'Ahmed', { group: 'debt' })] });
    const g = guess('dinner with ahmed 200', c);
    expect(g.type).toBe('expense');
    expect(g.personId).toBeUndefined();
  });

  it('lent / paid back set the direction', () => {
    const c = ctx({ accounts: [CASH_OUT, acc('ahmed', 'أحمد', { group: 'debt' })], accountNames: [{ id: 'ahmed', names: ['أحمد', 'Ahmed'] }, { id: 'cash-out', names: ['Cash Out'] }] });
    expect(guess('lent ahmed 500', c)).toMatchObject({ type: 'transfer', personId: 'ahmed', lentOut: true, categoryId: undefined });
    expect(guess('ahmed paid back 300', c)).toMatchObject({ personId: 'ahmed', lentOut: false });
    expect(guess('سلفت احمد 500', c)).toMatchObject({ personId: 'ahmed', lentOut: true });
  });

  it('skips archived', () => {
    const oldTransport = cat('old', 'Old', 'expense', { archived: true });
    const gone = acc('gone', 'Gone', { deletedAt: 'x' });
    const c = ctx({
      categories: [oldTransport, RESTAURANTS],
      accounts: [CASH_OUT, gone, acc('visa-old', 'Visa', { archived: true })],
      history: [tx('uber', 'old', daysAgo(1), { accountId: 'gone' }), tx('uber', 'old', daysAgo(2), { accountId: 'gone' })],
    });
    const g = guess('uber 120', c);
    expect(g.categoryId).toBeUndefined();
    expect(g.accountId).toBe('cash-out');
    expect(guess('uber 120 visa', c).accountId).toBe('cash-out');
  });
});

describe('the account written on each line', () => {
  const CIB_DEBIT = acc('cib-debit', 'CIB Debit');
  const VODAFONE = acc('vf', 'Vodafone Cash');

  it('every line keeps its own account', () => {
    const c = ctx({ accounts: [CASH_IN, CASH_OUT, VISA, VODAFONE] });
    const lines = readNote('coffee 45 visa\nuber 120 cash\ntop up 100 vodafone cash\nlunch 200');
    expect(lines.map((e) => guessEntry(e, c).accountId)).toEqual(['visa', 'cash-out', 'vf', 'cash-out']);
  });

  it('the whole name written beats a part of another', () => {
    const c = ctx({ accounts: [CASH_OUT, VISA, CIB_DEBIT] });
    expect(guess('coffee 45 cib visa', c)).toMatchObject({ accountId: 'visa', note: 'coffee' });
    expect(guess('coffee 45 cib debit', c)).toMatchObject({ accountId: 'cib-debit', note: 'coffee' });
  });

  it('a word two accounts share still asks', () => {
    const g = guess('uber 120 cib', ctx({ accounts: [CASH_OUT, VISA, CIB_DEBIT] }));
    expect(g.accountId).toBeUndefined();
    expect(g.accountChoices?.sort()).toEqual(['cib-debit', 'visa']);
  });

  it('cash alone is the cash account, not one with cash in its name', () => {
    const c = ctx({ accounts: [CASH_IN, CASH_OUT, VODAFONE] });
    expect(guess('lunch 200 cash', c).accountId).toBe('cash-out');
    expect(guess('vodafone cash 100 top up', c)).toMatchObject({ accountId: 'vf', note: 'top up' });
  });

  it('Arabic words for cash', () => {
    const c = ctx();
    for (const word of ['كاش', 'نقدي', 'نقدا', 'نقد', 'النقد']) {
      expect(guess(`قهوة 45 ${word}`, c)).toMatchObject({ accountId: 'cash-out', note: 'قهوة' });
    }
  });

  it('ال, بال, بـ and و in front of an account name still count', () => {
    const misr = acc('misr', 'فيزا مصر');
    const c = ctx({ accounts: [CASH_OUT, misr] });
    for (const word of ['فيزا', 'الفيزا', 'بالفيزا', 'بفيزا', 'وبالفيزا', 'للفيزا']) {
      expect(guess(`قهوة 45 ${word}`, c)).toMatchObject({ accountId: 'misr', note: 'قهوة' });
    }
  });

  it('a name is not read inside another word', () => {
    const c = ctx({ accounts: [CASH_OUT, acc('reem', 'ريم', { group: 'debt' })] });
    expect(guess('سلفت كريم 500', c).personId).toBeUndefined();
  });

  it('a 2-letter name counts when it is the whole name', () => {
    const c = ctx({ accounts: [CASH_IN, CASH_OUT, acc('bm', 'BM')] });
    expect(guess('groceries 300 bm', c)).toMatchObject({ accountId: 'bm', note: 'groceries' });
    // "in" of "Cash In" is not a name word.
    expect(guess('check in 100', c).accountId).toBe('cash-out');
  });
});
