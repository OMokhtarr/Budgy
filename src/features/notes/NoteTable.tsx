import { useRef, useState } from 'react';
import { IonIcon, IonItem, IonItemOption, IonItemOptions, IonItemSliding, useIonToast } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { useConverter, useMoney } from '@/core/contexts/SettingsContext';
import { useTxEditor, type EditorInit } from '@/core/contexts/TxEditorContext';
import { db } from '@/core/db/db';
import { useLookups, useNames } from '@/core/db/hooks';
import { subcategoryName } from '@/core/utils/subcategories';
import Avatar from '@/shared/components/Avatar';
import MoneyText from '@/shared/components/MoneyText';
import { doneIcon, iconFor } from '@/shared/icons';
import { tourAttr } from '@/features/onboarding/tourCatalog';
import type { Account, Transaction } from '@/shared/models';
import { draftOf, txDateFor, type Row } from './rows';
import { confirmDraft, findNoteDuplicate, linkEntry, setNotMoney, updateFromEntry, type NoteKeys } from './store';
import { useNoteBatchDuplicatePrompt, useNoteDuplicatePrompt } from './useNoteDuplicatePrompt';

/**
 * The day's entries as rows, like the Transactions list: ✓ saves one, "Confirm N" every ready one, tapping a row opens
 * the editor. Saved rows stay, faded and struck through; "Not money" and unread entries sit at the bottom.
 */
