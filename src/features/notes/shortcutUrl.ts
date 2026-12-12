import { dayKey } from '@/core/utils/period';

/** The link the Android home-screen shortcut opens (see android/app/src/main/res/xml/shortcuts.xml). */
export const NOTES_SHORTCUT_URL = 'com.budgymoney.app://notes';

/** Whether the app was opened from the Notes shortcut: its link, with or without a trailing slash or query. */
export function isNotesShortcut(url: string | undefined): boolean {
  if (!url) return false;
  return /^com\.budgymoney\.app:\/\/notes\/?(?:[?#].*)?$/i.test(url);
}

/** Where the shortcut goes: today's note (whatever day the page was left on), with the cursor in it. */
export function notesShortcutTarget(now: Date): { pathname: string; state: { day: string; focus: boolean } } {
  return { pathname: '/notes', state: { day: dayKey(now), focus: true } };
}
