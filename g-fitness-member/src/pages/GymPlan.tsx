import './gym-plan.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowCounterClockwise, BellSlash, CalendarCheck, Fire, Info, Lightbulb, GearSix } from '@phosphor-icons/react';
import Notifications from '../components/Notifications';
import { IconButton } from '../components/layout/TabHeader';

import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import WeekMarks from '../components/ui/WeekMarks';
import ArtCalendar from '../components/ui/ArtCalendar';
import Disclosure from '../components/ui/Disclosure';
import { Select } from '../components/ui/Field';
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
import { Chip, Eyebrow, LineRow, NocButton, Panel, SectionHead } from '../components/ui/noc';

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
  const reminderSection = useRef<HTMLElement>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [view, setView] = useState<TrainingPlanView | null>(null);
  const [days, setDays] = useState<number[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [remindAt, setRemindAt] = useState('17:00');
  const [routineByDay, setRoutineByDay] = useState<Record<number, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const planReady = !loading && view !== null;
  useEffect(() => {
    if (hash !== '#reminder' || !planReady) return;
    const frame = requestAnimationFrame(() => reminderSection.current?.scrollIntoView({ block: 'start' }));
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
  const applyPreset = (preset: number[]) => setDays([...preset]);
  const pickTime = (t: string) => setRemindAt(t);
  const pickRoutine = (d: number, id: string) => {
    setRoutineByDay((m) => ({ ...m, [d]: id || null }));
  };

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
          <section className="gym-plan-intro" aria-label="Your weekly rhythm">
            <div><span>Your rhythm</span><h2>A week that works for you</h2><p>Choose your days. Find your routine. We’ll remind you.</p></div>
            <button type="button" className="gym-plan-mascot" aria-label="Animate your calendar companion" onClick={event => {
              if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) event.currentTarget.animate([{ transform: 'scale(1)' }, { transform: 'translateY(-9px) rotate(5deg) scale(1.05)' }, { transform: 'scale(1)' }], { duration: 550, easing: 'ease-in-out' });
            }}><span className="gym-plan-mascot-image"><img src="/images/planner-calendar-companion.png" alt="" /><span /></span><i /><i /></button>
          </section>
          {/* ── This week ── */}
          {saved.length > 0 ? (
            <Panel glow="structure" className="gym-plan-week">
              <div className="flex items-center justify-between" style={{ gap: 10 }}>
                <Eyebrow>This week</Eyebrow>
                {streaksOn && view.streakWeeks != null && view.streakWeeks > 0 && (
                  <span className="inline-flex items-center" style={{ gap: 5, fontSize: 12, fontWeight: 600, color: 'var(--color-secondary)' }}>
                    <Fire size={14} weight="fill" /> {view.streakWeeks} {view.streakWeeks === 1 ? 'week' : 'weeks'} in a row
                  </span>
                )}
              </div>
              {view.weekCheckIns ? (
                <>
                  <div style={{ marginTop: 14 }}>
                    <WeekMarks days={view.weekCheckIns} dayNumbers={view.weekDayNumbers} todayIndex={today} planned={saved} />
                  </div>
                  <p style={{ fontSize: 13, marginTop: 12, color: 'var(--color-text-secondary)' }}>
                    <span style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                      {Math.min(visitsThisWeek, saved.length)} of {saved.length}
                    </span>{' '}
                    {visitsThisWeek >= saved.length ? 'done — this week is kept' : 'visits this week'}
                    {keptThisWeek != null && visitsThisWeek < saved.length && ` · ${keptThisWeek} on a planned day`}
                  </p>
                </>
              ) : (
                <p style={{ fontSize: 13, marginTop: 10, color: 'var(--color-text-muted)' }}>
                  Your check-ins could not be read just now, so this week is not shown.
                </p>
              )}
            </Panel>
          ) : (
            <Panel glow="action" className="gym-plan-week">
              <Eyebrow tone="action">Start a habit</Eyebrow>
              <p style={{ fontSize: 17, fontWeight: 700, marginTop: 8, color: 'var(--color-text-primary)' }}>
                Pick the days you train
              </p>
              <p style={{ fontSize: 13, marginTop: 6, lineHeight: 1.55, color: 'var(--color-text-secondary)' }}>
                Today will show each training day, and you get one nudge if you have not checked in by your time.
                A preset below is the quickest start.
              </p>
            </Panel>
          )}

          {/* ── Days ── */}
          <section className="gym-plan-days">
            <SectionHead title="Your training days" meta={`${days.length} selected`} />
            <p className="gym-plan-days-intro">Pick the weekdays you want to train. Your choices repeat every week. Use a quick schedule below, or tap a date to change its weekday.</p>
            {/* Wrapping, not a sideways scroll: "Every day" was cut off at the edge (2026-11-07). */}
            <div className="flex flex-wrap" style={{ gap: 8, marginTop: 12 }}>
              {DAY_PRESETS.map((p) => (
                <Chip key={p.label} label={p.label} on={samePreset(p.days)} onClick={() => applyPreset(p.days)} />
              ))}
            </div>
            <ArtCalendar appearance="gym" month={calendarMonth} onMonthChange={setCalendarMonth} label="Training days calendar"
                caption="Tap a date to select or remove that weekday every week."
              onSelect={(day) => toggleDay(day.getDay())}
              dayState={(day) => ({ marked: days.includes(day.getDay()), selected: days.includes(day.getDay()),
                description: days.includes(day.getDay()) ? 'Weekly training day. Tap to remove this weekday' : 'Tap to train on this weekday each week' })} />
            <div className="gym-plan-calendar-key" aria-label="Calendar legend"><span><i className="is-training" />Training day</span><span><i className="is-today" />Today</span><span><i />Not selected</span></div>
            <div className="gym-plan-selection" aria-live="polite"><CalendarCheck size={21} weight="duotone" aria-hidden="true" /><div><strong>{days.length ? `Every ${days.map(d => DAY_LABELS[d]).join(' · ')}` : 'Choose your training days'}</strong><p>{days.length ? `${days.length} ${days.length === 1 ? 'day' : 'days'} each week. ${dirty ? 'Save plan below to keep your changes.' : 'Your schedule is saved.'}` : 'Tap a date or quick schedule to start.'}</p></div></div>
            <p className="gym-plan-booking-note">This is your personal training schedule. Classes and coach sessions are booked separately.</p>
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

          {/* ── What you train on each day (0089) ── */}
          {days.length > 0 && view.routinesSupported && (
            <section className="gym-plan-routines">
              <SectionHead title="On each day" meta="Optional" />
              {routines && routines.length > 0 ? (
                <>
                  {/* A card per chosen day (2026-11-07): the day as a tile, the workout picker filling the card. */}
                  <div className="flex flex-col" style={{ gap: 8, marginTop: 10 }}>
                    {days.map((d) => (
                      <div key={d} className="plan-day" data-plan-day={d}>
                        <span className="plan-day__tile" aria-hidden>{DAY_LABELS[d]}</span>
                        <div className="min-w-0 flex-1">
                          <p className="plan-day__name">
                            {DAY_FULL[d]}
                            {coachSet(d) && <span className="plan-day__coach">Set by the coach</span>}
                          </p>
                          <Select
                            aria-label={`Workout on ${DAY_FULL[d]}`}
                            value={routineByDay[d] ?? ''}
                            onChange={(e) => pickRoutine(d, e.target.value)}
                            className="w-full plan-day__select"
                          >
                            <option value="">Any workout</option>
                            {routines.map((r) => (
                              <option key={r.id} value={r.id}>{r.name}</option>
                            ))}
                          </Select>
                        </div>
                      </div>
                    ))}
                  </div>
                  <p style={{ fontSize: 12, marginTop: 8, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
                    On that day, Today offers to start it and the reminder names it.
                  </p>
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

          {/* ── Reminder ── */}
          <section className="gym-plan-reminder" id="reminder" ref={reminderSection}>
            <SectionHead title="Reminder" meta="Same time every chosen day" />
            <div className="flex flex-wrap" style={{ gap: 8, marginTop: 12 }}>
              {TIME_PRESETS.map((t) => (
                <Chip key={t.value} label={t.label} on={remindAt === t.value} onClick={() => pickTime(t.value)} />
              ))}
            </div>
            <label className="flex items-center" style={{
              gap: 12, marginTop: 12, height: 50, padding: '0 14px',
              borderRadius: 'var(--radius-btn)', background: 'var(--color-surface)',
              border: '1px solid var(--color-hairline)',
            }}>
              <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', flex: 'none' }}>Remind me at</span>
              <input
                type="time"
                value={remindAt}
                onChange={(e) => pickTime(e.target.value)}
                aria-label="Reminder time"
                className="min-w-0 flex-1 text-right bg-transparent"
                style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)', outline: 'none' }}
              />
            </label>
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

          {/* ── How it works ── */}
          <Disclosure title="How your plan works" icon={<Info size={17} />}>
            <LineRow gutterWidth={0} title="An entry on Today"
              meta="Every chosen day, with the time, the workout if you set one, and whether you have checked in." />
            <LineRow gutterWidth={0} title="One notification after your time"
              meta="Only if you have not checked in that day, and only within three hours of it." />
            <LineRow gutterWidth={0} title="Weeks in a row" last
              meta="A week counts when you visit at least as many days as your plan has — any days. It is measured against the plan you have now." />
          </Disclosure>

          {/* ── Unsaved changes — sticks to the bottom of the screen while there
              are any. It stops short on the right: the assistant's bubble
              floats in that corner and would sit on top of Save. */}
          {dirty && (
            <div role="region" aria-label="Unsaved changes" style={{
              position: 'sticky', bottom: 12, zIndex: 5, marginRight: 66,
              display: 'flex', alignItems: 'center', gap: 8, padding: 8,
              borderRadius: 20, background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-hairline)',
              boxShadow: '0 12px 32px -12px rgba(0,0,0,0.75)',
            }}>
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
        </>
      )}
    </Page>
  );
}
