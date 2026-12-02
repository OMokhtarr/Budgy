import { useState } from 'react';
import { IonIcon, IonModal } from '@ionic/react';
import { closeOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { useMoney } from '@/core/contexts/SettingsContext';
import { db } from '@/core/db/db';
import { useAccounts, useBalances, useNames } from '@/core/db/hooks';
import { currenciesOf, roundTo } from '@/core/utils/currency';
import { canKeep } from '@/core/utils/keptAt';
import { cleanNumberInput, parseNumber } from '@/core/utils/number';
import MoneyText from '@/shared/components/MoneyText';
import type { Account, KeptPart } from '@/shared/models';

interface Props {
  /** The savings (or investment) account whose money is placed; null keeps the sheet closed. */
  account: Account | null;
  onClose(): void;
}

/** Where the amount typed for `accountId` in `currency` is in the form. */
const keyOf = (currency: string, accountId: string) => `${currency} ${accountId}`;

/**
 * Where a savings account's money really is, each of its currencies on its own: a fixed amount at each of some everyday
 * accounts holding it. Those accounts' balances then include it; the rest stays with the savings account. Nothing is moved.
 */
export default function KeptAtSheet({ account, onClose }: Props) {
  const { t } = useTranslation();
  const money = useMoney();
  const { accountName } = useNames();
  const accounts = useAccounts() ?? [];
  const balances = useBalances();
  // Amounts typed per currency and account; filled from the account each time it opens.
  const [typed, setTyped] = useState<Record<string, string>>({});

  const currencies = account ? currenciesOf(account) : [];
  const balanceOf = (cur: string) => (account ? balances?.get(account.id!)?.[cur] ?? 0 : 0);
  const holders = (cur: string) => (account ? accounts.filter((a) => canKeep(a, account, cur)) : []);
  const amountOf = (cur: string, id: string) => Math.max(parseNumber(typed[keyOf(cur, id)] ?? '') || 0, 0);
  const leftOf = (cur: string) => roundTo(balanceOf(cur) - holders(cur).reduce((s, a) => s + amountOf(cur, a.id!), 0), cur);
  const tooMuch = currencies.some((c) => leftOf(c) < 0);

  const load = () => {
    if (!account) return;
    const main = account.currency;
    setTyped(Object.fromEntries((account.keptParts ?? []).map((p) => [keyOf(p.currency ?? main, p.accountId), String(p.amount)])));
  };

  const save = async () => {
    if (!account) return;
    const keptParts: KeptPart[] = currencies.flatMap((cur) =>
      holders(cur)
        .map((a) => ({
          accountId: a.id!,
          amount: roundTo(amountOf(cur, a.id!), cur),
          ...(cur === account.currency ? {} : { currency: cur }),
        }))
        .filter((p) => p.amount > 0),
    );
    // Also clears where the rest was kept, which is no longer set.
    await db.accounts.update(account.id!, { keptParts: keptParts.length ? keptParts : undefined, keptRest: undefined, keptAt: undefined });
    onClose();
  };

  const amount = (n: number, cur: string) => <MoneyText currency={cur} text={money.plain(n, cur)} />;

  const section = (cur: string) => {
    const list = holders(cur);
    const left = leftOf(cur);
    return (
      <div key={cur} className="b-keptsheet__cur">
        {currencies.length > 1 && (
          <div className="b-keptsheet__curhead">
            <span>{t('kept.inCurrency', { currency: cur })}</span>
            <strong className="b-num">{amount(balanceOf(cur), cur)}</strong>
          </div>
        )}
        {list.length === 0 ? (
          <p className="b-muted b-keptsheet__hint">{t('kept.noBanks', { currency: cur })}</p>
        ) : (
          <>
            <div className="b-section-title">{t('kept.parts')}</div>
            {list.map((a) => (
              <label key={a.id} className="b-keptsheet__row">
                <span>{accountName(a)}</span>
                <input
                  className="b-input b-num"
                  inputMode="decimal"
                  placeholder="0"
                  aria-label={`${accountName(a)} ${cur}`}
                  value={typed[keyOf(cur, a.id!)] ?? ''}
                  onChange={(e) => setTyped((m) => ({ ...m, [keyOf(cur, a.id!)]: cleanNumberInput(e.target.value) }))}
                />
              </label>
            ))}
            <div className={`b-keptsheet__left b-num ${left < 0 ? 'b-expense' : ''}`}>
              {left < 0 ? t('kept.tooMuch') : t('kept.left')} {amount(Math.abs(left), cur)}
            </div>
          </>
        )}
      </div>
    );
  };

  return (
    <IonModal
      className="b-sheet-modal"
      isOpen={account != null}
      breakpoints={[0, 1]}
      initialBreakpoint={1}
      handle={false}
      onWillPresent={load}
      onDidDismiss={onClose}
    >
      <div className="b-sheet b-keptsheet">
        <div className="b-sheet__head">
          <button className="b-iconbtn" onClick={onClose} aria-label={t('common.close')}>
            <IonIcon icon={closeOutline} />
          </button>
          <h2>{t('kept.title', { name: account ? accountName(account) : '' })}</h2>
        </div>
        <div className="b-sheet__body">
          {currencies.length === 1 && (
            <div className="b-combine__net">
              <span>{t('kept.balance')}</span>
              <strong className="b-num">{amount(balanceOf(currencies[0]), currencies[0])}</strong>
            </div>
          )}
          <p className="b-muted b-keptsheet__hint">{t('kept.hint')}</p>
          {currencies.map(section)}
        </div>
        <div className="b-sheet__foot">
          <button className="b-btn b-btn--muted" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="b-btn b-btn--primary" onClick={() => void save()} disabled={tooMuch}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </IonModal>
  );
}
