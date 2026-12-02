# Link Bank Texts and "Doesn't repeat" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A bank text card shows the transaction it matches and links to it; a repeat can be undone with "Doesn't repeat".

**Architecture:** `duplicate.ts` gains `findTextMatch` (the card's live check, allowing a missing account);
`learning.ts`'s `skipDuplicate` becomes `linkDuplicate`, which also links hand-entered matches. `SmsItemCard` runs the
check with `useLiveQuery` and swaps Confirm for Link / Add as new. `TransactionEditor`'s repeat sheet gains
"Doesn't repeat" for a linked transaction and for a recurring one being edited.

**Tech Stack:** React + Ionic, Dexie (`useLiveQuery`), i18next (en + ar), Vitest with fake IndexedDB.

**Spec:** `docs/superpowers/specs/2026-12-02-link-texts-and-stop-repeat-design.md`

## Global Constraints

- Every new string goes in both `src/core/i18n/locales/en.json` and `ar.json`.
- No builds (`vite build`, `cap sync`, Gradle). Checks are `npm test` and `npm run typecheck`.
- Matching rules stay as today: same type, amount, currency, local day; hand-entered = live, no `smsFingerprint`, no `instalment`.

## Review Focus

- A hand-entered transaction linked by one text must not match a second identical text (it now has a fingerprint) — covered by Task 1's test.
- Two hand-entered matches on different accounts with no account picked: show none, not a guess — Task 1 test.
- The transaction deleted or linked elsewhere between showing the card and tapping Link: fall back to "duplicate" — Task 1 test.
- A person (transfer) picked on the card: no match line, Confirm as today — Task 2 (no lookup when `choice.personId`).
- Stopping from a linked transaction must keep that transaction and its `recurringId` untouched — Task 3 (only `stopRecurring` runs).

---

### Task 1: Match and link in the data layer

**Files:**
- Modify: `src/features/sms/duplicate.ts`, `src/features/sms/learning.ts`
- Modify callers of `skipDuplicate`: `SmsItemCard.tsx`, `SmsReviewPage.tsx`
- Test: `src/features/sms/duplicate.test.ts`, `src/features/sms/learning.test.ts`

**Interfaces:**
- Produces: `findTextMatch(item: SmsPending, accountId: string | undefined, database?: BudgyDB): Promise<Duplicate | undefined>` —
  undefined unless the item is understood with amount and currency. Type is `flowOf(item)`. With `accountId`: `findDuplicate`.
  Without: the hand-entered same-day matches on any account; returns the match only when there is exactly one.
- Produces: `linkDuplicate(item, match, database?)` (renamed `skipDuplicate`). Manual match: inside a rw transaction on
  transactions, smsLinks, merchantRules, smsPending, smsSeen, re-read the transaction; if it is gone, deleted or already
  has an `smsFingerprint`, `resolveSkipped(item, 'duplicate')`; else set its `smsFingerprint` to `item.fingerprint`
  and `learn` with `lessonIdsOf(item, tx)` (hash before the transaction). Instalment and undefined: unchanged.

- [ ] Tests in `duplicate.test.ts` → `describe('findTextMatch')`: finds a match on the given account; with `undefined`
  account finds the single match on any account; with two matches on different accounts returns undefined; returns
  undefined for a text with `status: 'unread'`.
- [ ] Tests in `learning.test.ts` → `describe('linkDuplicate')` (rename existing describe and calls): links a
  hand-entered match: its `smsFingerprint` is the text's, the pending item is gone, the sender link points at its
  account, and a merchant rule `CARREFOUR MAADI` → its category exists; a second identical text then gets
  `findManualDuplicate` → undefined; a match already linked meanwhile records the text as `duplicate` and keeps the
  other fingerprint. Replace the old "records a hand-entered match … as a duplicate" test with "records no match as a duplicate".
- [ ] Run `npx vitest run src/features/sms` → new tests fail.
- [ ] Implement; rename at the call sites.
- [ ] Run `npx vitest run src/features/sms` → pass. Commit.

### Task 2: The card shows the match; alerts say Link

**Files:**
- Modify: `src/features/sms/SmsItemCard.tsx`, `useDuplicatePrompt.ts`, `useBatchDuplicatePrompt.ts`, en/ar locales, `src/index.css` (only if the line needs a style; reuse `b-smscard__note` first)

**Interfaces:**
- Consumes: `findTextMatch`, `linkDuplicate`, `instalmentMatchMessage` (Task 1).

- [ ] In `SmsItemCard`: `const match = useLiveQuery(() => (understood && !choice.personId ? findTextMatch(item, choice.accountId) : undefined), [item, choice.accountId, choice.personId])`.
- [ ] Matched card: a line above the buttons. Manual: `sms.alreadyAdded` "Already added: {{name}} · {{time}}" with the
  category icon (name = category name, else note, else the account name; time = `dayTimeLabel`). Instalment:
  `instalmentMatchMessage`. Buttons: Dismiss, `sms.addAsNew` "Add as new" (muted; saves as Confirm does, without the
  alert), `sms.link` "Link" (primary; `linkDuplicate(item, match)`). Both go through `requirePro` and `run`.
  Unmatched: unchanged.
- [ ] Alerts: single — manual "Skip" → `sms.link`, "Keep both" → `sms.addAsNew`; body `sms.duplicateBody` gains
  "Link it to this text, or add it as a new one?". Batch — `sms.skipThose` → "Link those"; `sms.batchDuplicateBody_*`
  stay. Arabic for all.
- [ ] `npm run typecheck` and `npm test` → pass. Commit.

### Task 3: "Doesn't repeat"

**Files:**
- Modify: `src/features/transactions/TransactionEditor.tsx` (`pickRepeat`, `remove`), en/ar locales

- [ ] Extract `askStop(id: string, after?: () => void)` from `remove`'s rule branch (the existing `recurring.stopTitle`
  alert; handler `stopRecurring(id)` then `after?.()`); `remove` calls `askStop(editingRule.id!, onClose)`.
- [ ] `pickRepeat` with `linkedRule`: sheet header `recurring.every.<repeatOf(linkedRule)>`, buttons
  `recurring.never` → `askStop(linkedRule.id!)`, `recurring.editRepeat` "Edit repeat" → `openRule(linkedRule)`, Cancel.
- [ ] `pickRepeat` with `editingRule`: prepend `recurring.never` → `askStop(editingRule.id!, onClose)`. A new recurring
  one (`init.recurring === 'new'`) keeps no "Doesn't repeat".
- [ ] `npm run typecheck`, `npm test` → pass. Check in the browser (`npm run dev`): make a monthly transaction, open
  it, Repeat → Doesn't repeat → Stop repeating; Menu → Recurring no longer lists it and the transaction stays. Commit.
