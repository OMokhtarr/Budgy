import { useState, type ReactNode } from 'react';
import { IonButton, IonContent, IonHeader, IonIcon, IonPage, IonToolbar } from '@ionic/react';
import {
  addOutline, businessOutline, calculatorOutline, cashOutline, chevronForwardOutline, swapHorizontalOutline, swapVerticalOutline, walletOutline,
} from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { useConverter, useLocale, useMoney, useSettings } from '@/core/contexts/SettingsContext';
import { useTxEditor } from '@/core/contexts/TxEditorContext';
import { useAccounts, useBalances, useCardStatuses, useNames } from '@/core/db/hooks';
import { isCreditCard, type CardStatus } from '@/core/utils/creditCard';
import { addAmounts, currenciesOf, groupOf, linesOf, roundTo } from '@/core/utils/currency';
import { canPlace, keepersOf, keptIn, shownAmounts } from '@/core/utils/keptAt';
import { accountSections, splitMainAccounts } from '@/core/utils/defaultAccount';
import { assetsAndDebts } from '@/core/utils/finances';
import AppHeader from '@/shared/components/AppHeader';
import Avatar from '@/shared/components/Avatar';
import MoneyText from '@/shared/components/MoneyText';
import { useSwipe } from '@/shared/hooks/useSwipe';
import { addIcon } from '@/shared/icons';
import AccountEditModal from './AccountEditModal';
import KeptAtSheet from './KeptAtSheet';
import CardReminders from './CardReminders';
import { useOpenCardPage } from './card/useOpenCardPage';
import type { Account, AccountGroup, Amounts } from '@/shared/models';
import { useRevealWhen } from '@/shared/splash';
import { tourAttr } from '@/features/onboarding/tourCatalog';
import { usePageTour } from '@/features/onboarding/usePageTour';

type Tab = 'accounts' | 'debts' | 'finances';
/** An account being edited, or a new one to create in the given group. */
type Editing = Account | { newGroup: AccountGroup };

