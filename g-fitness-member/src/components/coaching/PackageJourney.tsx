import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, CalendarBlank, CalendarCheck, CaretRight, ChatCircleText, Check, ClipboardText, FlagCheckered, ForkKnife, NotePencil, UserSwitch, type Icon } from '@phosphor-icons/react';
import Avatar from '../ui/Avatar';
import { ProgressBar } from '../ui/noc';
import { monthsLabel, type Coaching } from '../../lib/api/coaching';
import { dueLabel, roomClasswork, WORK_STATUS, type Classwork } from '../../lib/api/rooms';
import { coachTimeline, type TimelineItem } from '../../lib/api/coachPlace';
import type { MyMealPlan } from '../../lib/api/mealPlans';
import type { MyBooking } from '../../services/bookingService';
import { localDateKey, todayKey } from '../../utils/dates';
import './package-journey.css';

type StepState = 'done' | 'todo' | 'later';
interface Step { key: string; day: string | null; title: string; meta: string; state: StepState; icon: Icon; action?: string; onClick?: () => void }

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
 * has given the member. Paying, the stand-in and ending stay in Package details (MyPackage's sheet).
 * Everything here is read: a step exists because a row does, never a filler.
 */
export default function PackageJourney({ pkg, next, meal, unread, onDetails, onAsk, times }: {
  pkg: Coaching;
  /** The next session with this coach or their stand-in; null when none is asked for; undefined while loading. */
  next: MyBooking | null | undefined;
  meal: MyMealPlan | null;
  unread: number;
  onDetails: () => void;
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
      key: 'next', day: next.startsAt ? localDateKey(next.startsAt) : null, title: `Session with ${next.trainerName?.split(' ')[0] ?? first}`,
      meta: `${next.startsAt ? sessionTime(next.startsAt) : 'Time not set'} · ${next.status === 'pending' ? 'asked, waiting for a yes' : 'confirmed'}`, state: 'todo' as const,
      icon: CalendarCheck, action: 'View', onClick: () => navigate(`/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(next.id)}`),
    }] : next === null && onAsk ? [{
      key: 'ask', day: today, title: 'Ask for your next session', meta: `No session with ${first} yet`, state: 'todo' as const, icon: CalendarBlank, action: 'Ask', onClick: onAsk,
    }] : []),
    ...(pkg.standin ? [{ key: 'standin', day: pkg.standin.from, title: `${pkg.standin.name.split(' ')[0]} stands in`, meta: `Until ${longDay(pkg.standin.to)}`, state: (pkg.standin.from <= today ? 'done' : 'later') as StepState, icon: UserSwitch }] : []),
    ...(pkg.endsOn ? [{ key: 'end', day: pkg.endsOn, title: 'Package ends', meta: daysLeft === null ? '' : daysLeft === 0 ? 'Today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'} left`, state: 'later' as const, icon: FlagCheckered, action: 'Details', onClick: onDetails }] : []),
  ].sort((a, b) => (a.day ?? today).localeCompare(b.day ?? today) || (a.key === 'start' ? -1 : b.key === 'start' ? 1 : 0));

  return (
    <section className="pj" aria-label="Your coaching package" data-package-journey>
      <header className="pj-head">
        <div className="pj-who">
          <Avatar name={pkg.trainerName} photoUrl={pkg.trainerPhoto} size={48} />
          <div className="pj-who-text">
            <span>Your package</span>
            <strong>{pkg.trainerName}</strong>
            <small>{monthsLabel(pkg.months)}{pkg.startsOn && pkg.endsOn ? ` · ${longDay(pkg.startsOn)} to ${longDay(pkg.endsOn)}` : ''}</small>
          </div>
          {frac !== null && <b className="pj-percent" data-package-percent>{Math.round(Math.min(1, Math.max(0, frac)) * 100)}%</b>}
        </div>
        {frac !== null && <ProgressBar fraction={Math.min(1, Math.max(0, frac))} />}
        <div className="pj-doors">
          <button type="button" className="pj-door" onClick={() => navigate(chat)} data-package-chat>
            <ChatCircleText size={20} weight="duotone" aria-hidden />
            <span><strong>Chat</strong><small>{unread > 0 ? `${unread > 99 ? '99+' : unread} new` : `With ${first}`}</small></span>
            {unread > 0 && <i className="pj-dot" aria-hidden />}
          </button>
          {classwork && (
            <button type="button" className="pj-door" onClick={() => navigate(classwork)} data-package-classwork>
              <ClipboardText size={20} weight="duotone" aria-hidden />
              <span><strong>Classwork</strong><small>{work === undefined ? 'Loading' : toDo.length > 0 ? `${toDo.length} to do` : 'All caught up'}</small></span>
              {toDo.length > 0 && <i className="pj-dot" aria-hidden />}
            </button>
          )}
        </div>
        <button type="button" className="pj-details" onClick={onDetails} data-package-details>
          <span><strong>Package details</strong><small>Payment, stand in coach, switch or end</small></span>
          <CaretRight size={16} aria-hidden />
        </button>
      </header>

      <div className="pj-block">
        <h3 className="pj-title">Your steps</h3>
        <StepTimeline steps={steps} today={today} seeAll={classwork ? () => navigate(classwork) : undefined} />
        {work !== undefined && workSteps.length === 0 && room && <p className="pj-quiet">{first} has not set any classwork yet. It lands here with its due date.</p>}
      </div>

      {(onAsk || next) && (
        <div className="pj-card pj-next" data-next-card>
          <div className="pj-next-top">
            <span className="pj-next-text">
              <small>With {next?.trainerName?.split(' ')[0] ?? first}</small>
              <strong>{next ? 'Your next session' : 'Make time to train'}</strong>
              <span>{next ? `${next.startsAt ? sessionTime(next.startsAt) : 'Time not set'} · ${next.status === 'pending' ? 'asked' : 'confirmed'}` : 'Find a time for your next session together.'}</span>
            </span>
          </div>
          <button type="button" className="pj-next-go"
            onClick={next ? () => navigate(`/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(next.id)}`) : onAsk}>
            {next ? 'View session' : 'Choose your own time'} <CaretRight size={14} aria-hidden />
          </button>
          {times && <div className="pj-times">{times}</div>}
        </div>
      )}

      <CoachGiven items={notes} meal={meal} coachFirst={first} chat={chat} limit={3} />

    </section>
  );
}

const gutterDay = (ymd: string, today: string) => {
  if (ymd === today) return 'Today';
  const d = new Date(`${ymd}T12:00:00+08:00`);
  const days = Math.round((d.getTime() - new Date(`${today}T12:00:00+08:00`).getTime()) / 86400000);
  return days > 0 && days < 7
    ? d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Manila' })
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });
};

/**
 * The steps as one timeline card, in the same language as Today's "Your next steps" (owner, 2026-12-04): a label
 * per group down the left, a line with a dot per step. Bounded at any count: what is done folds into one line, then
 * Now (the first thing to do, with its button), the next two, and the package's end; the rest is behind See all.
 */
function StepTimeline({ steps, today, seeAll }: { steps: Step[]; today: string; seeAll?: () => void }) {
  const done = steps.filter((s) => s.state === 'done');
  const open = steps.filter((s) => s.state !== 'done');
  const end = open.find((s) => s.key === 'end');
  const ahead = open.filter((s) => s !== end);
  const shown = ahead.slice(0, 3);
  const hidden = ahead.length - shown.length;
  type Row = { key: string; gutter: string; live?: boolean; step?: Step; summary?: string };
  const rows: Row[] = [
    ...(done.length ? [{ key: 'done', gutter: 'Done', summary: done.map((s) => s.title).join(' · ') }] : []),
    ...shown.map((s, i) => ({ key: s.key, step: s, live: i === 0,
      gutter: i === 0 && (s.day ?? today) <= today ? 'Now' : gutterDay(s.day ?? today, today) })),
    ...(end ? [{ key: end.key, step: end, gutter: gutterDay(end.day ?? today, today) }] : []),
  ];
  return (
    <div className="pj-card pj-line" data-step-timeline>
      {rows.map((r, i) => {
        const s = r.step;
        const head = i === 0 || rows[i - 1].gutter !== r.gutter;
        const Icon = s?.icon;
        return (
          <div key={r.key} className="pj-line-row" data-step={r.key} data-state={s?.state ?? 'done'} data-live={r.live || undefined}>
            <span className="pj-line-gutter">{head ? r.gutter : ''}</span>
            <div className="pj-line-body" data-last={i === rows.length - 1 || undefined}>
              <span className="pj-line-dot" aria-hidden>{!s && <Check size={8} weight="bold" />}</span>
              {r.summary !== undefined ? (
                <p className="pj-line-done"><strong>{done.length} done</strong><span>{r.summary}</span></p>
              ) : s && (
                <>
                  <button type="button" className="pj-line-main" onClick={s.onClick} disabled={!s.onClick}>
                    <strong>{s.title}</strong>
                    {s.meta && <span>{s.meta}</span>}
                  </button>
                  {r.live && s.onClick && (
                    <button type="button" className="pj-line-go" onClick={s.onClick}>
                      {Icon && <Icon size={16} aria-hidden />} {s.action ?? 'Open'}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
      {(hidden > 0 || seeAll) && seeAll && (
        <button type="button" className="pj-line-more" onClick={seeAll}>
          {hidden > 0 ? `${hidden} more step${hidden === 1 ? '' : 's'} in your package` : 'See every step in your package'} <CaretRight size={13} aria-hidden />
        </button>
      )}
    </div>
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
