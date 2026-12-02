import type { Converter } from '@/core/contexts/SettingsContext';
import { roundTo } from '@/core/utils/currency';
import { rateToSave } from '@/core/utils/txRate';
import { buildTxRecord } from '@/features/transactions/txRecord';
import type { Amounts, Category, Transaction } from '@/shared/models';

/** How much an account's balance in one currency was changed by, as typed in the account editor. */
export interface BalanceChange {
  currency: string;
  diff: number;
}

/** Each currency whose typed balance differs from the account's current one (a currency it had nothing in counts as 0). */
export function balanceChanges(typed: Amounts, current: Amounts): BalanceChange[] {
  return Object.entries(typed)
    .map(([currency, n]) => ({ currency, diff: roundTo(n - (current[currency] ?? 0), currency) }))
    .filter((c) => c.diff !== 0);
}

/**
 * The transactions that record balance changes, so they count in the totals instead of vanishing into the opening
 * balance: less money is an expense in the "Other" category (uncategorized without one), more is income
 * (uncategorized, as there is no "Other" for income), all on `date` with `note`.
 */
export function adjustmentRecords(
  accountId: string,
  changes: BalanceChange[],
  categories: Category[],
  note: string,
  date: string,
  conv: Pick<Converter, 'base' | 'rate'>,
): Omit<Transaction, 'id'>[] {
  const other = categories.find((c) => c.key === 'other' && c.kind !== 'income' && !c.archived && !c.deletedAt);
  return changes.map(({ currency, diff }) => {
    const type = diff < 0 ? 'expense' : 'income';
    return buildTxRecord({
      type,
      amount: Math.abs(diff),
      currency,
      accountId,
      categoryId: type === 'expense' ? other?.id : undefined,
      date,
      note,
      rate: rateToSave({ saved: conv.rate(currency), currency, base: conv.base }),
    });
  });
}
