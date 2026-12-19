import { useCallback } from 'react';
import { useIonAlert } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { db } from '@/core/db/db';
import { useNames } from '@/core/db/hooks';
import type { DupeQuery } from '@/features/sms/duplicate';
import type { DuplicateChoice } from '@/features/sms/useDuplicatePrompt';
import type { Transaction } from '@/shared/models';
import { findNoteDuplicate, type NoteKeys } from './store';

/**
 * Before a note entry is saved: is it already in Budgy (entered by hand, from a bank text, or saved from a line since
 * given another account)? Resolves 'keep' when there's no match or the user adds it as new, 'skip' with the match when
 * they link it (or move it to the line's account), 'cancel' when they close.
 */
export function useNoteDuplicatePrompt(): (d: DupeQuery & { note?: string }, note: NoteKeys) => Promise<{ choice: DuplicateChoice; match?: Transaction }> {
  const { t } = useTranslation();
  const { accountName } = useNames();
  const [presentAlert] = useIonAlert();
  return useCallback(
    async (d, note) => {
      const match = await findNoteDuplicate(d, note);
      if (!match) return { choice: 'keep' };
      const moved = match.accountId !== d.accountId;
      const [from, to] = moved ? await Promise.all([db.accounts.get(match.accountId), db.accounts.get(d.accountId)]) : [];
      return new Promise((resolve) => {
        presentAlert({
          header: t(moved ? 'notes.movedTitle' : 'notes.duplicateTitle'),
          message: moved ? t('notes.movedBody', { from: accountName(from), to: accountName(to) }) : t('notes.duplicateBody'),
          buttons: [
            { text: t(moved ? 'notes.move' : 'sms.link'), role: 'skip' },
            { text: t('sms.addAsNew'), role: 'keep' },
          ],
          onDidDismiss: (e) => {
            const role = e.detail.role;
            resolve({ choice: role === 'keep' || role === 'skip' ? role : 'cancel', match });
          },
        }).catch(() => resolve({ choice: 'cancel', match }));
      });
    },
    [presentAlert, t, accountName],
  );
}

/**
 * One question for "Confirm N" when some entries look already added: link those, keep all, or (closing) save nothing.
 * `moved`: some were saved before on another account, and linking moves them to the account on their line.
 */
export function useNoteBatchDuplicatePrompt(): (count: number, moved: boolean) => Promise<DuplicateChoice> {
  const { t } = useTranslation();
  const [presentAlert] = useIonAlert();
  return useCallback(
    (count, moved) =>
      new Promise<DuplicateChoice>((resolve) => {
        presentAlert({
          header: t('notes.duplicateTitle'),
          message: t(moved ? 'notes.batchMovedBody' : 'notes.batchDuplicateBody', { count }),
          buttons: [
            { text: t('sms.linkThose'), role: 'skip' },
            { text: t('sms.keepAll'), role: 'keep' },
          ],
          onDidDismiss: (e) => resolve(e.detail.role === 'keep' || e.detail.role === 'skip' ? e.detail.role : 'cancel'),
        }).catch(() => resolve('cancel'));
      }),
    [presentAlert, t],
  );
}
