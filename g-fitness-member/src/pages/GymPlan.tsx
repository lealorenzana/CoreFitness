import './gym-plan.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowCounterClockwise, BellSlash, CalendarCheck, CaretDown, Check, Fire, Info, Lightbulb, GearSix, PencilSimple } from '@phosphor-icons/react';
import Notifications from '../components/Notifications';
import { IconButton } from '../components/layout/TabHeader';

import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import ArtCalendar from '../components/ui/ArtCalendar';
import { errorMessage } from '../utils/errorMessage';
import {
  saveMyPlan, DAY_LABELS, DAY_FULL, formatRemindAt, todayDow,
} from '../lib/api/gymPlans';
import { getCurrentMemberId } from '../services/bookingService';
import {
  loadTrainingPlan, suggestReminder, DAY_PRESETS, TIME_PRESETS, type TrainingPlanView,
} from '../services/trainingPlanService';
import { Page, PageTitle } from '../components/ui/page';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';
import { NocButton } from '../components/ui/noc';

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
type Scene = 'week' | 'days' | 'workouts' | 'reminder' | 'how';

// The reminder's dotted globe: rings of dots, smaller toward the rim, so the flat circle reads as a sphere.
const GLOBE = Array.from({ length: 8 }, (_, ring) => {
  const r = ring * 13;
  const count = ring === 0 ? 1 : Math.round((2 * Math.PI * r) / 13);
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + ring * 0.35;
    return { x: 100 + Math.cos(a) * r, y: 100 + Math.sin(a) * r, s: 4.2 - ring * 0.32 };
  });
}).flat();

/**
 * Plan your week, one long page told in scenes (owner, 2026-12-05, after the Voyager reference): This week, then
 * Training days in the gym's primary colour, Workouts by day in its second colour, the reminder in the dark, and how
 * the plan works. As you scroll the whole screen changes colour to the scene in front of you, and a scene coming in
 * or going out is blurred and faded by how far it is from view (scroll position written to CSS variables, no rAF).
 *
 * Nothing saves until Save: the plan is replaced whole (see `saveMyPlan`), so an unsaved change shows a pill pinned
 * to the foot of the screen. "This week" reads the plan as saved; the draft has not happened yet.
 */
