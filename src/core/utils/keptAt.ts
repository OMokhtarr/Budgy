import type { Account, Amounts } from '@/shared/models';
import { addAmounts, currenciesOf, groupOf, roundTo } from './currency';
import { isCreditCard } from './creditCard';

const usable = (a: Account) => !a.deletedAt && !a.archived;

/** Whether an account's money can be kept at everyday accounts: a live savings account, or an investment. */
export function canPlace(a: Account): boolean {
  return usable(a) && (groupOf(a) === 'savings' || (a.type === 'savings' && groupOf(a) === 'regular'));
}

/** A live everyday account other than `saving` (not a credit card or an investment) holding these currencies. */
function keeps(bank: Account, saving: Pick<Account, 'id'>, currencies: string[]): boolean {
  if (!usable(bank) || groupOf(bank) !== 'regular' || bank.type === 'savings' || isCreditCard(bank) || bank.id === saving.id) return false;
  const held = currenciesOf(bank);
  return currencies.every((c) => held.includes(c));
}

/**
 * Whether `bank` can keep all of a savings account's money: a live everyday account (not a credit card, not the
 * savings account itself) that holds every currency the savings account holds.
 */
export function canKeep(bank: Account, saving: Pick<Account, 'id' | 'currency' | 'currency2'>): boolean {
  return keeps(bank, saving, currenciesOf(saving as Account));
}

/** Whether `bank` can keep a part of a savings account: a fixed amount in its main currency. */
export function canKeepPart(bank: Account, saving: Pick<Account, 'id' | 'currency'>): boolean {
  return keeps(bank, saving, [saving.currency]);
}

/** The account keeping what a savings account's parts leave (all of it, without parts), while that still fits. */
export function keptAtOf(saving: Account, accounts: Account[]): Account | undefined {
  if (!saving.keptAt || !canPlace(saving)) return undefined;
  const bank = accounts.find((a) => a.id === saving.keptAt);
  return bank && canKeep(bank, saving) ? bank : undefined;
}

/**
 * How much of a savings account each account keeping it holds: its parts first, in order, each up to what's left of the
 * balance in the main currency; then all that's left at `keptAt`. What no account keeps stays with the savings account.
 */
export function keptShares(saving: Account, accounts: Account[], balance: Amounts | undefined): Map<string, Amounts> {
  const shares = new Map<string, Amounts>();
  if (!canPlace(saving)) return shares;
  const add = (id: string, cur: string, n: number) => {
    const at = shares.get(id) ?? {};
    shares.set(id, { ...at, [cur]: roundTo((at[cur] ?? 0) + n, cur) });
  };
  const main = saving.currency;
  const left: Amounts = { ...balance };
  for (const part of saving.keptParts ?? []) {
    const bank = accounts.find((a) => a.id === part.accountId);
    if (!bank || !canKeepPart(bank, saving) || !(part.amount > 0)) continue;
    const take = roundTo(Math.min(part.amount, Math.max(left[main] ?? 0, 0)), main);
    if (take <= 0) continue;
    add(bank.id!, main, take);
    left[main] = roundTo((left[main] ?? 0) - take, main);
  }
  const rest = keptAtOf(saving, accounts);
  if (rest) for (const [cur, n] of Object.entries(left)) if (n !== 0) add(rest.id!, cur, n);
  return shares;
}

/** The accounts set to keep some of a savings account: those of its parts, then the one keeping the rest. */
export function keepersOf(saving: Account, accounts: Account[]): Account[] {
  if (!canPlace(saving)) return [];
  const parts = (saving.keptParts ?? [])
    .filter((p) => p.amount > 0)
    .map((p) => accounts.find((a) => a.id === p.accountId))
    .filter((a): a is Account => a != null && canKeepPart(a, saving));
  const rest = keptAtOf(saving, accounts);
  return [...new Set([...parts, ...(rest ? [rest] : [])])];
}

/** The savings accounts with money kept at `bank`, and how much of each. */
export function keptIn(
  bank: Account,
  accounts: Account[],
  balances: Map<string, Amounts> | undefined,
): { saving: Account; amounts: Amounts }[] {
  return accounts.flatMap((s) => {
    const amounts = keptShares(s, accounts, balances?.get(s.id!)).get(bank.id!);
    return amounts ? [{ saving: s, amounts }] : [];
  });
}

/** What an account shows as its balance on the Accounts page: its own, plus the savings kept at it. */
export function shownAmounts(a: Account, accounts: Account[], balances: Map<string, Amounts> | undefined): Amounts {
  return addAmounts([balances?.get(a.id!), ...keptIn(a, accounts, balances).map((k) => k.amounts)]);
}
