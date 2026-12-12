/** Day keys ('YYYY-MM-DD') compare as strings. */

/** The latest note day before `current`: the day bar's ‹. */
export function prevDay(days: string[], current: string): string | undefined {
  let found: string | undefined;
  for (const d of days) if (d < current && (!found || d > found)) found = d;
  return found;
}

/** The earliest note day after `current`, else today when `current` is before it: the day bar's ›. No future days. */
export function nextDay(days: string[], current: string, today: string): string | undefined {
  let found: string | undefined;
  for (const d of days) if (d > current && d <= today && (!found || d < found)) found = d;
  return found ?? (current < today ? today : undefined);
}

/** The day to show on coming back to the app: the new today if it was showing today when it left, else the same day. */
export function dayOnResume(shown: string, todayThen: string, todayNow: string): string {
  return shown === todayThen ? todayNow : shown;
}
