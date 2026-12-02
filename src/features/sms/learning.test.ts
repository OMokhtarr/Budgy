import '@/test/setup-db';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BudgyDB } from '@/core/db/db';
import { buildTxRecord, saveTx } from '@/features/transactions/txRecord';
import type { Account, Category, MerchantRule, SmsLink, SmsPending, Transaction } from '@/shared/models';
import { addressKey, importText, linkIdOf, merchantKey, resolveImported, resolveSkipped, ruleIdOf, linkDuplicate, suggestFor } from './learning';
import { findInstalmentMatch, findManualDuplicate } from './duplicate';

const database = new BudgyDB('t-learning');

const item = (over: Partial<SmsPending> = {}): SmsPending => ({
  fingerprint: 'fp1', smsId: '1', address: 'CIB', date: '2026-11-01T10:00:00.000Z', body: 'secret text', status: 'understood',
  amount: 50, currency: 'EGP', direction: 'out', merchant: 'Carrefour Maadi 0231', digits: '4821', ...over,
});
const account = (id: string, over: Partial<Account> = {}): Account =>
  ({ id, name: id, type: 'bank', icon: 'bank', color: '#000', currency: 'EGP', initialBalance: 0, order: 0, createdAt: 'x', ...over }) as Account;
const category = (id: string, over: Partial<Category> = {}): Category =>
  ({ id, name: id, kind: 'expense', icon: 'cart', color: '#000', order: 0, subcategories: [{ id: 's1', name: 'S', icon: 'x' }], ...over });
const link = (address: string, accountId: string, digits?: string, over: Partial<SmsLink> = {}): SmsLink => ({ address, accountId, ...(digits ? { digits } : {}), ...over });
const rule = (categoryId: string, over: Partial<MerchantRule> = {}): MerchantRule => ({ merchant: 'CARREFOUR MAADI', flow: 'expense', categoryId, ...over });

describe('keys', () => {
  it('normalises merchants and addresses', async () => {
    expect(merchantKey('Carrefour  Maadi 0231')).toBe('CARREFOUR MAADI');
    expect(merchantKey('UBER #12-34')).toBe('UBER');
    expect(addressKey(' CIB ')).toBe('cib');
    expect(await linkIdOf('CIB', '4821')).toBe(await linkIdOf('cib', '4821'));
    expect(await linkIdOf('CIB', '4821')).not.toBe(await linkIdOf('CIB'));
    expect(await ruleIdOf('Uber 12', 'expense')).toBe(await ruleIdOf('UBER', 'expense'));
    expect(await ruleIdOf('Uber', 'expense')).not.toBe(await ruleIdOf('Uber', 'income'));
  });
});

describe('suggestFor', () => {
  const accounts = [account('a1'), account('a2', { archived: true }), account('a3', { deletedAt: 'x' })];
  const categories = [category('c1'), category('c2', { archived: true }), category('c3', { kind: 'income' })];

  it('suggests the linked account and the learned category', () => {
    const s = suggestFor(item(), [link('cib', 'a1', '4821')], [rule('c1', { subcategoryId: 's1' })], accounts, categories);
    expect(s).toEqual({ accountId: 'a1', categoryId: 'c1', subcategoryId: 's1' });
  });

  it('skips links and rules whose target is gone', () => {
    expect(suggestFor(item(), [link('cib', 'a3', '4821')], [], accounts, categories).accountId).toBeUndefined();
    expect(suggestFor(item(), [link('cib', 'a2', '4821')], [], accounts, categories).accountId).toBeUndefined();
    expect(suggestFor(item(), [], [rule('c2')], accounts, categories).categoryId).toBeUndefined();
    expect(suggestFor(item(), [], [rule('c3')], accounts, categories).categoryId).toBeUndefined();
  });

  it('uses the sender-only link only for texts without digits', () => {
    const links = [link('cib', 'a1')];
    expect(suggestFor(item(), links, [], accounts, categories).accountId).toBeUndefined();
    expect(suggestFor(item({ digits: undefined }), links, [], accounts, categories).accountId).toBe('a1');
    expect(suggestFor(item({ digits: undefined }), [link('cib', 'a1', '4821')], [], accounts, categories).accountId).toBeUndefined();
  });
});

