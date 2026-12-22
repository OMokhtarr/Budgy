import { describe, expect, it } from 'vitest';
import { carryKeys, carryRef, fold, keyCarrier, readNote } from './read';

describe('readNote', () => {
  it('splits on lines, commas and the Arabic comma, not inside numbers', () => {
    expect(readNote('coffee 45, uber 120 visa\nlunch 200 cash').map((e) => e.raw)).toEqual(['coffee 45', 'uber 120 visa', 'lunch 200 cash']);
    expect(readNote('rent 1,500')[0].amount).toBe(1500);
    expect(readNote('قهوة ٤٥، تاكسي ١٢٠').map((e) => e.amount)).toEqual([45, 120]);
  });

  it('Arabic digits with a Latin thousands comma stay one amount', () => {
    const entries = readNote('ايجار ١,٥٠٠\nقهوة ٤٥');
    expect(entries.map((e) => e.raw)).toEqual(['ايجار ١,٥٠٠', 'قهوة ٤٥']);
    expect(entries[0].amount).toBe(1500);
    expect(readNote('ايجار ١٬٥٠٠')[0].amount).toBe(1500);
  });

  it('number formats', () => {
    expect(readNote('tip 12.5')[0].amount).toBe(12.5);
    expect(readNote('rent 1.500,50')[0].amount).toBe(1500.5);
    expect(readNote('قهوة ٣٤٫٥')[0].amount).toBe(34.5);
    expect(readNote('2 coffee 90')[0].amount).toBe(90);
  });

  it('currency written next to the amount', () => {
    expect(readNote('gift 20 usd')[0]).toMatchObject({ amount: 20, currency: 'USD', words: ['gift'] });
    expect(readNote('قهوة 45 جنيه')[0]).toMatchObject({ amount: 45, currency: 'EGP', words: ['قهوه'] });
  });

  it('rest: the entry as typed, without the amount and currency', () => {
    expect(readNote('Uber 120 visa')[0].rest).toBe('Uber visa');
    expect(readNote('قهوة ٤٥ جنيه للشغل')[0].rest).toBe('قهوة للشغل');
    expect(readNote('call mom')[0].rest).toBe('call mom');
  });

  it('phone numbers are not amounts', () => {
    expect(readNote('call ahmed 01001234567')[0].amount).toBeUndefined();
  });

  it('keys: amount out, occurrence counted', () => {
    expect(readNote('uber 120')[0].key).toBe('uber#1');
    expect(readNote('Uber  150')[0].key).toBe(readNote('uber 120')[0].key);
    expect(readNote('coffee 45\ncoffee 30').map((e) => e.key)).toEqual(['coffee#1', 'coffee#2']);
  });

  it('Arabic smoothing', () => {
    expect(fold('أوبر')).toBe(fold('اوبر'));
    expect(fold('مُرَتَّب')).toBe('مرتب');
    expect(fold('ـقهوةـ')).toBe('قهوه');
  });

  it('odd entries', () => {
    expect(readNote('\n\n , ,\n')).toEqual([]);
    const [only] = readNote('45');
    expect(readNote('45')).toHaveLength(1);
    expect(only).toMatchObject({ words: [], key: '#1', amount: 45 });
    expect(readNote('call mom')[0].amount).toBeUndefined();
    expect(readNote('coffee 45,')).toHaveLength(1);
  });
});

describe('carryKeys: each line keeps its key as the note is edited', () => {
  const moves = (before: string, after: string) => Object.fromEntries(carryKeys(before, after));

  it('a reworded line, alone or between lines left as they were', () => {
    expect(moves('uber 120', 'uber to work 120')).toEqual({ 'uber#1': 'uber to work#1' });
    expect(moves('coffee 45\nuber 120\nlunch 200', 'coffee 45\ntaxi 150 visa\nlunch 200')).toEqual({
      'coffee#1': 'coffee#1',
      'uber#1': 'taxi visa#1',
      'lunch#1': 'lunch#1',
    });
  });

  it('lines added, taken out or moved keep the others where they are', () => {
    expect(moves('coffee 45\nuber 120', 'bread 10\ncoffee 45\nuber 120')).toEqual({ 'coffee#1': 'coffee#1', 'uber#1': 'uber#1' });
    expect(moves('coffee 45\nuber 120', 'uber 120')).toEqual({ 'coffee#1': undefined, 'uber#1': 'uber#1' });
    // Two coffees, the first taken out: the second is now coffee#1.
    expect(moves('coffee 20\ncoffee 30', 'coffee 30')).toEqual({ 'coffee#1': undefined, 'coffee#2': 'coffee#1' });
  });

  it('a line reworded while another is added goes to the one it is like', () => {
    expect(moves('coffee 45\nuber 120', 'coffee 45\nbread 10\nuber to work 120')).toEqual({ 'coffee#1': 'coffee#1', 'uber#1': 'uber to work#1' });
    // Nothing alike: a new line, and the old one went.
    expect(moves('uber 120', 'bread 10\njuice 5')).toEqual({ 'uber#1': undefined });
  });
});

describe('keyCarrier and carryRef', () => {
  const DAY = '2026-12-12';

  it("a reworded line's transaction remembers the key it was saved under, until the words come back", () => {
    const ref = carryRef({ day: DAY, key: 'uber#1' }, keyCarrier('uber 120', 'uber to work 120'));
    expect(ref).toEqual({ day: DAY, key: 'uber to work#1', savedAs: 'uber#1' });
    expect(carryRef(ref, keyCarrier('uber to work 120', 'uber to the office 120'))).toEqual({ day: DAY, key: 'uber to the office#1', savedAs: 'uber#1' });
    expect(carryRef(ref, keyCarrier('uber to work 120', 'uber 150'))).toEqual({ day: DAY, key: 'uber#1' });
  });

  it('a line that only changed place is not reworded; one left alone is the same object', () => {
    const carry = keyCarrier('coffee 20\ncoffee 30', 'coffee 30');
    expect(carryRef({ day: DAY, key: 'coffee#2' }, carry)).toEqual({ day: DAY, key: 'coffee#1' });
    const same = { day: DAY, key: 'lunch#1' };
    expect(carryRef(same, keyCarrier('lunch 200', 'lunch 200\ncoffee 45'))).toBe(same);
  });

  it("a line that went lets go of a key another line now has, and keeps one nobody has", () => {
    const carry = keyCarrier('coffee 20\ncoffee 30', 'coffee 30');
    expect(carryRef({ day: DAY, key: 'coffee#1' }, carry).key).not.toBe('coffee#1');
    expect(keyCarrier('uber 120\ncoffee 45', 'coffee 45')('uber#1')).toBe('uber#1');
  });
});
