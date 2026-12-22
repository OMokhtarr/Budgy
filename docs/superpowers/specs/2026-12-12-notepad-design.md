# Notes: jot spending, then confirm it — design

Date: 2026-12-12 · Status: implemented (branch `feature/notepad`).

## Why

When the user is out, opening the editor for every coffee is too slow, so spending goes unrecorded. They want to
jot it down the way they would in a phone's notes app — `coffee 45, uber 120 visa, lunch 200 cash` — and later turn
those words into real transactions with as few taps as possible. Budgy should read the note **on the phone**,
guess the account and category for each entry from what the user has done before, and let them confirm each entry
or fix it in the editor they already know. Confirmed entries are crossed off; the note itself is never changed by
Budgy.

## Goals

- A **Notes** tab: one note per day, free text, typed in English, Arabic or both.
- A **Table** view of the same day: one row per entry, with amount, account and category guessed, and a ✓ to save
  it as a transaction. Saved rows stay in the table, faded and struck through.
- Guesses that get better with use, learned from the user's own transaction history (no AI, nothing leaves the
  phone except through the user's own sync).
- Fast to reach: the 4th tab, and an Android home-screen shortcut straight into today's note.
- Notes sync to the user's account (Budgy Pro sync), like transactions.

## Non-goals

- AI or any online service reading the note. All reading and guessing runs on the phone.
- Recognising dates inside the text. The day is the note's day; nothing in the text moves an entry to another day.
- Transfers between the user's own accounts written in the note. A row can still be turned into one in the editor.
- Typo-tolerant ("ubr" → "uber") matching. Possible later; not in this version.
- A home-screen widget, and anything on iOS beyond the tab itself (the shortcut is Android only).

## Anti-goals (would make this a failure even if it works)

- **Silently wrong numbers or categories.** A wrong guess saved by "Confirm all" is worse than a row that waits for
  a pick. When the guess isn't clear, the row says "Pick category" and is left out of "Confirm all".
- **Budgy changing the user's text.** Budgy never removes, rewrites or reorders anything in a note. Only the user
  edits it.
- **Losing what the user wrote.** An entry Budgy can't read still shows in the table; nothing typed silently
  disappears.
- **Double counting.** Confirming an entry that's already in Budgy (typed by hand or imported from a bank text) must
  not quietly add it twice.

## Constraints

- Ionic React 8 + Capacitor 8 + Dexie 4, local-first. English and Arabic (RTL), light and dark.
- Synced records follow the existing conventions: UUID `id`, `updatedAt`, soft delete, `dirty`; a new table goes in
  `SYNCED_TABLES`, `LATER_TABLES` (so sync keeps working before the cloud migration is deployed), a new Dexie
  version (v4), a Supabase migration shaped like `20261120120000_recurring_table.sql`, and the JSON backup (next
  backup version, older backups load without notes).
- Look: Budgy's own pieces — `AppHeader`, the period bar's look for the day bar, the Transactions list row for table
  rows, Budgy's line icons with the green dot (`src/shared/icons.ts`), existing wording where it exists
  ("Pick category", "Confirm").
- Approved mockups (local, not committed): `.superpowers/brainstorm/40437-1797083471/content/notepad-access-v3.html`
  is the final one.

## Approaches considered (for how the guesses learn)

- **A. Learn from the transaction history — chosen.** Each time a table is built, Budgy looks at saved transactions
  that carry a note and counts which words go with which category and which account (recent ones weigh more), plus
  the words in the user's own account, category, subcategory and person names. Works from day one for anyone who
  writes notes on transactions; no new learned data to store or sync; when the user re-files a transaction, the
  guesses follow. Cost: reading the transactions to build the index (fast; can be cached and rebuilt when
  transactions change).
- **B. A separate table of learned words**, like Bank texts' merchant rules. Rejected: starts empty, needs another
  synced table and cloud migration, and drifts from the real history when transactions are re-filed.
- **C. Reuse the merchant rules as they are.** Rejected: they match whole names exactly, and hand-typed notes rarely
  repeat exactly ("uber", "Uber to work", "اوبر").

## What the user decided

### Where it lives

- **Tab bar:** Accounts · Categories · Transactions · **Notes** · Overview. New line icon in Budgy's style: a page
  with three lines and the green dot.
- **Android home-screen shortcut:** long-pressing the Budgy icon offers **Notes** (it can be dragged out as its own
  icon). It opens today's note with the cursor in the text and the keyboard up. App lock still applies first.

### The Notes screen

From top to bottom:

1. The usual `AppHeader` (avatar, balance).
2. **Day bar**, same look as the period bar: `‹•  [12] TODAY · SAT 12 DEC ⌄  •›`. The arrows step to the previous /
   next day that has a note (days with no note are skipped); `›` is disabled on today (no future notes). Tapping
   the pill opens a calendar to go to any day, including empty ones. The screen always opens on today.
3. **Waiting line** (its own thin line, only when other days have unconfirmed entries):
   `4 waiting on 2 other days ›`. Tapping it opens a bottom sheet listing those days, newest first, each with its
   count (`Fri 11 Dec · 3 waiting ›`); tapping a day goes to it.
