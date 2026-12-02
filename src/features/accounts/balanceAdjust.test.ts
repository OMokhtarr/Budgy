import { describe, expect, it } from 'vitest';
import { balancesOf } from '@/core/db/hooks';
import type { Account, Category } from '@/shared/models';
import { adjustmentRecords, balanceChanges } from './balanceAdjust';

const conv = { base: 'EGP', rate: (c: string) => (c === 'EGP' ? 1 : c === 'USD' ? 50 : undefined) };
const other: Category = { id: 'other', key: 'other', name: '', kind: 'expense', icon: 'other', color: '#000', order: 0 };
const food: Category = { id: 'food', name: 'Food', kind: 'expense', icon: 'x', color: '#000', order: 1 };
const DATE = '2026-12-02T10:00:00.000Z';

describe('balanceChanges', () => {
  it('lists each currency whose typed balance differs from the current one', () => {
    expect(balanceChanges({ EGP: 500, USD: 120 }, { EGP: 800, USD: 100 })).toEqual([
      { currency: 'EGP', diff: -300 },
      { currency: 'USD', diff: 20 },
    ]);
  });
  it('is empty when nothing changed, even with decimal noise', () => {
    expect(balanceChanges({ EGP: 0.3 }, { EGP: 0.1 + 0.2 })).toEqual([]);
    expect(balanceChanges({ EGP: 0 }, {})).toEqual([]);
  });
  it('treats a currency the account had nothing in as 0', () => {
    expect(balanceChanges({ USD: 40 }, { EGP: 10 })).toEqual([{ currency: 'USD', diff: 40 }]);
  });
});

describe('adjustmentRecords', () => {
  it('records less money as an expense in Other and more as income, now, with a note', () => {
    const [down, up] = adjustmentRecords('bank', [{ currency: 'EGP', diff: -300 }, { currency: 'USD', diff: 20 }], [food, other], 'Balance adjustment', DATE, conv);
    expect(down).toMatchObject({ type: 'expense', amount: 300, currency: 'EGP', accountId: 'bank', categoryId: 'other', note: 'Balance adjustment', date: DATE });
    expect(up).toMatchObject({ type: 'income', amount: 20, currency: 'USD', accountId: 'bank', categoryId: undefined, rate: 50, rateCurrency: 'EGP' });
  });
  it('leaves an expense uncategorized when there is no Other category, or it was archived', () => {
    expect(adjustmentRecords('bank', [{ currency: 'EGP', diff: -5 }], [food], 'n', DATE, conv)[0].categoryId).toBeUndefined();
    expect(adjustmentRecords('bank', [{ currency: 'EGP', diff: -5 }], [{ ...other, archived: true }], 'n', DATE, conv)[0].categoryId).toBeUndefined();
  });
  it('brings the balance to what was typed', () => {
    const account: Account = { id: 'bank', name: 'Bank', type: 'bank', icon: 'x', color: '#000', currency: 'EGP', initialBalance: 800, order: 0, createdAt: 'x' };
    const rows = adjustmentRecords('bank', balanceChanges({ EGP: 500 }, { EGP: 800 }), [other], 'n', DATE, conv).map((r, i) => ({ ...r, id: `a${i}` }));
    expect(balancesOf([account], rows, new Date(DATE)).get('bank')).toEqual({ EGP: 500 });
  });
});
