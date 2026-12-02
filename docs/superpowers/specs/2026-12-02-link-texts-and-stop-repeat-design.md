# Linking Bank Texts to Added Transactions, and "Doesn't repeat" — Design

Two small changes the owner asked for together and approved on 2026-12-02.

## 1. A bank text that matches a transaction already added

### Why

When the user adds a purchase by hand and the bank's text arrives later, Budgy only notices on Confirm: an alert
says "Looks like you already added this", and Skip hides the text. The text isn't tied to the transaction, nothing is
learned, and the user has to remember what they added. The owner wants the card itself to say the text is already in
Budgy, link the two, and pick the category for them.

### Decisions

- **The card shows the match before Confirm.** While a text card is on screen, Budgy looks for a match (same rules as
  today: a live, hand-entered transaction with no bank text yet, same type, amount, currency and account, same local
  day; or a planned instalment on the same card and statement). The card shows one line with the transaction's
  category icon and name and its time, e.g. "Already added · Groceries · 2:14 pm" (an instalment shows the existing
  instalment wording).
- **With no account picked yet** (a sender Budgy doesn't know), the hand-entered check runs across every account. One
  match is shown; Link then also teaches the sender's account. (Claude's call: it's what lets "pick it automatically"
  work on a bank's first text.)
- **Buttons on a matched card:** Dismiss, **Add as new** (saves the text as its own transaction, no alert), and
  **Link** (primary, replaces Confirm). An unmatched card is unchanged.
- **Link** gives the hand-entered transaction the text's fingerprint (so another phone's scan sees the text as
  imported), learns the sender → account link, and learns the merchant → category rule from the transaction's
  category (not for transfers or money back, same as Confirm). Later texts from that merchant then arrive with the
  category already picked. A planned instalment links as it does today.
- **Every other "Skip" becomes a link too.** The editor's and the batch's duplicate alerts keep running (a match can
  appear after the card was drawn); their "Skip" button reads **Link** and does the same thing.
- A transaction that is already linked to another text isn't matched again (as today).

### Non-goals

- A wider window than the same day, or matching on category or note.
- Showing a "from a bank text" mark on transactions in the lists.

## 2. "Doesn't repeat" to undo a repeat

### Why

On a transaction added from a recurring one, the Repeat chip opens the recurring transaction, which has no
"Doesn't repeat"; the only way to stop it is the bin icon there. The owner wants an obvious undo.

### Decisions

- **On a transaction added from a recurring one**, the Repeat chip opens a sheet headed with how often it repeats
  (e.g. "Every month"), with "Doesn't repeat" and "Edit repeat" (opens the recurring transaction as today). Claude's
  call: changing the interval of every future one stays on the recurring transaction's own screen.
- **On the recurring transaction's own screen** (Menu → Recurring, or Edit repeat), the sheet gains "Doesn't repeat".
- **"Doesn't repeat"** asks the existing "Stop repeating?" question ("Transactions already added stay."); Stop
  repeating stops it. The open transaction stays as it is, and on the recurring screen the editor closes.

### Non-goals

- Deleting the transactions already added.
