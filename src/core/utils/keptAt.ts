import type { Account, Amounts } from '@/shared/models';
import { addAmounts, currenciesOf, groupOf } from './currency';
import { isCreditCard } from './creditCard';

const usable = (a: Account) => !a.deletedAt && !a.archived;

/**
 * Whether `bank` can keep a savings account's money: a live everyday account (not a credit card, not the savings account
 * itself) that holds every currency the savings account holds.
 */
export function canKeep(bank: Account, saving: Pick<Account, 'id' | 'currency' | 'currency2'>): boolean {
  if (!usable(bank) || groupOf(bank) !== 'regular' || isCreditCard(bank) || bank.id === saving.id) return false;
  const held = currenciesOf(bank);
  return currenciesOf(saving as Account).every((c) => held.includes(c));
}

/** The account a savings account's money is kept at, while that still fits; otherwise it stands alone. */
export function keptAtOf(saving: Account, accounts: Account[]): Account | undefined {
  if (!saving.keptAt || !usable(saving) || groupOf(saving) !== 'savings') return undefined;
  const bank = accounts.find((a) => a.id === saving.keptAt);
  return bank && canKeep(bank, saving) ? bank : undefined;
}

/** The savings accounts whose money is kept at `bank`. */
export function keptIn(bank: Account, accounts: Account[]): Account[] {
  return accounts.filter((a) => a.keptAt === bank.id && keptAtOf(a, accounts)?.id === bank.id);
}

/** What an account shows as its balance on the Accounts page: its own, plus the savings kept at it. */
export function shownAmounts(a: Account, accounts: Account[], balances: Map<string, Amounts> | undefined): Amounts {
  const kept = keptIn(a, accounts);
  return addAmounts([balances?.get(a.id!), ...kept.map((s) => balances?.get(s.id!))]);
}
