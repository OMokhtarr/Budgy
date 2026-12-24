import { useEffect, useRef, useState, type RefObject } from 'react';
import { largestScale } from '@/core/utils/largestScale';

/** Text under half its normal size can't be read, so past this the page scrolls instead. */
const MIN_SCALE = 0.5;

/**
 * Shrinks a page just enough to fit its IonContent without scrolling. It sets `--fit` (0.5 to 1) on the page, and the
 * page's stylesheet multiplies its sizes by it. Measured again whenever the page or the room for it changes size.
 * `overflows` is true when the page is too tall even at the smallest size, and has to scroll.
 */
export function useFitHeight(contentRef: RefObject<HTMLElement | null>) {
  const pageRef = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const content = contentRef.current;
    const page = pageRef.current;
    if (!content || !page || typeof ResizeObserver === 'undefined') return;

    const fitsAt = (scale: number) => {
      page.style.setProperty('--fit', String(scale));
      return page.getBoundingClientRect().height <= content.clientHeight;
    };
    const fit = () => {
      // A tab in the background has no size.
      if (!content.clientHeight || !page.offsetHeight) return;
      const scale = largestScale(fitsAt, MIN_SCALE);
      setOverflows(!fitsAt(scale));
    };

    const observer = new ResizeObserver(fit);
    observer.observe(content);
    observer.observe(page);
    return () => observer.disconnect();
  }, [contentRef]);

  return { pageRef, overflows };
}