export default function NoteTable({ day, rows, accounts }: { day: string; rows: Row[]; accounts: Account[] }) {
  const { t } = useTranslation();
  const conv = useConverter();
  const openEditor = useTxEditor();
  const askDuplicate = useNoteDuplicatePrompt();
  const askBatch = useNoteBatchDuplicatePrompt();
  const [presentToast] = useIonToast();
  const [busy, setBusy] = useState(false);
  const lookups = useLookups();

  const ref = (row: Row) => ({ day, key: row.entry.key });
  // The entries now in the note: a saved transaction whose entry isn't one of them may be the same money again.
  const note: NoteKeys = { day, keys: new Set(rows.map((r) => r.entry.key)) };
  const draft = (row: Row) => draftOf(row, day, conv, accounts, new Date());

  /** The editor, filled in from the row; saving there confirms it. A saved row opens its transaction. */
  const edit = (row: Row) => {
    if (row.tx) return openEditor({ tx: row.tx });
    const { entry, guess } = row;
    const account = accounts.find((a) => a.id === guess.accountId);
    let asked: string | undefined;
    const init: EditorInit = {
      type: guess.type,
      amount: entry.amount,
      currency: entry.currency ?? account?.currency,
      categoryId: guess.categoryId,
      subcategoryId: guess.subcategoryId,
      note: guess.note,
      date: txDateFor(day, new Date()),
      onSaved: (tx) => void linkEntry(tx.id!, ref(row), note.keys),
      // Already in Budgy? Asked as ✓ asks; "Link" puts the entry on what it matched, on the account picked here.
      checkDuplicate: async (q) => {
        asked = q.accountId;
        const { choice, match } = await askDuplicate({ ...q, note: guess.note }, note);
        return { choice, match: match && { kind: 'manual', tx: match } };
      },
      onSkipped: (m) => void (m && linkEntry(m.tx.id!, ref(row), note.keys, db, asked)),
    };
    if (guess.personId) {
      init.accountId = guess.lentOut ? guess.accountId : guess.personId;
      init.toAccountId = guess.lentOut ? guess.personId : guess.accountId;
    } else init.accountId = guess.accountId;
    openEditor(init);
  };

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await job();
    } finally {
      setBusy(false);
    }
  };

  /** ✓: saves the row, or links it to the transaction it's already in. Something missing → the editor. */
  const confirm = (row: Row) =>
    run(async () => {
      const d = draft(row);
      if (!d) return edit(row);
      const { choice, match } = await askDuplicate(d, note);
      if (choice === 'keep') await confirmDraft(d);
      else if (choice === 'skip' && match) await linkEntry(match.id!, ref(row), note.keys, db, d.accountId);
    });

  /** "Update": the saved transaction takes what changed on its line; a different currency goes through the editor. */
  const update = (row: Row) =>
    run(async () => {
      const tx = row.tx!;
      if (row.entry.currency && row.entry.currency !== tx.currency) return void openEditor({ tx });
      await updateFromEntry(tx.id!, row.changes ?? {});
    });

  const ready = rows.filter((r) => r.ready);
  /** "Confirm N": one duplicate question for all, then each saved on its own (one failing doesn't stop the rest). */
  const confirmAll = () =>
    run(async () => {
      const drafts = ready.flatMap((row) => {
        const d = draft(row);
        return d ? [{ row, d }] : [];
      });
      const taken = new Set<string>();
      const matches = new Map<Row, Transaction>();
      for (const { row, d } of drafts) {
        const m = await findNoteDuplicate(d, note);
        if (m && !taken.has(m.id!)) {
          taken.add(m.id!);
          matches.set(row, m);
        }
      }
      const moved = drafts.some(({ row, d }) => matches.has(row) && matches.get(row)!.accountId !== d.accountId);
      const choice = matches.size ? await askBatch(matches.size, moved) : 'keep';
      if (choice === 'cancel') return;
      let saved = 0;
      for (const { row, d } of drafts) {
        try {
          const m = matches.get(row);
          if (choice === 'skip' && m) await linkEntry(m.id!, ref(row), note.keys, db, d.accountId);
          else await confirmDraft(d);
          saved++;
        } catch (err) {
          console.error('A note entry was not saved', err);
        }
      }
      void presentToast({ message: t('notes.confirmed', { count: saved }), duration: 2000, position: 'top', color: 'medium' });
    });

  const main = rows.filter((r) => r.state !== 'notMoney' && r.state !== 'notRead');
  // The tour shows the swipe on the first row that has it.
  const firstWaiting = main.find((r) => r.state === 'waiting');
  const unread = rows.filter((r) => r.state === 'notMoney' || r.state === 'notRead');

  return (
    <>
      {main.length > 0 && (
        <div className="b-card b-notes__rows">
          {main.map((row) => (
            <TableRow key={row.entry.key} row={row} first={row === firstWaiting} lookups={lookups} onEdit={edit} onConfirm={confirm} onUpdate={update} onSwipe={() => void setNotMoney(day, row.entry.key, true)} />
          ))}
        </div>
      )}
      {ready.length > 0 && (
        <button className="b-btn b-btn--primary b-notes__confirm" {...tourAttr('notesTable.confirm')} onClick={() => void confirmAll()} disabled={busy}>
          {t('notes.confirmN', { count: ready.length })}
        </button>
      )}
      {unread.length > 0 && (
        <>
          <div className="b-section-title">{t('notes.notRead')}</div>
          <div className="b-card b-notes__rows is-faded">
            {unread.map((row) => (
              <TableRow
                key={row.entry.key}
                row={row}
                lookups={lookups}
                onEdit={edit}
                onSwipe={row.state === 'notMoney' ? () => void setNotMoney(day, row.entry.key, false) : undefined}
              />
            ))}
          </div>
        </>
      )}
      {rows.length === 0 && <div className="b-empty">{t('notes.tableEmpty')}</div>}
    </>
  );
}

interface TableRowProps {
  row: Row;
  /** The first waiting row: the tour points at it. */
  first?: boolean;
  lookups: ReturnType<typeof useLookups>;
  onEdit: (row: Row) => void;
  onConfirm?: (row: Row) => void;
  onUpdate?: (row: Row) => void;
  /** The swipe's one action: "Not money" on a waiting row, "It's money" on a not-money row. */
  onSwipe?: () => void;
}