const tx = (over: Partial<Transaction> = {}): Transaction =>
  ({ type: 'expense', amount: 50, currency: 'EGP', accountId: 'a1', categoryId: 'c1', subcategoryId: 's1', date: '2026-11-01T10:00:00.000Z', createdAt: 'x', ...over }) as Transaction;

describe('linkDuplicate', () => {
  const card = account('card', { type: 'card', credit: { statementDay: 25, dueDay: 20 } });
  const text = item({ fingerprint: 'fp-i4', amount: 1000, date: new Date(2026, 10, 25, 12).toISOString() });
  const charge = { type: 'expense' as const, amount: 1000, currency: 'EGP', accountId: 'card', date: text.date };

  it('links the text to the instalment it matches', async () => {
    await database.accounts.put(card);
    await database.smsPending.put(text);
    const i4 = await saveTx(
      { ...charge, categoryId: 'c1', date: new Date(2026, 10, 3, 12).toISOString(), instalment: { planId: 'p', n: 4, of: 12 }, createdAt: 'x' },
      undefined,
      database,
    );
    await database.merchantRules.clear();
    await linkDuplicate(text, { kind: 'instalment', tx: i4 }, database);
    expect((await database.transactions.get(i4.id!))?.smsFingerprint).toBe('fp-i4');
    expect((await database.transactions.get(i4.id!))?.instalment?.sms).toBe('fp-i4');
    // The bank's instalment wording ("INSTALMENT") would teach every later text this one plan's category.
    expect(await database.merchantRules.count()).toBe(0);
    expect(await database.smsPending.get('fp-i4')).toBeUndefined();
    expect(await findInstalmentMatch(charge, database)).toBeUndefined();
  });

  it('links instalment 1 of a plan from a purchase text, keeping the purchase’s text', async () => {
    await database.accounts.put(card);
    const monthly = item({ fingerprint: 'fp-m1', amount: 1000, date: text.date });
    await database.smsPending.put(monthly);
    const i1 = await saveTx(
      { ...charge, categoryId: 'c1', date: new Date(2026, 10, 4, 12).toISOString(), instalment: { planId: 'q', n: 1, of: 12 }, smsFingerprint: 'fp-buy', createdAt: 'x' },
      undefined,
      database,
    );
    await linkDuplicate(monthly, { kind: 'instalment', tx: i1 }, database);
    const after = await database.transactions.get(i1.id!);
    expect(after).toMatchObject({ smsFingerprint: 'fp-buy', instalment: { sms: 'fp-m1' } });
    expect(await database.smsSeen.get('fp-m1')).toMatchObject({ outcome: 'duplicate' });
    expect(await database.smsPending.get('fp-m1')).toBeUndefined();
  });

  it('falls back to a duplicate when the instalment was linked meanwhile', async () => {
    await database.accounts.put(card);
    const late = item({ fingerprint: 'fp-late', amount: 1000, date: text.date });
    await database.smsPending.put(late);
    const i5 = await saveTx(
      { ...charge, categoryId: 'c1', date: new Date(2026, 10, 4, 12).toISOString(), instalment: { planId: 'p', n: 5, of: 12, sms: 'fp-first' }, smsFingerprint: 'fp-first', createdAt: 'x' },
      undefined,
      database,
    );
    await linkDuplicate(late, { kind: 'instalment', tx: { ...i5, smsFingerprint: undefined, instalment: { planId: 'p', n: 5, of: 12 } } }, database);
    expect((await database.transactions.get(i5.id!))?.smsFingerprint).toBe('fp-first');
    expect(await database.smsSeen.get('fp-late')).toMatchObject({ outcome: 'duplicate' });
  });

  it('records no match as a duplicate', async () => {
    const other = item({ fingerprint: 'fp-dup' });
    await database.smsPending.put(other);
    await linkDuplicate(other, undefined, database);
    expect(await database.smsSeen.get('fp-dup')).toMatchObject({ outcome: 'duplicate' });
    expect(await database.smsPending.get('fp-dup')).toBeUndefined();
  });

  it('links a hand-entered match: the text, the sender’s account and the shop’s category', async () => {
    await database.merchantRules.clear();
    await database.smsLinks.clear();
    const text1 = item({ fingerprint: 'fp-hand' });
    await database.smsPending.put(text1);
    const typed = await saveTx({ type: 'expense', amount: 50, currency: 'EGP', accountId: 'bank', categoryId: 'food', date: text1.date, createdAt: 'x' }, undefined, database);
    await linkDuplicate(text1, { kind: 'manual', tx: typed }, database);
    expect((await database.transactions.get(typed.id!))?.smsFingerprint).toBe('fp-hand');
    expect(await database.smsPending.get('fp-hand')).toBeUndefined();
    expect(await database.smsLinks.get(await linkIdOf('CIB', '4821'))).toMatchObject({ accountId: 'bank' });
    expect(await database.merchantRules.get(await ruleIdOf('Carrefour Maadi 0231', 'expense'))).toMatchObject({ merchant: 'CARREFOUR MAADI', categoryId: 'food' });
    // A second identical text no longer matches it.
    expect(await findManualDuplicate({ type: 'expense', amount: 50, currency: 'EGP', accountId: 'bank', date: text1.date }, database)).toBeUndefined();
  });

  it('records the text as a duplicate when the match was linked to another text meanwhile', async () => {
    const text2 = item({ fingerprint: 'fp-second' });
    await database.smsPending.put(text2);
    const typed = await saveTx({ type: 'expense', amount: 50, currency: 'EGP', accountId: 'bank', categoryId: 'food', date: text2.date, smsFingerprint: 'fp-first', createdAt: 'x' }, undefined, database);
    await linkDuplicate(text2, { kind: 'manual', tx: { ...typed, smsFingerprint: undefined } }, database);
    expect((await database.transactions.get(typed.id!))?.smsFingerprint).toBe('fp-first');
    expect(await database.smsSeen.get('fp-second')).toMatchObject({ outcome: 'duplicate' });
    expect(await database.smsPending.get('fp-second')).toBeUndefined();
  });
});

