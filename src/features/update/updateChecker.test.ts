import { describe, expect, it, vi } from 'vitest';
import { createUpdateChecker, type Choice, type UpdateDeps } from './updateChecker';
import type { Answer } from './updateRules';

const NOW = 1_800_000_000_000;
const UPDATE = { updateAvailability: 2, currentVersionCode: '16', availableVersionCode: '17' };

function setup(overrides: Partial<UpdateDeps> = {}) {
  const state = { saved: null as Answer | null, blocked: false };
  const waits: (() => void)[] = [];
  const deps = {
    fetchInfo: vi.fn(async () => UPDATE),
    load: () => state.saved,
    save: (a: Answer) => {
      state.saved = a;
    },
    now: () => NOW,
    blocked: () => state.blocked,
    wait: () => new Promise<void>((resolve) => waits.push(resolve)),
    ask: vi.fn(async (): Promise<Choice> => 'later'),
    openStore: vi.fn(async () => {}),
    ...overrides,
  };
  return { state, waits, deps, checker: createUpdateChecker(deps) };
}

describe('createUpdateChecker', () => {
  it('remembers Later and stays in the app', async () => {
    const { state, deps, checker } = setup();
    await checker.check();
    expect(state.saved).toEqual({ version: 17, at: NOW });
    expect(deps.openStore).not.toHaveBeenCalled();
  });

  it('opens the store on Update, and does not ask again on coming back without updating', async () => {
    const ask = vi.fn(async (): Promise<Choice> => 'update');
    const { deps, checker } = setup({ ask });
    await checker.check();
    await checker.check();
    expect(deps.openStore).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('ignores a return to the app while the message is up', async () => {
    let answer = (_c: Choice) => {};
    const ask = vi.fn(() => new Promise<Choice>((resolve) => (answer = resolve)));
    const { checker } = setup({ ask });
    const first = checker.check();
    await vi.waitFor(() => expect(ask).toHaveBeenCalled());
    await checker.check();
    answer('later');
    await first;
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('holds the message until nothing is in the way', async () => {
    const { state, waits, deps, checker } = setup();
    state.blocked = true;
    const done = checker.check();
    await vi.waitFor(() => expect(waits).toHaveLength(1));
    expect(deps.ask).not.toHaveBeenCalled();
    state.blocked = false;
    waits[0]();
    await done;
    expect(deps.ask).toHaveBeenCalledTimes(1);
  });

  it('shows nothing once stopped, even with a message on hold', async () => {
    const { state, waits, deps, checker } = setup();
    state.blocked = true;
    const done = checker.check();
    await vi.waitFor(() => expect(waits).toHaveLength(1));
    checker.stop();
    state.blocked = false;
    waits[0]();
    await done;
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('stays silent when Play cannot be asked, and tries again next time', async () => {
    const fetchInfo = vi.fn(async () => UPDATE).mockRejectedValueOnce(new Error('offline'));
    const { deps, checker } = setup({ fetchInfo });
    await checker.check();
    expect(deps.ask).not.toHaveBeenCalled();
    await checker.check();
    expect(deps.ask).toHaveBeenCalledTimes(1);
  });
});
