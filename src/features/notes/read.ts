import { currencyOf, parseAmount, toLatinDigits } from '@/features/sms/parser/text';
import type { NoteEntryRef } from '@/shared/models';

/** Case-folded, Arabic-smoothed (أإآ→ا, ة→ه, ى→ي, vowel marks and tatweel removed), Latin digits, single spaces. */
export function fold(s: string): string {
  return toLatinDigits(s)
    .toLowerCase()
    .replace(/[ً-ْٰـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

/** fold(s) split into words (runs of letters and digits), no empties. */
export function wordsOf(s: string): string[] {
  return fold(s).match(/[\p{L}\p{N}]+/gu) ?? [];
}

export interface Entry {
  /** The entry's text as typed, trimmed. */
  raw: string;
  /** Folded words, with the amount and the currency word written next to it taken out. */
  words: string[];
  /** Undefined when no amount was found ("not read"). */
  amount?: number;
  /** Only when a currency is written next to the amount. */
  currency?: string;
  /** The entry as typed, without the amount and its currency word. */
  rest: string;
  /** `${words.join(' ')}#${n}`: n counts entries with the same words that day, from 1. */
  key: string;
}

/** New lines, the Arabic comma, and a comma unless it has a digit on both sides ("1,500"). */
const SPLIT = /\n|،|,(?!\d)|(?<!\d),/g;
const NUMBER = /\d+(?:[.,]\d+)*/g;
/** 8 or more digits in a row with no marks: a phone number or a code, never money. */
const NOT_AMOUNT = /^\d{8,}$/;

/** The day's note as entries, in the note's order. Budgy only reads the text; it never changes it. */
export function readNote(text: string): Entry[] {
  const seen = new Map<string, number>();
  const entries: Entry[] = [];
  // Split where the Latin-digit text splits ("١,٥٠٠" is one number), cutting the text as typed at the same places:
  // toLatinDigits keeps the length.
  const latin = toLatinDigits(text);
  const parts: string[] = [];
  let from = 0;
  for (const m of latin.matchAll(SPLIT)) {
    parts.push(text.slice(from, m.index));
    from = m.index! + m[0].length;
  }
  parts.push(text.slice(from));
  for (const part of parts) {
    const raw = part.trim();
    if (!raw) continue;
    const { words, amount, currency, rest } = readEntry(raw);
    const base = words.join(' ');
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    entries.push({ raw, words, amount, currency, rest, key: `${base}#${n}` });
  }
  return entries;
}

/** The last number is the amount; a currency word right before or after it is the currency. */
function readEntry(raw: string): Pick<Entry, 'words' | 'amount' | 'currency' | 'rest'> {
  const text = toLatinDigits(raw);
  const numbers = [...text.matchAll(NUMBER)].filter((m) => !NOT_AMOUNT.test(m[0]));
  const last = numbers[numbers.length - 1];
  const amount = last ? parseAmount(last[0]) : NaN;
  if (!last || !(amount > 0)) return { words: wordsOf(raw), rest: raw };
  // toLatinDigits keeps the length, so positions in `text` are positions in `raw`.
  let before = text.slice(0, last.index);
  let afterStart = last.index! + last[0].length;
  let after = text.slice(afterStart);
  let currency: string | undefined;
  const prev = /(\S+)\s*$/.exec(before);
  const next = /^\s*(\S+)/.exec(after);
  if (next && currencyOf(next[1])) {
    currency = currencyOf(next[1]);
    after = after.slice(next[0].length);
    afterStart += next[0].length;
  } else if (prev && currencyOf(prev[1])) {
    currency = currencyOf(prev[1]);
    before = before.slice(0, prev.index);
  }
  const rest = `${raw.slice(0, before.length)} ${raw.slice(afterStart)}`.replace(/\s+/g, ' ').trim();
  return { words: wordsOf(`${before} ${after}`), amount, currency, rest };
}

/**
 * Where each entry of a note goes when its text changes from `before` to `after`: old key → new key, or undefined when
 * the line went. Lines left as they were are found first (the longest run in order); the lines between two of them
 * are the ones edited. As many before as after: each is the line in its place. Otherwise a line goes to the one most
 * like it (words in common, the same amount), or nowhere when none is.
 */
export function carryKeys(before: string, after: string): Map<string, string | undefined> {
  const old = readNote(before);
  const now = readNote(after);
  const moves = new Map<string, string | undefined>(old.map((e) => [e.key, undefined]));
  const run = keptRuns(old, now);
  const edited = (a: Entry[], b: Entry[]) => {
    for (const [x, y] of pairEdited(a, b)) moves.set(x.key, y.key);
  };
  let [i, j, fromI, fromJ] = [0, 0, 0, 0];
  while (i < old.length && j < now.length) {
    if (old[i].raw === now[j].raw) {
      edited(old.slice(fromI, i), now.slice(fromJ, j));
      moves.set(old[i].key, now[j].key);
      [fromI, fromJ] = [++i, ++j];
    } else if (run[i + 1][j] >= run[i][j + 1]) i++;
    else j++;
  }
  edited(old.slice(fromI), now.slice(fromJ));
  return moves;
}

/** run[i][j]: how many lines are left as they were in old[i..] and now[j..] (the longest common run). */
function keptRuns(old: Entry[], now: Entry[]): number[][] {
  const run = Array.from({ length: old.length + 1 }, () => new Array<number>(now.length + 1).fill(0));
  for (let i = old.length - 1; i >= 0; i--) {
    for (let j = now.length - 1; j >= 0; j--) {
      run[i][j] = old[i].raw === now[j].raw ? run[i + 1][j + 1] + 1 : Math.max(run[i + 1][j], run[i][j + 1]);
    }
  }
  return run;
}

/** Lines edited between two left as they were: in their places when as many, else each to the one most like it. */
function pairEdited(old: Entry[], now: Entry[]): [Entry, Entry][] {
  if (old.length === now.length) return old.map((x, k) => [x, now[k]]);
  const likeness = (x: Entry, y: Entry) => {
    const words = new Set(x.words);
    return y.words.filter((w) => words.has(w)).length + (x.amount !== undefined && x.amount === y.amount ? 1 : 0);
  };
  const pairs = old.flatMap((x, a) => now.map((y, b) => ({ a, b, score: likeness(x, y) }))).filter((p) => p.score > 0);
  pairs.sort((p, q) => q.score - p.score || Math.abs(p.a - p.b) - Math.abs(q.a - q.b));
  const [usedOld, usedNow] = [new Set<number>(), new Set<number>()];
  const out: [Entry, Entry][] = [];
  for (const { a, b } of pairs) {
    if (usedOld.has(a) || usedNow.has(b)) continue;
    usedOld.add(a);
    usedNow.add(b);
    out.push([old[a], now[b]]);
  }
  return out;
}

/**
 * The new key for any entry key of the day, as the note changes from `before` to `after`. A key whose line went (or
 * had gone before) stays, unless another line now has it: then it is let go, so it isn't taken for that line.
 */
export function keyCarrier(before: string, after: string): (key: string) => string {
  const moves = carryKeys(before, after);
  const taken = new Set([...moves.values()].filter((k): k is string => k !== undefined));
  return (key) => moves.get(key) ?? (taken.has(key) ? `${key}${LET_GO}` : key);
}

/** Added to a key let go of: no line's key can end with it (a key has one '#', then the occurrence). */
const LET_GO = '#gone';

/** A key `keyCarrier` let go of: its line went, and another line has the key now. */
export const isLetGo = (key: string) => key.endsWith(LET_GO);

/** The words part of a key: 'uber to work#1' → 'uber to work'. */
const wordsOfKey = (key: string) => key.slice(0, key.lastIndexOf('#'));

/** The line's words are no longer the ones its transaction was saved with. */
export const rewordedSince = (ref: NoteEntryRef, entry: Pick<Entry, 'words'>) => !!ref.savedAs && wordsOfKey(ref.savedAs) !== entry.words.join(' ');

/**
 * A transaction's entry, carried to its line's new key. `savedAs`: the key it was saved under, kept while the line's
 * words differ from it, so the table can offer to update the transaction. Unchanged: the same object.
 */
export function carryRef(ref: NoteEntryRef, carry: (key: string) => string): NoteEntryRef {
  const key = carry(ref.key);
  if (key === ref.key) return ref;
  const savedAs = ref.savedAs ?? ref.key;
  return wordsOfKey(savedAs) === wordsOfKey(key) ? { day: ref.day, key } : { day: ref.day, key, savedAs };
}
