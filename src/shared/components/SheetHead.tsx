import type { ReactNode } from 'react';
import { grabOnlyFromHead } from '@/shared/grabOnlyFromHead';

/**
 * A bottom sheet's head: a grab bar above the title (`children`). Dragging the head down closes the sheet; dragging
 * anywhere else in it never does.
 */
export default function SheetHead({ children }: { children?: ReactNode }) {
  return (
    <div className="b-sheet__head b-sheet__grab" ref={grabOnlyFromHead}>
      <span className="b-sheet__grabber" aria-hidden="true" />
      {children}
    </div>
  );
}
