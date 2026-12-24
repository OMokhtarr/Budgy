import { describe, expect, it } from 'vitest';
import { newerVersion, parseAnswer, shouldPrompt } from './updateRules';

const DAY = 86_400_000;
const NOW = 1_800_000_000_000;

describe('newerVersion', () => {
  const info = { updateAvailability: 2, currentVersionCode: '16', availableVersionCode: '17' };

  it('gives the version Play offers', () => {
    expect(newerVersion(info)).toBe(17);
  });

  it.each([
    ['no update', { ...info, updateAvailability: 1 }],
    ['an update already in progress', { ...info, updateAvailability: 3 }],
    ['the installed version', { ...info, availableVersionCode: '16' }],
    ['no version code', { ...info, availableVersionCode: undefined }],
    ['a version code that is not a number', { ...info, availableVersionCode: 'x' }],
  ])('gives nothing for %s', (_name, answer) => {
    expect(newerVersion(answer)).toBeNull();
  });
});

describe('shouldPrompt', () => {
  it('asks about an update never answered', () => {
    expect(shouldPrompt(17, null, NOW)).toBe(true);
  });

  it('stays quiet for a day after an answer, then asks again', () => {
    expect(shouldPrompt(17, { version: 17, at: NOW - DAY + 1 }, NOW)).toBe(false);
    expect(shouldPrompt(17, { version: 17, at: NOW - DAY }, NOW)).toBe(true);
  });

  it('asks within the day when an even newer version is out', () => {
    expect(shouldPrompt(18, { version: 17, at: NOW - 1 }, NOW)).toBe(true);
  });

  it('asks when the answer is dated in the future (the phone clock was moved back)', () => {
    expect(shouldPrompt(17, { version: 17, at: NOW + DAY }, NOW)).toBe(true);
  });
});

describe('parseAnswer', () => {
  it('reads a saved answer', () => {
    expect(parseAnswer('{"version":17,"at":5}')).toEqual({ version: 17, at: 5 });
  });

  it.each([null, '', 'nope', 'null', '{"version":"17"}'])('treats %j as never answered', (raw) => {
    expect(parseAnswer(raw)).toBeNull();
  });
});
