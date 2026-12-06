import { useEffect, useMemo, useRef, useState, type CSSProperties, type TouchEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, ChartBar, CalendarBlank, CaretLeft, CaretRight, CheckCircle, Clock, Fire, ListBullets, Minus, Target, UsersThree } from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { getCurrentUser } from '../utils/auth';
import { listMemberAttendancePage } from '../lib/api/attendance';
import { listEvents, listRegistrations, type EventRow } from '../lib/api/events';
import { DAY_FULL, listMyPlan } from '../lib/api/gymPlans';
import { listWorkoutDays } from '../lib/api/routines';
import type { AttendanceRow, GymPlanRow } from '../types/db';
import { addDays, dateKey, localDateKey, monthKey, weekRangeLabel } from '../utils/dates';
import { loadCalendarBookings } from '../services/todayCalendar';
import { Page, PageTitle } from '../components/ui/page';
import { LineRow, SectionHead, SeeAll } from '../components/ui/noc';
import { RecordHead, RecordRow } from '../components/account/record';
import GymTrafficCard from '../components/ui/GymTrafficCard';
import DayWorkoutsSheet from '../components/ui/DayWorkoutsSheet';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';
import './attendance-history.css';

const localDay = (key: string) => new Date(`${key}T00:00:00`);
const shortDate = (day: Date) => day.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const fullDate = (day: Date) => day.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const clock = (at: string | Date) => (typeof at === 'string' ? new Date(at) : at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PANELS = [
  { label: 'Calendar', icon: CalendarBlank },
  { label: 'Stats', icon: ChartBar },
  { label: 'Gym traffic', icon: UsersThree },
  { label: 'Visits', icon: ListBullets },
] as const;

const MARKS = [
  { id: 'visit', label: 'Check-in', icon: CheckCircle },
  { id: 'workout', label: 'Workout', icon: Barbell },
  { id: 'scheduled', label: 'Booking or event', icon: CalendarBlank },
  { id: 'planned', label: 'Training plan', icon: Target },
  { id: 'rest', label: 'No workout logged', icon: Minus },
] as const;
type Mark = (typeof MARKS)[number]['id'];

function DayMark({ mark }: { mark: Mark }) {
  return <i className="attendance-day-mark" data-mark={mark} aria-hidden />;
}

function computeStreaks(days: Set<string>, today: string) {
  let best = 0;
  let run = 0;
  let previous = '';
  for (const day of [...days].sort()) {
    run = previous && day === addDays(previous, 1) ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  let current = 0;
  let day = days.has(today) ? today : addDays(today, -1);
  while (days.has(day)) { current += 1; day = addDays(day, -1); }
  return { current, best };
}

async function loadVisitHistory(memberId: string) {
  const batch = 500;
  const first = await listMemberAttendancePage(memberId, 0, batch - 1);
  const rows = first.rows;
  for (let offset = batch; offset < first.total; offset += batch) {
    const next = await listMemberAttendancePage(memberId, offset, offset + batch - 1);
    rows.push(...next.rows);
  }
  return rows;
}

export default function AttendanceHistory() {
  const gym = useGymApp();
  const slotsOn = moduleOn(gym, 'slots');
  const eventsOn = moduleOn(gym, 'events');
  const streaksOn = moduleOn(gym, 'streaks');
  const navigate = useNavigate();
  const memberId = getCurrentUser()?.id;
  const [openedAt] = useState(() => new Date());
  const today = dateKey(openedAt);
  const [month, setMonth] = useState(() => new Date(openedAt.getFullYear(), openedAt.getMonth(), 1));
  const [day, setDay] = useState(today);
  const [panel, setPanel] = useState(0);
  const deck = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [openWorkout, setOpenWorkout] = useState<string | null>(null);
  const [records, setRecords] = useState<AttendanceRow[] | null | undefined>(memberId ? undefined : []);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [plan, setPlan] = useState<GymPlanRow[] | null>();
  const [events, setEvents] = useState<EventRow[] | null>();
  const [monthData, setMonthData] = useState<{
    month: string; workouts: Set<string> | null; schedule: Awaited<ReturnType<typeof loadCalendarBookings>> | null;
  } | null>(null);

  useEffect(() => {
    if (!memberId) return;
    let alive = true;
    void loadVisitHistory(memberId).then(rows => { if (alive) setRecords(rows); }, () => { if (alive) setRecords(null); });
    return () => { alive = false; };
  }, [memberId, loadAttempt]);

  useEffect(() => {
    if (!memberId) return;
    let alive = true;
    void listMyPlan(memberId).then(rows => { if (alive) setPlan(rows); }, () => { if (alive) setPlan(null); });
    return () => { alive = false; };
  }, [memberId]);

  useEffect(() => {
    if (!memberId || !eventsOn) return;
    let alive = true;
    void Promise.all([listEvents(), listRegistrations()]).then(([all, registrations]) => {
      const registered = new Set(registrations.filter(row => row.member_id === memberId).map(row => row.event_id));
      if (alive) setEvents(all.filter(event => !event.cancelled && registered.has(event.id)));
    }, () => { if (alive) setEvents(null); });
    return () => { alive = false; };
  }, [memberId, eventsOn]);

  useEffect(() => {
    if (!memberId) return;
    let alive = true;
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
    void Promise.all([
      listWorkoutDays(memberId, dateKey(month), dateKey(last)).catch(() => null),
      loadCalendarBookings(memberId, month, slotsOn).catch(() => null),
    ]).then(([workouts, schedule]) => {
      if (alive) setMonthData({ month: monthKey(month), workouts, schedule });
    });
    return () => { alive = false; };
  }, [memberId, month, slotsOn]);

  const visitsByDay = useMemo(() => {
    const groups = new Map<string, AttendanceRow[]>();
    for (const row of records ?? []) {
      const key = localDateKey(row.check_in_time);
      const previous = groups.get(key);
      if (previous) previous.push(row); else groups.set(key, [row]);
    }
    return groups;
  }, [records]);

  const visited = useMemo(() => new Set(visitsByDay.keys()), [visitsByDay]);
  const streaks = useMemo(() => computeStreaks(visited, today), [visited, today]);
  const data = monthData?.month === monthKey(month) ? monthData : null;
  const monthDays = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const monthVisits = [...visitsByDay].filter(([key]) => key.startsWith(monthKey(month)));
  const monthCheckins = monthVisits.reduce((total, [, rows]) => total + rows.length, 0);
  const last30 = [...visited].filter(key => key >= addDays(today, -29) && key <= today).length;
  const startOfWeek = addDays(day, -((localDay(day).getDay() + 6) % 7));
  const thisWeek = today >= startOfWeek && today <= addDays(startOfWeek, 6);
  const weekVisits = Array.from({ length: 7 }, (_, index) => addDays(startOfWeek, index)).filter(key => visited.has(key)).length;
  const streakEnd = visited.has(today) ? today : addDays(today, -1);
  const streakStart = streaks.current ? addDays(streakEnd, 1 - streaks.current) : null;
  const elapsedWithoutWorkout = data?.workouts && Array.from({ length: monthDays }, (_, index) => addDays(dateKey(month), index))
    .filter(key => key < today && !data.workouts?.has(key)).length;
  const dayVisits = visitsByDay.get(day) ?? [];
  const dayBookings = data?.schedule?.bookings[day] ?? [];
  const dayEvents = eventsOn ? events?.filter(event => localDateKey(event.starts_at) === day) ?? [] : [];
  const dayPlan = day >= today && plan?.find(row => row.active && row.day_of_week === localDay(day).getDay());
  const didWorkout = data?.workouts?.has(day);
  const agendaPending = !!memberId && (!data || (eventsOn && events === undefined) || (day >= today && plan === undefined));

  const habits = useMemo(() => {
    const cutoff = addDays(today, -59);
    const weekdays = new Array<number>(7).fill(0);
    for (const key of visited) if (key >= cutoff && key <= today) weekdays[(localDay(key).getDay() + 6) % 7] += 1;
    const times = (records ?? []).filter(row => {
      const key = localDateKey(row.check_in_time);
      return key >= cutoff && key <= today;
    }).map(row => {
      const at = new Date(row.check_in_time);
      return at.getHours() * 60 + at.getMinutes();
    }).sort((a, b) => a - b);
    const median = times[Math.floor(times.length / 2)];
    const max = Math.max(...weekdays);
    return { weekdays, max, peak: weekdays.indexOf(max), time: times.length >= 4 ? clock(new Date(2000, 0, 1, Math.floor(median / 60), median % 60)) : null };
  }, [records, visited, today]);

  const visitTrend = Array.from({ length: 4 }, (_, index) => {
    const end = addDays(today, (index - 3) * 7);
    const start = addDays(end, -6);
    const count = Array.from({ length: 7 }, (_, dayIndex) => addDays(start, dayIndex))
      .filter(key => visited.has(key)).length;
    return { start, end, count };
  });
  const weekChange = visitTrend[3].count - visitTrend[2].count;

  const move = (step: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + step, 1);
    setMonth(next);
    setDay(monthKey(next) === monthKey(openedAt) ? today : dateKey(next));
  };
  const moveToToday = () => {
    if (monthKey(month) !== monthKey(openedAt)) setMonth(new Date(openedAt.getFullYear(), openedAt.getMonth(), 1));
    setDay(today);
  };

  const offset = (month.getDay() + 6) % 7;
  const selectPanel = (next: number) => {
    if (next < 0 || next >= PANELS.length || next === panel) return;
    setPanel(next);
    deck.current?.closest('main')?.scrollTo({ top: 0, behavior: 'instant' });
  };

  const finishSwipe = (event: TouchEvent) => {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      selectPanel(panel + (dx < 0 ? 1 : -1));
    }
  };

  return (
    <Page className="member-compact-page attendance-page">
      <PageTitle back hub={false} fallback="/member/membership" title="Attendance" />

      <div className="attendance-content" ref={deck}>
        <div className="attendance-section-tabs" role="tablist" aria-label="Attendance sections">
          {PANELS.map(({ label, icon: Icon }, index) => (
            <button key={label} id={`attendance-tab-${index}`} type="button" role="tab"
              aria-controls={`attendance-panel-${index}`} aria-selected={panel === index}
              tabIndex={panel === index ? 0 : -1} onClick={() => selectPanel(index)}
              onKeyDown={event => {
                const next = {
                  ArrowLeft: Math.max(0, index - 1),
                  ArrowRight: Math.min(PANELS.length - 1, index + 1),
                  Home: 0,
                  End: PANELS.length - 1,
                }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                selectPanel(next);
                document.getElementById(`attendance-tab-${next}`)?.focus();
              }}>
              <Icon size={16} aria-hidden />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <RecordHead kind="Attendance record" title={["Your calendar", "Attendance summary", "At your gym", "Visit history"][panel]}>
          {["Check-ins, workouts and your training schedule in one place.", "A clear view of your visits and training patterns.", "See when your gym is usually busiest.", "Your latest check-ins, recorded by date and time."][panel]}
        </RecordHead>
        <div className="attendance-panel-deck"
          onTouchStart={event => {
            const touch = event.touches[0];
            touchStart.current = event.touches.length === 1 && !(event.target as Element).closest('.overflow-x-auto')
              ? { x: touch.clientX, y: touch.clientY }
              : null;
          }}
          onTouchCancel={() => { touchStart.current = null; }}
          onTouchEnd={finishSwipe}>
          <div className="attendance-pane" id="attendance-panel-0" role="tabpanel" aria-labelledby="attendance-tab-0" hidden={panel !== 0}>
            <section className="attendance-calendar" aria-label="General calendar">
              <header className="attendance-calendar-header">
                <div>
                  <p className="attendance-kicker"><CalendarBlank size={14} aria-hidden /> General calendar</p>
                  <h2 aria-live="polite">{month.toLocaleDateString('en-US', { month: 'long' })} <small>{month.getFullYear()}</small></h2>
                </div>
                <div className="attendance-calendar-nav">
                  <button type="button" aria-label="Previous month" onClick={() => move(-1)}><CaretLeft size={16} /></button>
                  <button type="button" aria-label="Next month" onClick={() => move(1)}><CaretRight size={16} /></button>
                </div>
              </header>
              <div className="attendance-calendar-meta">
                <span>{records === undefined ? 'Loading check-ins…' : records === null ? 'Check-ins unavailable' : `${monthVisits.length} ${monthVisits.length === 1 ? 'visit day' : 'visit days'} this month`}</span>
                <button type="button" onClick={moveToToday}>Today</button>
              </div>
              <div className="attendance-calendar-grid">
                {WEEKDAYS.map((label, index) => (
                  <span key={label} className="attendance-weekday" data-selected={index === (localDay(day).getDay() + 6) % 7 || undefined}>
                    {label}
                  </span>
                ))}
                {Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} aria-hidden />)}
                {Array.from({ length: monthDays }, (_, index) => {
                  const date = new Date(month.getFullYear(), month.getMonth(), index + 1);
                  const key = dateKey(date);
                  const markers: Record<Mark, boolean> = {
                    visit: visited.has(key),
                    workout: !!data?.workouts?.has(key),
                    scheduled: !!data?.schedule?.bookings[key]?.length || (eventsOn && !!events?.some(item => localDateKey(item.starts_at) === key)),
                    planned: key >= today && !!plan?.some(item => item.active && item.day_of_week === date.getDay()),
                    rest: key < today && !!data?.workouts && !data.workouts.has(key),
                  };
                  const marks = MARKS.filter(mark => markers[mark.id]);
                  const cornerMarks = marks.filter(mark => mark.id !== 'rest');
                  const featured = marks.find(mark => mark.id === 'workout') ?? marks[0];
                  const DateIcon = featured?.icon;
                  const inStreak = streaksOn && streakStart && key >= streakStart && key <= streakEnd;
                  return (
                    <button key={key} type="button" aria-pressed={key === day} aria-current={key === today ? 'date' : undefined}
                      aria-label={[fullDate(date), ...marks.map(mark => mark.label), ...(inStreak ? ['Current visit streak'] : [])].join(', ')}
                      data-streak={!!inStreak || undefined}
                      onClick={() => setDay(key)}>
                      <span className="attendance-day-content">
                        <span>{date.getDate()}</span>
                        <span className="attendance-day-icon" data-mark={featured?.id} aria-hidden>
                          {DateIcon && <DateIcon size={13} weight="bold" />}
                        </span>
                      </span>
                      {cornerMarks.length > 0 && (
                        <span className="attendance-day-marks">
                          {cornerMarks.map(mark => <DayMark key={mark.id} mark={mark.id} />)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="attendance-legend" aria-label="Calendar symbols">
                {MARKS.map(mark => <span key={mark.id}><DayMark mark={mark.id} />{mark.label}</span>)}
              </div>
              <div className="attendance-calendar-week">
                <span><strong>{thisWeek ? 'This week' : weekRangeLabel(localDay(startOfWeek))}</strong> {records ? `· ${weekVisits} ${weekVisits === 1 ? 'visit day' : 'visit days'}` : ''}</span>
                {streaksOn && records && (
                  <span className="attendance-streak" aria-label={`Current visit streak: ${streaks.current} ${streaks.current === 1 ? 'day' : 'days'}`}>
                    <Fire size={14} weight={streaks.current ? 'fill' : 'regular'} aria-hidden /> Streak · {streaks.current} {streaks.current === 1 ? 'day' : 'days'}
                  </span>
                )}
              </div>
              <div className="attendance-agenda">
                <h3 aria-live="polite">{fullDate(localDay(day))}</h3>
                {records === undefined && <p className="attendance-muted" role="status">Loading your check-ins…</p>}
                {records === null && <p className="attendance-muted">Check-ins could not be loaded. <button type="button" onClick={() => { setRecords(undefined); setLoadAttempt(count => count + 1); }}>Try again</button></p>}
                {dayVisits.map(row => <LineRow key={row.id} icon={CheckCircle} title={row.activity ?? 'Gym check-in'} meta={`Checked in at ${clock(row.check_in_time)}`} />)}
                {didWorkout && <LineRow icon={Barbell} title="Workout logged" meta="View exercises and sets" onClick={() => setOpenWorkout(day)} />}
                {dayBookings.map((booking, index) => <LineRow key={`${booking.title}-${index}`} icon={CalendarBlank} title={booking.title} meta={booking.time} onClick={() => navigate(booking.path)} />)}
                {dayEvents.map(event => <LineRow key={event.id} icon={CalendarBlank} title={event.title} meta={`Registered event · ${clock(event.starts_at)}`} onClick={() => navigate('/member/events')} />)}
                {dayPlan && <LineRow icon={Target} title="Planned training" onClick={() => navigate('/member/gym-plan')} />}
                {day < today && data?.workouts && !didWorkout && <p className="attendance-muted">No workout logged.</p>}
                {agendaPending && <p className="attendance-muted" role="status">Loading your schedule…</p>}
                {data && (!data.workouts || !data.schedule || data.schedule.slotsUnavailable || (eventsOn && events === null) || (day >= today && plan === null)) &&
                  <p className="attendance-muted">Some calendar entries could not be loaded.</p>}
                {records && !agendaPending && data?.workouts && data.schedule && !data.schedule.slotsUnavailable && (!eventsOn || events) && plan && day >= today &&
                  !dayVisits.length && !didWorkout && !dayBookings.length && !dayEvents.length && !dayPlan &&
                  <p className="attendance-muted">Nothing recorded or scheduled for this date.</p>}
              </div>
            </section>
          </div>

          <div className="attendance-pane" id="attendance-panel-1" role="tabpanel" aria-labelledby="attendance-tab-1" hidden={panel !== 1}>
            {records === undefined ? <SkeletonList count={2} /> : <>
              <section className="attendance-overview">
                <div className="attendance-overview-title">
                  <SectionHead title="At a glance" />
                </div>
                <div className="attendance-key-stats">
                  <div><span>Visit days</span><strong>{records ? last30 : '—'}</strong><small>Last 30 days; one count per day</small></div>
                  <div><span>Total check-ins</span><strong>{records?.length ?? '—'}</strong><small>All recorded visits</small></div>
                </div>
                <p className="attendance-kicker attendance-period">{month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</p>
                <dl className="pr-fields">
                  <RecordRow label="Check-ins" value={records ? monthCheckins : 'Unavailable'} />
                  <RecordRow label="Workout days" value={data?.workouts?.size ?? 'Unavailable'} />
                  <RecordRow label="Without a log" value={elapsedWithoutWorkout ?? 'Unavailable'} note="Past days this month with no workout logged. A check-in can still be recorded." />
                  {streaksOn && <RecordRow label="Longest visit run" value={records ? `${streaks.best} ${streaks.best === 1 ? 'day' : 'days'}` : 'Unavailable'} note="Consecutive check-in days, across your history. Your gym streak is tracked separately by week." />}
                </dl>
                {records === null && <p className="attendance-muted">Attendance could not be loaded. <button type="button" onClick={() => { setRecords(undefined); setLoadAttempt(count => count + 1); }}>Try again</button></p>}

              </section>
              {records && (
                <section className="attendance-visit-trend">
                  <SectionHead title="Visit trend" meta="Last 4 weeks" />
                  <p className="attendance-muted">
                    <strong>{visitTrend[3].count} {visitTrend[3].count === 1 ? 'visit day' : 'visit days'}</strong> in the last 7 days
                    {' · '}{weekChange === 0 ? 'Same as the previous 7 days' : `${Math.abs(weekChange)} ${weekChange > 0 ? 'more' : 'fewer'} than the previous 7 days`}
                  </p>
                  <ol className="attendance-trend-chart">
                    {visitTrend.map(({ start, end, count }, index) => (
                      <li key={start} data-current={index === visitTrend.length - 1 || undefined}>
                        <span>{shortDate(localDay(start))} – {shortDate(localDay(end))}</span>
                        <span className="attendance-chart-track" aria-hidden>
                          <i style={{ width: `${count / 7 * 100}%` }} />
                        </span>
                        <span>{count} {count === 1 ? 'day' : 'days'}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {habits.max > 0 && (
                <section className="attendance-habits">
                  <SectionHead title="Your habits" meta="Last 60 days" />
                  {habits.time && <p className="attendance-usual"><Clock size={16} aria-hidden /> Usual check-in <strong>{habits.time}</strong></p>}
                  <div className="attendance-habit-chart" aria-label="Visit days by weekday">
                    {habits.weekdays.map((value, index) => <div key={WEEKDAYS[index]} aria-label={`${DAY_FULL[(index + 1) % 7]}, ${value} visit days`}>
                      <strong>{value}</strong><i style={{ '--bar-height': `${value / habits.max * 100}%` } as CSSProperties} /><span>{WEEKDAYS[index]}</span>
                    </div>)}
                  </div>
                  {habits.weekdays.filter(value => value === habits.max).length === 1 && (
                    <p className="attendance-habit-summary">Most regular day <strong>{DAY_FULL[(habits.peak + 1) % 7]}</strong></p>
                  )}
                </section>
              )}
            </>}
          </div>
          <div className="attendance-pane" id="attendance-panel-2" role="tabpanel" aria-labelledby="attendance-tab-2" hidden={panel !== 2}>
            <GymTrafficCard />
          </div>
          <div className="attendance-pane" id="attendance-panel-3" role="tabpanel" aria-labelledby="attendance-tab-3" hidden={panel !== 3}>
              <section className="attendance-recent">
                <SectionHead title="Recent visits" />
                {records === undefined && <SkeletonList count={2} />}
                {records?.slice(0, 5).map((row, index) => (
                  <LineRow key={row.id} gutterWidth={53} gutter={shortDate(new Date(row.check_in_time))}
                    title={row.activity ?? 'Gym floor'} meta={`${clock(row.check_in_time)} · ${row.method === 'qr' ? 'QR code' : 'Recorded by the desk'}`}
                    last={index === Math.min(records.length, 5) - 1} />
                ))}
                {records?.length === 0 && <p className="attendance-muted">No check-ins yet.</p>}
                {records === null && <p className="attendance-muted">Recent visits could not be loaded.</p>}
                {(records === null || (records?.length ?? 0) > 5) && <SeeAll label="See all visits" count={records?.length} onClick={() => navigate('/member/visits')} />}
              </section>
          </div>
        </div>
      </div>
      <DayWorkoutsSheet memberId={memberId ?? null} day={openWorkout} onClose={() => setOpenWorkout(null)} />
    </Page>
  );
}
