import React, { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { IonModal } from '@ionic/react';
import type { Recurring, Transaction, TxType } from '@/shared/models';
import type { RepeatName } from '@/core/utils/recurring';
import TransactionEditor from '@/features/transactions/TransactionEditor';
import type { DupeQuery, Duplicate } from '@/features/sms/duplicate';
import type { DuplicateAnswer } from '@/features/sms/useDuplicatePrompt';
import type { InstalmentChoice } from '@/features/accounts/card/instalments';

export interface EditorInit {
  type?: TxType;
  categoryId?: string;
  accountId?: string;
  toAccountId?: string;
  /** Starting amount for a new transaction, e.g. what's left to pay on a credit card. */
  amount?: number;
  /** Starting note for a new transaction. */
  note?: string;
  /** Starting subcategory, and a transfer's received amount and currency (filled from a recurring transaction). */
  subcategoryId?: string;
  toAmount?: number;
  toCurrency?: string;
  /** A new transaction starts with this repeat picked. */
  repeat?: RepeatName;
  /** Edits this recurring transaction ('new' makes one) instead of a transaction. */
  recurring?: Recurring | 'new';
  /** Adds the occurrence of this recurring transaction due on `day`; the delete button skips it instead. */
  due?: { r: Recurring; day: string };
  /** Pass an existing transaction to edit it. */
  tx?: Transaction;
  /** Starting currency for a new transaction, e.g. a bank text's; kept even when the account doesn't hold it. */
  currency?: string;
  /** Full ISO time; kept when the user doesn't change the day. */
  date?: string;
  /** A new income that is money back on the (expense) category it's given, e.g. from a bank text. */
  moneyBack?: boolean;
  /** A new income taken off this purchase: money back on it, in its category, account and currency, joined to its group. */
  takeOffFrom?: Transaction;
  /** Shown above the sheet, e.g. the bank text. */
  header?: ReactNode;
  /** Set when the editor opens from a bank text: saved on the transaction, offers all three types, runs the duplicate check. */
  smsFingerprint?: string;
  /** Called with the stored transaction (including its id) after a successful save. */
  onSaved?: (tx: Transaction) => void;
  /** Instalments already chosen (on a bank text's card), offered while the editor stays on a credit card purchase. */
  instalments?: InstalmentChoice;
  /** The duplicate check's "Link", with what the text matched. */
  onSkipped?: (match?: Duplicate) => void;
  /** Asked before a new transaction is saved, in place of the bank text check (e.g. a note's entry); "Link" → onSkipped. */
  checkDuplicate?: (d: DupeQuery) => Promise<DuplicateAnswer>;
}

const TxEditorContext = createContext<(init?: EditorInit) => void>(() => {});

/** App-wide "add / edit transaction" sheet, so any screen can open it with one call. */
export function TxEditorProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const [init, setInit] = useState<EditorInit>({});
  const [key, setKey] = useState(0);

  const open = useCallback((i: EditorInit = {}) => {
    setInit(i);
    setKey((k) => k + 1);
    setOpen(true);
  }, []);

  return (
    <TxEditorContext.Provider value={open}>
      {children}
      {/* Bottom sheet sized to its content; drag its From / To band down or tap outside to close. */}
      <IonModal
        className="b-editor-modal"
        isOpen={isOpen}
        breakpoints={[0, 1]}
        initialBreakpoint={1}
        handle={false}
        onDidDismiss={() => setOpen(false)}
      >
        {key > 0 && <TransactionEditor key={key} init={init} onClose={() => setOpen(false)} />}
      </IonModal>
    </TxEditorContext.Provider>
  );
}

export function useTxEditor() {
  return useContext(TxEditorContext);
}
