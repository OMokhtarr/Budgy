import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { IonIcon, useIonToast } from '@ionic/react';
import { albumsOutline, checkmarkCircle, ellipseOutline, receiptOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import { useConverter, useLocale, useMoney } from '@/core/contexts/SettingsContext';
import { useTxEditor } from '@/core/contexts/TxEditorContext';
import { useRequirePro } from '@/core/pro/useRequirePro';
import { useNames } from '@/core/db/hooks';
import { currenciesOf } from '@/core/utils/currency';
import { dayTimeLabel } from '@/core/utils/period';
import { buildTxRecord } from '@/features/transactions/txRecord';
import { createPlan, toPlanOptions } from '@/features/accounts/card/instalments';
import InstalmentSheet, { instalmentChipLabel, type InstalmentChoice } from '@/features/transactions/InstalmentSheet';
import { useLongPress } from '@/shared/hooks/useLongPress';
import { iconFor } from '@/shared/icons';
import type { Account, Category, SmsPending } from '@/shared/models';
import { findTextMatch, instalmentMatchMessage } from './duplicate';
import { flowOf, importText, linkDuplicate, resolveImported, resolveSkipped } from './learning';
import { canInstalText, cardDraft, type CardChoice } from './review';
import { useDuplicatePrompt } from './useDuplicatePrompt';
import { tourAttr } from '@/features/onboarding/tourCatalog';

interface Props {
  item: SmsPending;
  /** The suggestion with the user's picks on top. */
  choice: CardChoice;
  account?: Account;
  category?: Category;
  /** The debt account picked in the category's place: the text is money lent to them, or paid back by them. */
  person?: Account;
  /** Every account (the instalments sheet offers the ones that can pay the card) and category (the fee goes to Bills). */
  accounts: Account[];
  categories: Category[];
  /** The instalments chosen in the sheet, or undefined for "Pay in full". */
  onPlan(plan: InstalmentChoice | undefined): void;
  onPickAccount(): void;
  onPickCategory(): void;
  /** Money in only: take it off a saved purchase (a refund, cashback, or a share paid back). */
  onTakeOff?(): void;
  /** While several texts are being picked, a tap toggles the card instead of opening the editor. */
  selecting: boolean;
  selected: boolean;
  /** A long-press, or a tap while selecting. Texts that couldn't be read leave it out: they can't be picked. */
  onSelect?(): void;
}

/** Stops a button's tap from also opening the editor (which a tap anywhere else on the card does). */
const only = (fn: () => void) => (e: MouseEvent) => {
  e.stopPropagation();
  fn();
};

/** One bank text on the review screen: confirm or dismiss it here, or tap it to open the editor pre-filled. */
export default function SmsItemCard(props: Props) {
  const { item, choice, account, category, person, accounts, categories, onPlan, onPickAccount, onPickCategory, onTakeOff, selecting, selected, onSelect } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const money = useMoney();
  const conv = useConverter();
  const openEditor = useTxEditor();
  const askDuplicate = useDuplicatePrompt();
  const { accountName, categoryName } = useNames();
  const [busy, setBusy] = useState(false);
  // Instalments, offered while the text is money out on a credit card; the page drops them when another account is picked.
  const [planOpen, setPlanOpen] = useState(false);
  const canInstal = canInstalText(item, choice, account);
  const instal = canInstal ? choice.instalments : undefined;
  const [presentToast] = useIonToast();
  const failed = () => void presentToast({ message: t('sms.actionFailed'), duration: 3000, position: 'top', color: 'danger' });

  const when = dayTimeLabel(new Date(item.date), locale, { today: t('period.today'), yesterday: t('period.yesterday') });
  const sender = item.digits ? `${item.address} · ••${item.digits}` : item.address;
  const understood = item.status === 'understood';
  const draft = cardDraft(item, choice, conv, person);
  const lent = flowOf(item) === 'expense';
  // A USD text on an EGP card still saves in USD; the card says so before Confirm.
  const held = account ? currenciesOf(account) : [];
  const notHeld = understood && account != null && item.currency != null && !held.includes(item.currency);
  // A debt kept in another currency needs both amounts, so Confirm waits and the editor asks.
  const personHeld = person ? currenciesOf(person) : [];
  const personNotHeld = understood && person != null && item.currency != null && !personHeld.includes(item.currency);

  /** Runs one action at a time; the card goes away once the text is resolved, and stays (with a toast) if it fails. */
  const run = (fn: () => Promise<void>) => async () => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch {
      failed();
    } finally {
      setBusy(false);
    }
  };

  // What the text looks already saved as, shown on the card before Confirm. Not looked for with a person picked: lending
  // and being paid back are transfers, which a hand-entered match can't be.
  const match = useLiveQuery(
    () => (understood && !choice.personId ? findTextMatch(item, choice.accountId) : undefined),
    [item, understood, choice.accountId, choice.personId],
  );
  const matchCategory = match && categories.find((c) => c.id === match.tx.categoryId);
  const matchLine = !match
    ? undefined
    : match.kind === 'instalment'
      ? instalmentMatchMessage(t, match.tx, matchCategory && categoryName(matchCategory))
      : t('sms.alreadyAdded', {
          // With no account picked yet, it says which account it was found on (Link teaches the sender that account).
          name: [
            matchCategory ? categoryName(matchCategory) : match.tx.note?.trim() || undefined,
            choice.accountId ? undefined : accountName(accounts.find((a) => a.id === match.tx.accountId)),
          ]
            .filter(Boolean)
            .join(' · '),
          time: new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(new Date(match.tx.date)),
        });

  /** Saves the text as its own transaction (as instalments when it has a plan), learns from it, and drops it. */
  const save = async () => {
    if (!draft) return;
    if (instal && account) {
      const feeNote = t('instalments.feeNote', { name: item.merchant || categoryName(category) });
      // Saved once even if learning fails and Confirm is tapped again: the plan keeps the text's fingerprint.
      const saved = await createPlan(buildTxRecord(draft), toPlanOptions(instal, account, categories, feeNote));
      return resolveImported(item, saved);
    }
    await importText(item, buildTxRecord(draft));
  };

  const confirm = run(async () => {
    if (!draft) return;
    const { choice: answer, match: found } = await askDuplicate(draft);
    if (answer === 'cancel') return;
    if (answer === 'skip') return linkDuplicate(item, found);
    await save();
  });

  // On a card that already shows its match, the user has seen it: Add as new doesn't ask again.
  const addAsNew = run(save);
  const link = run(() => linkDuplicate(item, match));

  // Bank texts are Pro: without it, Confirm and Fill in open the paywall first. Dismiss stays free.
  const requirePro = useRequirePro();

  const dismiss = run(() => resolveSkipped(item, 'dismissed'));

  const edit = () => {
    if (busy) return;
    // With a person picked it opens as the transfer Confirm would save: account → person, or person → account.
    const fromTo = person
      ? { type: 'transfer' as const, accountId: lent ? choice.accountId : person.id, toAccountId: lent ? person.id : choice.accountId }
      : { type: flowOf(item), accountId: choice.accountId, categoryId: choice.categoryId, moneyBack: choice.moneyBack };
    openEditor({
      ...fromTo,
      amount: item.amount,
      currency: item.currency,
      date: item.date,
      note: item.merchant,
      smsFingerprint: item.fingerprint,
      instalments: person ? undefined : instal,
      header: (
        <div className="b-smshead">
          <div className="b-smscard__top">
            <span>{item.address}</span>
            <span>{when}</span>
          </div>
          <p dir="auto">{item.body}</p>
        </div>
      ),
      // The transaction is saved by then; trying again from the card won't save it twice.
      onSaved: (tx) => void resolveImported(item, tx).catch(failed),
      onSkipped: (match) => void linkDuplicate(item, match).catch(failed),
    });
  };

  const press = useLongPress<void>(
    () => onSelect?.(),
    () => (selecting ? onSelect?.() : void requirePro(edit)),
  )();

  const chip = (label: string, picked: { name: string; icon: string; color: string } | undefined, onClick: () => void): ReactNode => (
    <button
      className={`b-smschip ${picked ? 'is-set' : 'is-empty'}`}
      style={picked ? ({ '--c': picked.color } as CSSProperties) : undefined}
      onClick={only(onClick)}
      disabled={busy}
    >
      {picked && <IonIcon icon={iconFor(picked.icon)} />}
      {picked ? picked.name : label}
    </button>
  );

  const incoming = item.direction === 'in';

  return (
    <>
      <div className={`b-card b-smscard ${busy ? 'is-busy' : ''} ${selected ? 'is-selected' : ''}`} {...tourAttr('sms.card')} {...press}>
        {/* The tappable summary; the click reaches the card's handler. */}
        <button type="button" className="b-smscard__main">
          <span className="b-smscard__top">
            <span>
              {selecting && onSelect && <IonIcon className="b-smscard__check" icon={selected ? checkmarkCircle : ellipseOutline} />}
              {sender}
            </span>
            <span>{when}</span>
          </span>
          {understood && item.amount != null && item.currency && (
            <span className={`b-smscard__amt b-num ${incoming ? 'b-income' : 'b-expense'}`} dir="ltr">
              {incoming ? '+' : '−'} {money.plain(item.amount, item.currency)} {item.currency}
            </span>
          )}
          {understood && item.merchant && <span className="b-smscard__merchant">{item.merchant}</span>}
        </button>

        {selecting ? null : understood ? (
          <>
            <div className="b-smscard__chips">
              {chip(t('sms.pickAccount'), account && { name: accountName(account), icon: account.icon, color: account.color }, onPickAccount)}
              {person
                ? chip(t('sms.pickCategory'), { name: accountName(person), icon: person.icon, color: person.color }, onPickCategory)
                : chip(t('sms.pickCategory'), category && { name: categoryName(category), icon: category.icon, color: category.color }, onPickCategory)}
              {canInstal && (
                <button
                  className={`b-smschip ${instal ? 'is-set' : 'is-empty'}`}
                  style={instal ? ({ '--c': 'var(--ion-color-primary)' } as CSSProperties) : undefined}
                  onClick={only(() => setPlanOpen(true))}
                  disabled={busy}
                >
                  <IonIcon icon={albumsOutline} />
                  {instal ? instalmentChipLabel(t, instal) : t('instalments.chip')}
                </button>
              )}
              {incoming && !person && onTakeOff && (
                <button className="b-smschip is-empty" onClick={only(onTakeOff)} disabled={busy}>
                  <IonIcon icon={receiptOutline} />
                  {t('sms.takeOff')}
                </button>
              )}
            </div>
            {choice.moneyBack && category && !person && (
              <p className="b-smscard__note">{t('sms.moneyBackNote', { category: categoryName(category) })}</p>
            )}
            {person && (
              <p className="b-smscard__note">
                {personNotHeld
                  ? t('sms.personCurrency', { name: accountName(person), currency: item.currency, held: personHeld.join(' / ') })
                  : t(lent ? 'sms.lentNote' : 'sms.paidBackNote', { name: accountName(person) })}
              </p>
            )}
            {notHeld && (
              <p className="b-smscard__note">
                {t('sms.savedInCurrency', { currency: item.currency, account: accountName(account), held: held.join(' / ') })}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="b-smscard__warn">{t('sms.couldntRead')}</div>
            <p className="b-smscard__raw" dir="auto">{item.body}</p>
          </>
        )}

        {!selecting && match && matchLine && (
          <p className="b-smscard__match">
            {match.kind === 'manual' && matchCategory && (
              <IonIcon icon={iconFor(matchCategory.icon)} style={{ color: matchCategory.color }} />
            )}
            <span>{matchLine}</span>
          </p>
        )}

        {!selecting && (
          <div className={`b-smscard__btns ${match ? 'b-smscard__btns--three' : ''}`}>
            <button className="b-btn b-btn--muted" onClick={only(() => void dismiss())} disabled={busy}>
              {t('sms.dismiss')}
            </button>
            {match ? (
              <>
                <button className="b-btn b-btn--muted" onClick={only(() => void requirePro(addAsNew))} disabled={busy || !draft}>
                  {t('sms.addAsNew')}
                </button>
                <button className="b-btn b-btn--primary" onClick={only(() => void requirePro(link))} disabled={busy}>
                  {t('sms.link')}
                </button>
              </>
            ) : understood ? (
              <button className="b-btn b-btn--primary" onClick={only(() => void requirePro(confirm))} disabled={busy || !draft}>
                {t('sms.confirm')}
              </button>
            ) : (
              <button className="b-btn b-btn--primary" onClick={only(() => void requirePro(edit))} disabled={busy}>
                {t('sms.fillIn')}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Outside the card: the sheet is portalled, but React still bubbles its taps to the card's press handler. */}
      {canInstal && account && item.amount != null && item.currency && (
        <InstalmentSheet
          isOpen={planOpen}
          amount={item.amount}
          currency={item.currency}
          card={account}
          accounts={accounts}
          value={choice.instalments}
          onDone={(v) => {
            onPlan(v);
            setPlanOpen(false);
          }}
          onClose={() => setPlanOpen(false)}
        />
      )}
    </>
  );
}
