import { describe, expect, it } from 'vitest';
import { roundTo } from './currency';
import { budgetInBase, categoryAmounts, currencyOfCategory } from './categoryCurrency';
import type { Amounts, Category } from '@/shared/models';

// 1 USD = 50 EGP; no rate for SAR.
const rates: Record<string, number> = { EGP: 1, USD: 50 };
const convert = (n: number, from: string, to: string) => {
  if (from === to) return n;
  const a = rates[from];
  const b = rates[to];
  return a && b ? roundTo((n * a) / b, to) : undefined;
};
const conv = {
  base: 'EGP',
  convert,
  sum: (amounts: Amounts, to = 'EGP') => {
    let value = 0;
    const missing: string[] = [];
    for (const [cur, n] of Object.entries(amounts)) {
      const v = convert(n, cur, to);
      if (v == null) missing.push(cur);
      else value += v;
    }
    return { value: roundTo(value, to), missing };
  },
};
const category = (fields: Partial<Category> = {}): Category => ({ id: 'c', name: 'Freelance', kind: 'income', icon: 'x', color: '#000', order: 0, ...fields });

describe('currencyOfCategory', () => {
  it('is its own currency, or else the main one', () => {
    expect(currencyOfCategory(category({ currency: 'USD' }), 'EGP')).toBe('USD');
    expect(currencyOfCategory(category(), 'EGP')).toBe('EGP');
  });
});

describe('budgetInBase', () => {
  it('converts a budget set in the category currency to the main one', () => {
    expect(budgetInBase(category({ currency: 'USD', budget: 100 }), conv)).toBe(5000);
    expect(budgetInBase(category({ budget: 3000 }), conv)).toBe(3000);
  });
  it('is undefined without a budget, or without a rate for its currency', () => {
    expect(budgetInBase(category({ currency: 'USD' }), conv)).toBeUndefined();
    expect(budgetInBase(category({ currency: 'SAR', budget: 100 }), conv)).toBeUndefined();
  });
});

describe('categoryAmounts', () => {
  it('adds every currency up into the category currency', () => {
    expect(categoryAmounts(category({ currency: 'USD' }), { USD: 100, EGP: 500 }, conv)).toEqual({ USD: 110 });
  });
  it('keeps each currency apart when the category has none of its own', () => {
    expect(categoryAmounts(category(), { USD: 100, EGP: 500 }, conv)).toEqual({ USD: 100, EGP: 500 });
  });
  it('keeps each currency apart when a rate is missing, rather than leave money out', () => {
    expect(categoryAmounts(category({ currency: 'USD' }), { SAR: 10, EGP: 500 }, conv)).toEqual({ SAR: 10, EGP: 500 });
  });
});