describe('resolve', () => {
  it('learns a link and a rule, then removes the pending item', async () => {
    await database.smsPending.put(item());
    await resolveImported(item(), tx(), database);
    expect(await database.smsPending.get('fp1')).toBeUndefined();
    const l = await database.smsLinks.get(await linkIdOf('CIB', '4821'));
    expect(l).toMatchObject({ address: 'cib', digits: '4821', accountId: 'a1' });
    const r = await database.merchantRules.get(await ruleIdOf('Carrefour Maadi 0231', 'expense'));
    expect(r).toMatchObject({ merchant: 'CARREFOUR MAADI', flow: 'expense', categoryId: 'c1', subcategoryId: 's1' });
  });

  it('learns no rule from a transfer', async () => {
    await database.merchantRules.clear();
    await resolveImported(item({ fingerprint: 'fp2' }), tx({ type: 'transfer', categoryId: undefined, subcategoryId: undefined, toAccountId: 'a2' }), database);
    expect(await database.smsLinks.get(await linkIdOf('CIB', '4821'))).toBeTruthy();
    expect(await database.merchantRules.count()).toBe(0);
  });

  it("links the sender to the account the money arrived in when someone pays you back", async () => {
    const t = tx({ type: 'transfer', accountId: 'p1', toAccountId: 'a5', categoryId: undefined, subcategoryId: undefined });
    await resolveImported(item({ fingerprint: 'fp4', direction: 'in' }), t, database);
    expect((await database.smsLinks.get(await linkIdOf('CIB', '4821')))?.accountId).toBe('a5');
  });

  it('re-learning a link points it at the new account', async () => {
    const id = await linkIdOf('CIB', '4821');
    await database.smsLinks.update(id, { deletedAt: '2026-11-02T00:00:00.000Z' });
    await resolveImported(item(), tx({ accountId: 'a9' }), database);
    const l = await database.smsLinks.get(id);
    expect(l?.accountId).toBe('a9');
    expect(l?.deletedAt).toBeUndefined();
    expect(await database.smsLinks.count()).toBe(1);
  });

  it('re-learning a link stamps it later than a stamp from a phone whose clock runs ahead', async () => {
    const id = await linkIdOf('CIB', '4821');
    const ahead = '2099-01-01T00:00:00.000Z';
    await database.smsLinks.update(id, { updatedAt: ahead });
    await resolveImported(item(), tx({ accountId: 'a7' }), database);
    const l = await database.smsLinks.get(id);
    expect(l?.accountId).toBe('a7');
    expect(Date.parse(l!.updatedAt!)).toBeGreaterThan(Date.parse(ahead));
  });

  it('resolveSkipped remembers the text and deletes its body', async () => {
    await database.smsPending.put(item({ fingerprint: 'fp3' }));
    await resolveSkipped(item({ fingerprint: 'fp3' }), 'dismissed', database);
    expect(await database.smsPending.get('fp3')).toBeUndefined();
    expect(await database.smsSeen.get('fp3')).toMatchObject({ outcome: 'dismissed' });
  });
});

