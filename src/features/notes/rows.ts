import type { Account, Note, Transaction } from '@/shared/models';
import type { Converter } from '@/core/contexts/SettingsContext';
import { alive } from '@/core/db/db';
import { currenciesOf } from '@/core/utils/currency';
import { dayKey, parseDayKey } from '@/core/utils/period';
import { rateToSave } from '@/core/utils/txRate';
import type { TxDraft } from '@/features/transactions/txRecord';
import { guessEntry, type Guess, type GuessContext } from './guess';
import { readNote, type Entry } from './read';

export type RowState = 'waiting' | 'done' | 'changed' | 'notMoney' | 'notRead';

export interface Row {
  entry: Entry;
  state: RowState;
  guess: Guess;
  /** The live transaction confirmed from this entry, if any. */
  tx?: Transaction;
  /** Waiting, nothing missing, and not a loan (nor a lending word): "Confirm N" saves it. */
  ready: boolean;
}

/**
 * The day's entries with their state, in the note's order. `txs`: live transactions whose noteEntry.day is the
 * note's day. A transaction whose entry is no longer in the note isn't shown.
 */
export function rowsOf(note: Pick<Note, 'day' | 'text' | 'notMoney'>, txs: Transaction[], ctx: GuessContext): Row[] {
  const byKey = new Map<string, Transaction>();
  for (const t of txs) {
    if (alive(t) && t.noteEntry?.day === note.day && !byKey.has(t.noteEntry.key)) byKey.set(t.noteEntry.key, t);
  }
  const notMoney = new Set(note.notMoney ?? []);
  return readNote(note.text).map((entry) => {
    const guess = guessEntry(entry, ctx);
    const tx = byKey.get(entry.key);
    const state = stateOf(entry, tx, notMoney.has(entry.key));
    const ready = state === 'waiting' && !guess.personId && !guess.lending && complete(entry, guess);
    return { entry, state, guess, tx, ready };
  });
}

function stateOf(entry: Entry, tx: Transaction | undefined, notMoney: boolean): RowState {
  if (tx) {
    // Saved as an instalment plan: the transaction is one month, the note the whole price.
    if (entry.amount === undefined || tx.instalment) return 'done';
    const sameCurrency = !entry.currency || entry.currency === tx.currency;
    return entry.amount === tx.amount && sameCurrency ? 'done' : 'changed';
  }
  if (notMoney) return 'notMoney';
  return entry.amount === undefined ? 'notRead' : 'waiting';
}

/** Amount, account, and a category (or a person): what a save needs, before currencies are checked. */
function complete(entry: Entry, guess: Guess): boolean {
  return entry.amount !== undefined && !!guess.accountId && (!!guess.personId || !!guess.categoryId);
}

/** Rows that need the user: waiting (loans and "Pick category" too) and changed since saved. */
export function waitingCount(rows: Row[]): number {
  return rows.filter((r) => r.state === 'waiting' || r.state === 'changed').length;
}

type NoteText = Pick<Note, 'day' | 'text' | 'notMoney'>;

/** What a day's count depends on, besides the guess context: its text, "not money" keys and saved transactions. */
function signatureOf(note: NoteText, txs: Transaction[]): string {
  const saved = txs.map((t) => [t.id, t.noteEntry?.key, t.amount, t.currency, t.instalment ? 1 : 0, t.deletedAt ?? ''].join(':'));
  return JSON.stringify([note.text, note.notMoney ?? [], saved]);
}

/**
 * How many entries wait on each note day (only days with some), worked out again only for days whose note or
 * transactions changed, or for all when the guess context did. `txsByDay`: live note transactions by their entry's day.
 */
export function waitingCounter(count: (note: NoteText, txs: Transaction[], ctx: GuessContext) => number = (n, txs, c) => waitingCount(rowsOf(n, txs, c))) {
  let lastCtx: GuessContext | undefined;
  let cache = new Map<string, { sig: string; n: number }>();
  return (notes: NoteText[], txsByDay: Map<string, Transaction[]>, ctx: GuessContext): Map<string, number> => {
    if (ctx !== lastCtx) {
      cache = new Map();
      lastCtx = ctx;
    }
    const out = new Map<string, number>();
    const next = new Map<string, { sig: string; n: number }>();
    for (const note of notes) {
      const txs = txsByDay.get(note.day) ?? [];
      const sig = signatureOf(note, txs);
      const hit = cache.get(note.day);
      const n = hit && hit.sig === sig ? hit.n : count(note, txs, ctx);
      next.set(note.day, { sig, n });
      if (n) out.set(note.day, n);
    }
    cache = next;
    return out;
  };
}

/** What ✓ saves; undefined while something is missing (amount, category, account, or the person's currency). */
export function draftOf(row: Row, day: string, conv: Pick<Converter, 'base' | 'rate'>, accounts: Account[], now: Date): TxDraft | undefined {
  const { entry, guess } = row;
  if (!complete(entry, guess)) return undefined;
  const account = accounts.find((a) => a.id === guess.accountId);
  if (!account) return undefined;
  const currency = entry.currency ?? account.currency;
  const common = {
    amount: entry.amount!,
    currency,
    date: txDateFor(day, now),
    note: guess.note,
    noteEntry: { day, key: entry.key },
  };

  if (guess.personId) {
    // As bank texts do: the person must hold the currency, else the editor decides.
    const person = accounts.find((a) => a.id === guess.personId);
    if (!person || person.id === account.id || !currenciesOf(person).includes(currency)) return undefined;
    return {
      type: 'transfer',
      ...common,
      accountId: guess.lentOut ? account.id! : person.id!,
      toAccountId: guess.lentOut ? person.id! : account.id!,
    };
  }

  return {
    type: guess.type,
    ...common,
    accountId: account.id!,
    categoryId: guess.categoryId,
    subcategoryId: guess.subcategoryId,
    rate: rateToSave({ saved: conv.rate(currency), currency, base: conv.base }),
  };
}

/** Today's note → `now`; another day's → 12:00 local that day. ISO string. */
export function txDateFor(day: string, now: Date): string {
  if (day === dayKey(now)) return now.toISOString();
  const d = parseDayKey(day);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
}
