import { alive, db, type BudgyDB } from '@/core/db/db';
import { newId } from '@/core/utils/id';
import type { Transaction } from '@/shared/models';
import { saveTx } from './txRecord';

/**
 * Saves an income as money back on a saved purchase (a reimbursement, a refund, part of it coming back): it takes
 * the purchase's category and subcategory, lowering spending there, and joins the purchase's group (a new one,
 * written onto the purchase too, if it had none). With `id`, the income being edited is replaced. All or nothing.
 */
export async function saveTakenOff(
  record: Omit<Transaction, 'id'>,
  target: Transaction,
  id?: string,
  database: BudgyDB = db,
): Promise<Transaction> {
  if (record.type !== 'income') throw new Error('Only money in can be taken off a purchase');
  if (target.type !== 'expense' || !alive(target) || target.id == null) throw new Error('Money can only come back on a saved expense');
  const targetId = target.id;
  const groupId = target.groupId ?? newId();
  const row: Omit<Transaction, 'id'> = {
    ...record,
    moneyBack: true,
    categoryId: target.categoryId,
    subcategoryId: target.subcategoryId,
    groupId,
  };
  return database.transaction('rw', database.transactions, async () => {
    if (!target.groupId) await database.transactions.update(targetId, { groupId });
    return saveTx(row, id, database);
  });
}
