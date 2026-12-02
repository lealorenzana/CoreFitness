import './gym-plan.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowCounterClockwise, BellSlash, CalendarCheck, CaretDown, Check, Lightning, Fire, Info, Lightbulb, GearSix, ArrowUpRight } from '@phosphor-icons/react';
import Notifications from '../components/Notifications';
import { IconButton } from '../components/layout/TabHeader';

import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import WeekMarks from '../components/ui/WeekMarks';
import ArtCalendar from '../components/ui/ArtCalendar';
import GlassSheet from '../components/ui/GlassSheet';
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
import { LineRow, NocButton } from '../components/ui/noc';

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

/**
 * Training plan — which days, what you train on each, and when to be nudged
 * (reworked 2026-09-19, with 0089).
 *
 *   This week      Today's week marks, "2 of 5 planned days", weeks in a row
 *   Days           presets, then the seven days
 *   On each day    a routine per chosen day (0089), or "any workout"
 *   Reminder       presets, the time, and your usual check-in time as a hint
 *   How it works   folded away: what the plan actually does
 *
 * Nothing saves until Save — the plan is replaced whole (see `saveMyPlan`) —
 * so an unsaved change shows a bar that stays in reach however long the page.
 *
 * One time for the whole week rather than per-day: the plan is a habit, not a
 * calendar. Colour roles: a chosen day is violet, today an amber edge, Save amber.
 */
