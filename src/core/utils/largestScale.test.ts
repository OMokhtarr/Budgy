import { describe, expect, it } from 'vitest';
import { largestScale } from './largestScale';

/** Whether a page this tall at full size fits a 600px screen. */
const fitsScreen = (height: number) => (scale: number) => height * scale <= 600;

describe('largestScale', () => {
  it('keeps the full size when the page already fits', () => {
    expect(largestScale(fitsScreen(600), 0.5)).toBe(1);
  });

  it('shrinks a taller page only as much as it needs', () => {
    const scale = largestScale(fitsScreen(800), 0.5);
    expect(scale).toBeLessThanOrEqual(0.75);
    expect(scale).toBeGreaterThan(0.74);
  });

  it('stops at the smallest scale when even that is too tall', () => {
    expect(largestScale(fitsScreen(2000), 0.5)).toBe(0.5);
  });
});
