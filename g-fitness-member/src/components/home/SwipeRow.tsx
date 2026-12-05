import { useRef, type HTMLAttributes, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * A row on Today that swipes away (owner, 2026-12-05): left or right past a third of its width (90px at most) and it
 * slides out, then `onDismiss` runs; a shorter swipe springs back. A vertical drag stays a scroll, and the row's own
 * buttons keep their taps. Without `onDismiss` it is a plain div.
 */
export default function SwipeRow({ onDismiss, children, ...rest }: HTMLAttributes<HTMLDivElement> & { onDismiss?: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!onDismiss || !el || !e.isPrimary || e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.today-row-actions')) return;
    const x0 = e.clientX, y0 = e.clientY, id = e.pointerId;
    let dragging = false, scrolling = false;
    const settle = (transform: string, opacity: string) => {
      el.style.transition = 'transform .2s ease, opacity .2s ease';
      el.style.transform = transform;
      el.style.opacity = opacity;
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id || scrolling) return;
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!dragging) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { scrolling = true; return; }
        if (Math.abs(dx) <= 10) return;
        dragging = true;
        el.setPointerCapture?.(id);
      }
      el.style.transition = 'none';
      el.style.transform = `translateX(${dx}px)`;
      el.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / el.offsetWidth));
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!dragging) return;
      // The click that follows a swipe must not open the row.
      const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      const dx = ev.clientX - x0;
      if (ev.type !== 'pointercancel' && Math.abs(dx) > Math.min(90, el.offsetWidth * 0.3)) {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onDismiss(); return; }
        settle(`translateX(${dx > 0 ? 110 : -110}%)`, '0');
        setTimeout(onDismiss, 200);
      } else settle('', '');
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return <div ref={ref} {...rest} onPointerDown={down} data-swipe={onDismiss ? '' : undefined}>{children}</div>;
}
