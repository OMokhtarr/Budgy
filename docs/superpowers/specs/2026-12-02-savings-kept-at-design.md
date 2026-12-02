# Savings Kept at a Bank Account — Design

Approved by the owner on 2026-12-02.

## Why

The owner keeps savings accounts such as "Sadaqah" and "Car savings" to set money aside from their main budgets. They
are placeholders: the money really sits in one of the owner's bank accounts. Today, moving money from the bank to
Sadaqah lowers the bank's balance in Budgy, so it no longer matches the bank's own app. The owner wants Budgy to show
that the money is at that bank, with the bank's balance matching the bank.

## Goals

- A savings account can say which everyday account its money is kept at.
- On the Accounts page that account's balance includes the money kept there, so it matches the bank, and says how much
  of it is kept for which savings.
- The top total stays under the owner's control: each savings account's existing "Include in total balance" switch
  decides whether its money counts there (off by default: the top shows what's free to spend). The owner asked for a
  toggle; this existing per-account switch is it.

## Non-goals

- One savings account split across several banks.
- "Kept at" for everyday accounts or debts.
- Any change to bank texts, transfers, budgets or savings tiles.

## Anti-goals

- Counting the same money twice in a total (the top total, a group total that adds up its rows, My finances).
- Rewriting history: changing or clearing "Kept at" changes only how balances are shown, never a transaction.

## Approaches

1. **Shown on top of the stored balances (chosen).** Transfers into savings stay transfers; balances are stored as
   today. Only the everyday account's row on the Accounts page adds the balances of the savings kept there. Nothing
   that counts money changes, and clearing "Kept at" puts everything back.
2. **Transfers into a kept savings account don't leave the bank.** Rejected: the same past transfer would count
   differently depending on a setting, and changing "Kept at" would rewrite every balance and the savings tiles.

## Decisions

- **Data:** `Account.keptAt?: string`, the id of an everyday account, set only on savings accounts. Accounts sync as
  JSON, so no database migration.
- **Which accounts can keep it:** live, not archived, in the everyday group, not a credit card, not the account itself,
  and holding every currency the savings account holds. A savings account whose "Kept at" no longer fits (archived,
  deleted, moved to another group, became a credit card, stopped holding the currency) stands alone again; the field
  stays, so it comes back if the account fits again.
- **Edit screen:** a savings account gets a **Kept at** field: "Nowhere" plus every account that can keep it, as pills,
  with a one-line hint. Hidden for other groups; saving another group clears it.
- **Accounts page:**
  - The everyday account's row shows its balance plus the balances of the savings kept there, and a second line
    "Includes EGP 25,000 for Sadaqah, Car" (the amount in the account's currency; when a rate is missing, "Includes
    money for Sadaqah, Car").
  - A kept savings account's row adds "At CIB" to its line.
  - The Accounts group total, and each account-type subtotal, add up the rows as shown, so they match the rows. The
    Savings group total is unchanged. (Claude's call: a total that disagrees with the rows above it reads as a bug.)
- **Unchanged:** the top total and the accounts filter, My finances, the transaction screen's account balances, bank
  texts. Consequence: narrowing the top total to the bank alone shows what's free in it, not the bank's full amount.

## Left to the builder

- Where the helpers live and their names; the pills' styling follows the edit screen's existing pills.
