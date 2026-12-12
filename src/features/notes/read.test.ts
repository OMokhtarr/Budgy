import { describe, expect, it } from 'vitest';
import { fold, readNote } from './read';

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