4. **Note / Table switch**: a small pill, centred, on its own line. The count of waiting entries for this day sits
   on the Table side, on the same line (`Note | Table 3`). There is **no "Reformulate" button**: opening Table reads
   the note at that moment, and the count updates as the user types.
5. **Note view**: a plain multi-line text area for the day's note.
6. **Table view**: the day's entries as rows, styled like the Transactions list (round category icon in its colour,
   category name, account with its icon, the entry's words in italics as the note, amount on the end), each with a
   ✓ button. A **Confirm N** button saves every row that's ready. Confirmed rows stay, faded and struck through.
   Tapping a row opens the regular transaction editor, filled in; saving there confirms the row.

### Reading the note (what was agreed)

- **Entries** are separated by new lines, commas and the Arabic comma `،`. A comma between two digits (`1,500`) is a
  thousands separator, not a split.
- **Amount:** a number on its own counts (no currency needed). With more than one number in an entry, the last one is
  the amount. Arabic-Indic digits work (reuse `toLatinDigits`). A currency word written next to it (`45 usd`,
  `ج.م`) sets the currency (reuse `currencyOf`); otherwise the account's main currency. A run of 8 or more digits
  with no separators (a phone number, a code) is never an amount.
- **Account:** a word matching one of the user's accounts (`visa` → "CIB Visa", `cash` → "Cash") sets the account and
  is taken out of the note text. Each line keeps its own account. Two accounts matching → the one whose whole name is
  written wins (`cib visa` → "CIB Visa" over "CIB Debit"), else the row asks the user to pick. `cash`, `كاش`, `نقدي`,
  `نقدا` mean the built-in Cash accounts; `ال`, `بال`, `بـ`, `و`… in front of a name still count (`بالفيزا`); a
  2-letter name counts when it's the whole name (`BM`). No account word → the learned account for the entry's words,
  else the default expense account (as the editor does).
