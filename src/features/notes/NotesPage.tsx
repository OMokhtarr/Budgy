import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { IonContent, IonHeader, IonIcon, IonPage, IonToolbar, useIonViewWillEnter, useIonViewWillLeave } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Keyboard } from '@capacitor/keyboard';
import { dayKey } from '@/core/utils/period';
import AppHeader from '@/shared/components/AppHeader';
import { nextIcon } from '@/shared/icons';
import { useRevealWhen } from '@/shared/splash';
import { tourAttr } from '@/features/onboarding/tourCatalog';
import { usePageTour } from '@/features/onboarding/usePageTour';
import DayBar from './DayBar';
import { dayOnResume } from './days';
import NoteTable from './NoteTable';
import WaitingDaysSheet from './WaitingDaysSheet';
import { useGuessContext, useNote, useNoteDays, useNoteTxs, useWaitingByDay } from './hooks';
import type { GuessContext } from './guess';
import { rowsOf, waitingCount } from './rows';
import { carryRef, keyCarrier } from './read';
import { saveNoteText } from './store';

/** Sent with a move to this page: open on `day` (else today); `focus` puts the cursor in the note. */
export interface NotesLocationState {
  day?: string;
  focus?: boolean;
}

/** How long after the last keystroke the note is saved. */
const SAVE_DELAY_MS = 400;

type View = 'note' | 'table';

export default function NotesPage() {
  const today = dayKey(new Date());
  const location = useLocation<NotesLocationState | undefined>();
  const [day, setDay] = useState(location.state?.day ?? today);
  const [focusKey, setFocusKey] = useState<string | undefined>(location.state?.focus ? location.key : undefined);
  const { t } = useTranslation();
  const days = useNoteDays();
  usePageTour(['notes'], { ready: !!days });
  // One guess context for the page: the day's rows and the other days' counts.
  const ctx = useGuessContext();
  const waitingByDay = useWaitingByDay(ctx);
  const [daysOpen, setDaysOpen] = useState(false);
  const otherDays = [...(waitingByDay ?? [])].filter(([d]) => d !== day);
  const otherCount = otherDays.reduce((n, [, c]) => n + c, 0);
  // Its own line, above the switch: entries waiting on other days. Tapping it lists those days.
  const waitingLine = otherDays.length > 0 && (
    <button className="b-notes__waiting" onClick={() => setDaysOpen(true)}>
      {t('notes.waitingOther', { count: otherCount, days: t('notes.otherDays', { count: otherDays.length }) })}
      <IonIcon icon={nextIcon} className="b-flip" />
    </button>
  );

  // The screen always opens on today, unless it was sent to a day.
  const arrival = useRef(location);
  arrival.current = location;
  useIonViewWillEnter(() => setDay(arrival.current.state?.day ?? dayKey(new Date())));
  // A move here while the page is already showing (the home-screen shortcut, a day from elsewhere).
  const applied = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (applied.current === location.key) return;
    applied.current = location.key;
    if (location.state?.day) setDay(location.state.day);
    if (location.state?.focus) setFocusKey(location.key);
  }, [location]);
  // Left open on today past midnight: coming back shows the new today. Another day picked stays.
  const pausedOn = useRef(today);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const subs = [
      CapApp.addListener('pause', () => (pausedOn.current = dayKey(new Date()))),
      CapApp.addListener('resume', () => {
        const now = dayKey(new Date());
        setDay((d) => dayOnResume(d, pausedOn.current, now));
        rerender();
      }),
    ];
    return () => subs.forEach((sub) => void sub.then((s) => s.remove()));
  }, []);

  return (
    <IonPage>
      <IonHeader className="ion-no-border">
        <AppHeader />
        <IonToolbar className="b-toolbar">
          <DayBar day={day} today={today} days={days ?? []} onChange={setDay} />
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="b-page b-notes">
          {/* One per day: switching days saves the last one and starts fresh. */}
          <NoteDay key={day} day={day} ctx={ctx} focus={!!focusKey} onFocused={() => setFocusKey(undefined)} waitingLine={waitingLine} />
        </div>
        <WaitingDaysSheet isOpen={daysOpen} days={otherDays} onPick={setDay} onClose={() => setDaysOpen(false)} />
      </IonContent>
    </IonPage>
  );
}

/** One day's note: the Note | Table switch and the view picked. */
interface NoteDayProps {
  day: string;
  ctx: GuessContext | undefined;
  focus: boolean;
  onFocused: () => void;
  waitingLine: ReactNode;
}

