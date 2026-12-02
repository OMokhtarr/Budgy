import { useState, type CSSProperties } from 'react';
import { IonIcon, IonModal } from '@ionic/react';
import { businessOutline, closeOutline } from 'ionicons/icons';
import { useTranslation } from 'react-i18next';
import { useAccountFilter } from '@/core/contexts/AccountFilterContext';
import { selectedByDefault } from '@/core/utils/accountFilter';
import { accountSections } from '@/core/utils/defaultAccount';
import { useMoney } from '@/core/contexts/SettingsContext';
import { useAccounts, useBalances, useNames } from '@/core/db/hooks';
import { currenciesOf, groupOf } from '@/core/utils/currency';
import { filterIcon, iconFor } from '@/shared/icons';
import MoneyText from '@/shared/components/MoneyText';
import type { Account, AccountGroup } from '@/shared/models';
import { canPlace, shownAmounts } from '@/core/utils/keptAt';
import KeptAtSheet from './KeptAtSheet';

const GROUPS: AccountGroup[] = ['regular', 'savings', 'debt'];

/** Bottom sheet for choosing which accounts the app shows (balance, categories, transactions, overview). */
export default function AccountsFilterSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const money = useMoney();
  const { accountName } = useNames();
  const accounts = useAccounts();
  const balances = useBalances();
  const { selected, setSelected } = useAccountFilter();
  // Changes are only applied on Done; the draft starts from the current selection each time the sheet opens.
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [placing, setPlacing] = useState<Account | null>(null);

  const toggle = (id: string) =>
    setDraft((d) => {
      const next = new Set(d);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const reset = () => setDraft(new Set((accounts ?? []).filter(selectedByDefault).map((a) => a.id!)));
  const done = () => {
    setSelected(draft);
    onClose();
  };

  // A bank's balance includes the savings kept at it, as on the Accounts page.
  const shown = (a: Account) => shownAmounts(a, accounts ?? [], balances);

  // A balance line for each currency the account holds; a savings account or investment also says where it's kept.
  const chip = (a: Account) =>
    canPlace(a) ? (
      <div key={a.id} className="b-acchip-wrap">
        {toggleChip(a)}
        <button className="b-acchip__kept" style={{ '--c': a.color } as CSSProperties} onClick={() => setPlacing(a)} aria-label={t('kept.button')}>
          <IonIcon icon={businessOutline} />
        </button>
      </div>
    ) : (
      toggleChip(a)
    );
  const toggleChip = (a: Account) => (
    <button
      key={a.id}
      className={`b-acchip ${draft.has(a.id!) ? 'is-on' : ''}`}
      style={{ '--c': a.color } as CSSProperties}
      onClick={() => toggle(a.id!)}
      aria-pressed={draft.has(a.id!)}
    >
      <IonIcon icon={iconFor(a.icon)} />
      <span className="b-acchip__text">
        <strong>{accountName(a)}</strong>
        {currenciesOf(a).map((c) => (
          <MoneyText key={c} currency={c} text={money.plain(shown(a)[c] ?? 0, c)} />
        ))}
      </span>
    </button>
  );

  return (
    <IonModal
      className="b-sheet-modal"
      isOpen={isOpen}
      breakpoints={[0, 1]}
      initialBreakpoint={1}
      handle={false}
      onWillPresent={() => setDraft(new Set(selected))}
      onDidDismiss={onClose}
    >
      <div className="b-sheet">
        <div className="b-sheet__head">
          <button className="b-iconbtn" onClick={onClose} aria-label={t('common.close')}>
            <IonIcon icon={closeOutline} />
          </button>
          <h2>{t('filter.title')}</h2>
        </div>

        <div className="b-sheet__body">
          {GROUPS.map((g) => {
            const list = (accounts ?? []).filter((a) => groupOf(a) === g);
            if (!list.length) return null;
            const { main, byType } = accountSections(list);
            return (
              <div key={g}>
                <div className="b-section-title">{t(`filter.group.${g}`)}</div>
                {main.length > 0 && <div className="b-chipgrid">{main.map(chip)}</div>}
                {byType.map(([type, accountsOfType]) => (
                  <div key={type}>
                    <div className="b-subhead">
                      <span>{t(`accountTypes.${type}`)}</span>
                      <span className="b-subhead__line" />
                    </div>
                    <div className="b-chipgrid">{accountsOfType.map(chip)}</div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>

        <div className="b-sheet__foot">
          <button className="b-btn b-btn--muted" onClick={reset}>
            {t('filter.reset')}
          </button>
          <button className="b-btn b-btn--primary" onClick={done} disabled={draft.size === 0}>
            <IonIcon icon={filterIcon} />
            {t('filter.done')}
          </button>
        </div>
      </div>
      <KeptAtSheet account={placing} onClose={() => setPlacing(null)} />
    </IonModal>
  );
}
