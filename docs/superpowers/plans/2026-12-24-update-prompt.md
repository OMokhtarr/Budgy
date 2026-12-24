# Update prompt Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tell the user when Google Play has a newer Budgy, with Update and Later.

**Architecture:** Pure rules (is an update due to be shown) in one tested file; the sequence (ask Play, wait, show, remember) in a second tested file with injected dependencies, like `createLockController`; one render-nothing component beside `BackupReminder` in `App.tsx` that asks Play and shows an Ionic alert.

**Tech Stack:** `@capawesome/capacitor-app-update` 8.x, `useIonAlert`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-update-prompt-design.md`

## Global Constraints
- Android only; every failure is silent.
- Later lasts 1 day (86 400 000 ms), or until a higher version code is available.
- English and Arabic copy.
- No vite, cap copy or Gradle builds unless the user asks. Work in `D:\Budgy` on `feature/update-prompt`.

## Review Focus
- Phone clock moved back: a "Later" dated in the future must not silence the message (Task 1).
- Corrupt or missing stored answer: treated as never answered (Task 1).
- Play reports an update already in progress, or a missing/invalid version code: no message (Task 1).
- Returning from the Play page without updating: no immediate repeat; Update also counts as today's answer (Task 2).
- A sheet, tour or lock screen is up when Play answers: wait for it, never stack (Task 2).

### Task 1: Rules
**Files:** Create `src/features/update/updateRules.ts`; Test `src/features/update/updateRules.test.ts`

**Produces:**
- `interface Answer { version: number; at: number }`
- `newerVersion(info: { updateAvailability: number; currentVersionCode: string; availableVersionCode?: string }): number | null`
- `shouldPrompt(version: number, last: Answer | null, now: number): boolean`
- `parseAnswer(raw: string | null): Answer | null`

- [ ] Write failing tests for: available/unavailable/in progress/invalid code; never answered; under and at 1 day; newer version within the day; future-dated answer; corrupt answer.
- [ ] `npx vitest run src/features/update` fails, implement, passes. Commit.

### Task 2: Prompt
**Files:** Create `src/features/update/updateChecker.ts` (`createUpdateChecker(deps: UpdateDeps): { check(): Promise<void>; stop(): void }`), `src/features/update/play.ts` (the plugin calls), `src/features/update/UpdatePrompt.tsx`; Test `src/features/update/updateChecker.test.ts`; Modify `src/App.tsx`, `src/core/lock/LockProvider.tsx` (add `open: boolean` to `AppLockValue`), both locale files (`update.title/message/later/action`), `package.json`, generated Android Gradle files, `README.md`, `docs/play-store.md`

**Consumes:** Task 1's functions; `useTours().deckOpen`; `useAppLock().open`; `isOverlayOpen(document)`.

- [ ] Install the plugin at exactly `8.1.1`; `npx cap update android` to register it.
- [ ] Write failing checker tests: Later and Update both save an answer, only Update opens the store; one check at a time, also while the message is up; a held message shows once when nothing is in the way; stopping while held shows nothing; a failed check is silent and the next one runs. Implement, passes.
- [ ] Build the component: check on mount and on `resume`, one check at a time; hold the message until unlocked, no deck, no overlay or tour step; save the answer under `budgy-update-answer` when the alert closes, whichever way; Update calls `AppUpdate.openAppStore()`.
- [ ] `npm run typecheck` and `npm test` pass. Check the alert in the browser with a simulated Play answer, in English and Arabic. Commit.
