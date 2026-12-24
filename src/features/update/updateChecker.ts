import { newerVersion, shouldPrompt, type Answer, type PlayInfo } from './updateRules';

export type Choice = 'update' | 'later';

export interface UpdateDeps {
  fetchInfo(): Promise<PlayInfo>;
  load(): Answer | null;
  save(answer: Answer): void;
  now(): number;
  /** Something is in the way (the lock, slides, a sheet, a tour): the message waits. */
  blocked(): boolean;
  /** Resolves when it's worth looking at `blocked` again. */
  wait(): Promise<void>;
  /** Shows the message; closing it any other way counts as Later. */
  ask(): Promise<Choice>;
  openStore(): Promise<void>;
}

/** Asks Play for a newer version and shows the message when it's due, one check at a time. */
export function createUpdateChecker(deps: UpdateDeps) {
  let running = false;
  let stopped = false;

  return {
    async check(): Promise<void> {
      if (running || stopped) return;
      running = true;
      try {
        const version = newerVersion(await deps.fetchInfo());
        if (version === null || !shouldPrompt(version, deps.load(), deps.now())) return;
        while (!stopped && deps.blocked()) await deps.wait();
        if (stopped) return;
        const choice = await deps.ask();
        // Update counts too: coming back from the store without updating shouldn't ask again right away.
        deps.save({ version, at: deps.now() });
        if (choice === 'update') await deps.openStore();
      } catch {
        // Quiet by design (offline, not installed from Play): the next open tries again.
      } finally {
        running = false;
      }
    },
    stop() {
      stopped = true;
    },
  };
}
