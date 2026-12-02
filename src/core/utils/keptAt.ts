import type { Account, Amounts } from '@/shared/models';
import { addAmounts, currenciesOf, groupOf, roundTo } from './currency';
import { isCreditCard } from './creditCard';

const usable = (a: Account) => !a.deletedAt && !a.archived;

/** Whether an account's money can be kept at everyday accounts: a live savings account, or an investment. */
export function canPlace(a: Account): boolean {
  return usable(a) && (groupOf(a) === 'savings' || (a.type === 'savings' && groupOf(a) === 'regular'));
}

/**
 * Whether `bank` can keep some of a savings account's money in `currency` (its main one by default): a live everyday
 * account holding that currency, other than the savings account itself, and not a credit card or an investment.
 */
export function canKeep(bank: Account, saving: Pick<Account, 'id' | 'currency'>, currency = saving.currency): boolean {
  if (!usable(bank) || groupOf(bank) !== 'regular' || bank.type === 'savings' || isCreditCard(bank) || bank.id === saving.id) return false;
  return currenciesOf(bank).includes(currency);
}

/** The currency a savings account's money in `currency` is placed as: its own, or its main one for any other. */
const slotOf = (saving: Account, currency: string) => (currenciesOf(saving).includes(currency) ? currency : saving.currency);

/**
 * The account keeping what a savings account's parts leave in `currency`, while it still fits: the one picked for that
 * currency, or (set before there was one per currency) the one keeping all of it.
 */
export function restAt(saving: Account, accounts: Account[], currency = saving.currency): Account | undefined {
  if (!canPlace(saving)) return undefined;
  const slot = slotOf(saving, currency);
  const id = saving.keptRest ? saving.keptRest[slot] : saving.keptAt;
  const bank = id ? accounts.find((a) => a.id === id) : undefined;
  return bank && canKeep(bank, saving, slot) ? bank : undefined;
}

/**
 * How much of a savings account each account keeping it holds: its parts first, in order, each up to what's left of the
 * balance in the part's currency; then what's left in each currency at the account keeping that currency's rest. What
 * no account keeps stays with the savings account.
 */
export function keptShares(saving: Account, accounts: Account[], balance: Amounts | undefined): Map<string, Amounts> {
  const shares = new Map<string, Amounts>();
  if (!canPlace(saving)) return shares;
  const add = (id: string, cur: string, n: number) => {
    const at = shares.get(id) ?? {};
    shares.set(id, { ...at, [cur]: roundTo((at[cur] ?? 0) + n, cur) });
  };
  const own = currenciesOf(saving);
  const left: Amounts = { ...balance };
  for (const part of saving.keptParts ?? []) {
    const cur = part.currency ?? saving.currency;
    const bank = accounts.find((a) => a.id === part.accountId);
    if (!own.includes(cur) || !bank || !canKeep(bank, saving, cur) || !(part.amount > 0)) continue;
    const take = roundTo(Math.min(part.amount, Math.max(left[cur] ?? 0, 0)), cur);
    if (take <= 0) continue;
    add(bank.id!, cur, take);
    left[cur] = roundTo((left[cur] ?? 0) - take, cur);
  }
  for (const [cur, n] of Object.entries(left)) {
    const rest = n !== 0 ? restAt(saving, accounts, cur) : undefined;
    if (rest) add(rest.id!, cur, n);
  }
  return shares;
}

/** The accounts set to keep some of a savings account: those of its parts, then those keeping the rest, once each. */
export function keepersOf(saving: Account, accounts: Account[]): Account[] {
  if (!canPlace(saving)) return [];
  const own = currenciesOf(saving);
  const parts = (saving.keptParts ?? [])
    .filter((p) => p.amount > 0 && own.includes(p.currency ?? saving.currency))
    .map((p) => {
      const bank = accounts.find((a) => a.id === p.accountId);
      return bank && canKeep(bank, saving, p.currency ?? saving.currency) ? bank : undefined;
    })
    .filter((a): a is Account => a != null);
  const rests = own.map((c) => restAt(saving, accounts, c)).filter((a): a is Account => a != null);
  return [...new Set([...parts, ...rests])];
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

/**
 * The money of savings accounts outside `ids` that is kept at accounts in `ids`, per savings account: what a total of
 * just those accounts adds so it matches what they really hold. A savings account in `ids` already counts on its own.
 */
export function keptFromOutside(
  ids: Set<string>,
  accounts: Account[],
  balances: Map<string, Amounts> | undefined,
): { saving: Account; amounts: Amounts }[] {
  return accounts.flatMap((s) => {
    if (ids.has(s.id!)) return [];
    const shares = [...keptShares(s, accounts, balances?.get(s.id!))].filter(([id]) => ids.has(id)).map(([, n]) => n);
    return shares.length ? [{ saving: s, amounts: addAmounts(shares) }] : [];
  });
}
