import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { DotsThree, PencilSimple, Play, Trash } from '@phosphor-icons/react';

export type RoutineSwipeSide = 'left' | 'right';
const START_WIDTH = 76;
const ACTION_WIDTH = 148;
const GESTURE_SLOP = 8;
const FLICK_WINDOW_MS = 90;

interface Swipe {
  pointerId: number;
  x: number;
  y: number;
  start: number;
  offset: number;
  dragging: boolean;
  lastX: number;
  lastTime: number;
  velocity: number;
}

export default function RoutineSwipeRow({
  name, side, onReveal, onDrag, onMenu, onEdit, onDelete, onStart, starting, disabled, children,
}: {
  name: string;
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
  const rightWidth = ACTION_WIDTH;
  const leftWidth = onStart ? START_WIDTH : 0;
  const restingOffset = side === 'left' ? -leftWidth : side === 'right' ? rightWidth : 0;
  const offset = dragOffset ?? restingOffset;

  const pointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    const button = event.currentTarget;
    const row = button.parentElement;
    const start = row ? button.getBoundingClientRect().left - row.getBoundingClientRect().left : restingOffset;
    swipe.current = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      start, offset: start, dragging: false, lastX: event.clientX, lastTime: event.timeStamp, velocity: 0,
    };
  };

  const pointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const gesture = swipe.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.dragging) {
      if (Math.abs(dy) > GESTURE_SLOP && Math.abs(dy) >= Math.abs(dx)) {
        swipe.current = null;
        return;
      }
      if (Math.abs(dx) < GESTURE_SLOP || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      gesture.dragging = true;
      suppressClick.current = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      onDrag();
    }
    const elapsed = event.timeStamp - gesture.lastTime;
    if (elapsed > 0) {
      const speed = (event.clientX - gesture.lastX) / elapsed;
      gesture.velocity = elapsed > FLICK_WINDOW_MS ? 0 : gesture.velocity * .35 + speed * .65;
      gesture.lastX = event.clientX;
      gesture.lastTime = event.timeStamp;
    }
    gesture.offset = Math.max(-leftWidth, Math.min(rightWidth, gesture.start + dx));
    setDragOffset(gesture.offset);
  };

  const finish = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const gesture = swipe.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    swipe.current = null;
    if (!gesture.dragging) return;
    setDragOffset(null);
    if (cancelled) return;
    const movement = gesture.offset - gesture.start;
    const velocity = event.timeStamp - gesture.lastTime < FLICK_WINDOW_MS ? gesture.velocity : 0;
    if (Math.abs(movement) < 14) return;
    const momentum = Math.max(-30, Math.min(30, velocity * 55));
    const projected = gesture.offset + momentum;
    // Use a smaller closing threshold so a short reverse drag can tuck away an open rail.
    const leftThreshold = side === 'left' ? leftWidth - 30 : leftWidth * .46;
    const rightThreshold = side === 'right' ? rightWidth - 34 : Math.min(56, rightWidth * .46);
    onReveal(leftWidth > 0 && projected <= -leftThreshold ? 'left' : projected >= rightThreshold ? 'right' : null);
  };

  return (
    <li className="routine-swipe-row" data-reveal={side ?? 'closed'} data-dragging={dragOffset !== null}
      style={{ '--routine-offset': `${offset}px`, '--routine-right-width': `${rightWidth}px`, '--routine-left-width': `${leftWidth}px` } as CSSProperties}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !side) return;
        event.stopPropagation();
        onReveal(null);
        front.current?.focus();
      }}>
      <div className="routine-swipe-rail routine-swipe-rail--right" inert={side !== 'right'}>
        <button type="button" onClick={() => { if (front.current) onDelete(front.current); }} disabled={starting}>
          <Trash size={18} aria-hidden="true" />Delete
        </button>
        <button type="button" className="routine-swipe-edit" onClick={onEdit} disabled={starting}><PencilSimple size={18} aria-hidden="true" />Edit</button>
      </div>
      <div className="routine-swipe-rail routine-swipe-rail--left" inert={side !== 'left'}>
        {onStart && <button type="button" className={`routine-swipe-start${side === 'left' ? ' workout-start-charge' : ''}`} onClick={onStart} disabled={disabled}>
          <Play size={17} weight="fill" aria-hidden="true" />{starting ? 'Starting…' : 'Start'}
        </button>}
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
      {side === null && dragOffset === null && (
        <button type="button" className="routine-swipe-menu" aria-label={`Actions for ${name}`} aria-haspopup="dialog"
          onClick={event => onMenu(event.currentTarget)}>
          <DotsThree size={21} weight="bold" aria-hidden="true" />
        </button>
      )}
    </li>
  );
}
