import { describe, expect, it } from 'vitest';
import { isNotesShortcut, notesShortcutTarget } from './shortcutUrl';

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

describe('notesShortcutTarget', () => {
  it("always today's note, with the cursor in it", () => {
    expect(notesShortcutTarget(new Date(2026, 11, 12, 23, 30))).toEqual({ pathname: '/notes', state: { day: '2026-12-12', focus: true } });
  });
});
