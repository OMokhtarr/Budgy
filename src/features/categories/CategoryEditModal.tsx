import { useEffect, useState } from 'react';
import {
  IonButton, IonButtons, IonContent, IonHeader, IonModal, IonTitle, IonToolbar, useIonAlert, useIonToast,
} from '@ionic/react';
import { useTranslation } from 'react-i18next';
import { alive, db, nextCategoryOrder, softDelete } from '@/core/db/db';
import { useNames } from '@/core/db/hooks';
import { CURRENCIES, useConverter, useSettings } from '@/core/contexts/SettingsContext';
import { roundTo } from '@/core/utils/currency';
import { cleanNumberInput, parseNumber } from '@/core/utils/number';
import { cleanSubcategories } from '@/core/utils/subcategories';
import IconColorPicker from '@/shared/components/IconColorPicker';
import Avatar from '@/shared/components/Avatar';
import { usesOfOtherFlow } from './kindInUse';
import SubcategoriesField from './SubcategoriesField';
import type { Category, CategoryKind, Flow, Subcategory } from '@/shared/models';

interface Props {
  isOpen: boolean;
  category?: Category;
  /** Kind for a new category: the tab it was created from. */
  kind: Flow;
  onClose: () => void;
}

const KINDS: CategoryKind[] = ['expense', 'income', 'both'];

