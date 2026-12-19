import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { alive, db, noteIdOf } from '@/core/db/db';
import { lastAccount } from '@/features/transactions/TransactionEditor';
import type { Account, Category, Note, Transaction } from '@/shared/models';
import { buildIndex, CASH_WORDS, type GuessContext, type Named } from './guess';
import { waitingCounter } from './rows';

/** The day's note: null when there is none yet, undefined while loading. */
export function useNote(day: string): Note | null | undefined {
  return useLiveQuery(async () => {
    const note = await db.notes.get(await noteIdOf(day));
    return note && alive(note) ? note : null;
  }, [day]);
}

/** Every live note with text, oldest day first. */
function useNotes(): Note[] | undefined {
  return useLiveQuery(async () => (await db.notes.orderBy('day').filter(alive).toArray()).filter((n) => n.text.trim()));
}

/** Days that have a note with text, oldest first. */
export function useNoteDays(): string[] | undefined {
  const notes = useNotes();
  return useMemo(() => notes?.map((n) => n.day), [notes]);
}

/** Live transactions confirmed from the day's note. */
export function useNoteTxs(day: string): Transaction[] | undefined {
  return useLiveQuery(() => db.transactions.where('noteEntry.day').equals(day).filter(alive).toArray(), [day]);
}

/**
 * Names to match in both languages: the stored name, or for built-ins their English and Arabic labels; the built-in
 * cash accounts also match the words for cash. Subcategories are listed as `${categoryId}/${subcategoryId}`.
 */
export function namesOf(accounts: Account[], categories: Category[], labelsOf: (key: string) => string[]): Pick<GuessContext, 'accountNames' | 'categoryNames'> {
  const accountNames: Named[] = accounts.map((a) => ({
    id: a.id!,
    names: [
      ...(a.name ? [a.name] : labelsOf(a.key ? `accounts.starter.${a.key}` : `accountType.${a.type}`)),
      // The built-in cash accounts, renamed or not.
      ...(a.key === 'cashIn' || a.key === 'cashOut' ? CASH_WORDS : []),
    ],
  }));
  const categoryNames: Named[] = categories.flatMap((c) => [
    { id: c.id!, names: c.name ? [c.name] : c.key ? labelsOf(`cat.${c.key}`) : [] },
    ...(c.subcategories ?? []).map((s) => ({ id: `${c.id}/${s.id}`, names: [s.name] })),
  ]);
  return { accountNames, categoryNames };
}

/** What guesses are made from: accounts, categories, their names, and the word index from saved transactions. */
export function useGuessContext(): GuessContext | undefined {
  const { i18n } = useTranslation();
  const data = useLiveQuery(async () => {
    const [accounts, categories, noted] = await Promise.all([
      db.accounts.filter(alive).toArray(),
      db.categories.filter(alive).toArray(),
      db.transactions.filter((t) => alive(t) && !!t.note).toArray(),
    ]);
    return { accounts, categories, index: buildIndex(noted, new Date()) };
  });
  return useMemo(() => {
    if (!data) return undefined;
    const labelsOf = (key: string) => ['en', 'ar'].map((lng) => i18n.t(key, { lng }));
    return { ...data, ...namesOf(data.accounts, data.categories, labelsOf), lastAccountId: lastAccount() };
  }, [data, i18n]);
}

/** Every note day with entries that need the user → how many (only days with some). Only changed days are read again. */
export function useWaitingByDay(ctx: GuessContext | undefined): Map<string, number> | undefined {
  const notes = useNotes();
  const counter = useMemo(() => waitingCounter(), []);
  const txs = useLiveQuery(() => db.transactions.where('noteEntry.day').above('').filter(alive).toArray());
  return useMemo(() => {
    if (!notes || !ctx || !txs) return undefined;
    const byDay = new Map<string, Transaction[]>();
    for (const t of txs) byDay.set(t.noteEntry!.day, [...(byDay.get(t.noteEntry!.day) ?? []), t]);
    return counter(notes, byDay, ctx);
  }, [notes, ctx, txs, counter]);
}
