import { useMemo, useState } from 'react';
import { IonButton, IonContent, IonHeader, IonIcon, IonPage, IonToolbar } from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { useHistory } from 'react-router-dom';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { usePeriod } from '@/core/contexts/PeriodContext';
import { useConverter, useMoney } from '@/core/contexts/SettingsContext';
import { useTxEditor } from '@/core/contexts/TxEditorContext';
import { useAccountFilter, useFilteredTransactionsInRange } from '@/core/contexts/AccountFilterContext';
import { alive, db, reorderAccounts, reorderCategories } from '@/core/db/db';
import { totalsOf, useAccounts, useCategories, useNames } from '@/core/db/hooks';
import { filterAccountFor, splitMainAccounts } from '@/core/utils/defaultAccount';
import { budgetInBase, categoryAmounts, currencyOfCategory } from '@/core/utils/categoryCurrency';
import AppHeader from '@/shared/components/AppHeader';
import PeriodBar from '@/shared/components/PeriodBar';
import { usePeriodSwipe } from '@/shared/hooks/useSwipe';
import { useFitHeight } from '@/shared/hooks/useFitHeight';
import { useDragReorder } from '@/shared/hooks/useDragReorder';
import { useLongPress } from '@/shared/hooks/useLongPress';
import Donut from '@/shared/components/Donut';
import Bubble from '@/shared/components/Bubble';
import MoneyText from '@/shared/components/MoneyText';
import { doneIcon, editIcon } from '@/shared/icons';
import AccountEditModal from '@/features/accounts/AccountEditModal';
import CategoryEditModal from './CategoryEditModal';
import type { TransactionsLocationState } from '@/features/transactions/TransactionsPage';
import type { Account, Amounts, Category, Flow } from '@/shared/models';
import { useRevealWhen } from '@/shared/splash';
import { tourAttr } from '@/features/onboarding/tourCatalog';
import { usePageTour } from '@/features/onboarding/usePageTour';

/**
 * Main screen, 1Money-style: categories arranged around a donut of the period's spending.
 * Tap a category to add a transaction to it; hold it to see its transactions. Accounts with "Display in
 * expenses" on (but Cash In and Cash Out) follow as square tiles: tap one to send it money. Each tile shows the money moved to it in
 * the period; for savings that counts as spending, for a debt only what you lend, for an everyday account none. In
 * edit mode, hold a category or an account and drag it to move it. The page shrinks to fit the screen, so it doesn't scroll.
 */
