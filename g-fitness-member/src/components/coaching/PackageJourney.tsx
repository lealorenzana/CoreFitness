import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Barbell, CalendarBlank, CalendarCheck, CaretLeft, CaretRight, ChatCircleText, ClipboardText, FlagCheckered, ForkKnife, NotePencil, UserSwitch } from '@phosphor-icons/react';
import Avatar from '../ui/Avatar';
import { monthsLabel, type Coaching } from '../../lib/api/coaching';
import { dueLabel, roomClasswork, WORK_STATUS, type Classwork } from '../../lib/api/rooms';
import { coachTimeline, type TimelineItem } from '../../lib/api/coachPlace';
import type { MyMealPlan } from '../../lib/api/mealPlans';
import type { MyBooking } from '../../services/bookingService';
import { localDateKey, todayKey } from '../../utils/dates';
import StepsPage, { type Step, type StepState } from './StepsPage';
import '../layout/more-bento.css';
import './package-journey.css';


const longDay = (ymd: string) => new Date(`${ymd}T12:00:00+08:00`)
  .toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' });
const sessionTime = (iso: string) => new Date(iso)
  .toLocaleString('en-PH', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const firstLine = (s: string) => s.split('\n').find((l) => l.trim())?.trim() ?? '';

/**
 * The running package, open on Train → Coach (owner, 2026-12-04: the package hid behind a small
 * "My package" tab, and its room, classwork, the coach's notes and the meal plan were only reachable
 * from a notification). One place: the package and how far through it, the two doors into the
 * package room (Chat, Classwork), every dated step in order with today marked, and what the coach
 * has given the member. The stand-in and ending open inside the package card (owner, 2026-12-06), from MyPackage's inline mode.
 * Everything here is read: a step exists because a row does, never a filler.
 */
export default function PackageJourney({ pkg, next, meal, unread, manage, onAsk, times }: {
  pkg: Coaching;
  /** The next session with this coach or their stand-in; null when none is asked for; undefined while loading. */
  next: MyBooking | null | undefined;
  meal: MyMealPlan | null;
  unread: number;
  /** MyPackage inline: the package's notes and its manage buttons. */
  manage: ReactNode;
  /** Ask for a session; absent when the gym sets sessions at the desk. */
  onAsk?: () => void;
  /** The coach's open times that fit the member's week (SuggestedTimes), drawn inside the next session card. */
  times?: ReactNode;
}) {
  const navigate = useNavigate();
  const [work, setWork] = useState<Classwork[] | undefined>(undefined);
  const [notes, setNotes] = useState<TimelineItem[]>([]);
  const room = pkg.roomId;
  useEffect(() => {
    if (!room) return;
    let alive = true;
    void roomClasswork(room).then((w) => { if (alive) setWork(w ?? []); }, () => { if (alive) setWork([]); });
    void coachTimeline(room).then((t) => { if (alive) setNotes((t ?? []).filter((i) => i.kind === 'note' || i.kind === 'routine' || i.kind === 'program')); }, () => undefined);
    return () => { alive = false; };
  }, [room]);

  const first = pkg.trainerName.split(' ')[0];
  const today = todayKey();
  const chat = room ? `/member/rooms/${room}` : `/member/chat/${pkg.trainerId}`;
  const classwork = room ? `/member/rooms/${room}?tab=classwork` : null;
  const toDo = (work ?? []).filter((w) => w.myStatus === null || w.myStatus === 'assigned' || w.myStatus === 'missing');

  // How far through: only with both dates, never a guessed bar.
  const [openedAt] = useState(() => Date.now());
  const frac = pkg.startsOn && pkg.endsOn
    ? (openedAt - new Date(`${pkg.startsOn}T00:00:00+08:00`).getTime())
      / (new Date(`${pkg.endsOn}T00:00:00+08:00`).getTime() - new Date(`${pkg.startsOn}T00:00:00+08:00`).getTime())
    : null;
  const daysLeft = pkg.endsOn ? Math.max(0, Math.round((new Date(`${pkg.endsOn}T12:00:00+08:00`).getTime() - openedAt) / 86400000)) : null;

  // The steps, in date order. Done classwork shows only its latest two; everything still to do shows.
  // Only this package's classwork: an earlier package in the same room keeps its own history in the room.
  const workSteps: Step[] = (work ?? []).filter((w) => !pkg.startsOn || w.dueOn >= pkg.startsOn).map((w) => {
    const done = w.myStatus === 'turned_in' || w.myStatus === 'returned' || w.myStatus === 'late';
    const status = w.myStatus ? WORK_STATUS[w.myStatus].label : 'To do';
    return {
      key: `w${w.id}`, day: w.dueOn, title: w.title,
      meta: `${w.kind === 'workout' ? 'Workout' : 'Check in'} · ${done ? status : `due ${dueLabel(w.dueOn)}${w.myStatus === 'missing' ? ' · missing' : ''}`}`,
      state: done ? 'done' : 'todo', icon: w.kind === 'workout' ? Barbell : ClipboardText, action: done ? 'View' : 'Open',
      onClick: classwork ? () => navigate(classwork) : undefined,
    };
  });
  const steps: Step[] = [
    ...(pkg.startsOn ? [{ key: 'start', day: pkg.startsOn, title: 'Package started', meta: `${monthsLabel(pkg.months)} with ${pkg.trainerName}`, state: 'done' as const, icon: CalendarCheck }] : []),
    ...workSteps,
    ...(next ? [{
      key: 'next', day: next.startsAt ? localDateKey(next.startsAt) : null, time: next.startsAt ? new Date(next.startsAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : undefined, title: `Session with ${next.trainerName?.split(' ')[0] ?? first}`,
      meta: `${next.startsAt ? sessionTime(next.startsAt) : 'Time not set'} · ${next.status === 'pending' ? 'asked, waiting for a yes' : 'confirmed'}`, state: 'todo' as const,
      icon: CalendarCheck, action: 'View', onClick: () => navigate(`/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(next.id)}`),
    }] : next === null && onAsk ? [{
      key: 'ask', day: today, title: 'Ask for your next session', meta: `No session with ${first} yet`, state: 'todo' as const, icon: CalendarBlank, action: 'Ask', onClick: onAsk,
    }] : []),
    ...(pkg.standin ? [{ key: 'standin', day: pkg.standin.from, title: `${pkg.standin.name.split(' ')[0]} stands in`, meta: `Until ${longDay(pkg.standin.to)}`, state: (pkg.standin.from <= today ? 'done' : 'later') as StepState, icon: UserSwitch }] : []),
    ...(pkg.endsOn ? [{ key: 'end', day: pkg.endsOn, title: 'Package ends', meta: daysLeft === null ? '' : daysLeft === 0 ? 'Today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`, state: 'later' as const, icon: FlagCheckered, action: 'Manage', onClick: () => { setStepsOpen(false); document.querySelector('[data-package-card]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }] : []),
  ].sort((a, b) => (a.day ?? today).localeCompare(b.day ?? today) || (a.key === 'start' ? -1 : b.key === 'start' ? 1 : 0));

  const doneCount = steps.filter((st) => st.state === 'done').length;
  const nextStep = steps.find((st) => st.state !== 'done' && st.key !== 'end') ?? null;

  // Swipe left anywhere on Coach (the library under the deck), or drag the edge tab, and Your steps follows the
  // finger in; let go past a third (or with a flick) and it opens, short of that it slides back (owner, 2026-12-06).
  // A start inside something that scrolls sideways (the times strip) is that strip's; a vertical start is a scroll.
  const [stepsOpen, setStepsOpen] = useState(false);
  const [pull, setPull] = useState<number | null>(null);
  const self = useRef<HTMLElement>(null);
  const settle = (dx: number, ms: number) => {
    const w = document.getElementById('phone-overlay-root')?.clientWidth ?? window.innerWidth;
    setPull(null);
    if (dx > w * 0.33 || (dx > 30 && dx / Math.max(1, ms) > 0.5)) setStepsOpen(true);
  };
  useEffect(() => {
    const zone = self.current?.closest('.coach-library') ?? self.current;
    if (!zone) return;
    let from: { x: number; y: number; t: number; locked: boolean } | null = null;
    const down = (e: TouchEvent) => {
      const el = e.target as HTMLElement;
      const sideways = el.closest('.slot-grid, input, textarea, [data-no-swipe]')
        || [...function* up(n: HTMLElement | null) { while (n && n !== zone) { yield n; n = n.parentElement; } }(el)].some((n) => n.scrollWidth > n.clientWidth + 2 && getComputedStyle(n).overflowX !== 'visible' && getComputedStyle(n).overflowX !== 'hidden');
      from = sideways ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now(), locked: false };
    };
    const move = (e: TouchEvent) => {
      const f = from; if (!f) return;
      const dx = f.x - e.touches[0].clientX, dy = e.touches[0].clientY - f.y;
      if (!f.locked) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { from = null; return; }
        if (dx < 10) return;
        f.locked = true;
      }
      e.preventDefault(); // the page holds still while the steps slide in
      setPull(Math.max(0, dx));
    };
    const lift = (e: TouchEvent) => {
      const f = from; from = null; if (!f?.locked) return;
      settle(f.x - e.changedTouches[0].clientX, Date.now() - f.t);
    };
    const cancel = () => { from = null; setPull(null); };
    zone.addEventListener('touchstart', down as EventListener, { passive: true });
    zone.addEventListener('touchmove', move as EventListener, { passive: false });
    zone.addEventListener('touchend', lift as EventListener, { passive: true });
    zone.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      zone.removeEventListener('touchstart', down as EventListener); zone.removeEventListener('touchmove', move as EventListener);
      zone.removeEventListener('touchend', lift as EventListener); zone.removeEventListener('touchcancel', cancel);
    };
  }, []);
  // The edge tab drags the same way with any pointer; a tap without a drag opens it.
  const tabDrag = useRef<{ x: number; t: number; moved: boolean } | null>(null);

  return (
    <section ref={self} className="pj" aria-label="Your coaching package" data-package-journey>
      {/* The package card holds everything about the package (owner, 2026-12-06): Chat, Classwork and Manage as
          buttons along its foot, and Manage opens its rows inside the card, not in a sheet. */}
      <div className="pj-block">
        <h3 className="pj-title">Your package</h3>
        <div className="mb-count pj-pack" data-tone="primary" data-package-card>
          <span className="pj-pack-head">
            <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Barbell size={15} weight="bold" /></span>With {first}</span>
            <Avatar name={pkg.trainerName} photoUrl={pkg.trainerPhoto} size={36} />
          </span>
          {frac !== null
            ? <span className="pj-pack-big"><strong data-package-percent>{Math.round(Math.min(1, Math.max(0, frac ?? 0)) * 100)}%</strong><small>through</small></span>
            : <span className="pj-pack-big"><strong>{monthsLabel(pkg.months)}</strong></span>}
          <span className="pj-pack-text">
            <b>{pkg.trainerName}</b>
            <small>{monthsLabel(pkg.months)}{pkg.startsOn && pkg.endsOn && <><br />{longDay(pkg.startsOn)} to {longDay(pkg.endsOn)}</>}</small>
          </span>
          {frac !== null && <i className="pj-pack-bar" aria-hidden="true" style={{ ['--fill' as string]: `${Math.max(2, Math.round(Math.min(1, Math.max(0, frac ?? 0)) * 100))}%` }} />}
          {manage}
          <div className="pj-pack-actions">
            <button type="button" onClick={() => navigate(chat)} data-package-chat
              aria-label={`Chat with ${first}${unread > 0 ? `, ${unread} new` : ''}`}>
              <ChatCircleText size={17} weight="fill" aria-hidden /> Chat
              {unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}
            </button>
            {classwork && (
              <button type="button" onClick={() => navigate(classwork)} data-package-classwork
                aria-label={`Classwork${toDo.length > 0 ? `, ${toDo.length} to do` : ''}`}>
                <ClipboardText size={17} weight="fill" aria-hidden /> Classwork
                {toDo.length > 0 && <em>{toDo.length}</em>}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Your steps opens as its own page (owner, 2026-12-06): swipe left anywhere on Coach. No row for it here,
          only a tab held on the screen's right edge while scrolling, which a tap also opens. */}
      {!stepsOpen && createPortal(
        <button type="button" className="pj-edge-tab" data-steps-open data-riding={pull !== null || undefined}
          onPointerDown={(e) => { tabDrag.current = { x: e.clientX, t: Date.now(), moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const d = tabDrag.current; if (!d) return; const dx = d.x - e.clientX; if (!d.moved && Math.abs(dx) < 6) return; d.moved = true; setPull(Math.max(0, dx)); }}
          onPointerUp={(e) => { const d = tabDrag.current; tabDrag.current = null; if (!d) return; if (!d.moved) { setStepsOpen(true); return; } settle(d.x - e.clientX, Date.now() - d.t); }}
          onPointerCancel={() => { tabDrag.current = null; setPull(null); }}
          onClick={(e) => { if (e.detail === 0) setStepsOpen(true); }}
          aria-label={`Your steps: ${doneCount} done${nextStep ? `, next ${nextStep.title}` : ''}. Swipe left or tap to open`}>
          <CaretLeft size={14} weight="bold" aria-hidden />
        </button>,
        document.getElementById('phone-overlay-root') ?? document.body,
      )}
      <StepsPage open={stepsOpen} pull={pull} onClose={() => setStepsOpen(false)} steps={steps} today={today} coachFirst={first}
        seeAll={classwork ? () => navigate(classwork) : undefined} />

      {/* Next session, cleaned (owner, 2026-12-06): a title row like Your package, one line, then the times. */}
      {(onAsk || next) && (
        <div className="pj-block pj-plan" data-next-card>
          <div className="pj-title-row">
            <h3 className="pj-title">{next ? 'Your next session' : 'Make time to train'}</h3>
            <button type="button" className="pj-next-go"
              onClick={next ? () => navigate(`/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(next.id)}`) : onAsk}>
              {next ? 'View' : 'Own time'} <CaretRight size={13} aria-hidden />
            </button>
          </div>
          {next
            ? <p className="pj-plan-line">{next.startsAt ? sessionTime(next.startsAt) : 'Time not set'} · {next.status === 'pending' ? 'asked' : 'confirmed'} · with {next.trainerName?.split(' ')[0] ?? first}</p>
            : <p className="pj-plan-line">Tap a time to ask {first}.</p>}
          {times && <div className="pj-times">{times}</div>}
        </div>
      )}

      <CoachGiven items={notes} meal={meal} coachFirst={first} chat={chat} limit={3} />

    </section>
  );
}


/** What the coach gave: their notes (the recommendations), routines, programs and the meal plan. Shared with the room. */
export function CoachGiven({ items, meal, coachFirst, chat, limit, title = true }: {
  items: TimelineItem[]; meal: MyMealPlan | null; coachFirst: string; chat: string; limit?: number; title?: boolean;
}) {
  const navigate = useNavigate();
  const shown = limit ? items.slice(0, limit) : items;
  if (shown.length === 0 && !meal) return null;
  return (
    <div className="pj-block" data-coach-given>
      {title && <h3 className="pj-title">From {coachFirst}</h3>}
      <div className="pj-card pj-given">
        {shown.map((n) => {
          const Icon = n.kind === 'note' ? NotePencil : n.kind === 'routine' ? Barbell : CalendarBlank;
          const to = n.kind === 'routine' ? `/member/track/routine/${n.refId}` : n.kind === 'program' ? `/member/program/${n.refId}` : chat;
          const label = n.kind === 'note' ? (n.extra.done === true ? 'Note · you marked it done' : 'Note for you') : n.kind === 'routine' ? 'A routine for you' : 'A program for you';
          return (
            <button key={`${n.kind}${n.id}`} type="button" className="pj-given-row" onClick={() => navigate(to)} data-coach-item={n.kind}>
              <span className="pj-given-icon"><Icon size={18} aria-hidden /></span>
              <span className="pj-given-text"><small>{label} · {new Date(n.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}</small><strong>{firstLine(n.body) || 'Open to read'}</strong></span>
              <CaretRight size={14} aria-hidden />
            </button>
          );
        })}
        {meal && (
          <button type="button" className="pj-given-row" onClick={() => navigate('/member/meal-plan')} data-pj-meal>
            <span className="pj-given-icon"><ForkKnife size={18} aria-hidden /></span>
            <span className="pj-given-text"><small>Guidance, not medical advice</small><strong>Your meal plan</strong></span>
            <CaretRight size={14} aria-hidden />
          </button>
        )}
        <button type="button" className="pj-more" onClick={() => navigate(chat)}>
          <ChatCircleText size={16} aria-hidden /> Everything from {coachFirst} is in your chat <CaretRight size={13} aria-hidden />
        </button>
      </div>
    </div>
  );
}
