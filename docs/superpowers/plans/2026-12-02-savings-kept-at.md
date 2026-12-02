# Savings Kept at a Bank Account Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A savings account can be kept at an everyday account, whose row on the Accounts page then shows the bank's full amount.

**Architecture:** Pure helpers in `src/core/utils/keptAt.ts` decide where a savings account is validly kept and what an
account shows; `AccountEditModal` edits `keptAt`; `AccountsPage` uses the helpers for rows and the Accounts group totals.

**Tech Stack:** React + Ionic, Dexie, i18next (en + ar), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-savings-kept-at-design.md`

## Global Constraints

- New strings in both `en.json` and `ar.json`. No builds; checks are `npm test` and `npm run typecheck`.
- Stored balances, transactions, the top total and My finances are not changed.

## Review Focus

- A savings account kept at an archived/deleted/credit-card/other-group account: shown standalone — Task 1 test.
- A bank holding EGP only and a savings account holding EGP + USD: can't keep it — Task 1 test.
- Accounts group total equals the sum of the rows as shown — Task 2 uses the same `shownAmounts` for both.
- A savings account switched to another group on save loses `keptAt` — Task 2 (patch sets it only for savings).
- Kept savings in a currency with no rate: the line drops the amount, not the names — Task 2.

---

### Task 1: Helpers

**Files:** Create `src/core/utils/keptAt.ts`, `src/core/utils/keptAt.test.ts`; Modify `src/shared/models/index.ts` (`keptAt?: string` on `Account`).

**Interfaces (produces):**
- `canKeep(bank: Account, saving: Pick<Account, 'id' | 'currency' | 'currency2'>): boolean`
- `keptAtOf(saving: Account, accounts: Account[]): Account | undefined` — the account it's validly kept at; undefined unless `saving` is a live, unarchived savings account with `keptAt` naming an account that `canKeep` it.
- `keptIn(bank: Account, accounts: Account[]): Account[]` — the savings validly kept at `bank`.
- `shownAmounts(a: Account, accounts: Account[], balances: Map<string, Amounts> | undefined): Amounts` — own balance plus every kept savings account's balance.

- [ ] Tests: `canKeep` false for credit card, archived, deleted, savings/debt group, itself, missing currency; true for a bank holding all. `keptAtOf` undefined for a non-savings account and when the bank no longer fits. `shownAmounts` adds kept balances per currency and leaves a bank with nothing kept unchanged.
- [ ] Run `npx vitest run src/core/utils/keptAt.test.ts` → fail; implement; → pass. Commit.

### Task 2: Edit screen and Accounts page

**Files:** Modify `src/features/accounts/AccountEditModal.tsx`, `src/features/accounts/AccountsPage.tsx`, en/ar locales.

- [ ] Edit screen: state `keptAt` (loaded from the account); for `group === 'savings'` a "Kept at" field after the group field: pills "Nowhere" + `useAccounts()` filtered by `canKeep(bank, { id, currency, currency2 })`, hint below. Patch: `keptAt: group === 'savings' && keptAt && candidates include it ? keptAt : undefined`.
- [ ] Accounts page: `accountLines` and `amountsOf` use `shownAmounts`; the row's sub-line gets "At {{name}}" for a kept savings account and a second line "Includes {{amount}} for {{names}}" / "Includes money for {{names}}" for a bank keeping some.
- [ ] Strings: `accounts.keptAt`, `keptAtNowhere`, `keptAtHint`, `keptAtRow`, `includesKept`, `includesKeptNoAmount`.
- [ ] `npm run typecheck`, `npm test` → pass. Browser: make CIB (EGP 50,000 opening), Sadaqah savings, transfer 5,000 to it, set Kept at CIB; Accounts shows CIB 50,000 with the includes line, Sadaqah "At CIB", top total 45,000. Commit.