export default function GymPlan() {
  const streaksOn = moduleOn(useGymApp(), 'streaks');
  const navigate = useNavigate();
  const { hash } = useLocation();
  const [panel, setPanel] = useState<'days' | 'workouts' | 'reminder' | 'guide' | null>(null);
  const panelTrigger = useRef<HTMLButtonElement | null>(null);
  const closePanel = useCallback(() => { setPanel(null); panelTrigger.current?.focus(); }, []);
  const pickerTrigger = useRef<HTMLButtonElement>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [view, setView] = useState<TrainingPlanView | null>(null);
  const [days, setDays] = useState<number[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [remindAt, setRemindAt] = useState('17:00');
  const [routineByDay, setRoutineByDay] = useState<Record<number, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState<number | 'time' | null>(null);
  const planReady = !loading && view !== null;
  useEffect(() => {
    if (hash !== '#reminder' || !planReady) return;
    const frame = requestAnimationFrame(() => setPanel('reminder'));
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
  const applyPreset = (preset: number[]) => {
    setDays([...preset]);
  };
  const pickTime = (t: string) => setRemindAt(t);
  const pickRoutine = (d: number, id: string) => {
    setRoutineByDay((m) => ({ ...m, [d]: id || null }));
  };
  const openPicker = (next: number | 'time', trigger: HTMLButtonElement) => {
    pickerTrigger.current = trigger;
    setPicker(next);
  };
  const closePicker = useCallback(() => {
    setPicker(null);
    pickerTrigger.current?.focus();
  }, []);

  const save = async () => {
    if (!memberId) return;
    setSaving(true);
    try {
      await saveMyPlan(memberId, days, remindAt, routineByDay);
      toast.success(days.length === 0
        ? 'Plan cleared — no more reminders'
        : `Saved. ${days.length} ${days.length === 1 ? 'day' : 'days'} a week at ${formatRemindAt(remindAt)}`);
      await load();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save your plan'));
      void load();
    } finally {
      setSaving(false);
    }
  };

  // Unsaved = different from what the server holds, so toggling a day on and
  // off again leaves nothing to save.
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
  const perDayRows = days.length > 0 && !!view?.routinesSupported && !!routines && routines.length > 0;
  const samePreset = (p: number[]) => p.length === days.length && p.every((d) => days.includes(d));

  // This week against the plan *as saved* — the draft has not happened yet.
  const saved = view?.days ?? [];
  const keptThisWeek = view?.weekCheckIns
    ? saved.filter((d) => d <= today && view.weekCheckIns![d]).length : null;
  const visitsThisWeek = view?.weekCheckIns?.filter(Boolean).length ?? 0;
  const suggestion = view?.usualCheckIn ? suggestReminder(view.usualCheckIn) : null;
  const weekProgress = saved.length && view?.weekCheckIns ? Math.min(1, visitsThisWeek / saved.length) : null;
  const nextOffset = Array.from({ length: 8 }, (_, offset) => offset).find(offset =>
    saved.includes((today + offset) % 7) && !(offset === 0 && view?.weekCheckIns?.[today]));
  const nextDay = nextOffset === undefined ? null : nextOffset === 0 ? 'Today' : nextOffset === 1 ? 'Tomorrow' : DAY_FULL[(today + nextOffset) % 7];

  const sheetFooter = <div className="plan-sheet-footer">
    <p>{panel === 'guide' ? 'Progress reflects your saved plan.' : 'Changes stay in your draft until you save the plan.'}</p>
    <NocButton className="w-full plan-sheet-done" onClick={closePanel}>Done</NocButton>
  </div>;

  return (
    <Page className="member-gym-plan">
      <PageTitle back fallback="/member/book-class?tab=workout" title="Plan your week"
        subtitle={loading ? 'Pick your days and when to be reminded'
          : saved.length === 0 ? 'No days chosen yet'
          : `${saved.length} ${saved.length === 1 ? 'day' : 'days'} a week · reminder at ${formatRemindAt(view!.remindAt)}`}
        action={<div className="gym-plan-header-actions"><Notifications /><IconButton label="Settings" onClick={() => navigate('/member/settings')}><GearSix size={17} /></IconButton></div>} />

      {loading || !view ? (
        <SkeletonList count={4} />
      ) : (
        <>
          <section className="gym-plan-week" aria-labelledby="gym-plan-week-heading">
            <div className="gym-plan-week-copy">
              <h2 id="gym-plan-week-heading">This week</h2>
              {saved.length === 0 ? (
                <><strong className="gym-plan-week-empty">No plan yet</strong><p>Choose your training days below.</p></>
              ) : view.weekCheckIns ? (
                <>
                  <p className="gym-plan-progress">
                    <strong>{Math.min(visitsThisWeek, saved.length)} / {saved.length}</strong> visits
                  </p>
                  <p>{visitsThisWeek >= saved.length ? 'Weekly goal reached' : `${keptThisWeek} on a planned day`}</p>
                </>
              ) : <p>Your check-ins could not be read just now.</p>}
              {streaksOn && view.streakWeeks != null && view.streakWeeks > 0 && (
                <p className="gym-plan-streak"><Fire size={14} weight="fill" /> {view.streakWeeks} {view.streakWeeks === 1 ? 'week' : 'weeks'} in a row</p>
              )}
            </div>
            <div className="gym-plan-week-detail">
              <svg className="gym-plan-goal-ring" viewBox="0 0 64 64" role="img"
                aria-label={weekProgress === null ? 'Weekly progress unavailable' : `${Math.round(weekProgress * 100)} percent of weekly goal`}>
                <circle cx="32" cy="32" r="26" fill="none" stroke="var(--color-hairline)" strokeWidth="5" />
                <circle cx="32" cy="32" r="26" fill="none" stroke="var(--color-primary-300)" strokeWidth="5"
                  strokeDasharray="163.36" strokeDashoffset={163.36 * (1 - (weekProgress ?? 0))}
                  strokeLinecap="round" transform="rotate(-90 32 32)" />
                <text x="32" y="36" textAnchor="middle">{weekProgress === null ? '—' : `${Math.round(weekProgress * 100)}%`}</text>
              </svg>
              <div><span>Next planned</span><strong>{nextDay ?? 'No days set'}</strong>
                {nextDay && <small>{formatRemindAt(view.remindAt)}</small>}
              </div>
            </div>
            {saved.length > 0 && view.weekCheckIns && (
              <div className="gym-plan-week-marks">
                <WeekMarks days={view.weekCheckIns} dayNumbers={view.weekDayNumbers} todayIndex={today} planned={saved} />
              </div>
            )}
          </section>

          <div className="gym-plan-tile-grid" aria-label="Customize your plan">
            {([
              { id: 'days', title: 'Training days', detail: days.length ? WEEKDAYS.filter(day => days.includes(day)).map(day => DAY_LABELS[day]).join(' · ') : 'Choose your weekdays', figure: String(days.length), unit: 'days a week', tag: 'Schedule' },
              { id: 'workouts', title: 'Workouts by day', detail: 'Match routines to your days', figure: String(days.filter(day => routineByDay[day]).length), unit: `of ${days.length} days assigned`, tag: 'Training' },
              { id: 'reminder', title: 'Your reminder', detail: days.length ? 'On every training day' : 'Choose training days first', figure: formatRemindAt(remindAt).split(' ')[0], unit: formatRemindAt(remindAt).split(' ')[1], tag: 'Your time' },
              { id: 'guide', title: 'Weekly overview', detail: 'Your progress and plan', figure: view.weekCheckIns ? String(visitsThisWeek) : '—', unit: 'visits this week', tag: 'Progress' },
            ] as const).map(tile => (
              <button key={tile.id} type="button" className="gym-plan-tile noc-press-soft" aria-haspopup="dialog"
                onClick={event => { panelTrigger.current = event.currentTarget; setPanel(tile.id); }}>
                <span className="gym-plan-tile-tag">{tile.tag}</span>
                <span className="plan-art-slot" aria-hidden="true"><span className={`plan-power-stamp plan-power-stamp--${tile.id}`} /></span>
                <span className="gym-plan-tile-stat"><b>{tile.figure}</b><span>{tile.unit}</span></span>
                <span className="gym-plan-tile-marks" aria-hidden="true">
                  {WEEKDAYS.map(day => <i key={day} className={(tile.id === 'guide' ? view.weekCheckIns?.[day] : tile.id === 'workouts' ? days.includes(day) && !!routineByDay[day] : days.includes(day)) ? 'is-on' : ''} />)}
                </span>
                <strong>{tile.title}</strong>
                <span className="gym-plan-tile-bottom"><span>{tile.detail}</span><ArrowUpRight size={16} aria-hidden="true" /></span>
              </button>
            ))}
          </div>

          {/* ── Days ── */}
          <GlassSheet open={panel === 'days' && picker === null} onClose={closePanel} title="Training days"
            subtitle="Choose the weekdays you train" className="member-gym-plan gym-plan-customize"
            footer={sheetFooter}>
          <section className="gym-plan-days">
            <div className="plan-sheet-summary plan-sheet-hero plan-hero-days" aria-live="polite">
              <div><strong>{days.length}<small> / 7</small></strong><span>training days · {7 - days.length} rest</span></div>
              <p>{days.length ? WEEKDAYS.filter(day => days.includes(day)).map(day => DAY_LABELS[day]).join(' · ') : 'Choose your first day'}<small>Repeats every week</small></p>
            </div>
            <p className="plan-control-label">Your weekly rhythm</p>
            <div className="gym-plan-weekdays" role="group" aria-label="Choose recurring weekdays">
              {WEEKDAYS.map(day => (
                <button key={day} type="button" aria-label={DAY_FULL[day]} aria-pressed={days.includes(day)}
                  onClick={() => toggleDay(day)}><span>{DAY_LABELS[day]}</span><span className="plan-day-status" aria-hidden="true">{days.includes(day) ? <Check size={14} weight="bold" /> : '·'}</span></button>
              ))}
            </div>
            <p className="plan-control-label">Quick schedules</p>
            <div className="plan-preset-grid" role="group" aria-label="Quick schedules">
              {DAY_PRESETS.map(p => <button key={p.label} type="button" aria-pressed={samePreset(p.days)} onClick={() => applyPreset(p.days)}>
                <span>{p.label}<small>{p.days.length} days a week</small></span><span className="plan-preset-check" aria-hidden="true">{samePreset(p.days) && <Check size={13} weight="bold" />}</span>
              </button>)}
            </div>
            <details className="gym-plan-month">
              <summary>Month calendar <CaretDown size={15} aria-hidden="true" /></summary>
              <ArtCalendar appearance="gym" month={calendarMonth} onMonthChange={setCalendarMonth} label="Training days calendar"
                caption="Tap a date to select or remove that weekday every week."
              onSelect={(day) => toggleDay(day.getDay())}
              dayState={(day) => ({ marked: days.includes(day.getDay()), selected: days.includes(day.getDay()),
                description: days.includes(day.getDay()) ? 'Weekly training day. Tap to remove this weekday' : 'Tap to train on this weekday each week' })} />
              <div className="gym-plan-calendar-key" aria-label="Calendar legend"><span><i className="is-training" />Training day</span><span><i className="is-today" />Today</span></div>
            </details>
            <p className="gym-plan-hint gym-plan-booking-note">Classes and coach sessions are booked separately.</p>
            {!perDayRows && days.some(coachSet) && (
              <p style={{ fontSize: 12, marginTop: 10, color: 'var(--color-primary-300)' }}>
                Set by the coach: {days.filter(coachSet).map((d) => DAY_LABELS[d]).join(' · ')}
              </p>
            )}
            {days.length === 0 && dirty && (
              <p style={{ fontSize: 12.5, marginTop: 10, lineHeight: 1.5, color: 'var(--color-secondary)' }}>
                No days chosen. Saving now turns reminders off completely.
              </p>
            )}
          </section>

          </GlassSheet>

          {/* ── What you train on each day (0089) ── */}
          <GlassSheet open={panel === 'workouts' && picker === null} onClose={closePanel} title="Workouts by day"
            subtitle="Match a saved routine to each training day" className="member-gym-plan gym-plan-customize"
            footer={sheetFooter}>
          {days.length === 0 && <p className="gym-plan-hint">Choose your training days first, then assign a workout to each one.</p>}
          {!view.routinesSupported && <p className="gym-plan-hint">Workout assignments are unavailable right now.</p>}
          {days.length > 0 && view.routinesSupported && (
            <section className="gym-plan-routines">
              <div className="plan-sheet-hero plan-hero-workouts">
                <div className="plan-assignment-summary"><span><strong>{days.filter(day => routineByDay[day]).length}<small> / {days.length}</small></strong> days assigned</span><small>Your weekly split</small></div>
                <div className="plan-assignment-track" aria-hidden="true">{WEEKDAYS.filter(day => days.includes(day)).map(day => <span key={day} data-assigned={!!routineByDay[day]}><i>{routineByDay[day] ? <Check size={12} weight="bold" /> : '·'}</i>{DAY_LABELS[day]}</span>)}</div>
              </div>
              <p className="plan-control-label">Your training sequence</p>
              {routines && routines.length > 0 ? (
                <>
                  <div className="gym-plan-routine-list">
                    {WEEKDAYS.filter(day => days.includes(day)).map(day => {
                      const routineId = routineByDay[day];
                      const routine = routines.find(routine => routine.id === routineId);
                      const workoutName = routine?.name
                        ?? (routineId ? 'Unavailable workout' : 'Any workout');
                      return (
                        <button key={day} type="button" className="plan-workout-entry" data-plan-day={day} data-assigned={!!routine}
                          aria-haspopup="dialog" aria-expanded={picker === day}
                          aria-label={`Workout on ${DAY_FULL[day]}: ${workoutName}`}
                          onClick={event => openPicker(day, event.currentTarget)}>
                          <span className="plan-workout-day">{DAY_LABELS[day]}</span>
                          <span className="plan-workout-copy"><small>{DAY_FULL[day]}{coachSet(day) ? ' · Set by the coach' : ''}</small>
                            <strong>{workoutName}</strong>
                            <small>{routine ? `${routine.exercises.length} exercises` : routineId ? 'Choose another routine' : 'Pick a routine or leave this day open'}</small>
                          </span>
                          <CaretDown size={16} aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                  <p className="gym-plan-hint">Assigned workouts appear on Today and in your reminder.</p>
                </>
              ) : routines ? (
                <button onClick={() => navigate('/member/track')} className="w-full text-left noc-press-soft"
                  style={{ marginTop: 8, fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                  Save a routine — leg day, arms day — and you can plan it for a day here.{' '}
                  <span style={{ color: 'var(--color-secondary)', fontWeight: 600 }}>Build one</span>
                </button>
              ) : (
                <p style={{ fontSize: 13, marginTop: 8, color: 'var(--color-text-muted)' }}>
                  Your routines could not be read just now.
                </p>
              )}
            </section>
          )}

          </GlassSheet>

          {/* ── Reminder ── */}
          <GlassSheet open={panel === 'reminder' && picker === null} onClose={closePanel} title="Your reminder"
            subtitle="Same time on each training day" className="member-gym-plan gym-plan-customize"
            footer={sheetFooter}>
          <section className="gym-plan-reminder" id="reminder">
            <p className="plan-control-label">Your training time</p>
            <button type="button" className="plan-time-hero plan-sheet-hero plan-hero-reminder" aria-haspopup="dialog" aria-expanded={picker === 'time'} aria-label={`Reminder time: ${formatRemindAt(remindAt)}`}
              onClick={event => openPicker('time', event.currentTarget)}>
              <svg className="plan-reminder-dial" viewBox="0 0 80 80" aria-hidden="true">
                <circle cx="40" cy="40" r="34" fill="none" stroke="currentColor" strokeWidth="1.5" opacity=".4" />
                {Array.from({ length: 12 }, (_, i) => <path key={i} d="M40 10v4" stroke="currentColor" strokeWidth="2" transform={`rotate(${i * 30} 40 40)`} />)}
                <path d="M40 40V23" stroke="currentColor" strokeWidth="3" strokeLinecap="round" transform={`rotate(${Number(remindAt.split(':')[0]) % 12 * 30 + Number(remindAt.split(':')[1]) / 2} 40 40)`} />
                <path d="M40 40V15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" transform={`rotate(${Number(remindAt.split(':')[1]) * 6} 40 40)`} />
                <circle cx="40" cy="40" r="3" fill="currentColor" />
              </svg>
              <span><strong>{formatRemindAt(remindAt).split(' ')[0]}<small>{formatRemindAt(remindAt).split(' ')[1]}</small></strong><span>Tap to change time</span></span>
              <CaretDown size={17} aria-hidden="true" />
            </button>
            <p className="plan-control-label">Quick times</p>
            <div className="plan-preset-grid" role="group" aria-label="Quick reminder times">
              {TIME_PRESETS.map(t => <button type="button" key={t.value} aria-pressed={remindAt === t.value} onClick={() => pickTime(t.value)}>
                <span>{t.label}</span><span className="plan-preset-check" aria-hidden="true">{remindAt === t.value && <Check size={13} weight="bold" />}</span>
              </button>)}
            </div>
            {!days.length && <p className="gym-plan-hint">Choose training days to enable reminders.</p>}
            {view.usualCheckIn && suggestion && (
              <div className="flex items-start" style={{ gap: 10, marginTop: 10 }}>
                <Lightbulb size={16} weight="fill" style={{ color: 'var(--color-secondary)', flex: 'none', marginTop: 2 }} aria-hidden />
                <p style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                  You usually check in around {formatRemindAt(view.usualCheckIn)}.
                  {remindAt !== suggestion && (
                    <>
                      {' '}
                      <button onClick={() => pickTime(suggestion)} style={{ color: 'var(--color-secondary)', fontWeight: 600 }}>
                        Use {formatRemindAt(suggestion)}
                      </button>
                    </>
                  )}
                </p>
              </div>
            )}
          </section>

          </GlassSheet>

          {/* ── How it works ── */}
          <GlassSheet open={panel === 'guide'} onClose={closePanel} title="Weekly overview"
            leading={<Info size={22} />} className="member-gym-plan gym-plan-customize"
            footer={sheetFooter}>
            <div className="plan-sheet-hero plan-hero-overview">
              <div className="plan-overview-goal">
                <svg viewBox="0 0 100 100" role="img" aria-label={weekProgress === null ? 'Weekly progress unavailable' : `${Math.round(weekProgress * 100)} percent of weekly goal`}>
                  <circle cx="50" cy="50" r="42" fill="none" stroke="var(--color-hairline)" strokeWidth="6" />
                  <circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeDasharray="263.9" strokeDashoffset={263.9 * (1 - (weekProgress ?? 0))} transform="rotate(-90 50 50)" />
                  <text x="50" y="53" textAnchor="middle">{weekProgress === null ? '—' : `${Math.round(weekProgress * 100)}%`}</text>
                  <text className="plan-ring-label" x="50" y="69" textAnchor="middle">weekly goal</text>
                </svg>
              </div>
            <div className="plan-overview-figures">
              <div><span>Visits this week</span><strong>{view.weekCheckIns ? visitsThisWeek : '—'}<small> / {saved.length}</small></strong><p>planned weekly goal</p></div>
              {streaksOn && <div><span>Current streak</span><strong>{view.streakWeeks ?? '—'}<small> weeks</small></strong><p>meeting your weekly goal</p></div>}
            </div>
            </div>
            <p className="plan-control-label">This week's check-ins</p>
            {view.weekCheckIns ? <>
              <ol className="plan-checkin-week" aria-label="Check-ins for this week">
                {view.weekCheckIns.map((checked, day) => {
                  const planned = saved.includes(day);
                  const status = checked ? 'Checked in' : planned ? 'Planned, no check-in' : 'Rest day';
                  return <li key={day} className="plan-checkin-day" data-checked={checked} data-planned={planned}
                    aria-current={day === today ? 'date' : undefined} aria-label={`${DAY_FULL[day]} ${view.weekDayNumbers[day]}: ${status}${day === today ? ', Today' : ''}`}>
                    <span className="plan-checkin-label">{DAY_LABELS[day]}</span>
                    <strong>{view.weekDayNumbers[day]}</strong>
                    <span className="plan-checkin-status" aria-hidden="true">{checked ? <Lightning size={17} weight="fill" /> : day === today ? <Lightning size={17} weight="regular" /> : planned ? <span /> : '−'}</span>
                  </li>;
                })}
              </ol>
              <div className="plan-checkin-legend" aria-hidden="true"><span><Lightning size={13} weight="fill" className="is-checked-bolt" />Checked in</span><span><i className="is-planned" />Planned</span><span><Lightning size={13} weight="regular" className="is-today-bolt" />Today</span><span><i className="is-rest" />Rest</span></div>
            </> : <p className="gym-plan-hint">Check-ins could not be read just now.</p>}
            <details className="plan-overview-explainer"><summary><Info size={17} /> How your plan works<CaretDown size={15} /></summary>
            <LineRow gutterWidth={0} title="An entry on Today"
              meta="Every chosen day, with the time, the workout if you set one, and whether you have checked in." />
            <LineRow gutterWidth={0} title="One notification after your time"
              meta="Only if you have not checked in that day, and only within three hours of it." />
            <LineRow gutterWidth={0} title="Weeks in a row" last
              meta="A week counts when you visit at least as many days as your plan has — any days. It is measured against the plan you have now." />
            </details>
          </GlassSheet>

          {/* ── Unsaved changes — sticks to the bottom of the screen while there
              are any. It stops short on the right: the assistant's bubble
              floats in that corner and would sit on top of Save. */}
          {dirty && (
            <div role="region" aria-label="Unsaved changes" style={{
              position: 'relative', zIndex: 5,
              display: 'flex', alignItems: 'center', gap: 8, padding: 8,
              borderRadius: 20, background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-hairline)',
              boxShadow: '0 12px 32px -12px rgba(0,0,0,0.75)',
            }}>
              <span className="gym-plan-save-label">Unsaved changes</span>
              <button onClick={() => reset(view)} disabled={saving}
                className="flex-none inline-flex items-center noc-press-soft"
                style={{ gap: 6, height: 44, padding: '0 14px', fontSize: 13.5, fontWeight: 600, color: 'var(--color-text-secondary)' }}>
                <ArrowCounterClockwise size={15} aria-hidden /> Undo
              </button>
              <NocButton variant="action" onClick={save} disabled={saving} className="flex-1"
                icon={days.length === 0 ? <BellSlash size={16} /> : <CalendarCheck size={16} />}>
                {saving ? 'Saving…' : days.length === 0 ? 'Save · reminders off' : 'Save plan'}
              </NocButton>
            </div>
          )}
          {typeof picker === 'number' && (
            <GlassSheet open onClose={closePicker} title={`Workout on ${DAY_FULL[picker]}`}>
              <div className="gym-plan-picker-choices">
                {[{ id: '', name: 'Any workout' }, ...(routines ?? [])].map((routine, index) => {
                  const selected = routine.id === (routineByDay[picker] ?? '');
                  return (
                    <button key={routine.id} type="button" aria-pressed={selected}
                      autoFocus={selected || (index === 0 && !routines?.some(r => r.id === routineByDay[picker]))}
                      onClick={() => { pickRoutine(picker, routine.id); closePicker(); }}>
                      <span>{routine.name}</span>{selected && <Check size={18} weight="bold" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </GlassSheet>
          )}
          {picker === 'time' && <ReminderTimeSheet value={remindAt} onClose={closePicker}
            onApply={value => { pickTime(value); closePicker(); }} />}
        </>
      )}
    </Page>
  );
}

function ReminderTimeSheet({ value, onClose, onApply }: { value: string; onClose: () => void; onApply: (time: string) => void }) {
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
    <GlassSheet open onClose={onClose} title="Reminder time" subtitle="Same time on each training day"
      footer={<NocButton className="w-full" disabled={!valid} onClick={apply}>Set time</NocButton>}>
      <form className="gym-plan-time-fields" onSubmit={event => { event.preventDefault(); apply(); }}>
        <label>Hour
        <input type="text" inputMode="numeric" maxLength={2} value={hour}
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
            <button type="button" key={option} autoFocus={option === (Number(initialHour) < 12 ? 'AM' : 'PM')}
              aria-pressed={period === option} onClick={() => setPeriod(option)}>{option}</button>
          ))}
        </fieldset>
        <button type="submit" hidden />
      </form>
      {!valid && <p className="gym-plan-time-error" role="status">Enter an hour from 1 to 12 and a minute from 00 to 59.</p>}
    </GlassSheet>
  );
}