function TableRow({ row, first, lookups, onEdit, onConfirm, onUpdate, onSwipe }: TableRowProps) {
  const { t } = useTranslation();
  const money = useMoney();
  const { accountName, categoryName } = useNames();
  const { accounts, categories } = lookups;
  const sliding = useRef<HTMLIonItemSlidingElement>(null);
  const { entry, guess, state } = row;
  // A saved row shows what was saved, with what "Update" would change; a waiting one what Budgy guessed.
  const tx = row.tx && { ...row.tx, ...row.changes };
  const loan = tx ? tx.type === 'transfer' : !!guess.personId;
  const personId = tx ? (accounts.get(tx.accountId)?.group === 'debt' ? tx.accountId : tx.toAccountId) : guess.personId;
  const person = personId ? accounts.get(personId) : undefined;
  const accountId = tx ? (person && tx.accountId === person.id ? tx.toAccountId : tx.accountId) : guess.accountId;
  const account = accountId ? accounts.get(accountId) : undefined;
  const cat = categories.get((tx ? tx.categoryId : guess.categoryId) ?? '');
  const sub = subcategoryName(cat, tx ? tx.subcategoryId : guess.subcategoryId);
  const lentOut = tx ? !!person && tx.toAccountId === person.id : guess.lentOut;
  const currency = entry.currency ?? tx?.currency ?? account?.currency ?? '';
  const isIncome = (tx?.type ?? guess.type) === 'income';
  const canSwipe = onSwipe && (state === 'waiting' || state === 'notMoney');

  const avatar = loan ? (
    <Avatar icon={person?.icon ?? 'user'} color={person?.color ?? 'var(--b-transfer)'} />
  ) : cat ? (
    <Avatar icon={cat.icon} color={cat.color} />
  ) : (
    <Avatar icon="other" color="var(--b-track)" />
  );

  const title = loan ? (
    <>
      {accountName(person)}
      <span className="b-row__tag">{t(lentOut ? 'notes.lent' : 'notes.paidBack')}</span>
    </>
  ) : cat ? (
    `${categoryName(cat)}${sub ? ` · ${sub}` : ''}`
  ) : state === 'notRead' || state === 'notMoney' ? (
    entry.raw
  ) : (
    <span className="b-notes__pick">{t('sms.pickCategory')}</span>
  );

  const content = (
    <div className={`b-row b-row--split b-notes__row is-${state}`} {...(first ? tourAttr('notesTable.row') : {})}>
      <button className="b-row__tap" onClick={() => onEdit(row)}>
        {avatar}
        <div className="b-row__main">
          <div className="b-row__title">{title}</div>
          {state !== 'notRead' && state !== 'notMoney' && (
            <div className="b-row__sub">
              {account ? (
                <>
                  <IonIcon icon={iconFor(account.icon)} /> <span>{accountName(account)}</span>
                </>
              ) : guess.accountChoices ? (
                <span className="b-notes__pick">{t('sms.pickAccount')}</span>
              ) : null}
            </div>
          )}
          {state !== 'notRead' && state !== 'notMoney' && guess.note && <div className="b-row__note">{guess.note}</div>}
        </div>
        {entry.amount !== undefined && (
          <div className={`b-row__amount b-num ${loan ? 'b-transfer' : isIncome ? 'b-income' : 'b-expense'}`}>
            {row.changes?.amount !== undefined && row.tx && (
              <s className="b-row__was" dir="ltr">
                <MoneyText currency={row.tx.currency} text={money.plain(row.tx.amount, row.tx.currency)} />
              </s>
            )}
            <span dir="ltr">
              <MoneyText currency={currency} text={money.plain(entry.amount, currency)} />
            </span>
          </div>
        )}
      </button>
      {state === 'changed' && onUpdate ? (
        <button className="b-btn b-btn--primary b-notes__update" onClick={() => onUpdate(row)}>
          {t('notes.update')}
        </button>
      ) : state === 'waiting' && onConfirm ? (
        <button className={`b-notes__ok ${row.ready ? '' : 'is-missing'}`} onClick={() => onConfirm(row)} aria-label={t('sms.confirm')}>
          <IonIcon icon={doneIcon} />
        </button>
      ) : state === 'done' ? (
        <span className="b-notes__ok is-done" aria-label={t('notes.saved')}>
          <IonIcon icon={doneIcon} />
        </span>
      ) : null}
    </div>
  );

  if (!canSwipe) return content;
  return (
    <IonItemSliding ref={sliding} className="b-notes__slide">
      <IonItem lines="none" className="b-notes__item">
        {content}
      </IonItem>
      <IonItemOptions side="end">
        <IonItemOption
          color={state === 'notMoney' ? 'primary' : 'medium'}
          onClick={() => {
            void sliding.current?.close();
            onSwipe!();
          }}
        >
          {t(state === 'notMoney' ? 'notes.itsMoney' : 'notes.notMoney')}
        </IonItemOption>
      </IonItemOptions>
    </IonItemSliding>
  );
}
