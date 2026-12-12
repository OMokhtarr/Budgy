import { useCallback } from 'react';
import { useIonAlert } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import type { DupeQuery } from '@/features/sms/duplicate';
import type { DuplicateChoice } from '@/features/sms/useDuplicatePrompt';
import type { Transaction } from '@/shared/models';
import { findNoteDuplicate, type NoteKeys } from './store';

/**
 * Before a note entry is saved: is it already in Budgy (entered by hand or from a bank text)? Resolves 'keep' when
 * there's no match or the user adds it as new, 'skip' with the match when they link it, 'cancel' when they close.
 */
export function useNoteDuplicatePrompt(): (d: DupeQuery, note: NoteKeys) => Promise<{ choice: DuplicateChoice; match?: Transaction }> {
  const { t } = useTranslation();
  const [presentAlert] = useIonAlert();
  return useCallback(
    async (d, note) => {
      const match = await findNoteDuplicate(d, note);
      if (!match) return { choice: 'keep' };
      return new Promise((resolve) => {
        presentAlert({
          header: t('notes.duplicateTitle'),
          message: t('notes.duplicateBody'),
          buttons: [
            { text: t('sms.link'), role: 'skip' },
            { text: t('sms.addAsNew'), role: 'keep' },
          ],
          onDidDismiss: (e) => {
            const role = e.detail.role;
            resolve({ choice: role === 'keep' || role === 'skip' ? role : 'cancel', match });
          },
        }).catch(() => resolve({ choice: 'cancel', match }));
      });
    },
    [presentAlert, t],
  );
}

/** One question for "Confirm N" when some entries look already added: link those, keep all, or (closing) save nothing. */
export function useNoteBatchDuplicatePrompt(): (count: number) => Promise<DuplicateChoice> {
  const { t } = useTranslation();
  const [presentAlert] = useIonAlert();
  return useCallback(
    (count) =>
      new Promise<DuplicateChoice>((resolve) => {
        presentAlert({
          header: t('notes.duplicateTitle'),
          message: t('notes.batchDuplicateBody', { count }),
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
