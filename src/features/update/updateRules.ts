/** After an answer, how long before the same update is mentioned again. */
const ASK_AGAIN_MS = 86_400_000;

/** Play's code for "an update can be installed" (UpdateAvailability.UPDATE_AVAILABLE). */
const UPDATE_AVAILABLE = 2;

/** What Google Play says about the installed app and its newest version. */
export interface PlayInfo {
  updateAvailability: number;
  currentVersionCode: string;
  availableVersionCode?: string;
}

/** The last time the message was answered, and the version it was about. */
export interface Answer {
  version: number;
  at: number;
}

/** The version code Play offers, or null when there's nothing newer to install. */
export function newerVersion(info: PlayInfo): number | null {
  if (info.updateAvailability !== UPDATE_AVAILABLE) return null;
  const available = Number(info.availableVersionCode);
  return available > Number(info.currentVersionCode) ? available : null;
}

export function shouldPrompt(version: number, last: Answer | null, now: number): boolean {
  if (!last || version > last.version) return true;
  const since = now - last.at;
  // Negative: the phone's clock was moved back, so the answer's age is unknown.
  return since < 0 || since >= ASK_AGAIN_MS;
}

export function parseAnswer(raw: string | null): Answer | null {
  try {
    const saved = JSON.parse(raw ?? 'null');
    return typeof saved?.version === 'number' && typeof saved?.at === 'number' ? { version: saved.version, at: saved.at } : null;
  } catch {
    return null;
  }
}