describe('importing a text is never done twice', () => {
  const record = (fingerprint: string) => buildTxRecord({ type: 'expense', amount: 50, currency: 'EGP', accountId: 'a1', categoryId: 'c1', date: '2026-11-01T10:00:00.000Z', smsFingerprint: fingerprint });
  const saved = (fingerprint: string) => database.transactions.where('smsFingerprint').equals(fingerprint).count();
  const failOnce = () => vi.spyOn(database.smsPending, 'delete').mockImplementationOnce(() => { throw new Error('boom'); });
  afterEach(() => vi.restoreAllMocks());

  it('a Confirm that fails saves nothing, and trying again saves one transaction and drops the pending item', async () => {
    const text = item({ fingerprint: 'fp-confirm' });
    await database.smsPending.put(text);
    failOnce();
    await expect(importText(text, record('fp-confirm'), database)).rejects.toThrow('boom');
    expect(await saved('fp-confirm')).toBe(0);
    expect(await database.smsPending.get('fp-confirm')).toBeTruthy();

    const tx = await importText(text, record('fp-confirm'), database);
    expect(tx.id).toBeTruthy();
    expect(await saved('fp-confirm')).toBe(1);
    expect(await database.smsPending.get('fp-confirm')).toBeUndefined();
  });

  it('a save from the editor whose learning fails, done again, ends with one transaction and no pending item', async () => {
    const text = item({ fingerprint: 'fp-editor' });
    await database.smsPending.put(text);
    failOnce();
    await expect(resolveImported(text, await saveTx(record('fp-editor'), undefined, database), database)).rejects.toThrow('boom');
    expect(await database.smsPending.get('fp-editor')).toBeTruthy();

    await resolveImported(text, await saveTx(record('fp-editor'), undefined, database), database);
    expect(await saved('fp-editor')).toBe(1);
    expect(await database.smsPending.get('fp-editor')).toBeUndefined();
  });
});

describe('money back teaches no merchant rule', () => {
  it('learns the sender link but no rule, and drops the pending item', async () => {
    await Promise.all([database.merchantRules.clear(), database.smsLinks.clear()]);
    const text = item({ fingerprint: 'fp-back', direction: 'in', merchant: 'Ahmed' });
    await database.smsPending.put(text);
    const record = buildTxRecord({ type: 'income', moneyBack: true, amount: 200, currency: 'EGP', accountId: 'a1', categoryId: 'c1', date: text.date, smsFingerprint: 'fp-back' });
    await importText(text, record, database);
    expect(await database.merchantRules.count()).toBe(0);
    expect((await database.smsLinks.get(await linkIdOf('CIB', '4821')))?.accountId).toBe('a1');
    expect(await database.smsPending.get('fp-back')).toBeUndefined();
  });
});
