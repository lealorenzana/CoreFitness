import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarBlank, CalendarCheck, CaretRight } from '@phosphor-icons/react';
import { ProgressBar } from '../ui/noc';
import ClassworkTab from '../rooms/ClassworkTab';
import { CoachGiven } from './PackageJourney';
import { monthsLabel, myCoachings, type Coaching } from '../../lib/api/coaching';
import { coachTimeline, type TimelineItem } from '../../lib/api/coachPlace';
import { myMealPlan, type MyMealPlan } from '../../lib/api/mealPlans';
import { getCurrentMemberId, isUpcoming, listMyBookings, type MyBooking } from '../../services/bookingService';
import { useBookingModes } from '../../hooks/useBookingModes';
import type { Room } from '../../lib/api/rooms';
import './package-journey.css';

const longDay = (ymd: string) => new Date(`${ymd}T12:00:00+08:00`)
  .toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' });
const sessionTime = (iso: string) => new Date(iso)
  .toLocaleString('en-PH', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });

/**
 * The member's Package tab in a 1-on-1 room (owner, 2026-12-04: the room holds everything the package holds). The
 * package and how far through it, the classwork (due and past), the sessions, then what the coach gave: notes,
 * routines, programs and the meal plan. Paying, the stand-in and ending stay in Package details on Train → Coach.
 */
export default function RoomPackage({ room }: { room: Room }) {
  const navigate = useNavigate();
  const ptOff = useBookingModes()?.ptMode === 'off';
  const [pkg, setPkg] = useState<Coaching | null | undefined>(undefined);
  const [meal, setMeal] = useState<MyMealPlan | null>(null);
  const [notes, setNotes] = useState<TimelineItem[]>([]);
  const [next, setNext] = useState<MyBooking | null | undefined>(undefined);
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [list, plan, items, id] = await Promise.all([
        myCoachings(), myMealPlan().catch(() => null), coachTimeline(room.id).catch(() => undefined), getCurrentMemberId(),
      ]);
      const mine = (list ?? []).filter((c) => c.roomId === room.id && c.iAm === 'member');
      const c = mine.find((x) => x.status === 'active') ?? mine[0] ?? null;
      const coaches = c ? [c.trainerId, ...(c.standin ? [c.standin.trainerId] : [])] : [room.trainerId];
      const bookings = id ? await listMyBookings(id).catch(() => []) : [];
      const upcoming = bookings.filter((b) => b.kind === 'pt' && isUpcoming(b, openedAt) && b.trainerId && coaches.includes(b.trainerId))
        .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
      if (!alive) return;
      setPkg(c); setMeal(plan); setNext(upcoming[0] ?? null);
      setNotes((items ?? []).filter((i) => i.kind === 'note' || i.kind === 'routine' || i.kind === 'program'));
    })();
    return () => { alive = false; };
  }, [room.id, room.trainerId, openedAt]);

  const first = room.trainerName.split(' ')[0];
  const frac = pkg?.startsOn && pkg.endsOn
    ? Math.min(1, Math.max(0, (openedAt - new Date(`${pkg.startsOn}T00:00:00+08:00`).getTime())
      / (new Date(`${pkg.endsOn}T00:00:00+08:00`).getTime() - new Date(`${pkg.startsOn}T00:00:00+08:00`).getTime())))
    : null;
  const ask = () => navigate('/member/book-session', { state: { trainerId: pkg?.standin ? undefined : (pkg?.trainerId ?? room.trainerId), onlyTrainers: pkg ? [pkg.trainerId, ...(pkg.standin ? [pkg.standin.trainerId] : [])] : [room.trainerId] } });

  return (
    <div className="pj" data-room-package>
      {pkg && (
        <div className="pj-head">
          <div className="pj-who">
            <div className="pj-who-text">
              <span>{pkg.status === 'active' ? 'Your package' : 'Your package · ended'}</span>
              <strong>{monthsLabel(pkg.months)} with {pkg.trainerName}</strong>
              {pkg.startsOn && pkg.endsOn && <small>{longDay(pkg.startsOn)} to {longDay(pkg.endsOn)}</small>}
            </div>
            {frac !== null && pkg.status === 'active' && <b className="pj-percent">{Math.round(frac * 100)}%</b>}
          </div>
          {frac !== null && pkg.status === 'active' && <ProgressBar fraction={frac} />}
          {pkg.status === 'active' && (
            <button type="button" className="pj-details" onClick={() => navigate('/member/book-class?tab=coach&package=1')}>
              <span><strong>Package details</strong><small>Payment, stand in coach, switch or end</small></span>
              <CaretRight size={16} aria-hidden />
            </button>
          )}
        </div>
      )}

      <div className="pj-block" data-room-classwork>
        <ClassworkTab room={room} mode="member" />
      </div>

      <div className="pj-block" data-room-sessions>
        <div className="pj-title-row">
          <h3 className="pj-title">Sessions</h3>
          <button type="button" onClick={() => navigate('/member/sessions?kind=pt')}>All sessions</button>
        </div>
        <div className="pj-card pj-given">
          {next ? (
            <button type="button" className="pj-given-row" onClick={() => navigate(`/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(next.id)}`)}>
              <span className="pj-given-icon"><CalendarCheck size={18} aria-hidden /></span>
              <span className="pj-given-text"><small>Next session · {next.status === 'pending' ? 'asked, waiting for a yes' : 'confirmed'}</small><strong>{next.startsAt ? sessionTime(next.startsAt) : 'Time not set'}</strong></span>
              <CaretRight size={14} aria-hidden />
            </button>
          ) : next === null && (
            <button type="button" className="pj-given-row" disabled={ptOff} onClick={ask}>
              <span className="pj-given-icon"><CalendarBlank size={18} aria-hidden /></span>
              <span className="pj-given-text"><small>No session with {first} yet</small><strong>{ptOff ? 'Your gym sets sessions at the desk' : 'Ask for your next session'}</strong></span>
              {!ptOff && <CaretRight size={14} aria-hidden />}
            </button>
          )}
        </div>
      </div>

      <CoachGiven items={notes} meal={meal} coachFirst={first} chat={`/member/rooms/${room.id}`} />
    </div>
  );
}
