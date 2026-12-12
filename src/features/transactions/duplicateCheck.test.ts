import { describe, expect, it } from 'vitest';
import type { Transaction } from '@/shared/models';
import { duplicateCheckFor } from './duplicateCheck';

const askSms = async () => ({ choice: 'keep' as const });
const askNote = async () => ({ choice: 'keep' as const });

describe('duplicateCheckFor', () => {
  it("a new transaction from a note uses the note's check; from a bank text, the text's", () => {
    expect(duplicateCheckFor({ checkDuplicate: askNote }, false, askSms)).toBe(askNote);
    expect(duplicateCheckFor({}, true, askSms)).toBe(askSms);
    expect(duplicateCheckFor({}, false, askSms)).toBeUndefined();
  });

  it('editing a saved transaction asks nothing', () => {
    const tx = { id: 't' } as Transaction;
    expect(duplicateCheckFor({ checkDuplicate: askNote, tx }, false, askSms)).toBeUndefined();
  });
});