export default function CategoryEditModal({ isOpen, category, kind, onClose }: Props) {
  const { t } = useTranslation();
  const { currency: base } = useSettings();
  const conv = useConverter();
  const { categoryName } = useNames();
  const [presentAlert] = useIonAlert();
  const [presentToast] = useIonToast();

  const [name, setName] = useState('');
  const [icon, setIcon] = useState('cart');
  const [color, setColor] = useState('#10b981');
  const [budget, setBudget] = useState('');
  /** The category's own currency; '' follows the main one. */
  const [catCurrency, setCatCurrency] = useState('');
  const [catKind, setCatKind] = useState<CategoryKind>(kind);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setName(category ? categoryName(category) : '');
    setIcon(category?.icon ?? (kind === 'income' ? 'briefcase' : 'cart'));
    setColor(category?.color ?? '#10b981');
    setBudget(category?.budget ? String(category.budget) : '');
    setCatCurrency(category?.currency && category.currency !== base ? category.currency : '');
    setCatKind(category?.kind ?? kind);
    setSubcategories(category?.subcategories ?? []);
  }, [isOpen, category, kind, categoryName, base]);

  const hasBudget = catKind !== 'income';
  const shownCurrency = catCurrency || base;
  // The main currency, then the rest; a currency from a restored backup stays on offer.
  const currencyChoices = [...new Set([...(catCurrency ? [catCurrency] : []), ...CURRENCIES])].filter((c) => c !== base);

  /** Picks the category's currency; a budget already typed is converted to it when the rate is known. */
  const pickCurrency = (next: string) => {
    const b = parseNumber(budget);
    const to = next || base;
    const converted = b > 0 ? conv.convert(b, shownCurrency, to) : undefined;
    if (converted != null) setBudget(String(roundTo(converted, to)));
    setCatCurrency(next);
  };

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const b = parseNumber(budget);
    // Narrowing to expense-only or income-only isn't allowed while transactions of the other type use it.
    if (category?.id != null && catKind !== 'both' && catKind !== category.kind) {
      const used = await usesOfOtherFlow(category.id, catKind);
      if (used) {
        const other = catKind === 'expense' ? 'income' : 'expense';
        presentToast({ message: t('categories.kindInUse', { count: used, type: t(`type.${other}`) }), duration: 3500, position: 'top', color: 'medium' });
        return;
      }
    }
    const subs = cleanSubcategories(subcategories, category?.subcategories);
    const patch = {
      // keep built-in categories translatable unless the user actually renamed them
      name: category && trimmed === categoryName(category) && category.key ? category.name : trimmed,
      icon,
      color,
      kind: catKind,
      budget: hasBudget && b > 0 ? b : undefined,
      currency: catCurrency && catCurrency !== base ? catCurrency : undefined,
      subcategories: subs.length ? subs : undefined,
    };
    if (category?.id != null) {
      await db.categories.update(category.id, patch);
    } else {
      await db.categories.add({ ...patch, order: await nextCategoryOrder() });
    }
    onClose();
  };

  /** Archived categories disappear from the grid and pickers but keep their transactions. */
  const setArchived = async (archived: boolean) => {
    if (category?.id == null) return;
    await db.categories.update(category.id, { archived: archived || undefined });
    onClose();
  };

  const remove = async () => {
    if (category?.id == null) return;
    const used = await db.transactions.where('categoryId').equals(category.id).filter(alive).count();
    presentAlert({
      header: t('categories.deleteTitle'),
      message: used ? t('categories.deleteUsed', { count: used }) : t('categories.deleteMessage'),
      buttons: [
        { text: t('common.cancel'), role: 'cancel' },
        {
          text: t('common.delete'),
          role: 'destructive',
          handler: async () => {
            if (used) await db.categories.update(category.id!, { archived: true });
            else await softDelete(db.categories, [category.id!]);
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
          <IonTitle>{category ? t('categories.editTitle') : t(kind === 'expense' ? 'categories.newExpense' : 'categories.newIncome')}</IonTitle>
          <IonButtons slot="end">
            <IonButton strong onClick={save} disabled={!name.trim()}>
              {t('common.save')}
            </IonButton>
          </IonButtons>
        </IonToolbar>
      </IonHeader>
      <IonContent>
        <div className="b-page" style={{ paddingTop: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
            <div style={{ transform: 'scale(1.6)' }}>
              <Avatar icon={icon} color={color} />
            </div>
          </div>
          <label className="b-field">
            <span>{t('editor.name')}</span>
            <input className="b-input" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus={!category} />
          </label>
          <div className="b-field">
            <span>{t('categories.kind')}</span>
            <div className="b-pills">
              {KINDS.map((k) => (
                <button key={k} className={catKind === k ? 'is-active' : ''} onClick={() => setCatKind(k)}>
                  {t(k === 'both' ? 'categories.both' : `type.${k}`)}
                </button>
              ))}
            </div>
            <div className="b-muted" style={{ fontSize: 12.5, margin: '6px 4px 0' }}>{t(`categories.kindHint.${catKind}`)}</div>
          </div>
          <label className="b-field">
            <span>{t('categories.currency')}</span>
            <select className="b-input" value={catCurrency} onChange={(e) => pickCurrency(e.target.value)}>
              <option value="">{t('categories.mainCurrency', { currency: base })}</option>
              {currencyChoices.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <div className="b-muted" style={{ fontSize: 12.5, margin: '6px 4px 0' }}>{t('categories.currencyHint')}</div>
          </label>
          {hasBudget && (
            <label className="b-field">
              <span>{t('categories.monthlyBudget', { currency: shownCurrency })}</span>
              <input
                className="b-input b-num"
                inputMode="decimal"
                placeholder={t('categories.noBudget')}
                value={budget}
                onChange={(e) => setBudget(cleanNumberInput(e.target.value))}
              />
            </label>
          )}
          <SubcategoriesField subcategories={subcategories} saved={category?.subcategories} color={color} icon={icon} onChange={setSubcategories} />
          {category && (
            <div className="b-manage">
              <IonButton expand="block" fill="clear" color="medium" onClick={() => setArchived(!category.archived)}>
                {category.archived ? t('categories.restore') : t('categories.archive')}
              </IonButton>
              <IonButton expand="block" fill="clear" color="danger" onClick={remove}>
                {t('categories.delete')}
              </IonButton>
            </div>
          )}
          <IconColorPicker icon={icon} color={color} onIcon={setIcon} onColor={setColor} />
        </div>
      </IonContent>
    </IonModal>
  );
}
