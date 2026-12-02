import { useState } from 'react';
import { IonIcon, IonModal } from '@ionic/react';
import { closeOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { useMoney } from '@/core/contexts/SettingsContext';
import { db } from '@/core/db/db';
import { useAccounts, useBalances, useNames } from '@/core/db/hooks';
import { roundTo } from '@/core/utils/currency';
import { canKeep, canKeepPart } from '@/core/utils/keptAt';
import { cleanNumberInput, parseNumber } from '@/core/utils/number';
import MoneyText from '@/shared/components/MoneyText';
import type { Account, KeptPart } from '@/shared/models';

interface Props {
  /** The savings (or investment) account whose money is placed; null keeps the sheet closed. */
  account: Account | null;
  onClose(): void;
}

/**
 * Where a savings account's money really is: a fixed amount at each of some everyday accounts, and the rest at one of
 * them (or nowhere). Those accounts' balances on the Accounts page then include it. Nothing is moved.
 */
export default function KeptAtSheet({ account, onClose }: Props) {
  const { t } = useTranslation();
  const money = useMoney();
  const { accountName } = useNames();
  const accounts = useAccounts() ?? [];
  const balances = useBalances();
  // Amounts typed per account, and where the rest goes ('' = nowhere); filled from the account each time it opens.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [rest, setRest] = useState('');

  const cur = account?.currency ?? '';
  const balance = account ? balances?.get(account.id!)?.[cur] ?? 0 : 0;
  const partAccounts = account ? accounts.filter((a) => canKeepPart(a, account)) : [];
  const restAccounts = account ? accounts.filter((a) => canKeep(a, account)) : [];
  const amountOf = (id: string) => Math.max(parseNumber(typed[id] ?? '') || 0, 0);
  const parted = roundTo(partAccounts.reduce((s, a) => s + amountOf(a.id!), 0), cur || 'EGP');
  const left = roundTo(balance - parted, cur || 'EGP');

  const load = () => {
    if (!account) return;
    const parts = new Map((account.keptParts ?? []).map((p) => [p.accountId, p.amount]));
    setTyped(Object.fromEntries([...parts].map(([id, n]) => [id, String(n)])));
    setRest(account.keptAt ?? '');
  };

  const save = async () => {
    if (!account) return;
    const keptParts: KeptPart[] = partAccounts
      .map((a) => ({ accountId: a.id!, amount: roundTo(amountOf(a.id!), cur) }))
      .filter((p) => p.amount > 0);
    const keptAt = restAccounts.some((a) => a.id === rest) ? rest : undefined;
    await db.accounts.update(account.id!, { keptParts: keptParts.length ? keptParts : undefined, keptAt });
    onClose();
  };

  const amount = (n: number) => <MoneyText currency={cur} text={money.plain(n, cur)} />;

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
          <div className="b-combine__net">
            <span>{t('kept.balance')}</span>
            <strong className="b-num">{amount(balance)}</strong>
          </div>
          <p className="b-muted b-keptsheet__hint">{t('kept.hint')}</p>

          {partAccounts.length === 0 ? (
            <p className="b-muted">{t('kept.noBanks', { currency: cur })}</p>
          ) : (
            <>
              <div className="b-section-title">{t('kept.parts')}</div>
              {partAccounts.map((a) => (
                <label key={a.id} className="b-keptsheet__row">
                  <span>{accountName(a)}</span>
                  <input
                    className="b-input b-num"
                    inputMode="decimal"
                    placeholder="0"
                    value={typed[a.id!] ?? ''}
                    onChange={(e) => setTyped((m) => ({ ...m, [a.id!]: cleanNumberInput(e.target.value) }))}
                  />
                </label>
              ))}
              <div className={`b-keptsheet__left b-num ${left < 0 ? 'b-expense' : ''}`}>
                {left < 0 ? t('kept.tooMuch') : t('kept.left')} {amount(Math.abs(left))}
              </div>

              <div className="b-section-title">{t('kept.rest')}</div>
              <div className="b-pills b-pills--wrap">
                <button className={!rest ? 'is-active' : ''} onClick={() => setRest('')}>
                  {t('kept.restNowhere')}
                </button>
                {restAccounts.map((a) => (
                  <button key={a.id} className={rest === a.id ? 'is-active' : ''} onClick={() => setRest(a.id!)}>
                    {accountName(a)}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="b-sheet__foot">
          <button className="b-btn b-btn--muted" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button className="b-btn b-btn--primary" onClick={() => void save()} disabled={left < 0}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </IonModal>
  );
}
