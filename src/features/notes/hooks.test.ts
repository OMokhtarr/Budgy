import '@/test/setup-db';
import { describe, expect, it } from 'vitest';
import type { Account } from '@/shared/models';
import { CASH_WORDS } from './guess';
import { namesOf } from './hooks';

const acc = (id: string, name: string, over: Partial<Account> = {}): Account => ({
  id, name, type: 'cash', icon: 'wallet', color: '#000', currency: 'EGP', initialBalance: 0, order: 0, createdAt: 'x', ...over,
});
const labelsOf = (key: string) => [`en:${key}`, `ar:${key}`];

describe('namesOf', () => {
  it('the built-in cash accounts also go by the words for cash, renamed or not', () => {
    const { accountNames } = namesOf(
      [acc('in', '', { key: 'cashIn' }), acc('out', 'My wallet', { key: 'cashOut' }), acc('own', 'Pocket')],
      [],
      labelsOf,
    );
    expect(accountNames).toEqual([
      { id: 'in', names: ['en:accounts.starter.cashIn', 'ar:accounts.starter.cashIn', ...CASH_WORDS] },
      { id: 'out', names: ['My wallet', ...CASH_WORDS] },
      { id: 'own', names: ['Pocket'] },
    ]);
  });
});
