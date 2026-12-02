import { useEffect, useState, type ChangeEvent } from 'react';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonTitle, IonToggle, IonToolbar, useIonAlert,
} from '@ionic/react';
import { cashOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { alive, db, keepOneDefault, softDelete } from '@/core/db/db';
import { movementsOn, useAccounts, useBalances, useNames } from '@/core/db/hooks';
import { useAccountFilter } from '@/core/contexts/AccountFilterContext';
import { CURRENCIES, useConverter, useMoney, useSettings } from '@/core/contexts/SettingsContext';
import { useTxEditor } from '@/core/contexts/TxEditorContext';
import { countsInExpenses, countsInTotal, switchesOnByDefault } from '@/core/utils/accountFilter';
import { currenciesOf, roundTo } from '@/core/utils/currency';
import { canKeep } from '@/core/utils/keptAt';
import { debtSideOf, signedFor, unsigned, type DebtSide } from '@/core/utils/debtSide';
import { dueAfterTooMany, fixedDueDay, interestFree, MAX_DUE_AFTER, parseDueAfter, parsePercent, percentInvalid } from '@/core/utils/creditCard';
import { cleanNumberInput, parseNumber } from '@/core/utils/number';
import IconColorPicker from '@/shared/components/IconColorPicker';
import Avatar from '@/shared/components/Avatar';
import RateInput from '@/shared/components/RateInput';
import { adjustmentRecords, balanceChanges, type BalanceChange } from './balanceAdjust';
import type { Account, AccountGroup, AccountType, CreditCard, Flow } from '@/shared/models';

/** The currency list, plus `current` if it isn't in it (e.g. from a restored backup). */
function currencyOptions(current: string): string[] {
  return current && !CURRENCIES.includes(current) ? [current, ...CURRENCIES] : CURRENCIES;
}

const TYPES: { type: AccountType; icon: string }[] = [
  { type: 'cash', icon: 'cash' },
  { type: 'card', icon: 'card' },
  { type: 'bank', icon: 'business' },
  { type: 'savings', icon: 'trending' },
  { type: 'wallet', icon: 'wallet' },
];

interface Props {
  isOpen: boolean;
  account?: Account;
  /** Group for a new account, e.g. 'debt' when added from the Debts tab. */
  newGroup?: AccountGroup;
  onClose: () => void;
}

const GROUPS: AccountGroup[] = ['regular', 'savings', 'debt'];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
/** A new credit card starts with a statement on the 25th, due on the 20th of the next month. */
const NEW_CREDIT: CreditCard = { statementDay: 25, dueDay: 20 };
/** "Days after the statement" starts here, about what banks give. */
const NEW_DUE_AFTER = '25';
/** A new credit card's minimum payment starts here (CIB), and its cash withdrawal fee here (NBE). */
const NEW_MIN_PERCENT = '5';
const NEW_CASH_FEE_PERCENT = '2';
/** When a card's payment is due: a day of the month, or a number of days after the statement. */
type DueMode = 'day' | 'after';
/** A typed amount, or undefined when it's empty or zero. */
const optional = (typed: string) => parseNumber(typed) || undefined;
const DEBT_SIDES: DebtSide[] = ['owed', 'owe'];
const DEFAULT_OPTIONS: { value?: Flow; label: string }[] = [
  { label: 'accounts.none' },
  { value: 'income', label: 'type.incomes' },
  { value: 'expense', label: 'type.expenses' },
];

export default function AccountEditModal({ isOpen, account, newGroup, onClose }: Props) {
  const { t } = useTranslation();
  const { currency: base } = useSettings();
  const conv = useConverter();
  const money = useMoney();
  const { accountName } = useNames();
  const balances = useBalances();
  const [presentAlert] = useIonAlert();
  const { forget } = useAccountFilter();
  const openEditor = useTxEditor();

  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('cash');
  const [icon, setIcon] = useState('cash');
  const [color, setColor] = useState('#10b981');
  const [currency, setCurrency] = useState(base);
  /** '' = the account holds a single currency. */
  const [currency2, setCurrency2] = useState('');
  const [balance, setBalance] = useState('');
  const [balance2, setBalance2] = useState('');
  const [group, setGroup] = useState<AccountGroup>('regular');
  /** undefined = untouched, so the switch follows the group. */
  const [includeInTotal, setIncludeInTotal] = useState<boolean>();
  const [showInExpenses, setShowInExpenses] = useState<boolean>();
  const [defaultFor, setDefaultFor] = useState<Flow>();
  /** A savings account: the everyday account its money is kept at, or '' for nowhere. */
  const [keptAt, setKeptAt] = useState('');
  /** Who owes whom on a debt while nothing is owed yet; after that the amounts' signs say it. */
  const [sideChoice, setSideChoice] = useState<DebtSide>('owed');
  /** A card is a debit card until it's marked as a credit card. */
  const [isCredit, setIsCredit] = useState(false);
  const [limit, setLimit] = useState('');
  const [statementDay, setStatementDay] = useState(NEW_CREDIT.statementDay);
  const [dueDay, setDueDay] = useState(NEW_CREDIT.dueDay);
  const [dueMode, setDueMode] = useState<DueMode>('day');
  const [dueAfter, setDueAfter] = useState(NEW_DUE_AFTER);
  const [minPercent, setMinPercent] = useState(NEW_MIN_PERCENT);
  const [minAmount, setMinAmount] = useState('');
  const [cashFeePercent, setCashFeePercent] = useState(NEW_CASH_FEE_PERCENT);
  const [cashFeeAmount, setCashFeeAmount] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setLoaded(false);
      return;
    }
    if (loaded || !balances) return;
    setName(account ? accountName(account) : '');
    setType(account?.type ?? 'cash');
    // A debt has no type to pick an icon from, so a new one starts with a person.
    setIcon(account?.icon ?? (newGroup === 'debt' ? 'user' : 'cash'));
    setColor(account?.color ?? '#3b82f6');
    const cur = account?.currency ?? base;
    const cur2 = account?.currency2 ?? '';
    setCurrency(cur);
    setCurrency2(cur2);
    setBalance(account ? String(balances.get(account.id!)?.[cur] ?? 0) : '');
    setBalance2(account && cur2 ? String(balances.get(account.id!)?.[cur2] ?? 0) : '');
    setGroup(account?.group ?? newGroup ?? 'regular');
    setIncludeInTotal(account?.includeInTotal);
    setShowInExpenses(account?.showInExpenses);
    setDefaultFor(account?.defaultFor);
    setKeptAt(account?.keptAt ?? '');
    setSideChoice('owed');
    const credit = account?.credit;
    setIsCredit(!!credit);
    setLimit(credit?.limit ? String(credit.limit) : '');
    setStatementDay(credit?.statementDay ?? NEW_CREDIT.statementDay);
    setDueDay(credit?.dueDay ?? NEW_CREDIT.dueDay);
    setDueMode(credit?.dueAfter ? 'after' : 'day');
    setDueAfter(credit?.dueAfter ? String(credit.dueAfter) : NEW_DUE_AFTER);
    // A card set up as a credit card now starts with the usual rules; one set up before keeps what it has.
    const typed = (n: number | undefined) => (n ? String(n) : '');
    setMinPercent(credit ? typed(credit.minPercent) : NEW_MIN_PERCENT);
    setMinAmount(typed(credit?.minAmount));
    setCashFeePercent(credit ? typed(credit.cashFeePercent) : NEW_CASH_FEE_PERCENT);
    setCashFeeAmount(typed(credit?.cashFeeAmount));
    setLoaded(true);
  }, [isOpen, account, newGroup, accountName, balances, loaded, base]);

  const totalOn = includeInTotal ?? switchesOnByDefault(group);
  // Where a savings account's money can be kept: everyday accounts holding every currency it holds, as typed here.
  const allAccounts = useAccounts();
  const keepers =
    group === 'savings' ? (allAccounts ?? []).filter((a) => canKeep(a, { id: account?.id, currency, currency2: currency2 || undefined })) : [];
  const keptAtSaved = keepers.some((a) => a.id === keptAt) ? keptAt : undefined;
  const expensesOn = showInExpenses ?? switchesOnByDefault(group);

  // A debt is typed as who owes whom plus plain amounts; the balances keep their signs underneath.
  // If its two currencies owe opposite ways, the balances are typed with their signs instead.
  const isDebt = group === 'debt';
  const typedSide = debtSideOf(currency2 ? [balance, balance2] : [balance]);
  const side: DebtSide = typedSide === 'owed' || typedSide === 'owe' ? typedSide : sideChoice;
  const plainAmounts = isDebt && typedSide !== 'mixed';
  // A credit card is typed as what you owe on it, unless it was overpaid.
  const credit = !isDebt && type === 'card' && isCredit;
  const owedOnCard = credit && typedSide !== 'owed' && typedSide !== 'mixed';
  // The card's cycle as typed so far; undefined while "days after" isn't a valid number.
  const daysAfter = dueMode === 'after' ? parseDueAfter(dueAfter) : undefined;
  const cycleDraft: CreditCard | undefined =
    dueMode === 'day' ? { statementDay, dueDay } : daysAfter ? { statementDay, dueDay, dueAfter: daysAfter } : undefined;
  // A number above the limit is most likely the bank's total from the day you buy (e.g. 55).
  const tooManyDays = dueMode === 'after' && dueAfterTooMany(dueAfter);
  // A percent it can't take (above 100) would be dropped on save, so it holds the card back like the cycle does.
  const creditInvalid = credit && (!cycleDraft || percentInvalid(minPercent) || percentInvalid(cashFeePercent));
  const plainSide: DebtSide | undefined = plainAmounts ? side : owedOnCard ? 'owe' : undefined;
  const pickSide = (s: DebtSide) => {
    setSideChoice(s);
    setBalance((b) => signedFor(b, s));
    setBalance2((b) => signedFor(b, s));
  };
  const balanceField = (value: string, onValue: (v: string) => void) => ({
    value: plainSide ? unsigned(value) : value,
    onChange: (e: ChangeEvent<HTMLInputElement>) =>
      onValue(plainSide ? signedFor(cleanNumberInput(e.target.value), plainSide) : cleanNumberInput(e.target.value, true)),
  });
  const balanceLabel = (c: string) =>
    t(plainAmounts ? 'debts.amount' : owedOnCard ? 'cards.owedNow' : 'accounts.currentBalance', { currency: c });

  const current = (account && balances?.get(account.id!)) || {};
  // Switching a currency shows the balance the account already has in it (0 for a new one).
  const pickCurrency = (c: string) => {
    setCurrency(c);
    if (account) setBalance(String(current[c] ?? 0));
    if (c === currency2) setCurrency2('');
  };
  const pickCurrency2 = (c: string) => {
    setCurrency2(c);
    setBalance2(account && c ? String(current[c] ?? 0) : '');
  };

  const save = async () => {
    if (!name.trim() || creditInvalid) return;
    // Dropping a currency that transactions use leaves them in it, so make sure that's intended.
    const removed = account ? currenciesOf(account).filter((c) => c !== currency && c !== currency2) : [];
    if (account?.id != null && removed.length) {
      const id = account.id;
      const used =
        (await db.transactions.where('accountId').equals(id).filter((x) => alive(x) && removed.includes(x.currency)).count()) +
        (await db.transactions.where('toAccountId').equals(id).filter((x) => alive(x) && removed.includes(x.toCurrency ?? x.currency)).count());
      if (used) {
        presentAlert({
          header: t('accounts.currencyChangeTitle'),
          message: t('accounts.currencyChangeMessage', { count: used, list: removed.join(', ') }),
          buttons: [
            { text: t('common.cancel'), role: 'cancel' },
            { text: t('accounts.currencyChange'), handler: askHowToRecord },
          ],
        });
        return;
      }
    }
    askHowToRecord();
  };

  /**
   * A balance changed on an existing account: the difference is added as a transaction, so it shows in the lists and
   * counts in the totals, unless the user says the starting balance was wrong. A debt's amount changes by lending and
   * paying back (transfers), so it keeps fixing its starting amount.
   */
  const askHowToRecord = () => {
    const typed = { [currency]: parseNumber(balance) || 0, ...(currency2 ? { [currency2]: parseNumber(balance2) || 0 } : {}) };
    const changes = account?.id != null && !isDebt ? balanceChanges(typed, current) : [];
    if (!changes.length) return void commit();
    const by = changes.map(({ currency: c, diff }) => `${diff > 0 ? '+' : '−'}${money.format(Math.abs(diff), c)}`).join(', ');
    presentAlert({
      header: t('accounts.balanceChangedTitle'),
      message: t('accounts.balanceChangedMessage', { by }),
      buttons: [
        { text: t('common.cancel'), role: 'cancel' },
        { text: t('accounts.fixOpening'), handler: () => void commit() },
        { text: t('accounts.addAdjustment'), handler: () => void commit(changes) },
      ],
    });
  };

  /** Saves the account; with `adjust`, those balance changes are recorded as transactions instead of in the opening balance. */
  const commit = async (adjust: BalanceChange[] = []) => {
    const trimmed = name.trim();
    // The user edits the *current* balance per currency; we store the opening balance that produces it. What counts
    // today depends on whether the account is saved as a credit card (its future charges count at once), so a card
    // switched between debit and credit keeps the balance typed.
    const editingId = account?.id;
    const moved = editingId
      ? movementsOn(
          editingId,
          type === 'card' && !!(credit && cycleDraft),
          await db.transactions.where('accountId').equals(editingId).or('toAccountId').equals(editingId).filter(alive).toArray(),
        )
      : {};
    const adjusted = new Map(adjust.map((c) => [c.currency, c.diff]));
    const openingFor = (cur: string, typed: string) => roundTo((parseNumber(typed) || 0) - (adjusted.get(cur) ?? 0) - (moved[cur] ?? 0), cur);
    const patch = {
      name: account && !account.name && trimmed === accountName(account) ? '' : trimmed,
      type,
      icon,
      color,
      currency,
      currency2: currency2 || undefined,
      initialBalance: openingFor(currency, balance),
      initialBalance2: currency2 ? openingFor(currency2, balance2) : undefined,
      group: group === 'regular' ? undefined : group,
      includeInTotal: totalOn === switchesOnByDefault(group) ? undefined : totalOn,
      showInExpenses: expensesOn === switchesOnByDefault(group) ? undefined : expensesOn,
      // A debt can't be where new income or expenses start.
      defaultFor: isDebt ? undefined : defaultFor,
      keptAt: keptAtSaved,
      credit:
        credit && cycleDraft
          ? {
              limit: optional(limit),
              statementDay,
              // Kept with "days after" too, so an older version of the app still shows a close date.
              dueDay: cycleDraft.dueAfter ? fixedDueDay(cycleDraft, new Date()) : dueDay,
              dueAfter: cycleDraft.dueAfter,
              minPercent: parsePercent(minPercent),
              minAmount: optional(minAmount),
              cashFeePercent: parsePercent(cashFeePercent),
              cashFeeAmount: optional(cashFeeAmount),
            }
          : undefined,
    };
    let id = account?.id;
    if (account && id != null) {
      const records = adjust.length
        ? adjustmentRecords(id, adjust, await db.categories.filter(alive).toArray(), t('accounts.adjustmentNote'), new Date().toISOString(), conv)
        : [];
      const accountId = id;
      await db.transaction('rw', db.accounts, db.transactions, async () => {
        await db.accounts.update(accountId, patch);
        for (const r of records) await db.transactions.add(r);
      });
      // A switch just changed, so it should take effect even if the filter said otherwise before.
      if (countsInTotal(account) !== totalOn || countsInExpenses(account) !== expensesOn) forget(id);
    } else id = await db.accounts.add({ ...patch, order: await db.accounts.count(), createdAt: new Date().toISOString() });
    if (patch.defaultFor && id != null) await keepOneDefault(id, patch.defaultFor);
    onClose();
  };

  // Closes this screen first: its balance fields would be stale after the exchange, and saving them would undo it.
  const exchange = () => {
    onClose();
    openEditor({ type: 'transfer', accountId: account?.id, toAccountId: account?.id });
  };

  /** Archived accounts disappear from lists, pickers and the filter but keep their history. */
  const setArchived = async (archived: boolean) => {
    if (account?.id == null) return;
    await db.accounts.update(account.id, { archived: archived || undefined });
    onClose();
  };

  const remove = async () => {
    if (account?.id == null) return;
    const id = account.id;
    const txs = await db.transactions.where('accountId').equals(id).or('toAccountId').equals(id).filter(alive).toArray();
    // Transfers with other accounts go too, which changes those accounts' balances; archiving keeps them.
    const transfers = txs.filter((x) => x.type === 'transfer' && (x.accountId !== id || x.toAccountId !== id)).length;
    const message = !txs.length
      ? t('accounts.deleteMessage')
      : [t('accounts.deleteUsed', { count: txs.length }), transfers ? t('accounts.deleteTransfers', { count: transfers }) : '']
          .filter(Boolean)
          .join(' ');
    presentAlert({
      header: t('accounts.deleteTitle'),
      message,
      buttons: [
        { text: t('common.cancel'), role: 'cancel' },
        ...(transfers && !account.archived ? [{ text: t('accounts.archive'), handler: () => void setArchived(true) }] : []),
        {
          text: t('common.delete'),
          role: 'destructive',
          handler: async () => {
            await db.transaction('rw', db.accounts, db.transactions, async () => {
              await softDelete(db.transactions, txs.map((x) => x.id!));
              await softDelete(db.accounts, [id]);
            });
            onClose();
          },
        },
      ],
    });
  };

  return (
    <IonModal isOpen={isOpen} onDidDismiss={onClose}>
      <IonHeader>
        <IonToolbar className="b-toolbar">
          <IonButtons slot="start">
            <IonButton onClick={onClose}>{t('common.cancel')}</IonButton>
          </IonButtons>
          <IonTitle>{account ? t('accounts.editTitle') : t('accounts.newTitle')}</IonTitle>
          <IonButtons slot="end">
            <IonButton strong onClick={save} disabled={!name.trim() || creditInvalid}>
              {t('common.save')}
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="b-page" style={{ paddingTop: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
            <div style={{ transform: 'scale(1.6)' }}>
              <Avatar icon={icon} color={color} square />
            </div>
          </div>
          {account && !account.archived && currenciesOf(account).length > 1 && (
            <button className="b-btn b-btn--muted" style={{ width: '100%', marginBottom: 14 }} onClick={exchange}>
              <IonIcon icon={cashOutline} />
              {t('accounts.exchange')}
            </button>
          )}
          <label className="b-field">
            <span>{t('editor.name')}</span>
            <input className="b-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus={!account} />
          </label>
          {!isDebt && (
            <div className="b-field">
              <span>{t('accounts.type')}</span>
              <div className="b-pills" style={{ flexWrap: 'wrap' }}>
                {TYPES.map((x) => (
                  <button
                    key={x.type}
                    className={type === x.type ? 'is-active' : ''}
                    onClick={() => {
                      setType(x.type);
                      setIcon(x.icon);
                    }}
                  >
                    {t(`accountType.${x.type}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!isDebt && type === 'card' && (
            <div className="b-field">
              <span>{t('cards.kind')}</span>
              <div className="b-pills">
                <button className={!isCredit ? 'is-active' : ''} onClick={() => setIsCredit(false)}>
                  {t('cards.debit')}
                </button>
                <button className={isCredit ? 'is-active' : ''} onClick={() => setIsCredit(true)}>
                  {t('cards.credit')}
                </button>
              </div>
            </div>
          )}
          {credit && (
            <>
              <label className="b-field">
                <span>{t('cards.limit', { currency })}</span>
                <input
                  className="b-input b-num"
                  inputMode="decimal"
                  placeholder={t('cards.noLimit')}
                  value={limit}
                  onChange={(e) => setLimit(cleanNumberInput(e.target.value))}
                />
              </label>
              <label className="b-field">
                <span>{t('cards.statementDay')}</span>
                <select className="b-input" value={statementDay} onChange={(e) => setStatementDay(Number(e.target.value))}>
                  {DAYS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
              <div className="b-field">
                <span>{t('cards.dueRule')}</span>
                <div className="b-pills">
                  <button className={dueMode === 'day' ? 'is-active' : ''} onClick={() => setDueMode('day')}>
                    {t('cards.dueRuleDay')}
                  </button>
                  <button className={dueMode === 'after' ? 'is-active' : ''} onClick={() => setDueMode('after')}>
                    {t('cards.dueRuleAfter')}
                  </button>
                </div>
              </div>
              {dueMode === 'day' ? (
                <label className="b-field">
                  <span>{t('cards.dueDay')}</span>
                  <select className="b-input" value={dueDay} onChange={(e) => setDueDay(Number(e.target.value))}>
                    {DAYS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="b-field">
                  <span>{t('cards.dueAfter')}</span>
                  <input
                    className="b-input b-num"
                    inputMode="numeric"
                    value={dueAfter}
                    onChange={(e) => setDueAfter(cleanNumberInput(e.target.value))}
                  />
                </label>
              )}
              <div className={`b-field-hint ${tooManyDays ? 'b-expense' : ''}`}>
                {tooManyDays
                  ? t('cards.dueAfterTooMany')
                  : cycleDraft
                    ? `${t('cards.upToDays', { count: interestFree(cycleDraft, new Date()).best.days })} ${dueMode === 'day' ? t('cards.daysHint') : ''}`.trim()
                    : t('cards.dueAfterRange', { max: MAX_DUE_AFTER })}
              </div>
              <RuleFields
                label={t('cards.minPercent')}
                atLeast={t('cards.atLeast', { currency })}
                hint={percentInvalid(minPercent) ? t('cards.percentRange') : t('cards.minHint')}
                invalid={percentInvalid(minPercent)}
                percent={[minPercent, setMinPercent]}
                amount={[minAmount, setMinAmount]}
              />
              <RuleFields
                label={t('cards.cashFeePercent')}
                atLeast={t('cards.atLeast', { currency })}
                hint={percentInvalid(cashFeePercent) ? t('cards.percentRange') : t('cards.cashFeeHint')}
                invalid={percentInvalid(cashFeePercent)}
                percent={[cashFeePercent, setCashFeePercent]}
                amount={[cashFeeAmount, setCashFeeAmount]}
              />
            </>
          )}
          <div className="b-field">
            <span>{t('accounts.group')}</span>
            <div className="b-pills">
              {GROUPS.map((g) => (
                <button key={g} className={group === g ? 'is-active' : ''} onClick={() => setGroup(g)}>
                  {t(`accounts.groups.${g}`)}
                </button>
              ))}
            </div>
            <div className="b-muted" style={{ fontSize: 12.5, margin: '6px 4px 0' }}>{t(`accounts.groupHint.${group}`)}</div>
          </div>
          {group === 'savings' && keepers.length > 0 && (
            <div className="b-field">
              <span>{t('accounts.keptAt')}</span>
              <div className="b-pills b-pills--wrap">
                <button className={!keptAtSaved ? 'is-active' : ''} onClick={() => setKeptAt('')}>
                  {t('accounts.keptAtNowhere')}
                </button>
                {keepers.map((a) => (
                  <button key={a.id} className={keptAtSaved === a.id ? 'is-active' : ''} onClick={() => setKeptAt(a.id!)}>
                    {accountName(a)}
                  </button>
                ))}
              </div>
              <div className="b-muted" style={{ fontSize: 12.5, margin: '6px 4px 0' }}>{t('accounts.keptAtHint')}</div>
            </div>
          )}
          <div className="b-field">
            <IonToggle justify="space-between" checked={totalOn} onIonChange={(e) => setIncludeInTotal(e.detail.checked)}>
              {t('accounts.includeInTotal')}
            </IonToggle>
            <div className="b-muted" style={{ fontSize: 12.5, margin: '6px 4px 0' }}>{t('accounts.includeInTotalHint')}</div>
          </div>
          <div className="b-field">
            <IonToggle justify="space-between" checked={expensesOn} onIonChange={(e) => setShowInExpenses(e.detail.checked)}>
              {t('accounts.showInExpenses')}
            </IonToggle>
            <div className="b-muted" style={{ fontSize: 12.5, margin: '6px 4px 0' }}>{t('accounts.showInExpensesHint')}</div>
          </div>
          {!isDebt && (
            <div className="b-field">
              <span>{t('accounts.defaultFor')}</span>
              <div className="b-pills">
                {DEFAULT_OPTIONS.map((o) => (
                  <button key={o.label} className={defaultFor === o.value ? 'is-active' : ''} onClick={() => setDefaultFor(o.value)}>
                    {t(o.label)}
                  </button>
                ))}
              </div>
              <div className="b-muted" style={{ fontSize: 12.5, margin: '6px 4px 0' }}>{t('accounts.defaultForHint')}</div>
            </div>
          )}
          {plainAmounts && (
            <div className="b-field">
              <span>{t('debts.side')}</span>
              <div className="b-pills">
                {DEBT_SIDES.map((s) => (
                  <button key={s} className={side === s ? 'is-active' : ''} onClick={() => pickSide(s)}>
                    {t(`debts.sides.${s}`)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="b-field-row">
            <label className="b-field">
              <span>{t('accounts.currency')}</span>
              <select className="b-input" value={currency} onChange={(e) => pickCurrency(e.target.value)}>
                {currencyOptions(currency).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="b-field">
              <span>{balanceLabel(currency)}</span>
              <input className="b-input b-num" inputMode="decimal" placeholder="0" {...balanceField(balance, setBalance)} />
            </label>
          </div>
          <div className="b-field-row">
            <label className="b-field">
              <span>{t('accounts.currency2')}</span>
              <select className="b-input" value={currency2} onChange={(e) => pickCurrency2(e.target.value)}>
                <option value="">{t('accounts.none')}</option>
                {currencyOptions(currency2).filter((c) => c !== currency).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
            {currency2 && (
              <label className="b-field">
                <span>{balanceLabel(currency2)}</span>
                <input className="b-input b-num" inputMode="decimal" placeholder="0" {...balanceField(balance2, setBalance2)} />
              </label>
            )}
          </div>
          {[currency, currency2].filter((c) => c && c !== base).map((c) => (
            <div key={c} className="b-field">
              <span>{t('accounts.rate')}</span>
              <RateInput currency={c} />
            </div>
          ))}
          {account && (
            <div className="b-manage">
              <IonButton expand="block" fill="clear" color="medium" onClick={() => setArchived(!account.archived)}>
                {account.archived ? t('accounts.restore') : t('accounts.archive')}
              </IonButton>
              <IonButton expand="block" fill="clear" color="danger" onClick={remove}>
                {t('accounts.delete')}
              </IonButton>
            </div>
          )}
          <IconColorPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
        </div>
      </IonContent>
    </IonModal>
  );
}

type Typed = [string, (typed: string) => void];

/** A card rule typed as a percent with a lowest amount, both optional, and a hint under them (red when `invalid`). */
function RuleFields({
  label, atLeast, hint, invalid, percent, amount,
}: { label: string; atLeast: string; hint: string; invalid: boolean; percent: Typed; amount: Typed }) {
  const field = (text: string, [value, set]: Typed) => (
    <label className="b-field">
      <span>{text}</span>
      <input className="b-input b-num" inputMode="decimal" placeholder="0" value={value} onChange={(e) => set(cleanNumberInput(e.target.value))} />
    </label>
  );
  return (
    <>
      <div className="b-field-row b-field-row--even">
        {field(label, percent)}
        {field(atLeast, amount)}
      </div>
      <div className={`b-field-hint ${invalid ? 'b-expense' : ''}`}>{hint}</div>
    </>
  );
}
