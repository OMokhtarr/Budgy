import type { Account, Category, Transaction } from '@/shared/models';
import { alive } from '@/core/db/db';
import { groupOf } from '@/core/utils/currency';
import { defaultAccountFor } from '@/core/utils/defaultAccount';
import { fold, wordsOf, type Entry } from './read';

/** Names to match, each already in every language it can show in (built-ins: English and Arabic labels). */
export interface Named {
  id: string;
  names: string[];
}

/** word → (category id, or `${categoryId}/${subcategoryId}`) → weight; word → account id → weight. */
export interface WordIndex {
  category: Map<string, Map<string, number>>;
  account: Map<string, Map<string, number>>;
}

export interface GuessContext {
  accounts: Account[];
  categories: Category[];
  accountNames: Named[];
  /** Categories, and subcategories as `${categoryId}/${subcategoryId}`. */
  categoryNames: Named[];
  index: WordIndex;
  lastAccountId?: string;
}

export interface Guess {
  type: 'expense' | 'income' | 'transfer';
  /** Undefined when two accounts matched: the row asks. */
  accountId?: string;
  /** The matches, when more than one. */
  accountChoices?: string[];
  categoryId?: string;
  subcategoryId?: string;
  /** Set only with a lending word; type is then 'transfer'. */
  personId?: string;
  /** True = money went to the person. */
  lentOut?: boolean;
  /** A lending word was written (with or without one person found): the row waits for the user. */
  lending?: boolean;
  /** The entry as typed, minus the amount, currency and account word. */
  note: string;
}

const folded = (list: string[]) => list.map(fold);
export const LEND_OUT: string[] = folded(['lent', 'lend', 'سلفت', 'سلف']);
export const LEND_IN: string[] = folded(['borrowed', 'paid back', 'returned', 'استلفت', 'رجع', 'رجعلي']);
export const INCOME_WORDS: string[] = folded(['salary', 'received', 'got', 'راتب', 'مرتب', 'قبضت', 'استلمت']);
const STOP_WORDS = new Set(folded(['with', 'to', 'for', 'from', 'the', 'a', 'at', 'on', 'في', 'من', 'الى', 'على', 'مع']));

/** A name word matching an entry word adds this much to its category. */
const NAME_WEIGHT = 3;
/** History halves in weight every 90 days. */
const HALF_LIFE_DAYS = 90;
const DAY_MS = 86_400_000;

const useful = (w: string) => w.length >= 2 && !STOP_WORDS.has(w);

function add(map: Map<string, Map<string, number>>, word: string, id: string, weight: number) {
  let inner = map.get(word);
  if (!inner) map.set(word, (inner = new Map()));
  inner.set(id, (inner.get(id) ?? 0) + weight);
}

/** Which words go with which category and account, from saved transactions that carry a note. Recent ones weigh more. */
export function buildIndex(txs: Transaction[], now: Date): WordIndex {
  const index: WordIndex = { category: new Map(), account: new Map() };
  for (const t of txs) {
    if (!alive(t) || !t.note) continue;
    const ageDays = Math.max(0, (now.getTime() - Date.parse(t.date)) / DAY_MS);
    const weight = 0.5 ** (ageDays / HALF_LIFE_DAYS);
    for (const w of new Set(wordsOf(t.note).filter(useful))) {
      if (t.type !== 'transfer' && t.categoryId) {
        add(index.category, w, t.categoryId, weight);
        if (t.subcategoryId) add(index.category, w, `${t.categoryId}/${t.subcategoryId}`, weight);
      }
      add(index.account, w, t.accountId, weight);
    }
  }
  return index;
}

/** The least a winner needs: one use in the last 90 days (a weight of 1 would need a use this very moment). */
const MIN_SCORE = 0.5;

/** The winner when it clearly wins: at least `MIN_SCORE`, and at least twice the runner-up. */
function clearWinner(scores: Map<string, number>): string | undefined {
  let top: [string, number] | undefined;
  let second = 0;
  for (const [id, s] of scores) {
    if (!top || s > top[1]) {
      if (top) second = Math.max(second, top[1]);
      top = [id, s];
    } else second = Math.max(second, s);
  }
  return top && top[1] >= MIN_SCORE && top[1] >= 2 * second ? top[0] : undefined;
}

/** Each name's words of 3+ letters, folded once per name (names are read for every entry of every note). */
const nameWordsCache = new WeakMap<Named, Set<string>>();
function nameWordsOf(n: Named): Set<string> {
  let words = nameWordsCache.get(n);
  if (!words) nameWordsCache.set(n, (words = new Set(n.names.flatMap(wordsOf).filter((w) => w.length >= 3))));
  return words;
}

/** Ids whose names hold one of `words` (name words of 3+ letters), with the words that matched. */
function nameMatches(words: string[], list: Named[], allowed: (id: string) => boolean): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const n of list) {
    if (!allowed(n.id)) continue;
    const nameWords = nameWordsOf(n);
    for (const w of words) {
      if (!nameWords.has(w)) continue;
      if (!found.has(n.id)) found.set(n.id, new Set());
      found.get(n.id)!.add(w);
    }
  }
  return found;
}

