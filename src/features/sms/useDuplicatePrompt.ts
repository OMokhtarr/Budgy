import { useCallback } from 'react';
import { useIonAlert } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { db } from '@/core/db/db';
import { useNames } from '@/core/db/hooks';
import { findDuplicate, instalmentMatchMessage, type DupeQuery, type Duplicate } from './duplicate';

/** "Add as new" (keep), "Link" (skip), or the alert closed without a choice (save nothing, change nothing). */
export type DuplicateChoice = 'keep' | 'skip' | 'cancel';

/** The user's answer, with what the text matched (for "Link" to link the text to it). */
export interface DuplicateAnswer {
  choice: DuplicateChoice;
  match?: Duplicate;
}

/**
 * Resolves 'keep' when there's no duplicate or the user adds it as new, 'skip' when they link it, and 'cancel'
 * when they close the alert without choosing. A text that matches a planned instalment is asked about by name.
 */
export function useDuplicatePrompt(): (d: DupeQuery) => Promise<DuplicateAnswer> {
  const { t } = useTranslation();
  const { categoryName } = useNames();
  const [presentAlert] = useIonAlert();

  return useCallback(
    async (d) => {
      const match = await findDuplicate(d);
      if (!match) return { choice: 'keep' };
      const instalment = match.kind === 'instalment' ? match.tx.instalment : undefined;
      // A category that's gone names nothing (rather than "Uncategorized"): the message then leaves the name out.
      const category = instalment && match.tx.categoryId ? await db.categories.get(match.tx.categoryId) : undefined;
      const message = instalment ? instalmentMatchMessage(t, match.tx, category && categoryName(category)) : t('sms.duplicateBody');
      return new Promise<DuplicateAnswer>((resolve) => {
        presentAlert({
          header: t(instalment ? 'sms.instalmentMatchTitle' : 'sms.duplicateTitle'),
          message,
          buttons: [
            { text: t(instalment ? 'sms.alreadyRecorded' : 'sms.link'), role: 'skip' },
            { text: t(instalment ? 'sms.addAnyway' : 'sms.addAsNew'), role: 'keep' },
          ],
          onDidDismiss: (e) => {
            const role = e.detail.role;
            resolve({ choice: role === 'keep' || role === 'skip' ? role : 'cancel', match });
          },
        }).catch(() => resolve({ choice: 'cancel', match }));
      });
    },
    [presentAlert, t, categoryName],
  );
}
