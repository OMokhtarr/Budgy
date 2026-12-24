import { useEffect, useRef } from 'react';
import { useIonAlert } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { App as CapApp } from '@capacitor/app';
import { useAppLock } from '@/core/lock/LockProvider';
import { useTours } from '@/features/onboarding/TourProvider';
import { isOverlayOpen } from '@/features/onboarding/tourLogic';
import { fetchPlayInfo, openStorePage, updatesSupported } from './play';
import { createUpdateChecker, type Choice } from './updateChecker';
import { parseAnswer, type Answer } from './updateRules';

const ANSWER_KEY = 'budgy-update-answer';
/** How often a message on hold looks again whether it can show. */
const RETRY_MS = 1000;

function saveAnswer(answer: Answer) {
  try {
    localStorage.setItem(ANSWER_KEY, JSON.stringify(answer));
  } catch {
    /* ignore */
  }
}

/** When Google Play has a newer Budgy, says so on opening or coming back, with Update and Later. */
export default function UpdatePrompt() {
  const { t } = useTranslation();
  const [presentAlert] = useIonAlert();
  const { open } = useAppLock();
  const { deckOpen } = useTours();
  // Read when the message is about to show, so a change doesn't start a new check.
  const latest = useRef({ t, presentAlert, covered: !open || deckOpen });
  latest.current = { t, presentAlert, covered: !open || deckOpen };

  useEffect(() => {
    if (!updatesSupported) return;
    const checker = createUpdateChecker({
      fetchInfo: fetchPlayInfo,
      load: () => parseAnswer(localStorage.getItem(ANSWER_KEY)),
      save: saveAnswer,
      now: Date.now,
      blocked: () => latest.current.covered || isOverlayOpen(document) || !!document.querySelector('.ob-spot'),
      wait: () => new Promise((resolve) => window.setTimeout(resolve, RETRY_MS)),
      ask: () =>
        new Promise<Choice>((resolve) => {
          const { t, presentAlert } = latest.current;
          void presentAlert({
            header: t('update.title'),
            message: t('update.message'),
            buttons: [
              { text: t('update.later'), role: 'cancel' },
              { text: t('update.action'), role: 'confirm' },
            ],
            onDidDismiss: (e) => resolve(e.detail.role === 'confirm' ? 'update' : 'later'),
          });
        }),
      openStore: openStorePage,
    });
    void checker.check();
    const handle = CapApp.addListener('resume', () => void checker.check());
    return () => {
      checker.stop();
      void handle.then((h) => h.remove());
    };
  }, []);

  return null;
}
