import { currencyOf, parseAmount, toLatinDigits } from '@/features/sms/parser/text';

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
