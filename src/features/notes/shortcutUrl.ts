/** The link the Android home-screen shortcut opens (see android/app/src/main/res/xml/shortcuts.xml). */
export const NOTES_SHORTCUT_URL = 'com.budgymoney.app://notes';

/** Whether the app was opened from the Notes shortcut: its link, with or without a trailing slash or query. */
export function isNotesShortcut(url: string | undefined): boolean {
  if (!url) return false;
  return /^com\.budgymoney\.app:\/\/notes\/?(?:[?#].*)?$/i.test(url);
}
