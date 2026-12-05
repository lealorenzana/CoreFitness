import { useEffect, useRef, useState } from 'react';
import { Barbell, Flame, Heartbeat, Lightning, ArrowRight, ArrowUpRight, MapPin, Clock, Users } from '@phosphor-icons/react';
import type { BookableClass } from '../../services/bookingService';

/** How long a peeled ticket waits, with Cancel, before the request goes. */
const UNDO_MS = 4000;
const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/**
 * A class on Train's Classes tab as a ticket (owner, 2026-12-05): the class on the ticket, how many are in as a bar,
 * and a stub you peel off to join. Peeling is the confirmation, so there is no popup: drag the stub past halfway
 * and it tears away, then waits a few seconds with Cancel before the booking is sent; let go sooner and it settles
 * back. A keyboard press is deliberate and tears it too; a plain tap only shows the stub wants a drag. A stub that cannot be peeled (yours, full,
 * waitlist, locked, busy, drop in) is a plain button with its word, as the card's button was.
 */
export default function NotebookClassCard({ session: c, action, level, onAction, onPeel, instant, order = 0 }: {
  session: BookableClass; action: string; level: string; onAction?: () => void;
  /** Sends the booking; resolves true when it went through. Present only when the class can be joined. */
  onPeel?: () => Promise<boolean>; instant: boolean; order?: number;
}) {
  const kind = `${c.classType ?? ''} ${c.name}`.toLowerCase();
  const Icon = /hiit|burn|cardio/.test(kind) ? Flame : /strength|barbell|weight/.test(kind) ? Barbell : /yoga|pilates|mobility/.test(kind) ? Heartbeat : Lightning;
  const start = new Date(c.scheduledAt);
  const end = new Date(start.getTime() + c.durationMinutes * 60_000);
  const taken = Math.min(c.booked, c.capacity);
  const fill = c.capacity > 0 ? Math.round((taken / c.capacity) * 100) : 0;

  const stub = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const [dx, setDx] = useState(0);
  // idle → torn (the stub flies off) → wait (a few seconds to cancel) → sending → back to idle once the list reloads.
  const [peel, setPeel] = useState<'idle' | 'torn' | 'hint' | 'wait' | 'sending'>('idle');
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  const send = async () => {
    if (!onPeel) return;
    setPeel('sending');
    const ok = await onPeel();
    // Sent: the list reloads and a booked class draws its own stub. Should it not come back as yours, the stub returns.
    timer.current = window.setTimeout(() => { setPeel('idle'); setDx(0); }, ok ? 1500 : 0);
  };
  /** Peeled: the stub tears away, then the request waits UNDO_MS so it can be cancelled before anything is sent. */
  const tear = () => {
    if (!onPeel || peel === 'torn' || peel === 'wait' || peel === 'sending') return;
    setPeel('torn');
    timer.current = window.setTimeout(() => {
      setPeel('wait');
      timer.current = window.setTimeout(() => { void send(); }, UNDO_MS);
    }, 450);
  };
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setPeel('idle'); setDx(0);
  };
  const peelWord = instant ? 'Peel to join' : 'Peel to ask to join';
  const mine = c.myStatus != null;

  return (
    <article className="cls-ticket" data-mine={mine || undefined} data-full={(!mine && !c.dropIn && c.spotsLeft === 0) || undefined}
      style={{ ['--order' as string]: Math.min(order, 4) }}>
      <div className="cls-ticket-main">
        <div className="cls-ticket-top">
          <span className="cls-ticket-kind"><Icon size={16} weight="fill" aria-hidden="true" />{c.classType?.replaceAll('_', ' ') || 'Group class'}</span>
          <span className="cls-ticket-level">{level}</span>
        </div>
        <p className="cls-ticket-time">{clock(start)}<span>to {clock(end)}</span></p>
        <h3>{c.name}</h3>
        <p className="cls-ticket-who">with {c.trainerName || 'Coach TBA'}</p>
        <p className="cls-ticket-facts"><span><Clock size={14} weight="bold" aria-hidden="true" />{c.durationMinutes} min</span>
          {c.location && <span><MapPin size={14} weight="bold" aria-hidden="true" />{c.location}</span>}</p>
        {(c.recommended || c.matchesInterest) && <p className="cls-ticket-fit">✓ {c.recommended ? 'A match for your level' : 'One of your interests'}</p>}
        {c.conflict != null && !mine && <p className="cls-ticket-clash">Clashes with {c.conflict}</p>}
        {c.dropIn ? <p className="cls-ticket-room">No booking needed. Just come in.</p> : (
          <div className="cls-ticket-room">
            <span className="cls-ticket-in"><Users size={14} weight="bold" aria-hidden="true" /><b>{taken}</b> in of {c.capacity}</span>
            <i aria-hidden="true" style={{ ['--fill' as string]: `${fill}%` }} />
            <span>{c.spotsLeft === 0 ? `Full${c.waiting ? `, ${c.waiting} waiting` : ''}` : `${c.spotsLeft} ${c.spotsLeft === 1 ? 'spot' : 'spots'} left`}</span>
          </div>
        )}
      </div>

      {onPeel && (peel === 'wait' || peel === 'sending') ? (
        <div className="cls-ticket-undo" role="status" style={{ ['--undo' as string]: `${UNDO_MS}ms` }}>
          <span className="cls-ticket-undo-copy">
            <strong>{peel === 'sending' ? 'Sending…' : instant ? 'Joining this class' : 'Asking to join'}</strong>
            <small>{peel === 'sending' ? c.name : 'Changed your mind? Cancel before it sends.'}</small>
            {peel === 'wait' && <i aria-hidden="true" />}
          </span>
          {peel === 'wait' && <button type="button" onClick={cancel} autoFocus>Cancel</button>}
        </div>
      ) : onPeel ? (
        <button ref={stub} type="button" className="cls-ticket-stub" data-peel={peel}
          style={{ ['--dx' as string]: `${dx}px` }}
          aria-label={`${instant ? 'Join' : 'Ask to join'} ${c.name}, ${clock(start)}`}
          disabled={peel !== 'idle' && peel !== 'hint'}
          onPointerDown={(e) => {
            if (peel !== 'idle' && peel !== 'hint') return;
            drag.current = { x: e.clientX, w: stub.current?.offsetWidth ?? 300 };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => { if (drag.current) setDx(Math.max(0, e.clientX - drag.current.x)); }}
          onPointerUp={() => {
            const d = drag.current; drag.current = null;
            if (!d) return;
            if (dx > d.w * 0.5) tear();
            else { setDx(0); if (dx < 6) { setPeel('hint'); window.setTimeout(() => setPeel((p) => (p === 'hint' ? 'idle' : p)), 700); } }
          }}
          onPointerCancel={() => { drag.current = null; setDx(0); }}
          // A keyboard press (detail 0) is a deliberate choice; a tap is handled by the pointer above.
          onClick={(e) => { if (e.detail === 0) tear(); }}>
          <span className="cls-ticket-stub-copy">
            <small>{instant ? 'Your place is kept at once' : 'Kept once it is confirmed'}</small>
            <strong>{peelWord}</strong>
          </span>
          <span className="cls-ticket-stub-arrow" aria-hidden="true"><ArrowRight size={18} weight="bold" /></span>
        </button>
      ) : (
        <button type="button" className="cls-ticket-stub" data-plain="" disabled={!onAction} onClick={onAction}
          aria-label={`${action}: ${c.name}`}>
          <span className="cls-ticket-stub-copy">
            <small>{mine ? 'Your spot, in the diary' : c.dropIn ? 'Open to everyone' : c.spotsLeft === 0 ? 'This class is full' : 'Not open to you now'}</small>
            <strong>{action}</strong>
          </span>
          {onAction && <span className="cls-ticket-stub-arrow" aria-hidden="true"><ArrowUpRight size={18} weight="bold" /></span>}
        </button>
      )}
    </article>
  );
}
