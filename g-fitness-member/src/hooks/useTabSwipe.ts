import { useRef, type TouchEvent } from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * A sideways swipe moves between a page's tabs (owner, 2026-12-06): left for the next, right for the one
 * before. Spread the result on the element that holds the tab's content. Anything that swipes on its own
 * keeps its swipe: the class week, the coach deck, the steps edge tab, Today's dismissable rows and shortcut rail, any strip that scrolls sideways,
 * and anything marked `data-no-tab-swipe`. A handler that calls preventDefault on touchmove also wins.
 * `edges` chains the bottom bar into one strip (owner, 2026-12-06): past the first tab opens `prev`, past the last `next`.
 */
export function useTabSwipe<T extends string>(tabs: readonly T[], active: T, go: (next: T) => void, edges: { prev?: string; next?: string } = {}) {
  const navigate = useNavigate();
  const start = useRef<{ x: number; y: number; t: number; off: boolean } | null>(null);

  const ownsSwipe = (el: Element | null, stop: Element) => {
    for (let n = el; n && n !== stop; n = n.parentElement) {
      if (n.matches('.notebook-week, .coach-deck-window, .ccd, .pj-edge-tab, [data-swipe], .today-quick-actions-rail, [data-no-tab-swipe], input, textarea, [role="slider"]')) return true;
      const ox = getComputedStyle(n).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && n.scrollWidth > n.clientWidth + 1) return true;
    }
    return false;
  };

  return {
    onTouchStart: (e: TouchEvent<HTMLElement>) => {
      const t = e.touches[0];
      start.current = e.touches.length === 1 && !ownsSwipe(e.target as Element, e.currentTarget)
        ? { x: t.clientX, y: t.clientY, t: Date.now(), off: false } : null;
    },
    onTouchMove: (e: TouchEvent<HTMLElement>) => {
      if (start.current && (e.defaultPrevented || e.touches.length > 1)) start.current.off = true;
    },
    onTouchEnd: (e: TouchEvent<HTMLElement>) => {
      const s = start.current; start.current = null;
      if (!s || s.off) return;
      const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6 || Date.now() - s.t > 700) return;
      const next = tabs[tabs.indexOf(active) + (dx < 0 ? 1 : -1)];
      if (next) go(next);
      else { const edge = dx < 0 ? edges.next : edges.prev; if (edge) navigate(edge); }
    },
    onTouchCancel: () => { start.current = null; },
  };
}
