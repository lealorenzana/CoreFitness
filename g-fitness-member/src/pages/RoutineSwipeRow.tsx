import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { PencilSimple, Play, Trash } from '@phosphor-icons/react';

export type RoutineSwipeSide = 'left' | 'right';
const EDIT_WIDTH = 76;
const ACTION_WIDTH = 148;

interface Swipe {
  pointerId: number;
  x: number;
  y: number;
  start: number;
  offset: number;
  dragging: boolean;
}

export default function RoutineSwipeRow({
  side, onReveal, onDrag, onMenu, onEdit, onDelete, onStart, starting, disabled, children,
}: {
  side: RoutineSwipeSide | null;
  onReveal: (side: RoutineSwipeSide | null) => void;
  onDrag: () => void;
  onMenu: (button: HTMLButtonElement) => void;
  onEdit: () => void;
  onDelete: (button: HTMLButtonElement) => void;
  onStart?: () => void;
  starting: boolean;
  disabled: boolean;
  children: ReactNode;
}) {
  const swipe = useRef<Swipe | null>(null);
  const suppressClick = useRef(false);
  const front = useRef<HTMLButtonElement>(null);
  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const rightWidth = onStart ? ACTION_WIDTH : EDIT_WIDTH;
  const restingOffset = side === 'left' ? -EDIT_WIDTH : side === 'right' ? rightWidth : 0;
  const offset = dragOffset ?? restingOffset;

  const pointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    swipe.current = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      start: restingOffset, offset: restingOffset, dragging: false,
    };
  };

  const pointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const gesture = swipe.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.dragging) {
      if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) {
        swipe.current = null;
        return;
      }
      if (Math.abs(dx) < 9 || Math.abs(dx) <= Math.abs(dy)) return;
      gesture.dragging = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      onDrag();
    }
    gesture.offset = Math.max(-EDIT_WIDTH, Math.min(rightWidth, gesture.start + dx));
    setDragOffset(gesture.offset);
  };

  const finish = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const gesture = swipe.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    swipe.current = null;
    if (!gesture.dragging) return;
    setDragOffset(null);
    if (cancelled || Math.abs(gesture.offset - gesture.start) < 24) return;
    onReveal(gesture.offset < -36 ? 'left' : gesture.offset > Math.min(54, rightWidth / 2) ? 'right' : null);
  };

  return (
    <li className="routine-swipe-row" data-reveal={side ?? 'closed'} data-dragging={dragOffset !== null}
      style={{ '--routine-offset': `${offset}px`, '--routine-right-width': `${rightWidth}px` } as CSSProperties}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !side) return;
        event.stopPropagation();
        onReveal(null);
        front.current?.focus();
      }}>
      <div className="routine-swipe-rail routine-swipe-rail--right" data-visible={offset > 0} inert={side !== 'right'}>
        <button type="button" onClick={() => { if (front.current) onDelete(front.current); }} disabled={starting}>
          <Trash size={18} aria-hidden="true" />Delete
        </button>
        {onStart && <button type="button" className="routine-swipe-start" onClick={onStart} disabled={disabled}>
          <Play size={17} weight="fill" aria-hidden="true" />{starting ? 'Starting…' : 'Start'}
        </button>}
      </div>
      <div className="routine-swipe-rail routine-swipe-rail--left" data-visible={offset < 0} inert={side !== 'left'}>
        <button type="button" onClick={onEdit}><PencilSimple size={18} aria-hidden="true" />Edit</button>
      </div>
      <button ref={front} type="button" className="routine-swipe-front" aria-haspopup="dialog"
        onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={finish}
        onPointerCancel={event => finish(event, true)}
        onLostPointerCapture={event => { if (event.target === event.currentTarget) finish(event, true); }}
        onClick={event => {
          if (suppressClick.current && event.detail > 0) { suppressClick.current = false; return; }
          if (side) onReveal(null);
          else onMenu(event.currentTarget);
        }}>
        {children}
      </button>
    </li>
  );
}
