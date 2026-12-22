const STARTS = ['touchstart', 'mousedown'] as const;

/**
 * A ref for the head of a bottom sheet (`.b-sheet` or `.b-editor`): lets the sheet be dragged closed only from there.
 *
 * Ionic starts a sheet's drag from any touch in it, and a sheet's list scrolls in a plain div that Ionic can't see,
 * so scrolling the list could pull the sheet down and close it. The drag listens for touchstart and mousedown on the
 * modal's wrapper, so stopping those events on their way out of the sheet, except from the head, keeps the drag from
 * starting anywhere else. The editor scrolls as a whole, head included: while it's scrolled, a pull on the head
 * scrolls it back instead. Scrolling and taps are left alone.
 */
export function grabOnlyFromHead(head: HTMLElement | null) {
  const sheet = head?.closest('.b-sheet, .b-editor');
  if (!head || !sheet) return;
  const stop = (e: Event) => {
    if (sheet.scrollTop > 0 || !head.contains(e.target as Node)) e.stopPropagation();
  };
  STARTS.forEach((type) => sheet.addEventListener(type, stop, { passive: true }));
  return () => STARTS.forEach((type) => sheet.removeEventListener(type, stop));
}
