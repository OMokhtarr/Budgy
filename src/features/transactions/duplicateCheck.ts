import type { EditorInit } from '@/core/contexts/TxEditorContext';
import type { DupeQuery } from '@/features/sms/duplicate';
import type { DuplicateAnswer } from '@/features/sms/useDuplicatePrompt';

/** Asks whether a new transaction is already in Budgy, before the editor saves it. */
export type DuplicateCheck = (d: DupeQuery) => Promise<DuplicateAnswer>;

/** The check a save runs: the opener's own (a note's entry), else a bank text's; none when editing a saved one. */
export function duplicateCheckFor(init: Pick<EditorInit, 'checkDuplicate' | 'tx'>, fromBankText: boolean, askSms: DuplicateCheck): DuplicateCheck | undefined {
  if (init.tx) return undefined;
  return init.checkDuplicate ?? (fromBankText ? askSms : undefined);
}