function NoteDay({ day, ctx, focus, onFocused, waitingLine }: NoteDayProps) {
  const { t } = useTranslation();
  const note = useNote(day);
  const txs = useNoteTxs(day);
  const [view, setView] = useState<View>('note');
  // Sent here to write (the shortcut): the note, not the table.
  useEffect(() => {
    if (focus) setView('note');
  }, [focus]);
  const [draft, setDraft] = useState<string | undefined>(undefined);
  useRevealWhen(note !== undefined);

  // Typing is saved a moment after it stops, and at once when leaving the day, the page or the app.
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const text = pending.current;
    pending.current = null;
    if (text !== null) void saveNoteText(day, text);
  }, [day]);
  useEffect(() => flush, [flush]);
  useIonViewWillLeave(flush);
  useEffect(() => {
    const sub = CapApp.addListener('pause', flush);
    return () => void sub.then((s) => s.remove());
  }, [flush]);

  // The saved text, unless the user has typed since (then theirs stays). Also brings in edits synced from another phone.
  useEffect(() => {
    if (note !== undefined && pending.current === null) setDraft(note?.text ?? '');
  }, [note]);

  const onType = (text: string) => {
    setDraft(text);
    pending.current = text;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  };

  // Rows from the text as it is now, saved or not, so the count follows the typing. Lines typed over but not saved
  // yet keep their transactions and "not money" marks, as the save will.
  const savedText = note?.text ?? '';
  const rows = useMemo(() => {
    if (draft === undefined || !ctx || !txs) return undefined;
    if (draft === savedText) return rowsOf({ day, text: draft, notMoney: note?.notMoney }, txs, ctx);
    const carry = keyCarrier(savedText, draft);
    const carried = txs.map((t) => {
      const ref = carryRef(t.noteEntry!, carry);
      return ref === t.noteEntry ? t : { ...t, noteEntry: ref };
    });
    return rowsOf({ day, text: draft, notMoney: note?.notMoney?.map(carry) }, carried, ctx);
  }, [day, draft, savedText, note?.notMoney, txs, ctx]);
  const waiting = rows ? waitingCount(rows) : 0;
  // The table's tour, the first time it shows a row to confirm (its targets are only there).
  usePageTour(['notesTable'], { ready: view === 'table' && !!rows?.some((r) => r.state === 'waiting') });

  return (
    <>
      <div className="b-notes__bar">
        {waitingLine}
        <div className="b-pills b-notes__switch" role="tablist" {...tourAttr('notes.switch')}>
          <button role="tab" aria-selected={view === 'note'} className={view === 'note' ? 'is-active' : ''} onClick={() => setView('note')}>
            {t('notes.note')}
          </button>
          <button
            role="tab"
            aria-selected={view === 'table'}
            className={view === 'table' ? 'is-active' : ''}
            onClick={() => {
              // The table's actions work on saved lines: save the typing first.
              flush();
              setView('table');
            }}
          >
            {t('notes.table')}
            {waiting > 0 && <span className="b-notes__count b-num">{waiting}</span>}
          </button>
        </div>
      </div>

      {view === 'note' && draft !== undefined && (
        <NoteText text={draft} onType={onType} focus={focus} onFocused={onFocused} placeholder={t('notes.placeholder')} />
      )}
      {view === 'table' && rows && ctx && <NoteTable day={day} rows={rows} accounts={ctx.accounts} />}
    </>
  );
}

interface NoteTextProps {
  text: string;
  onType: (text: string) => void;
  /** Put the cursor in the note once (the home-screen shortcut), then `onFocused`. */
  focus: boolean;
  onFocused: () => void;
  placeholder: string;
}

/** The note: a plain text area that grows with the text. Each line takes the direction of its own text (see the CSS). */
function NoteText({ text, onType, focus, onFocused, placeholder }: NoteTextProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  useEffect(() => {
    if (!focus) return;
    ref.current?.focus();
    // Android doesn't raise the keyboard for a focus the user didn't tap for.
    if (Capacitor.getPlatform() === 'android') void Keyboard.show().catch(() => {});
    onFocused();
  }, [focus, onFocused]);
  return (
    <textarea
      ref={ref}
      className="b-card b-notes__paper"
      {...tourAttr('notes.write')}
      dir="auto"
      value={text}
      placeholder={placeholder}
      onChange={(e) => onType(e.target.value)}
      spellCheck={false}
    />
  );
}
