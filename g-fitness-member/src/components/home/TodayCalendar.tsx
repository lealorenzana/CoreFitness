import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaretLeft, CaretRight, CalendarBlank, CheckCircle } from '@phosphor-icons/react';
import { dateKey } from '../../utils/dates';
import { loadTodayCalendar, type TodayCalendarData } from '../../services/todayCalendar';
import { useLiveData } from '../../hooks/useLiveData';
import StreakStrip from '../ui/StreakStrip';
import { LineRow, NocButton } from '../ui/noc';
import CalendarStreakFlames from './CalendarStreakFlames';
import './today-calendar.css';

export default function TodayCalendar({ planned, remindAt, showStreak, slots }: {
  planned: number[] | null; remindAt?: string | null; showStreak: boolean; slots: boolean;
}) {
  const navigate = useNavigate();
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState(() => dateKey(new Date()));
  const [data, setData] = useState<TodayCalendarData | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const request = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++request.current;
    try { const result = await loadTodayCalendar(month, slots); if (ticket === request.current) { setData(result); setError(false); } }
    catch { if (ticket === request.current) setError(true); }
    finally { if (ticket === request.current) setLoading(false); }
  }, [month, slots]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  useLiveData(load);
  const today = dateKey(new Date());
  const monthKey = dateKey(month).slice(0, 7);
  const total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = (month.getDay() + 6) % 7;
  const selectedDate = new Date(`${selected}T00:00:00`);
  const visitCount = data?.visits[selected] ?? 0;
  const items = data?.bookings[selected] ?? [];
  const plannedDay = planned?.includes(selectedDate.getDay());
  const dayLabel = selectedDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const scheduledCount = items.length + Number(!!plannedDay);
  const checkIns = `${visitCount} ${visitCount === 1 ? 'check-in' : 'check-ins'} recorded`;
  const summary = loading ? 'Loading your day…'
    : error ? 'Schedule could not be loaded'
      : scheduledCount > 0 ? `${scheduledCount} scheduled ${scheduledCount === 1 ? 'item' : 'items'}`
        : visitCount > 0 ? checkIns
          : data?.slotsUnavailable ? 'Booked gym times unavailable'
            : 'Nothing scheduled for this date.';
  const openEntry = (path: string) => navigate(path);
  const visits = Object.entries(data?.visits ?? {}).filter(([key]) => key.startsWith(monthKey)).reduce((sum, [, count]) => sum + count, 0);
  const move = (by: number) => {
    setLoading(true);
    const next = new Date(month.getFullYear(), month.getMonth() + by, 1);
    setMonth(next); setSelected(dateKey(next));
  };
  // On the gym gradient with the month arrows in the corner notch (owner, 2026-12-07).
  return <div className="today-cal-wrap"><section className="today-month-calendar" aria-label="Your bookings and training calendar">
    <header className="today-calendar-header">
      <div><span>Your calendar</span><h3 aria-live="polite">{month.toLocaleDateString('en-US', { month: 'long' })}<small>{month.getFullYear()}</small></h3></div>
    </header>
    <div className="today-calendar-meta"><span>{loading ? 'Loading calendar…' : error ? 'Calendar could not be loaded.' : `${visits} ${visits === 1 ? 'visit' : 'visits'} this month`}</span><button type="button" onClick={() => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setSelected(dateKey(now)); }}>Today</button></div>
    <div className="today-calendar-grid" key={monthKey}>
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => <span className="today-calendar-weekday" key={i}>{day}</span>)}
      {Array.from({ length: Math.ceil((offset + total) / 7) * 7 }, (_, cell) => {
        const day = cell - offset + 1;
        if (day < 1 || day > total) return <span key={`blank-${cell}`} />;
        const date = new Date(month.getFullYear(), month.getMonth(), day);
        const key = dateKey(date);
        const attended = !loading && !error && !!data?.visits[key];
        const booked = !loading && !error && !!data?.bookings[key]?.length;
        const plan = planned?.includes(date.getDay());
        return <button type="button" key={key} aria-current={key === today ? 'date' : undefined} aria-pressed={selected === key}
          aria-label={`${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}${attended ? ', checked in' : ''}${booked ? ', booking' : ''}${plan ? ', planned training' : ''}`}
          data-planned={plan || undefined} onClick={() => setSelected(key)}>
          <span>{day}</span><span className="today-calendar-marks" aria-hidden="true">{attended && <i className="is-visit" />}{booked && <i className="is-booking" />}{plan && <i className="is-plan" />}</span>
        </button>;
      })}
    </div>
    <div className="today-calendar-legend"><span><i className="is-visit" />Check-in</span><span><i className="is-booking" />Booking</span><span><i className="is-plan" />Training plan</span></div>
    {/* The picked day, in the calendar under its grid (owner, 2026-12-05: it was a sheet over Today; never floating). */}
    <div className="today-calendar-agenda">
      <div className="today-calendar-agenda-copy" aria-live="polite">
        <strong>{dayLabel}</strong>
        <span>{summary}</span>
      </div>
      {(loading || error) ? (
        error && <NocButton variant="ghost" onClick={() => { setLoading(true); setError(false); void load(); }}>Try again</NocButton>
      ) : (visitCount > 0 || scheduledCount > 0) && <div className="today-calendar-schedule">
        {visitCount > 0 && <LineRow icon={CheckCircle} title={checkIns} onClick={() => openEntry('/member/attendance-history')} />}
        {items.map((item, index) => (
          <LineRow key={index} icon={CalendarBlank} title={<span className="today-calendar-schedule-title">{item.title}</span>}
            meta={item.time} onClick={() => openEntry(item.path)} />
        ))}
        {plannedDay && <LineRow icon={CalendarBlank} title="Planned training" meta={remindAt?.slice(0, 5)}
          onClick={() => openEntry('/member/gym-plan')} />}
      </div>}
    </div>
    {showStreak && <CalendarStreakFlames />}
    {showStreak && <StreakStrip compact />}
  </section>
  <div className="today-calendar-nav"><button type="button" aria-label="Previous month" onClick={() => move(-1)}><CaretLeft size={17} /></button><button type="button" aria-label="Next month" onClick={() => move(1)}><CaretRight size={17} /></button></div>
  </div>;
}