export default function CategoriesPage() {
  const { t } = useTranslation();
  const money = useMoney();
  const conv = useConverter();
  const openEditor = useTxEditor();
  const { accountName, categoryName } = useNames();
  const { tiles, selected, isDefault } = useAccountFilter();
  const { range, mode } = usePeriod();
  const contentRef = usePeriodSwipe();
  const { pageRef, overflows } = useFitHeight(contentRef);

  const [kind, setKind] = useState<Flow>('expense');
  const [editMode, setEditMode] = useState(false);
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [editingAccount, setEditingAccount] = useState<Account | null>(null);

  const categories = useCategories(kind);
  // While a category is dragged the grid shows the order it would drop into.
  const { order, dragging, itemProps } = useDragReorder(
    (categories ?? []).map((c) => c.id!),
    (ids) => void reorderCategories(ids),
    editMode,
  );
  const byId = new Map((categories ?? []).map((c) => [c.id!, c]));
  const shown = order.map((id) => byId.get(id)).filter((c): c is Category => !!c);
  const archived = (useCategories(kind, true) ?? []).filter((c) => c.archived);
  const txs = useFilteredTransactionsInRange(range);
  const totals = useMemo(() => totalsOf(txs, conv, tiles), [txs, conv, tiles]);

  const accounts = useAccounts();
  useRevealWhen(!!categories && !!txs && !!accounts);
  usePageTour(['categories'], { ready: !!categories && !!txs && !!accounts });
  // Accounts with "Display in expenses" on have a tile, except Cash In and Cash Out; only savings and lending to debts are spending.
  const tileAccounts = splitMainAccounts(accounts ?? [])[1].filter((a) => tiles.tileIds.has(a.id!) || tiles.everydayIds.has(a.id!));
  // Account tiles are dragged among themselves, the same way as the categories.
  const { order: accountOrder, dragging: draggingAccount, itemProps: accountProps } = useDragReorder(
    tileAccounts.map((a) => a.id!),
    (ids) => void reorderAccounts(ids),
    editMode,
  );
  const accountById = new Map(tileAccounts.map((a) => [a.id!, a]));
  const shownAccounts = accountOrder.map((id) => accountById.get(id)).filter((a): a is Account => !!a);
  const isSpending = (a: Account) => tiles.tileIds.has(a.id!);
  const sentTo = (a: Account) => totals.byTile.get(a.id!)?.value ?? 0;

  const isExpense = kind === 'expense';
  const slices = [
    ...(categories ?? []).map((c) => ({ value: totals.byCategory[kind].get(c.id!) ?? 0, color: c.color })),
    ...(isExpense ? tileAccounts.filter(isSpending).map((a) => ({ value: sentTo(a), color: a.color })) : []),
  ];

  // A total in each currency it was made in (main currency first); "EGP 0" when there is nothing yet.
  const amountLines = (amounts: Amounts | undefined, emptyCurrency: string) => {
    const lines = Object.entries(amounts ?? {})
      .filter(([, n]) => n !== 0)
      .sort(([a], [b]) => (a === conv.base ? -1 : b === conv.base ? 1 : a.localeCompare(b)));
    return (lines.length ? lines : [[emptyCurrency, 0] as [string, number]]).map(([cur, n]) => (
      <span key={cur} className="b-bubble__line">
        <MoneyText currency={cur} text={money.plain(n, cur)} />
      </span>
    ));
  };

  // A new transaction starts on the account picked in the filter; with several picked, on the one last
  // written from. With the filter untouched, the editor picks its usual default.
  const tap = async (c: Category) => {
    if (editMode) return setEditing(c);
    const picked = isDefault ? [] : (accounts ?? []).filter((a) => selected.has(a.id!));
    const ids = picked.map((a) => a.id!);
    const txs = picked.length > 1 ? await db.transactions.where('accountId').anyOf(ids).filter(alive).toArray() : [];
    openEditor({ type: kind, categoryId: c.id, accountId: filterAccountFor(picked, kind, txs) });
  };

  // Holding a category opens the Transactions tab filtered to it. In edit mode holding drags it instead.
  const history = useHistory();
  const holdOrTap = useLongPress<Category>(
    (c) => {
      Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
      history.push('/transactions', { categoryId: c.id } satisfies TransactionsLocationState);
    },
    (c) => void tap(c),
  );

  return (
    <IonPage>
      <IonHeader className="ion-no-border">
        <AppHeader
          end={
            <IonButton {...tourAttr('categories.edit')} onClick={() => setEditMode((v) => !v)} aria-label={editMode ? t('common.done') : t('common.edit')}>
              <IonIcon slot="icon-only" icon={editMode ? doneIcon : editIcon} />
            </IonButton>
          }
        />
        <IonToolbar className="b-toolbar" {...tourAttr('categories.period')}>
          <PeriodBar />
        </IonToolbar>
      </IonHeader>

      <IonContent ref={contentRef} scrollY={overflows}>
        <div ref={pageRef} className="b-page b-catpage">
          {editMode && <p className="b-muted" style={{ textAlign: 'center', fontSize: 13, margin: '4px 0 6px' }}>{t('categories.editHint')}</p>}

          <div className={`b-catgrid ${editMode ? 'b-catgrid--edit' : ''}`}>
            {/* Tapping the middle switches between expense and income categories. */}
            <button
              className="b-catgrid__center"
              {...tourAttr('categories.center')}
              onClick={() => setKind(isExpense ? 'income' : 'expense')}
              aria-label={t('categories.switchKind')}
            >
              <Donut slices={slices} size={200} thickness={11}>
                <div className="b-catgrid__label">{isExpense ? t('type.expenses') : t('type.incomes')}</div>
                <div className={`b-catgrid__main b-num ${isExpense ? 'b-expense' : 'b-income'}`}>
                  <MoneyText currency={conv.base} text={money.plain(isExpense ? totals.expense : totals.income)} />
                </div>
                <div className={`b-catgrid__sub b-num ${isExpense ? 'b-income' : 'b-expense'}`}>
                  <MoneyText currency={conv.base} text={money.plain(isExpense ? totals.income : totals.expense)} />
                </div>
              </Donut>
            </button>

            {shown.map((c) => {
              const spent = totals.byCategory[kind].get(c.id!) ?? 0;
              const budget = isExpense && mode === 'month' ? budgetInBase(c, conv) : undefined;
              const progress = budget ? Math.max(0, spent) / budget : undefined;
              return (
                <Bubble
                  key={c.id}
                  name={categoryName(c)}
                  icon={c.icon}
                  color={c.color}
                  amount={amountLines(categoryAmounts(c, totals.byCategoryCur[kind].get(c.id!), conv), currencyOfCategory(c, conv.base))}
                  progress={progress}
                  muted={spent === 0 && !editMode}
                  dragging={dragging === c.id}
                  {...tourAttr('categories.bubble')}
                  {...(editMode ? { onClick: () => void tap(c), ...itemProps(c.id!) } : holdOrTap(c))}
                />
              );
            })}

            {editMode && (
              <Bubble name={t('categories.add')} icon="other" color="" variant="add" amount="" onClick={() => setEditing('new')} />
            )}

            {isExpense &&
              shownAccounts.map((a, i) => (
                <Bubble
                  key={a.id}
                  className={i === 0 ? 'b-catgrid__first-account' : undefined}
                  square
                  name={accountName(a)}
                  icon={a.icon}
                  color={a.color}
                  amount={amountLines(totals.byTile.get(a.id!)?.amounts, a.currency)}
                  muted={sentTo(a) === 0 && !editMode}
                  onClick={() => (editMode ? setEditingAccount(a) : openEditor({ type: 'transfer', toAccountId: a.id }))}
                  dragging={draggingAccount === a.id}
                  {...accountProps(a.id!)}
                />
              ))}
          </div>

          {editMode && archived.length > 0 && (
            <>
              <div className="b-section-title">{t('categories.archived')}</div>
              <div className="b-catgrid b-archived">
                {archived.map((c) => (
                  <Bubble key={c.id} name={categoryName(c)} icon={c.icon} color={c.color} muted onClick={() => setEditing(c)} />
                ))}
              </div>
            </>
          )}
        </div>
      </IonContent>

      <CategoryEditModal
        isOpen={editing != null}
        category={editing === 'new' ? undefined : editing ?? undefined}
        kind={kind}
        onClose={() => setEditing(null)}
      />
      <AccountEditModal isOpen={editingAccount != null} account={editingAccount ?? undefined} onClose={() => setEditingAccount(null)} />
    </IonPage>
  );
}
