import { useCallback, useState } from 'react';
import { FIT_MIN_WIDTH } from './useFitRows';

/** As many rows of a known height as a scroll box holds (lists of divs, not tables), at least `min`. */
export function useBoxRows(rowH: number, fallback: number, min = 3) {
  const [per, setPer] = useState(fallback);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const measure = () => {
      if (window.innerWidth < FIT_MIN_WIDTH) { setPer(fallback); return; }
      setPer(Math.max(min, Math.floor(el.clientHeight / rowH)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rowH, fallback, min]);
  return { ref, per };
}
