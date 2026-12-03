import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { DotsThree } from '@phosphor-icons/react';

export default function MessageSwipeRow({ name, revealed, onReveal, actions, children, busy }: {
  name: string; revealed: boolean; onReveal: (value: boolean) => void;
  actions: ReactNode; children: ReactNode; busy: boolean;
}) {
  const suppressClick = useRef(false);
  const front = useRef<HTMLDivElement>(null);
  const gesture = useRef<{ id: number; x: number; y: number; start: number; offset: number; dragging: boolean } | null>(null);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (busy || !event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    if ((event.target as HTMLElement).closest('.message-row-menu')) return;
    const matrix = getComputedStyle(event.currentTarget).transform;
    const start = matrix === 'none' ? 0 : new DOMMatrixReadOnly(matrix).m41;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start, offset: start, dragging: false };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x, dy = event.clientY - g.y;
    if (!g.dragging) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { suppressClick.current = true; gesture.current = null; return; }
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      g.dragging = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    g.offset = Math.max(-148, Math.min(0, g.start + dx));
    setDragOffset(g.offset);
  };
  const finish = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gesture.current;
    if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    setDragOffset(null);
    if (g.dragging && !cancelled) onReveal(g.offset < (revealed ? -112 : -54));
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return <li className="message-swipe-row" data-revealed={revealed} data-dragging={dragOffset != null} onKeyDown={event => {
    if (event.key === 'Escape' && revealed) { event.stopPropagation(); onReveal(false); front.current?.querySelector<HTMLButtonElement>('button')?.focus(); }
  }}>
    <div className="message-swipe-actions" inert={!revealed}>{actions}</div>
    <div ref={front} className="message-swipe-front" style={{ touchAction: 'pan-y', transform: `translateX(${dragOffset ?? (revealed ? -148 : 0)}px)` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}
      onKeyDownCapture={event => { if (event.key === 'Enter' || event.key === ' ') suppressClick.current = false; }}
      onClickCapture={event => { if (suppressClick.current) { suppressClick.current = false; event.preventDefault(); event.stopPropagation(); } }}>
      {children}
      <button type="button" className="message-row-menu" disabled={busy} aria-label={`Actions for ${name}`} aria-expanded={revealed} onClick={() => onReveal(!revealed)}><DotsThree size={19} weight="bold" aria-hidden="true" /></button>
    </div>
  </li>;
}
