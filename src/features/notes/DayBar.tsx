import { useState } from 'react';
import { IonDatetime, IonIcon, IonModal } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { useLocale } from '@/core/contexts/SettingsContext';
import { addDays, dayKey, parseDayKey } from '@/core/utils/period';
import { chevronDownIcon, nextIcon, previousIcon } from '@/shared/icons';
import { tourAttr } from '@/features/onboarding/tourCatalog';
import { nextDay, prevDay } from './days';

/** "Today · Sat 12 Dec", "Yesterday · Fri 11 Dec", or "Sat 5 Dec". */
export function useDayLabel(): (day: string) => string {
  const { t } = useTranslation();
  const locale = useLocale();
  return (day) => {
    const date = new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short' }).format(parseDayKey(day));
    const today = new Date();
    if (day === dayKey(today)) return `${t('period.today')} · ${date}`;
    if (day === dayKey(addDays(today, -1))) return `${t('period.yesterday')} · ${date}`;
    return date;
  };
}

/** ‹ [12] TODAY · SAT 12 DEC ⌄ › — the arrows go to the days that have a note; the pill opens a calendar. */
export default function DayBar({ day, today, days, onChange }: { day: string; today: string; days: string[]; onChange: (day: string) => void }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const label = useDayLabel()(day);
  const [picking, setPicking] = useState(false);
  const prev = prevDay(days, day);
  const next = nextDay(days, day, today);

  return (
    <div className="b-period">
      <button className="b-period__nav" onClick={() => prev && onChange(prev)} disabled={!prev} aria-label={t('period.previous')}>
        <IonIcon icon={previousIcon} className="b-flip" />
      </button>
      <button className="b-period__label" onClick={() => setPicking(true)} aria-label={`${t('period.selectDay')}: ${label}`} {...tourAttr('notes.day')}>
        <span className="b-period__days">{parseDayKey(day).getDate()}</span>
        {label}
        <IonIcon icon={chevronDownIcon} />
      </button>
      <button className="b-period__nav" onClick={() => next && onChange(next)} disabled={!next} aria-label={t('period.next')}>
        <IonIcon icon={nextIcon} className="b-flip" />
      </button>
      <IonModal className="b-date-modal" isOpen={picking} onDidDismiss={() => setPicking(false)}>
        <IonDatetime
          presentation="date"
          locale={locale}
          value={day}
          max={today}
          onIonChange={(e) => {
            const v = e.detail.value;
            if (typeof v !== 'string') return;
            onChange(v.slice(0, 10));
            setPicking(false);
          }}
        />
      </IonModal>
    </div>
  );
}