- **A saved line given another account (user's decision, 2026-12-19; since 2026-12-22 see "Editing a saved line"):**
  `uber 120` saved on Cash, then edited to `uber 120 visa`, keeps its transaction and shows **Update**, which moves it
  to Visa. The question "Move it to Visa, or add as new?" (✓, "Confirm N" and the editor alike) is still asked for a
  line that lost its transaction some other way (taken out, then written again). Loans aren't moved.
- **Person (user's decision):** a person's name (a debt account) makes the entry a loan **only together with a
  lending word**, and that word sets the direction:
  - money out to them: `lent`, `lend`, `سلفت`, `سلف`;
  - money in from them: `borrowed`, `paid back`, `returned`, `استلفت`, `رجع`, `رجعلي`.
  Without a lending word the name is just part of the note (`dinner with ahmed 200` stays a Restaurants expense).
  A loan row **always waits for the user's tap** (never in "Confirm N"). Saving it follows the bank texts' person
  logic (reuse `review.ts`). The builder may extend the word lists; the rule (name + word, always wait) is fixed.
- **Category:** guessed from the remaining words (approach A). The words left over become the transaction's note.
- **Income vs spending:** spending unless the guessed category is an income category (so "salary 12000" → Salary,
  income), or a small built-in list of income words matches for users with no history yet (`salary`, `received`,
  `got`, `راتب`, `مرتب`, `قبضت`, `استلمت`).
- **Arabic spelling** is smoothed before matching: `أ إ آ → ا`, `ة → ه`, `ى → ي`, vowel marks and tatweel removed,
  case folded.

### Done entries and days

- Budgy never removes or rewrites text in a note. The user clears or edits it themselves.
- **Which entry is which.** An entry is known by its words with the amount taken out, normalised (case, spaces, the
  Arabic smoothing above), plus which occurrence of those words it is that day: `uber 120` and `uber 150` are the same
  entry (`uber#1`); `coffee 45` written twice is `coffee#1` and `coffee#2`.
- **Where "confirmed" is kept (my call, after review).** The saved transaction carries the entry it came from:
  a new optional field on `Transaction`, `noteEntry: { day: 'YYYY-MM-DD', key: 'uber#1' }`. Transactions already
  sync, so a confirmation can't be lost to the note's "last edit wins", and deleting the transaction puts the entry
  back to waiting by itself. The note record doesn't hold confirmations.
- **Row states**, worked out each time the table is built:
  - *Waiting* — no live transaction carries this entry.
  - *Done* — a live transaction carries it, with the same amount and currency. Faded, struck through.
  - *Changed since saved (user's decision)* — a live transaction carries it but the line now says something else:
    another amount or currency (`uber 120` confirmed, then edited to `uber 150`), or other words (see "Editing a
    saved line"). The row shows the saved and the new amount, and what Update would make it, with an **Update**
    button that puts those on the saved transaction (a different currency opens the editor instead). Never in
    "Confirm N". Tapping the row opens the saved transaction in the editor.
  - *Not money (user's decision)* — the user swiped the row and picked **Not money** (same swipe pattern as elsewhere
    in the app). It moves to the faded "Not read" section at the bottom and stops counting as waiting. The note record
    keeps these keys (`notMoney: string[]`), so they sync and go into backups. Swiping it again offers **It's money**
    to bring it back.
  - *Not read* — no amount found (see "Calls I made", 4). Also in the faded section.
- **Editing a saved line (user's decision, 2026-12-22):** a line keeps its transaction as it is edited; it never
  becomes a new waiting row. When the note's text is saved, the lines left as they were are found first (the longest
  run in order); the lines between two of them are the edited ones: as many before as after, each is the line in its
  place, else each goes to the one most like it (words in common, the same amount). The transaction's `noteEntry.key`
  moves to the line's new key (and a "Not money" mark with it), and `noteEntry.savedAs` keeps the key it was saved
  under while the words differ from it. Such a row is *Changed* when, besides the amount, the line now reads to a
  different description, names another account, or reads to another category of the same kind (none read keeps the
  saved one); **Update** puts those on the transaction and clears `savedAs`. A loan takes only the amount and the
  words; an instalment plan none. Unsaved typing is carried the same way in memory, so the count doesn't jump, and
  switching to the table saves the typing first. A line taken out lets go of its key if another line now has it
  (two coffees, the first taken out: the second keeps its own transaction).
- A row is fixed in the editor, and saving there confirms it, so there are no half-fixed rows to remember (see
  "Calls I made", 11).

### Sync

Notes sync to the user's account with the rest of their data (Budgy Pro). Without sync, they stay on the phone like
everything else.

## Calls I made (not discussed with the user — check these)

1. **One record per day, with a fixed id.** The note's id is derived from its day (`idFromKey('note|YYYY-MM-DD')`,
   as `linkIdOf` does), so two phones writing on the same day edit the same note instead of making two. Sync is
   "last edit wins" per record: if two phones edit the same day's note while offline, the later edit replaces the
   earlier one. Acceptable for a personal notepad; noted so it isn't a surprise.
2. **What the note record holds:** `day` (YYYY-MM-DD), `text`, and `notMoney` (entry keys). Confirmations live on
   the transactions (`noteEntry`), see "Done entries and days". The cloud stores a record's fields as one JSON
   value, so the new `Transaction` field needs no change to the transactions table; the notes table needs its own
   migration.
3. **A transaction whose entry is no longer in the note** (the user deleted the line) is simply not shown
   in the table; the transaction stays. "Waiting" counts on other days are worked out the same way, per day.
4. **Entries with no number** show at the bottom of the table under "Not read" (faded, no ✓), and don't count as
   waiting. Tapping one opens the editor with its words as the note. This keeps "nothing silently dropped" without
   a line like "call mom" nagging forever.
5. **The transaction's date:** today's note → the moment it's confirmed. Another day's note → that day at 12:00
   local time.
6. **Guess threshold:** a category is suggested only when it clearly wins (the builder picks the scoring, but a tie
   or a weak lead means "Pick category", per the anti-goal). Rows with "Pick category" are left out of
   "Confirm N".
7. **Duplicates:** before saving, check for a transaction with the same type, amount, currency and account on the same
   day (hand-entered **or** imported from a bank text, unlike the bank-text check which only looks at hand-entered
   ones). If found, ask before saving, with **Add as new** / **Link**; Link puts the row's `noteEntry` on the existing
   transaction (if it doesn't carry one already) instead of adding another. Reuse the existing duplicate prompt's
   component, but with new wording: today's text says the match is one "you entered yourself", which isn't true when
   it came from a bank text. "Confirm N" runs the check for each row, like Bank texts' batch confirm does.
8. **Account names in both languages:** the built-in accounts (`cashIn`, `cashOut`) have no stored name; they match
   both their English and Arabic labels. Category and subcategory names likewise.
9. **Free or Pro (user's decision):** the notepad is free: tab, table, confirming and the shortcut. Only sync is
   Pro, as today.
10. **Onboarding:** a page tour for the Notes tab and a "What's new" entry (the user's request, replacing "no page tour").
11. **No chips on table rows.** Earlier in the conversation I said a fix made on a row would survive more typing.
    With rows fixed only through the editor (which saves), there is nothing unsaved to keep. Bank texts' tap-a-chip
    pickers could be added to rows later if opening the editor turns out slow for a one-field fix.

## Left to the builder

- The scoring for word → category / account (counts, recency weight, how account words in the entry and learned
  account words combine), within the anti-goal above.
- Caching the history index and when to rebuild it.
- How the Android shortcut reaches the app (a static `shortcuts.xml` plus a deep link or intent extra read through
  `@capacitor/app`, or similar) and how the keyboard is brought up (`@capacitor/keyboard` is installed).
- Saving the note as the user types (debounced), without losing text if the app is closed mid-word.
- Fitting five tab labels in Arabic and English at small widths.
- Tests for the reader (entries, amounts, accounts, Arabic), the guesser, entry keys / done state, sync of the new
  table and the backup round trip.
