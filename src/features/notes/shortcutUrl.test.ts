import { describe, expect, it } from 'vitest';
import { isNotesShortcut } from './shortcutUrl';

describe('isNotesShortcut', () => {
  it("knows the home-screen shortcut's link", () => {
    expect(isNotesShortcut('com.budgymoney.app://notes')).toBe(true);
    expect(isNotesShortcut('com.budgymoney.app://notes/')).toBe(true);
    expect(isNotesShortcut('com.budgymoney.app://notes?from=shortcut')).toBe(true);
    expect(isNotesShortcut('com.budgymoney.app://other')).toBe(false);
    expect(isNotesShortcut('https://budgy.example/notes')).toBe(false);
    expect(isNotesShortcut(undefined)).toBe(false);
  });
});