export default function AccountsPage() {
  const { t } = useTranslation();
  const money = useMoney();
  const conv = useConverter();
  const { balanceView, update } = useSettings();
  const openEditor = useTxEditor();
  const openCardPage = useOpenCardPage();
  const { accountName } = useNames();
  const accounts = useAccounts();
  const archived = (useAccounts(true) ?? []).filter((a) => a.archived);
  const balances = useBalances();
  useRevealWhen(!!accounts && !!balances);
  usePageTour(['accounts'], { ready: !!accounts && !!balances });
  const [tab, setTab] = useState<Tab>('accounts');
  const [editing, setEditing] = useState<Editing | null>(null);
  const [placing, setPlacing] = useState<Account | null>(null);
  const cardStatuses = useCardStatuses();
  const locale = useLocale();

  /** A credit card's line under its name: when its statement is due, or that it's paid. */
  const cardNote = (s: CardStatus | undefined) => {
    if (!s) return '';
    if (s.state === 'overdue') return t('cards.rowOverdue');
    if (s.state === 'paid') return t('cards.rowPaid');
    if (s.state === 'clear') return '';
    return t('cards.rowDue', { date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(s.cycle.dueOn) });
  };

  const all = accounts ?? [];
  const inGroup = (g: AccountGroup) => all.filter((a) => groupOf(a) === g);
  const split = balanceView === 'split';
  const byBaseFirst = ([a]: [string, number], [b]: [string, number]) =>
    a === conv.base ? -1 : b === conv.base ? 1 : a.localeCompare(b);

  /** A total in the main currency (Sum) or one line per currency (Split). */
  const totalOf = (amounts: Amounts): ReactNode => {
    if (!split) {
      const s = conv.sum(amounts);
      return <MoneyText currency={conv.base} text={money.plain(s.value)} />;
    }
    const lines = Object.entries(amounts).filter(([, n]) => n !== 0).sort(byBaseFirst);
    return (lines.length ? lines : [[conv.base, 0] as [string, number]]).map(([c, n]) => (
      <span key={c} className="b-group__line">
        <MoneyText currency={c} text={money.plain(n, c)} />
      </span>
    ));
  };

  /**
   * An account's balance in its own currency: added up (Sum) or one line per currency (Split). An everyday account
   * includes the savings kept at it, so it matches the bank.
   */
  const shown = (a: Account) => shownAmounts(a, all, balances);
  const accountLines = (a: Account): [string, number][] => {
    const lines = linesOf(a, shown(a));
    const summed = conv.sum(Object.fromEntries(lines), a.currency);
    return !split && summed.missing.length === 0 ? [[a.currency, summed.value]] : lines;
  };

  const row = (a: Account, tone?: 'owed' | 'owe') => {
    const [[cur, bal], ...rest] = accountLines(a);
    const color = tone === 'owed' ? 'b-income' : tone === 'owe' || bal < 0 ? 'b-expense' : '';
    // A debt has no type to show: it's a person or a loan.
    const credit = isCreditCard(a);
    const status = credit ? cardStatuses?.get(a.id!) : undefined;
    const kind = groupOf(a) === 'debt' ? '' : credit ? t('cards.credit') : t(`accountType.${a.type}`);
    const keepers = keepersOf(a, all);
    const sub = [kind, a.currency2 ? `${a.currency} + ${a.currency2}` : '', cardNote(status), keepers.length ? t('accounts.keptAtRow', { name: keepers.map(accountName).join(', ') }) : '']
      .filter(Boolean)
      .join(' · ');
    const kept = keptIn(a, all, balances);
    const keptSum = conv.sum(addAmounts(kept.map((k) => k.amounts)), a.currency);
    const keptNames = kept.map((k) => accountName(k.saving)).join(', ');
    const keptLine = !kept.length
      ? ''
      : keptSum.missing.length
        ? t('accounts.includesKeptNoAmount', { names: keptNames })
        : t('accounts.includesKept', { amount: `${a.currency} ${money.plain(keptSum.value, a.currency)}`, names: keptNames });
    const content = (
      <>
        <Avatar icon={a.icon} color={a.color} square />
        <div className="b-row__main">
          <div className="b-row__title">{accountName(a)}</div>
          {sub && <div className="b-row__sub">{sub}</div>}
          {keptLine && <div className="b-row__sub b-row__sub--wrap">{keptLine}</div>}
        </div>
        <div className={`b-row__amount b-num ${color}`}>
          <MoneyText currency={cur} text={money.plain(tone ? Math.abs(bal) : bal, cur)} />
          {rest.map(([c, n]) => (
            <small key={c}>
              <MoneyText currency={c} text={money.plain(n, c)} />
            </small>
          ))}
        </div>
      </>
    );
    // Savings and investments have a button for where their money is kept, outside Edit.
    if (canPlace(a)) {
      return (
        <div key={a.id} className="b-row b-row--split">
          <button className="b-row__tap" {...tourAttr('accounts.row')} onClick={() => setEditing(a)}>
            {content}
          </button>
          <button className="b-iconbtn b-row__go" onClick={() => setPlacing(a)} aria-label={t('kept.button')}>
            <IonIcon icon={businessOutline} />
          </button>
        </div>
      );
    }
    // An archived card has no page of its own, so it opens in Edit like any other account.
    if (!credit || a.archived) {
      return (
        <button key={a.id} className="b-row" {...tourAttr('accounts.row')} onClick={() => setEditing(a)}>
          {content}
        </button>
      );
    }
    // A credit card opens in Edit like any account, and its arrow opens the card's page.
    return (
      <div key={a.id} className="b-row b-row--split">
        <button className="b-row__tap" {...tourAttr('accounts.row')} onClick={() => setEditing(a)}>
          {content}
        </button>
        <button className="b-iconbtn b-row__go" onClick={() => openCardPage(a.id!)} aria-label={t('cards.details')}>
          <IonIcon icon={chevronForwardOutline} className="b-flip" />
        </button>
      </div>
    );
  };

  const card = (list: Account[], tone?: 'owed' | 'owe') => (
    <div key={list[0].id} className="b-card" style={{ overflow: 'hidden' }}>
      {list.map((a) => row(a, tone))}
    </div>
  );

  /**
   * A group of accounts under its title and total. Cash In and Cash Out get a card of their own on top;
   * with `byType` the others follow in one titled section per account type, each with its own total.
   */
  const group = (title: string, list: Account[], total: ReactNode, tone?: 'owed' | 'owe', byType = false) => {
    if (!list.length) return null;
    const sections = accountSections(list);
    return (
      <section className="b-group">
        <div className="b-group__head">
          <span>{title}</span>
          <span className={`b-num ${tone === 'owed' ? 'b-income' : tone === 'owe' ? 'b-expense' : ''}`}>{total}</span>
        </div>
        {byType ? (
          <>
            {sections.main.length > 0 && card(sections.main, tone)}
            {sections.byType.map(([type, accountsOfType]) => (
              <div key={type}>
                <div className="b-subhead">
                  <span>{t(`accountTypes.${type}`)}</span>
                  <span className="b-subhead__line" />
                  <span className="b-num">{totalOf(amountsOf(accountsOfType))}</span>
                </div>
                {card(accountsOfType, tone)}
              </div>
            ))}
          </>
        ) : (
          splitMainAccounts(list).filter((part) => part.length).map((part) => card(part, tone))
        )}
      </section>
    );
  };

  // ── Accounts tab ──
  const regular = inGroup('regular');
  const savings = inGroup('savings');
  const multiCurrency = all.some((a) => a.currency !== conv.base || a.currency2);
  const firstDual = all.find((a) => currenciesOf(a).length > 1);
  // Totals add up the rows as shown, so an everyday account's total includes the savings kept at it.
  // Money kept at a bank counts once: not again for a savings or investment account in the same list.
  const amountsOf = (list: Account[]) => {
    const ids = new Set(list.map((a) => a.id));
    return addAmounts(
      list.flatMap((a) => [balances?.get(a.id!), ...keptIn(a, all, balances).filter((k) => !ids.has(k.saving.id)).map((k) => k.amounts)]),
    );
  };

  // ── Debts tab: each debt account's balance in its own currency decides who owes whom ──
  const debts = inGroup('debt').map((a) => {
    const lines = linesOf(a, balances?.get(a.id!));
    const s = conv.sum(Object.fromEntries(lines), a.currency);
    return { a, value: s.missing.length ? lines[0][1] : s.value };
  });
  const owed = debts.filter((d) => d.value > 0);
  const owe = debts.filter((d) => d.value < 0);
  const settled = debts.filter((d) => d.value === 0);
  const debtTotal = (list: typeof debts) =>
    money.plain(Math.abs(list.reduce((s, d) => s + conv.toBase(d.value, d.a.currency), 0)));

  // ── My finances: every positive balance is an asset, every negative one a debt ──
  const { assets, debts: liabilities } = assetsAndDebts(all, balances);
  const finCurrencies = [...new Set([conv.base, ...Object.keys(assets), ...Object.keys(liabilities)])].sort((a, b) =>
    byBaseFirst([a, 0], [b, 0]),
  );
  const assetsSum = conv.sum(assets);
  const liabilitiesSum = conv.sum(liabilities);
  const net = roundTo(assetsSum.value - liabilitiesSum.value, conv.base);

  const tabs: { key: Tab; icon: string }[] = [
    { key: 'accounts', icon: walletOutline },
    { key: 'debts', icon: swapVerticalOutline },
    { key: 'finances', icon: calculatorOutline },
  ];
  const tabIndex = tabs.findIndex((x) => x.key === tab);
  const contentRef = useSwipe(
    tabIndex > 0 ? () => setTab(tabs[tabIndex - 1].key) : undefined,
    tabIndex < tabs.length - 1 ? () => setTab(tabs[tabIndex + 1].key) : undefined,
  );

  return (
    <IonPage>
      <IonHeader className="ion-no-border">
        <AppHeader
          end={
            <IonButton {...tourAttr('accounts.add')} onClick={() => setEditing({ newGroup: tab === 'debts' ? 'debt' : 'regular' })} aria-label={t('accounts.add')}>
              <IonIcon slot="icon-only" icon={addIcon} />
            </IonButton>
          }
        />
        <IonToolbar className="b-toolbar">
          <div className="b-tabs" role="tablist" {...tourAttr('accounts.tabs')}>
            {tabs.map((x) => (
              <button key={x.key} role="tab" aria-selected={tab === x.key} className={tab === x.key ? 'is-active' : ''} onClick={() => setTab(x.key)}>
                <IonIcon icon={x.icon} />
                {t(`accounts.tabs.${x.key}`)}
              </button>
            ))}
          </div>
        </IonToolbar>
      </IonHeader>

      <IonContent ref={contentRef}>
        <div className="b-page">
          {tab === 'accounts' && (
            <>
              <CardReminders />
              <div className="b-actions">
                <button className="b-btn b-btn--muted" {...tourAttr('accounts.transfer')} onClick={() => openEditor({ type: 'transfer' })}>
                  <IonIcon icon={swapHorizontalOutline} />
                  {t('accounts.transfer')}
                </button>
                {firstDual && (
                  <button className="b-btn b-btn--muted" onClick={() => openEditor({ type: 'transfer', accountId: firstDual.id, toAccountId: firstDual.id })}>
                    <IonIcon icon={cashOutline} />
                    {t('accounts.exchangeShort')}
                  </button>
                )}
                {multiCurrency && (
                  <div className="b-typeswitch" role="group" aria-label={t('accounts.view')}>
                    <button className={!split ? 'is-active' : ''} onClick={() => update({ balanceView: 'sum' })}>
                      {t('accounts.sum')}
                    </button>
                    <button className={split ? 'is-active' : ''} onClick={() => update({ balanceView: 'split' })}>
                      {t('accounts.split')}
                    </button>
                  </div>
                )}
              </div>
              {accounts && regular.length + savings.length === 0 && (
                <div className="b-empty">
                  <IonIcon icon={walletOutline} />
                  {t('accounts.empty')}
                </div>
              )}
              {group(t('filter.group.regular'), regular, totalOf(amountsOf(regular)), undefined, true)}
              {group(t('accounts.savings'), savings, totalOf(amountsOf(savings)), undefined, true)}
              <div className="b-archived">{group(t('accounts.archived'), archived, null)}</div>
            </>
          )}

          {tab === 'debts' && (
            <>
              {debts.length === 0 ? (
                <div className="b-empty">
                  <IonIcon icon={swapVerticalOutline} />
                  {t('debts.empty')}
                  <button className="b-btn b-btn--primary" style={{ marginTop: 14 }} onClick={() => setEditing({ newGroup: 'debt' })}>
                    <IonIcon icon={addOutline} />
                    {t('debts.add')}
                  </button>
                </div>
              ) : (
                <>
                  {group(t('debts.owed'), owed.map((d) => d.a), <MoneyText currency={conv.base} text={debtTotal(owed)} />, 'owed')}
                  {group(t('debts.owe'), owe.map((d) => d.a), <MoneyText currency={conv.base} text={debtTotal(owe)} />, 'owe')}
                  {group(t('debts.settled'), settled.map((d) => d.a), null)}
                  <p className="b-muted b-hint">{t('debts.hint')}</p>
                </>
              )}
            </>
          )}

          {tab === 'finances' && (
            <>
              <div className="b-section-title">{t('accounts.tabs.finances')}</div>
              <div className="b-fin">
                <div className="b-fin__cell b-fin__corner" />
                <div className="b-fin__cell b-fin__colhead">{t('finances.assets')}</div>
                <div className="b-fin__cell b-fin__colhead">{t('finances.debts')}</div>
                {finCurrencies.map((c) => (
                  <FinRow key={c} label={c}>
                    <MoneyText currency={c} text={money.plain(assets[c] ?? 0, c)} />
                    <MoneyText currency={c} text={money.plain(liabilities[c] ?? 0, c)} />
                  </FinRow>
                ))}
                {finCurrencies.length > 1 && (
                  <FinRow label="=">
                    <MoneyText currency={conv.base} text={money.plain(assetsSum.value)} />
                    <MoneyText currency={conv.base} text={money.plain(liabilitiesSum.value)} />
                  </FinRow>
                )}
                <div className={`b-fin__cell b-fin__net b-num ${net < 0 ? 'b-expense' : 'b-income'}`}>
                  <small>{t('finances.net')}</small>
                  <MoneyText currency={conv.base} text={money.plain(net)} />
                </div>
              </div>
              <p className="b-muted b-hint">{t('finances.hint')}</p>
            </>
          )}
        </div>
      </IonContent>

      <KeptAtSheet account={placing} onClose={() => setPlacing(null)} />
      <AccountEditModal
        isOpen={editing != null}
        account={editing && 'id' in editing ? editing : undefined}
        newGroup={editing && 'newGroup' in editing ? editing.newGroup : undefined}
        onClose={() => setEditing(null)}
      />
    </IonPage>
  );
}

/** One currency row of the My finances table: label, assets, debts. */
function FinRow({ label, children }: { label: string; children: [ReactNode, ReactNode] }) {
  return (
    <>
      <div className="b-fin__cell b-fin__rowhead">{label}</div>
      <div className="b-fin__cell b-num b-income">{children[0]}</div>
      <div className="b-fin__cell b-num b-expense">{children[1]}</div>
    </>
  );
}
