import { useEffect, useState } from 'react';
import { reducedMotion } from '../../lib/moments';

/**
 * The index of the item a moving widget shows now (owner, 2026-12-05: More looked dead). Steps every `ms` while the
 * page is in view; stays on the first item when there is one item or the phone asks for reduced motion.
 */
export function useCycle(length: number, ms = 6000): number {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (length < 2 || reducedMotion()) return;
    const id = window.setInterval(() => { if (!document.hidden) setI((n) => n + 1); }, ms);
    return () => window.clearInterval(id);
  }, [length, ms]);
  return length ? i % length : 0;
}
