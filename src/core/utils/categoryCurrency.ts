import type { Converter } from '@/core/contexts/SettingsContext';
import type { Amounts, Category } from '@/shared/models';

type Conv = Pick<Converter, 'base' | 'convert' | 'sum'>;

/** The currency a category's budget is set in and its total is shown in: its own, or else the main one. */
export const currencyOfCategory = (c: Category, base: string): string => c.currency ?? base;

/** A category's monthly budget in the main currency; undefined without a budget, or without a rate for its currency. */
export function budgetInBase(c: Category, conv: Conv): number | undefined {
  if (!c.budget) return undefined;
  return conv.convert(c.budget, currencyOfCategory(c, conv.base), conv.base);
}

/**
 * A category's total as its bubble shows it: one amount in the category's own currency when it has one, otherwise
 * each currency as the money was made in. A missing rate keeps them apart too, rather than leave money out.
 */
export function categoryAmounts(c: Category, amounts: Amounts | undefined, conv: Conv): Amounts | undefined {
  if (!c.currency || !amounts) return amounts;
  const { value, missing } = conv.sum(amounts, c.currency);
  return missing.length ? amounts : { [c.currency]: value };
}
