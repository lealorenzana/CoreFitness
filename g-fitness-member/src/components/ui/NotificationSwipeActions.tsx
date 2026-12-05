import { useRef, useState, type ReactNode, type PointerEvent } from 'react';
import { Archive, DotsThree, Envelope, EnvelopeOpen, Trash } from '@phosphor-icons/react';

/** Horizontal gestures reveal actions; a vertical gesture stays ordinary list scrolling. */
export default function NotificationSwipeActions({
  children,
  name,
  read,
  archived,
  open,
  onReveal,
  onRead,
  onArchive,
  onDelete,
  disabled = false,
}: {
  children: ReactNode;
  name: string;
  read: boolean;
  archived: boolean;
  open: -1 | 0 | 1;
  onReveal: (side: -1 | 0 | 1) => void;
  onRead: () => void;
  onArchive: () => void;
  onDelete: () => void;
  disabled?: boolean;
}) {
  const [offset, setOffset] = useState<number | null>(null);
  const gesture = useRef<{
    id: number;
    x: number;
    y: number;
    start: number;
    value: number;
    dragging: boolean;
  } | null>(null);
  const suppress = useRef(false);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button,a,input')) return;
    suppress.current = false;
    gesture.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      start: open * 216,
      value: open * 216,
      dragging: false,
    };
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x,
      dy = e.clientY - g.y;
    if (!g.dragging) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
        gesture.current = null;
        return;
      }
      if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      g.dragging = true;
      suppress.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    g.value = Math.max(-216, Math.min(216, g.start + dx));
    setOffset(g.value);
  };
  const finish = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setOffset(null);
    if (g.dragging && !cancelled) onReveal(Math.abs(g.value) > 60 ? (g.value < 0 ? -1 : 1) : 0);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  if (disabled) return <>{children}</>;
  const side = offset === null ? open : offset < 0 ? -1 : 1;
  const action = (fn: () => void) => {
    onReveal(0);
    fn();
  };
  return (
    <div
      className="notification-swipe"
      data-side={side}
      data-open={open !== 0}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          onReveal(0);
        }
      }}
    >
      <div className="notification-swipe-actions" inert={open === 0}>
        <button type="button" onClick={() => action(onRead)}>
          {read ? <Envelope size={18} /> : <EnvelopeOpen size={18} />}
          <span>{read ? 'Unread' : 'Read'}</span>
        </button>
        <button type="button" onClick={() => action(onArchive)}>
          <Archive size={18} />
          <span>{archived ? 'Restore' : 'Archive'}</span>
        </button>
        <button type="button" onClick={() => action(onDelete)}>
          <Trash size={18} />
          <span>Delete</span>
        </button>
      </div>
      <div
        className="notification-swipe-front"
        style={{
          transform: `translateX(${offset ?? open * 216}px)`,
          touchAction: 'pan-y',
          transition: offset === null ? undefined : 'none',
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(e) => finish(e)}
        onPointerCancel={(e) => finish(e, true)}
        onLostPointerCapture={(e) => finish(e, true)}
        onClickCapture={(e) => {
          if (suppress.current) {
            suppress.current = false;
            e.preventDefault();
            e.stopPropagation();
          }
        }}
      >
        {children}
        <button
          type="button"
          className="notification-row-menu"
          aria-label={`Actions for ${name}`}
          aria-expanded={open !== 0}
          onClick={() => onReveal(open ? 0 : -1)}
        >
          <DotsThree size={18} />
        </button>
      </div>
    </div>
  );
}
