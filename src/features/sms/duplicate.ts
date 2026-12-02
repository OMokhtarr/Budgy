import { alive, db, type BudgyDB } from '@/core/db/db';
import { isCreditCard, statementFor } from '@/core/utils/creditCard';
import { addDays, dayKey, parseDayKey } from '@/core/utils/period';
import type { TxDraft } from '@/features/transactions/txRecord';
import type { SmsPending, Transaction } from '@/shared/models';

/** What a bank text is checked against: the transaction it would save. */
export type DupeQuery = Pick<TxDraft, 'type' | 'amount' | 'currency' | 'accountId' | 'date'>;

/** A transaction a text looks like it's already in: one entered by hand, or an instalment of a plan. */
export type Duplicate = { kind: 'manual' | 'instalment'; tx: Transaction };

/** Live hand-entered transactions (no smsFingerprint, not an instalment) of the same type, amount and currency on the same local day. */
function sameDayHandEntered(d: Omit<DupeQuery, 'accountId'>, database: BudgyDB) {
  const start = parseDayKey(dayKey(new Date(d.date)));
  const end = addDays(start, 1);
  return database.transactions
    .where('date')
    .between(start.toISOString(), end.toISOString(), true, false)
    .filter(
      (x) =>
        alive(x) &&
        !x.smsFingerprint &&
        !x.instalment &&
        x.type === d.type &&
        x.amount === d.amount &&
        x.currency === d.currency,
    );
}

/**
 * A live hand-entered transaction (no smsFingerprint) with the same type, amount, currency and account on the same local
 * day. Instalments of a plan are left to `findInstalmentMatch`, which links the text to them.
 */
export function findManualDuplicate(d: DupeQuery, database: BudgyDB = db): Promise<Transaction | undefined> {
  return sameDayHandEntered(d, database)
    .filter((x) => x.accountId === d.accountId)
    .first();
}

/**
 * A planned instalment a text on a credit card may be the bank's monthly charge for: a live expense of a plan, on the
 * same card, with the same amount and currency, on the same statement as the text (the bank posts it on statement day,
 * which can be weeks from the day the plan dates it). One already linked to its month's text is left out, as are the
 * ids in `taken` (claimed by other texts being confirmed together). Of several, the one dated nearest the text.
 */
export async function findInstalmentMatch(
  d: DupeQuery,
  database: BudgyDB = db,
  taken: ReadonlySet<string> = new Set(),
): Promise<Transaction | undefined> {
  if (d.type !== 'expense') return undefined;
  const card = await database.accounts.get(d.accountId);
  if (!card || !alive(card) || !isCreditCard(card)) return undefined;
  const statementOf = (iso: string) => statementFor(card.credit!, new Date(iso)).statementOn.getTime();
  const statement = statementOf(d.date);
  const at = new Date(d.date).getTime();
  const found = await database.transactions
    .where('accountId')
    .equals(d.accountId)
    .filter(
      (x) =>
        alive(x) &&
        x.type === 'expense' &&
        !!x.instalment &&
        !x.instalment.sms &&
        !taken.has(x.id!) &&
        x.amount === d.amount &&
        x.currency === d.currency &&
        statementOf(x.date) === statement,
    )
    .toArray();
  const away = (x: Transaction) => Math.abs(new Date(x.date).getTime() - at);
  return found.sort((a, b) => away(a) - away(b))[0];
}

/** What a text looks already saved as: a same-day hand-entered match first, then an instalment it matches. */
export async function findDuplicate(d: DupeQuery, database: BudgyDB = db, taken?: ReadonlySet<string>): Promise<Duplicate | undefined> {
  const manual = await findManualDuplicate(d, database);
  if (manual) return { kind: 'manual', tx: manual };
  const instalment = await findInstalmentMatch(d, database, taken);
  return instalment ? { kind: 'instalment', tx: instalment } : undefined;
}

/**
 * What a text's card shows as already added. With the card's account: as `findDuplicate`. With none picked yet (a
 * sender Budgy doesn't know): a hand-entered match on any account, but only when there's exactly one.
 */
export async function findTextMatch(item: SmsPending, accountId: string | undefined, database: BudgyDB = db): Promise<Duplicate | undefined> {
  const { amount, currency } = item;
  if (item.status !== 'understood' || !(amount && amount > 0) || !currency) return undefined;
  const d = { type: item.direction === 'in' ? ('income' as const) : ('expense' as const), amount, currency, date: item.date };
  if (accountId) return findDuplicate({ ...d, accountId }, database);
  const found = await sameDayHandEntered(d, database).limit(2).toArray();
  return found.length === 1 ? { kind: 'manual', tx: found[0] } : undefined;
}

/** The alert's question for an instalment match, naming the plan by its note or else its category, when it has one. */
export function instalmentMatchMessage(
  t: (key: string, values?: Record<string, unknown>) => string,
  tx: Transaction,
  categoryLabel: string | undefined,
): string {
  const { n, of } = tx.instalment!;
  const name = tx.note?.trim() || categoryLabel?.trim();
  return name ? t('sms.instalmentMatchBody', { name, n, of }) : t('sms.instalmentMatchBodyNoName', { n, of });
}
