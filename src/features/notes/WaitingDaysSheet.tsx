import { IonIcon, IonModal } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { nextIcon } from '@/shared/icons';
import { useDayLabel } from './DayBar';
import SheetHead from '@/shared/components/SheetHead';

/** The other days with entries waiting, newest first: "Fri 11 Dec · 3 waiting ›". Tapping one goes to it. */
export default function WaitingDaysSheet({ isOpen, days, onPick, onClose }: {
  isOpen: boolean;
  /** Day → how many wait there. */
  days: [string, number][];
  onPick: (day: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const dayLabel = useDayLabel();
  const newestFirst = [...days].sort(([a], [b]) => (a < b ? 1 : -1));
  return (
    <IonModal className="b-sheet-modal" isOpen={isOpen} breakpoints={[0, 1]} initialBreakpoint={1} handle={false} onDidDismiss={onClose}>
      <div className="b-sheet">
        <SheetHead>
          <h2 className="b-period__sheet-title">{t('notes.waitingTitle')}</h2>
        </SheetHead>
        <div className="b-card b-notes__days">
          {newestFirst.map(([day, count]) => (
            <button
              key={day}
              className="b-row"
              onClick={() => {
                onPick(day);
                onClose();
              }}
            >
              <div className="b-row__main">
                <div className="b-row__title">{dayLabel(day)}</div>
              </div>
              <span className="b-muted b-num">{t('notes.waitingCount', { count })}</span>
              <IonIcon icon={nextIcon} className="b-flip b-muted" />
            </button>
          ))}
        </div>
      </div>
    </IonModal>
  );
}