export default function GymPlan() {
  const streaksOn = moduleOn(useGymApp(), 'streaks');
  const navigate = useNavigate();
  const { hash } = useLocation();
  const rootRef = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene>('week');
  const [memberId, setMemberId] = useState<string | null>(null);
  const [view, setView] = useState<TrainingPlanView | null>(null);
  const [days, setDays] = useState<number[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [remindAt, setRemindAt] = useState('17:00');
  const [routineByDay, setRoutineByDay] = useState<Record<number, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  // A day's workout choices, or the reminder's time fields, open in place. One at a time.
  const [open, setOpen] = useState<number | 'time' | null>(null);
  const planReady = !loading && view !== null;

  // The scroll story: each scene learns how far it is from view (--a, 0 in view to 1 out of it, --d its side),
  // and the scene across the middle of the screen gives the whole screen its colour.
  useEffect(() => {
    if (!planReady) return;
    const main = rootRef.current?.closest('main');
    if (!main) return;
    const onScroll = () => {
      const vp = main.getBoundingClientRect();
      const mid = vp.top + vp.height * 0.45;
      let current: Scene | null = null;
      main.querySelectorAll<HTMLElement>('[data-scene]').forEach((el) => {
        const r = el.getBoundingClientRect();
        const seen = Math.max(0, Math.min(r.bottom, vp.bottom) - Math.max(r.top, vp.top)) / Math.min(r.height, vp.height);
        // Two thirds in view reads clear; less than that blurs in step with how much is gone.
        const away = Math.max(0, (1 - Math.min(1, seen) - 0.35) / 0.65);
        el.style.setProperty('--a', away.toFixed(3));
        el.style.setProperty('--d', r.top > vp.top ? '1' : '-1');
        if (r.top <= mid && r.bottom > mid) current = el.dataset.scene as Scene;
      });
      if (current) setScene(current);
    };
    onScroll();
    main.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { main.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); };
  }, [planReady]);

  useEffect(() => {
    if (hash !== '#reminder' || !planReady) return;
    const frame = requestAnimationFrame(() => document.getElementById('reminder')?.scrollIntoView({ block: 'start' }));
    return () => cancelAnimationFrame(frame);
  }, [hash, planReady]);

  const reset = (v: TrainingPlanView) => {
    setDays(v.days);
    setRemindAt(v.remindAt);
    setRoutineByDay(v.routineByDay);
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const id = await getCurrentMemberId();
      setMemberId(id);
      if (!id) return;
      const v = await loadTrainingPlan(id);
      setView(v);
      reset(v);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not load your plan'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const toggleDay = (d: number) => {
    setDays((current) => current.includes(d) ? current.filter((x) => x !== d) : [...current, d].sort((a, b) => a - b));
  };
  const pickRoutine = (d: number, id: string) => {
    setRoutineByDay((m) => ({ ...m, [d]: id || null }));
    setOpen(null);
  };

  const save = async () => {
    if (!memberId) return;
    setSaving(true);
    try {
      await saveMyPlan(memberId, days, remindAt, routineByDay);
      toast.success(days.length === 0
        ? 'Plan cleared, no more reminders'
        : `Saved. ${days.length} ${days.length === 1 ? 'day' : 'days'} a week at ${formatRemindAt(remindAt)}`);
      setOpen(null);
      await load();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save your plan'));
      void load();
    } finally {
      setSaving(false);
    }
  };

  // Unsaved = different from what the server holds, so toggling a day on and off again leaves nothing to save.
  const dirty = view != null && (
    days.join() !== view.days.join()
    || remindAt !== view.remindAt
    || days.some((d) => (routineByDay[d] ?? null) !== (view.routineByDay[d] ?? null))
  );
  const today = todayDow();
  const routines = view?.routines ?? null;
  // A day the coach set (0145), while the draft still matches what was saved.
  const coachSet = (d: number) => view != null && view.coachDays.includes(d) && days.includes(d)
    && (routineByDay[d] ?? null) === (view.routineByDay[d] ?? null);
  const samePreset = (p: number[]) => p.length === days.length && p.every((d) => days.includes(d));
  const chosen = WEEKDAYS.filter((d) => days.includes(d));

  const saved = view?.days ?? [];
  const keptThisWeek = view?.weekCheckIns
    ? saved.filter((d) => d <= today && view.weekCheckIns![d]).length : null;
  const visitsThisWeek = view?.weekCheckIns?.filter(Boolean).length ?? 0;
  const suggestion = view?.usualCheckIn ? suggestReminder(view.usualCheckIn) : null;
  const weekProgress = saved.length && view?.weekCheckIns ? Math.min(1, visitsThisWeek / saved.length) : null;
  const nextOffset = Array.from({ length: 8 }, (_, offset) => offset).find(offset =>
    saved.includes((today + offset) % 7) && !(offset === 0 && view?.weekCheckIns?.[today]));
  const nextDay = nextOffset === undefined ? null : nextOffset === 0 ? 'Today' : nextOffset === 1 ? 'Tomorrow' : DAY_FULL[(today + nextOffset) % 7];
  const [clock, period] = formatRemindAt(remindAt).split(' ');
  const [hh, mm] = remindAt.split(':').map(Number);
  const goTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <Page className={`member-gym-plan pw2 pw2--${scene}`}>
      <PageTitle back fallback="/member/book-class?tab=workout" title="Plan your week"
        subtitle={loading ? 'Pick your days and when to be reminded'
          : saved.length === 0 ? 'No days chosen yet'
          : `${saved.length} ${saved.length === 1 ? 'day' : 'days'} a week, reminder at ${formatRemindAt(view!.remindAt)}`}
        action={<div className="gym-plan-header-actions"><Notifications /><IconButton label="Settings" onClick={() => navigate('/member/settings')}><GearSix size={17} /></IconButton></div>} />

      {loading || !view ? (
        <SkeletonList count={4} />
      ) : (
        <div className="pw2-story" ref={rootRef}>
          {/* ── This week ── */}
          <section className="pw2-scene" data-scene="week" aria-labelledby="pw2-week">
            <div className="pw2-in">
              <p className="pw2-kicker">This week</p>
              <h2 id="pw2-week" className="pw2-display">
                {saved.length === 0 ? 'No plan yet.' : view.weekCheckIns
                  ? <>{Math.min(visitsThisWeek, saved.length)} of {saved.length} visits{visitsThisWeek >= saved.length ? ', goal reached.' : '.'}</>
                  : 'Your week.'}
              </h2>

              <div className="pw2-card pw2-next">
                <svg className="pw2-ring" viewBox="0 0 100 100" role="img"
                  aria-label={weekProgress === null ? 'Weekly progress unavailable' : `${Math.round(weekProgress * 100)} percent of weekly goal`}>
                  <circle cx="50" cy="50" r="42" fill="none" className="pw2-ring-track" strokeWidth="8" />
                  <circle cx="50" cy="50" r="42" fill="none" className="pw2-ring-fill" strokeWidth="8" strokeLinecap="round"
                    strokeDasharray="263.9" strokeDashoffset={263.9 * (1 - (weekProgress ?? 0))} transform="rotate(-90 50 50)" />
                  <text x="50" y="57" textAnchor="middle">{weekProgress === null ? 'n/a' : `${Math.round(weekProgress * 100)}%`}</text>
                </svg>
                <div className="pw2-next-copy">
                  <strong>{nextDay ? `Next: ${nextDay}` : 'No days set'}</strong>
                  <span><CalendarCheck size={14} aria-hidden="true" /> {nextDay ? formatRemindAt(view.remindAt) : 'Choose your training days'}</span>
                  {streaksOn && view.streakWeeks != null && view.streakWeeks > 0 && (
                    <span className="pw2-streak"><Fire size={13} weight="fill" aria-hidden="true" /> {view.streakWeeks} {view.streakWeeks === 1 ? 'week' : 'weeks'} in a row</span>
                  )}
                </div>
                <button type="button" className="pw2-wide" onClick={() => goTo(saved.length ? 'reminder' : 'pw2-days-scene')}>
                  {saved.length ? 'Change my reminder' : 'Choose my days'}
                </button>
              </div>

              <div className="pw2-card pw2-list">
                <div className="pw2-list-head"><span>Check-ins</span>
                  <span>{view.weekCheckIns ? `${visitsThisWeek} visits${saved.length ? `, ${keptThisWeek} on a planned day` : ''}` : ''}</span></div>
                {view.weekCheckIns ? (
                  <ol aria-label="Check-ins for this week">
                    {WEEKDAYS.map((day) => {
                      const checked = view.weekCheckIns![day];
                      const planned = saved.includes(day);
                      const status = checked ? 'Checked in' : day === today ? 'Today' : planned ? 'Planned' : 'Rest';
                      return (
                        <li key={day} data-checked={checked} data-planned={planned} aria-current={day === today ? 'date' : undefined}>
                          <i aria-hidden="true">{checked && <Check size={12} weight="bold" />}</i>
                          <span>{DAY_FULL[day]} <small>{view.weekDayNumbers[day]}</small></span>
                          <b>{status}</b>
                        </li>
                      );
                    })}
                  </ol>
                ) : <p className="pw2-note">Your check-ins could not be read just now.</p>}
              </div>
            </div>
          </section>

          {/* ── Training days: the gym's primary colour ── */}
          <section className="pw2-scene" data-scene="days" id="pw2-days-scene" aria-labelledby="pw2-days">
            <div className="pw2-in">
              <p className="pw2-kicker">Training days</p>
              <h2 id="pw2-days" className="pw2-display">Which days do you train?</h2>
              <p className="pw2-lede">{days.length ? `${days.length} ${days.length === 1 ? 'day' : 'days'} a week, ${7 - days.length} rest. Repeats every week.` : 'Tap the days you come in.'}</p>
              <div className="pw2-chips pw2-chips--days" role="group" aria-label="Choose recurring weekdays">
                {WEEKDAYS.map(day => (
                  <button key={day} type="button" aria-label={DAY_FULL[day]} aria-pressed={days.includes(day)} data-today={day === today || undefined}
                    onClick={() => toggleDay(day)}>
                    {days.includes(day) && <Check size={14} weight="bold" aria-hidden="true" />}{DAY_LABELS[day]}
                  </button>
                ))}
              </div>
              <p className="pw2-label">Quick schedules</p>
              <div className="pw2-chips" role="group" aria-label="Quick schedules">
                {DAY_PRESETS.map(p => <button key={p.label} type="button" aria-pressed={samePreset(p.days)} onClick={() => setDays([...p.days])}>
                  {samePreset(p.days) && <Check size={14} weight="bold" aria-hidden="true" />}{p.label}
                </button>)}
              </div>
              {days.some(coachSet) && <p className="pw2-note">Set by the coach: {days.filter(coachSet).map((d) => DAY_LABELS[d]).join(', ')}</p>}
              {days.length === 0 && dirty && <p className="pw2-note is-warn">No days chosen. Saving now turns reminders off completely.</p>}
              <details className="pw2-card pw2-fold">
                <summary>See it on the month <CaretDown size={16} aria-hidden="true" /></summary>
                <ArtCalendar appearance="gym" month={calendarMonth} onMonthChange={setCalendarMonth} label="Training days calendar"
                  caption="Tap a date to select or remove that weekday every week."
                  onSelect={(day) => toggleDay(day.getDay())}
                  dayState={(day) => ({ marked: days.includes(day.getDay()), selected: days.includes(day.getDay()),
                    description: days.includes(day.getDay()) ? 'Weekly training day. Tap to remove this weekday' : 'Tap to train on this weekday each week' })} />
              </details>
              <p className="pw2-note">Classes and coach sessions are booked separately.</p>
            </div>
          </section>

          {/* ── Workouts by day (0089): the gym's second colour ── */}
          <section className="pw2-scene" data-scene="workouts" aria-labelledby="pw2-workouts">
            <div className="pw2-in">
              <p className="pw2-kicker">Workouts by day</p>
              <h2 id="pw2-workouts" className="pw2-display">What do you train each day?</h2>
              {days.length === 0 ? <p className="pw2-lede">Choose your training days first, then give each one a workout.</p>
                : !view.routinesSupported ? <p className="pw2-lede">Workout assignments are unavailable right now.</p>
                : routines && routines.length > 0 ? (<>
                  <p className="pw2-lede">Planned workouts show on Today and in your reminder.</p>
                  <div className="pw2-card pw2-list pw2-split">
                    <div className="pw2-list-head"><span>Your split</span><span>{days.filter(d => routineByDay[d]).length} / {days.length} set</span></div>
                    <ol>
                      {chosen.map(day => {
                        const routineId = routineByDay[day];
                        const routine = routines.find(r => r.id === routineId);
                        const name = routine?.name ?? (routineId ? 'Unavailable workout' : 'Any workout');
                        const isOpen = open === day;
                        return (
                          <li key={day} data-checked={!!routine} data-open={isOpen || undefined}>
                            <button type="button" className="pw2-row" aria-expanded={isOpen} aria-controls={`pw2-choices-${day}`}
                              aria-label={`Workout on ${DAY_FULL[day]}: ${name}`} onClick={() => setOpen(isOpen ? null : day)}>
                              <i aria-hidden="true">{routine && <Check size={12} weight="bold" />}</i>
                              <span><small>{DAY_FULL[day]}{coachSet(day) ? ', set by the coach' : ''}</small>{name}</span>
                              <b>{routine ? `${routine.exercises.length} exercises` : 'Pick'}</b>
                              <CaretDown size={15} aria-hidden="true" />
                            </button>
                            {isOpen && (
                              <div className="pw2-chips pw2-choices" id={`pw2-choices-${day}`} role="radiogroup" aria-label={`Workout on ${DAY_FULL[day]}`}>
                                {[{ id: '', name: 'Any workout' }, ...routines].map(r => {
                                  const on = r.id === (routineId ?? '');
                                  return <button key={r.id} type="button" role="radio" aria-checked={on} onClick={() => pickRoutine(day, r.id)}>
                                    {on && <Check size={14} weight="bold" aria-hidden="true" />}{r.name}
                                  </button>;
                                })}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                </>) : routines ? (
                  <button type="button" onClick={() => navigate('/member/track')} className="pw2-card pw2-empty">
                    <span>Save a routine, like leg day or arms day, and you can plan it for a day here.</span><b>Build one</b>
                  </button>
                ) : <p className="pw2-lede">Your routines could not be read just now.</p>}
            </div>
          </section>

          {/* ── Your reminder: the dark scene ── */}
          <section className="pw2-scene" data-scene="reminder" id="reminder" aria-labelledby="pw2-reminder">
            <span className="pw2-spark is-1" aria-hidden="true" /><span className="pw2-spark is-2" aria-hidden="true" /><span className="pw2-spark is-3" aria-hidden="true" />
            <div className="pw2-in">
              <p className="pw2-kicker">Your reminder</p>
              <h2 id="pw2-reminder" className="pw2-display">When should we nudge you?</h2>
              <div className="pw2-globe">
                <svg viewBox="0 0 200 200" aria-hidden="true">
                  <g className="pw2-dots">{GLOBE.map((g, i) => <circle key={i} cx={g.x} cy={g.y} r={g.s} />)}</g>
                  <path className="pw2-hand" d="M100 100V58" strokeWidth="7" transform={`rotate(${hh % 12 * 30 + mm / 2} 100 100)`} />
                  <path className="pw2-hand" d="M100 100V34" strokeWidth="4.5" transform={`rotate(${mm * 6} 100 100)`} />
                  <circle className="pw2-pin" cx="100" cy="100" r="7" />
                </svg>
              </div>
              <p className="pw2-time"><strong>{clock}</strong><span>{period}</span></p>
              <p className="pw2-lede pw2-center">Same time on each training day.</p>
              <button type="button" className="pw2-wide pw2-change" aria-expanded={open === 'time'} aria-controls="pw2-time-fields"
                aria-label={`Reminder time: ${formatRemindAt(remindAt)}. Change`} onClick={() => setOpen(open === 'time' ? null : 'time')}>
                <PencilSimple size={16} aria-hidden="true" /> {open === 'time' ? 'Close' : 'Change the time'}
              </button>
              {open === 'time' && <TimeFields key={remindAt} value={remindAt} onApply={value => { setRemindAt(value); setOpen(null); }} />}
              <p className="pw2-label">Quick times</p>
              <div className="pw2-chips" role="group" aria-label="Quick reminder times">
                {TIME_PRESETS.map(t => <button type="button" key={t.value} aria-pressed={remindAt === t.value} onClick={() => setRemindAt(t.value)}>
                  {remindAt === t.value && <Check size={14} weight="bold" aria-hidden="true" />}{t.label}
                </button>)}
              </div>
              {!days.length && <p className="pw2-note">Choose training days to turn reminders on.</p>}
              {view.usualCheckIn && suggestion && (
                <p className="pw2-tip"><Lightbulb size={16} weight="fill" aria-hidden />
                  <span>You usually check in around {formatRemindAt(view.usualCheckIn)}.
                    {remindAt !== suggestion && <> <button type="button" onClick={() => setRemindAt(suggestion)}>Use {formatRemindAt(suggestion)}</button></>}
                  </span>
                </p>
              )}
            </div>
          </section>

          {/* ── How it works ── */}
          <section className="pw2-scene pw2-scene--short" data-scene="how" aria-labelledby="pw2-how">
            <div className="pw2-in">
              <p className="pw2-kicker"><Info size={14} aria-hidden="true" /> How your plan works</p>
              <h2 id="pw2-how" className="pw2-display">A nudge, never a nag.</h2>
              <div className="pw2-card pw2-list">
                <ol>
                  <li><i aria-hidden="true">1</i><span><small>An entry on Today</small>Every chosen day, with the time, the workout if you set one, and whether you have checked in.</span></li>
                  <li><i aria-hidden="true">2</i><span><small>One notification after your time</small>Only if you have not checked in that day, and only within three hours of it.</span></li>
                  <li><i aria-hidden="true">3</i><span><small>Weeks in a row</small>A week counts when you visit at least as many days as your plan has, on any days. It is measured against the plan you have now.</span></li>
                </ol>
              </div>
            </div>
          </section>

          {/* ── Unsaved changes: a pill pinned to the foot of the screen while there are any. ── */}
          {dirty && (
            <div role="region" aria-label="Unsaved changes" className="pw2-save">
              <button type="button" onClick={() => { reset(view); setOpen(null); }} disabled={saving} className="pw2-undo">
                <ArrowCounterClockwise size={15} aria-hidden /> Undo
              </button>
              <NocButton variant="fill" onClick={save} disabled={saving} className="flex-1 pw2-save-btn"
                icon={days.length === 0 ? <BellSlash size={16} /> : <CalendarCheck size={16} />}>
                {saving ? 'Saving…' : days.length === 0 ? 'Save, reminders off' : 'Save plan'}
              </NocButton>
            </div>
          )}
        </div>
      )}
    </Page>
  );
}

/** The reminder's own time, set in place under the clock. */
function TimeFields({ value, onApply }: { value: string; onApply: (time: string) => void }) {
  const [initialHour, initialMinute] = value.split(':');
  const [hour, setHour] = useState(String(Number(initialHour) % 12 || 12));
  const [minute, setMinute] = useState(initialMinute);
  const [period, setPeriod] = useState(Number(initialHour) < 12 ? 'AM' : 'PM');
  const valid = Number(hour) >= 1 && Number(hour) <= 12 && minute !== '' && Number(minute) < 60;
  const apply = () => {
    if (!valid) return;
    const hour24 = Number(hour) % 12 + (period === 'PM' ? 12 : 0);
    onApply(`${String(hour24).padStart(2, '0')}:${minute.padStart(2, '0')}`);
  };
  return (
    <form className="pw2-card pw2-time-fields" id="pw2-time-fields" onSubmit={event => { event.preventDefault(); apply(); }}>
      <label>Hour
        <input type="text" inputMode="numeric" maxLength={2} value={hour} autoFocus
          onFocus={event => event.currentTarget.select()}
          onChange={event => setHour(event.target.value.replace(/\D/g, ''))} />
      </label>
      <label>Minute
        <input type="text" inputMode="numeric" maxLength={2} value={minute}
          onFocus={event => event.currentTarget.select()}
          onChange={event => setMinute(event.target.value.replace(/\D/g, ''))} />
      </label>
      <fieldset><legend>Period</legend>
        {['AM', 'PM'].map(option => (
          <button type="button" key={option} aria-pressed={period === option} onClick={() => setPeriod(option)}>{option}</button>
        ))}
      </fieldset>
      <button type="submit" className="pw2-wide" disabled={!valid}>Set time</button>
      {!valid && <p className="pw2-note is-warn" role="status">Enter an hour from 1 to 12 and a minute from 00 to 59.</p>}
    </form>
  );
}