/** Whether `words` hold one of the phrases (one or more words each). */
function hasPhrase(words: string[], phrases: string[]): boolean {
  const text = ` ${words.join(' ')} `;
  return phrases.some((p) => text.includes(` ${p} `));
}

/** The entry's typed text without the tokens whose words are all in `drop`. */
function noteWithout(rest: string, drop: Set<string>): string {
  if (!drop.size) return rest;
  return rest
    .split(/\s+/)
    .filter((tok) => {
      const ws = wordsOf(tok);
      return !ws.length || !ws.every((w) => drop.has(w));
    })
    .join(' ');
}

/** Account, category, person and direction for one entry, from the user's names and history. Never guesses archived or deleted ones. */
export function guessEntry(e: Entry, ctx: GuessContext): Guess {
  const words = e.words.filter(useful);
  const open = (x: { archived?: boolean; deletedAt?: string }) => alive(x) && !x.archived;
  const accounts = ctx.accounts.filter(open);
  const accountById = new Map(accounts.map((a) => [a.id!, a]));
  const everyday = accounts.filter((a) => groupOf(a) !== 'debt');
  const isEveryday = (id: string) => {
    const a = accountById.get(id);
    return !!a && groupOf(a) !== 'debt';
  };

  // Account word ("visa", "cash"): taken out of the note.
  const accountHits = nameMatches(words, ctx.accountNames, isEveryday);
  const dropWords = new Set([...accountHits.values()].flatMap((s) => [...s]));

  // A person is a loan only with a lending word.
  const lentOut = hasPhrase(words, LEND_OUT);
  const lentIn = hasPhrase(words, LEND_IN);
  let personId: string | undefined;
  if (lentOut || lentIn) {
    const isPerson = (id: string) => accountById.has(id) && groupOf(accountById.get(id)!) === 'debt';
    const people = [...nameMatches(words, ctx.accountNames, isPerson).keys()];
    if (people.length === 1) personId = people[0];
  }

  const note = noteWithout(e.rest, dropWords);
  let type: Guess['type'] = 'expense';
  let categoryId: string | undefined;
  let subcategoryId: string | undefined;

  if (personId) {
    type = 'transfer';
  } else {
    const cats = ctx.categories.filter(open);
    const catById = new Map(cats.map((c) => [c.id!, c]));
    const openSub = (key: string) => {
      const [cid, sid] = key.split('/');
      const c = catById.get(cid);
      return !!c && (!sid || !!c.subcategories?.some((s) => s.id === sid && !s.archived));
    };
    const scores = new Map<string, number>();
    const bump = (key: string, w: number) => scores.set(key, (scores.get(key) ?? 0) + w);
    for (const w of words) {
      if (dropWords.has(w)) continue;
      for (const [key, weight] of ctx.index.category.get(w) ?? []) if (openSub(key)) bump(key, weight);
    }
    for (const [key, hit] of nameMatches(words.filter((w) => !dropWords.has(w)), ctx.categoryNames, openSub)) {
      bump(key, NAME_WEIGHT * hit.size);
      if (key.includes('/')) bump(key.split('/')[0], NAME_WEIGHT * hit.size);
    }
    categoryId = clearWinner(new Map([...scores].filter(([k]) => !k.includes('/'))));
    if (categoryId) {
      const sub = clearWinner(new Map([...scores].filter(([k]) => k.startsWith(`${categoryId}/`))));
      subcategoryId = sub?.split('/')[1];
    }
    const kind = categoryId ? catById.get(categoryId)!.kind : undefined;
    const incomeWord = hasPhrase(words, INCOME_WORDS);
    type = kind === 'income' || ((!kind || kind === 'both') && incomeWord) ? 'income' : 'expense';
  }

  // Two accounts named: keep the ones not reserved for the other flow ("cash" → Cash Out when spending).
  let hits = [...accountHits.keys()];
  if (hits.length > 1 && type !== 'transfer') {
    const fit = hits.filter((id) => !accountById.get(id)!.defaultFor || accountById.get(id)!.defaultFor === type);
    if (fit.length) hits = fit;
  }
  let accountId: string | undefined;
  let accountChoices: string[] | undefined;
  if (hits.length === 1) accountId = hits[0];
  else if (hits.length > 1) accountChoices = hits;
  else {
    const scores = new Map<string, number>();
    for (const w of words) {
      for (const [id, weight] of ctx.index.account.get(w) ?? []) if (isEveryday(id)) scores.set(id, (scores.get(id) ?? 0) + weight);
    }
    accountId = clearWinner(scores) ?? defaultAccountFor(everyday, type, ctx.lastAccountId);
  }

  return {
    type,
    accountId,
    accountChoices,
    categoryId,
    subcategoryId,
    personId,
    // "paid back" wins when both kinds of word are there.
    lentOut: personId ? !lentIn : undefined,
    ...(lentOut || lentIn ? { lending: true } : {}),
    note,
  };
}
