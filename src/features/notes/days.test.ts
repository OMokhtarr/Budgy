import { describe, expect, it } from 'vitest';
import { nextDay, prevDay } from './days';

describe('day arrows', () => {
  it('previous: the latest note day before this one', () => {
    expect(prevDay(['2026-12-01', '2026-12-05'], '2026-12-12')).toBe('2026-12-05');
    expect(prevDay(['2026-12-01', '2026-12-05'], '2026-12-01')).toBeUndefined();
  });

  it('next: the earliest note day after this one, else today, never past today', () => {
    expect(nextDay(['2026-12-05'], '2026-12-01', '2026-12-12')).toBe('2026-12-05');
    expect(nextDay([], '2026-12-05', '2026-12-12')).toBe('2026-12-12');
    expect(nextDay([], '2026-12-12', '2026-12-12')).toBeUndefined();
  });
});
