import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, Barbell, CalendarBlank, CaretLeft, CaretRight, Clock } from '@phosphor-icons/react';
import Avatar from '../ui/Avatar';
import CoachBookingDeck from './CoachBookingDeck';
import { bookingCoachPalette } from './bookingWarp';
import { SkeletonList } from '../ui/Skeleton';
import { RatingLine } from '../ui/StarRating';
import { getRatingSummaries, type TrainerRatingSummary } from '../../lib/api/trainerRatings';
import type { BookableSlot } from '../../services/bookingService';
import { trainerName, type PublicTrainer } from '../../lib/api/directory';
import '../../pages/book-session.css';

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const time = (value: string) => new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

export function TarotFrame() {
  return <div className="pt-tarot-frame" aria-hidden="true">{['tl', 'tr', 'bl', 'br'].map(corner => <svg key={corner} className={`pt-tarot-corner ${corner}`} viewBox="0 0 48 48"><path d="M3 43V15C3 8 8 3 15 3H43M8 39V17C8 12 12 8 17 8H39M14 34V21C14 17 17 14 21 14H34M4 28L28 4M9 30L30 9M15 30L30 15M20 34L34 20M21 25L25 21" /><path d="M14 4L20 10L14 16L8 10ZM4 36L10 30L16 36L10 42Z" /></svg>)}<span className="pt-tarot-jewel" /><svg className="pt-tarot-filigree" viewBox="0 0 300 560" preserveAspectRatio="none"><path d="M100 4H140L150 10L160 4H200M100 556H140L150 550L160 556H200M4 100V460M296 100V460" /></svg></div>;
}

type CoachPickerProps = {
  ratings?: Map<string, TrainerRatingSummary | null>;
  initialTrainerId?: string | null;
  trainers: PublicTrainer[];
  variant?: 'session' | 'package';
  memberId: string | null;
  workDays: Map<string, number[]> | null;
  onPick: (trainer: PublicTrainer) => void;
};

export function CoachTarotDeck(props: CoachPickerProps) {
  if (props.variant === 'package') return <PackageCoachDeck {...props} />;
  return <CoachBookingDeck trainers={props.trainers} initialTrainerId={props.initialTrainerId} memberId={props.memberId} onPick={props.onPick} />;
}

function PackageCoachDeck({ trainers, initialTrainerId, ratings, onPick }: CoachPickerProps) {
  const [index, setIndex] = useState(() => Math.max(0, trainers.findIndex(coach => coach.id === initialTrainerId)));
  const [loadedRatings, setLoadedRatings] = useState<Map<string, TrainerRatingSummary> | null | undefined>(undefined);
  useEffect(() => { if (ratings) return; let alive = true; void getRatingSummaries().then(value => { if (alive) setLoadedRatings(value); }, () => { if (alive) setLoadedRatings(null); }); return () => { alive = false; }; }, [ratings]);
  const ratingMap = ratings ?? loadedRatings;
  const [drag, setDrag] = useState(0);
  const [cycle, setCycle] = useState<{ id: string; direction: number; phase: 'out' | 'back' } | null>(null);
  const moving = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const deck = useRef<HTMLDivElement>(null);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  const gesture = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const suppress = useRef(false);
  const count = trainers.length, current = count ? index % count : 0, trainer = trainers[current];
  const move = (delta: number, focus = false) => {
    if (count < 2 || moving.current) return;
    setDrag(0);
    const next = (current + delta + count) % count;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setIndex(next); if (focus) requestAnimationFrame(() => deck.current?.querySelector<HTMLButtonElement>('[data-position="front"]')?.focus({ preventScroll: true })); return; }
    moving.current = true;
    const direction = delta > 0 ? -1 : 1;
    setCycle({ id: trainer.id, direction, phase: 'out' });
    timers.current.push(setTimeout(() => { setIndex(next); setCycle({ id: trainer.id, direction, phase: 'back' }); }, 250));
    timers.current.push(setTimeout(() => { setCycle(null); moving.current = false; if (focus) deck.current?.querySelector<HTMLButtonElement>('[data-position="front"]')?.focus({ preventScroll: true }); }, 740));
  };
  const down = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0 || moving.current) return;
    suppress.current = false;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false };
  };
  const pointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current; if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x, dy = event.clientY - g.y;
    if (!g.dragging) {
      if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { suppress.current = true; gesture.current = null; return; }
      if (Math.abs(dx) < 9) return;
      g.dragging = true; suppress.current = true; event.currentTarget.setPointerCapture(event.pointerId);
    }
    setDrag(Math.max(-150, Math.min(150, dx)));
  };
  const finish = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const g = gesture.current; if (!g || g.id !== event.pointerId) return;
    gesture.current = null;
    const dx = event.clientX - g.x;
    if (!cancelled && g.dragging && Math.abs(dx) > 45 && count > 1) move(dx < 0 ? 1 : -1); else setDrag(0);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  if (!count) return <div className="pt-tarot-empty"><Barbell size={32} /><h2>No coaches available</h2><p>Your gym has not published coaches for booking yet.</p></div>;
  return <section className="coach-tarot-picker is-legendary" aria-label="Pick a coach">
    <div ref={deck} data-cycling={cycle?.phase} className={`pt-tarot-deck${drag ? ' is-dragging' : ''}`} aria-roledescription="carousel" aria-label="Gym coaches">
      {trainers.map((coach, i) => {
        const position = cycle?.id === coach.id ? (cycle.phase === 'out' ? 'leaving' : 'returning') : i === current ? 'front' : i === (current + 1) % count ? 'next' : i === (current + count - 1) % count ? 'previous' : 'hidden';
        const rating = ratingMap?.get(coach.id);
        return <button type="button" key={coach.id} className="pt-tarot-card pt-coach-card" data-position={position} data-tone={i % 2 ? 'secondary' : 'primary'} inert={position !== 'front'} aria-hidden={position !== 'front'}
          style={{ '--tarot-drag': `${drag}px`, '--tarot-tilt': `${drag / 22}deg`, '--tarot-send': cycle?.direction ?? -1 } as CSSProperties}
          onPointerDown={down} onPointerMove={pointerMove} onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)}
          onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); suppress.current = true; move(event.key === 'ArrowLeft' ? -1 : 1, true); } else if (event.key === 'Enter' || event.key === ' ') suppress.current = false; }}
          onClick={() => { if (moving.current) return; if (suppress.current) { suppress.current = false; return; } onPick(coach); }} aria-label={`${trainerName(coach)}. View package options`}>
          <TarotFrame /><span className="pt-legendary-foil" aria-hidden="true" />
          <div className="pt-tarot-eyebrow"><span>Coaching package</span><span>{String(i + 1).padStart(2, '0')}</span></div>
          <div className="pt-coach-portrait"><span /><Avatar name={trainerName(coach)} photoUrl={coach.photo_url} size={112} zoom={false} /><Barbell size={24} weight="duotone" /></div>
          <span className="pt-tarot-kicker">The coach</span><h2>{trainerName(coach)}</h2><p className="pt-coach-specialty">{coach.specialization ?? 'Personal training'}</p><div className="pt-coach-rating">{ratingMap === undefined ? <span>Loading ratings…</span> : ratingMap === null ? <span>Ratings unavailable</span> : <RatingLine average={rating?.average_stars ?? null} count={rating?.rating_count ?? 0} size={12} />}</div>
          {coach.bio && <p className="pt-coach-bio">{coach.bio}</p>}
          <div className="pt-coach-schedule pt-package-profile"><div><span>Coaching profile</span></div><strong>{coach.years_experience ? `${coach.years_experience} years coaching` : 'Explore their approach'}</strong><p>{coach.focus_areas?.slice(0, 3).join(' · ') || coach.certifications?.[0] || 'View their background and coaching package options.'}</p></div>
          <span className="pt-tarot-cta">View package options<ArrowRight size={17} /></span><span className="pt-tarot-signature" aria-hidden="true"><i /><Barbell size={15} /><i /></span>
        </button>;
      })}
    </div>
    <div className="pt-tarot-controls"><button type="button" aria-label="Previous coach" disabled={count < 2 || !!cycle} onClick={() => move(-1)}><CaretLeft size={19} /></button><p aria-live="polite"><strong>{current + 1}</strong> / {count}<span>Swipe to meet your coach</span></p><button type="button" aria-label="Next coach" disabled={count < 2 || !!cycle} onClick={() => move(1)}><CaretRight size={19} /></button></div>
  </section>;
}

export function CoachTimesTarot({ trainer, slots, loading, block, instant, coachIndex, onPick, onBack, onPlans, onProfile }: {
  trainer: PublicTrainer; slots: BookableSlot[]; loading: boolean; block: string | null; instant: boolean; coachIndex: number;
  onPick: (slot: BookableSlot) => void; onBack: () => void; onPlans: () => void; onProfile: () => void;
}) {
  const palette = bookingCoachPalette(coachIndex);
  const themeStyle = {
    '--tarot-color': palette.glow,
    '--tarot-ink': palette.ink,
    '--tarot-tint': `color-mix(in srgb, ${palette.glow} 15%, ${palette.ground})`,
    '--tarot-foil': palette.frame,
    '--tarot-ground': palette.ground,
    '--tarot-gem': palette.gem,
  } as CSSProperties;
  const [selected, setSelected] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const stage = useRef<HTMLElement>(null);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const flip = (value: boolean) => { setFlipped(value); requestAnimationFrame(() => stage.current?.querySelector<HTMLButtonElement>(value ? '.pt-time-back button' : '.pt-time-front button')?.focus({ preventScroll: true })); };
  const flipDown = (event: PointerEvent<HTMLElement>) => { if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('button,a,input,textarea,.pt-date-strip,.pt-time-list')) return; swipe.current = { id: event.pointerId, x: event.clientX, y: event.clientY }; };
  const flipUp = (event: PointerEvent<HTMLElement>) => { const g = swipe.current; swipe.current = null; if (!g || g.id !== event.pointerId) return; const dx = event.clientX - g.x, dy = event.clientY - g.y; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) flip(!flipped); };

  const days = Array.from({ length: 14 }, (_, i) => { const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + i); return date; });
  const first = slots.find(slot => !slot.conflict) ?? slots[0];
  const chosen = selected ?? (first ? dayKey(new Date(first.startsAt)) : dayKey(days[0]));
  const daySlots = slots.filter(slot => dayKey(new Date(slot.startsAt)) === chosen);
  const conflicts = daySlots.filter(slot => slot.conflict);
  const name = trainerName(trainer);
  const rail = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = rail.current;
    const activeDate = track?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!track || !activeDate) return;
    const start = activeDate.offsetLeft - 2;
    const end = start + activeDate.offsetWidth + 4;
    if (start < track.scrollLeft) track.scrollLeft = start;
    if (end > track.scrollLeft + track.clientWidth) track.scrollLeft = end - track.clientWidth;
  }, [chosen]);

  const coach = (
    <div className="pt-time-coach">
      <Avatar name={name} photoUrl={trainer.photo_url} size={48} zoom={false} />
      <div>
        <h2>{name}</h2>
        <p>{trainer.specialization ?? 'Personal training'}</p>
      </div>
    </div>
  );

  return (
    <section ref={stage} style={themeStyle} className={`pt-time-stage${flipped ? ' is-flipped' : ''}`}
      onPointerDown={flipDown} onPointerUp={flipUp} onPointerCancel={() => { swipe.current = null; }}>
      <div className="pt-time-flipper">
        <div className="pt-time-face pt-time-front pt-tarot-card pt-time-card" inert={flipped} aria-hidden={flipped} aria-label={`Open times with ${name}`}>
          <TarotFrame />
          <div className="pt-time-actions">
            <button type="button" onClick={onBack}><ArrowLeft size={15} />Coaches</button>
            <button type="button" onClick={() => flip(true)}>About your coach</button>
          </div>
          {coach}
          <div className="pt-time-intro">
            <CalendarBlank size={18} weight="duotone" />
            <h3>Dates and times</h3>
          </div>
          <div ref={rail} className="pt-date-strip scrollbar-hide" role="group" aria-label="Choose session date">
            {days.map(date => {
              const key = dayKey(date);
              const count = slots.filter(slot => dayKey(new Date(slot.startsAt)) === key).length;
              return (
                <button type="button" key={key} aria-pressed={chosen === key} aria-label={`${date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}, ${count} times`} onClick={() => setSelected(key)}>
                  <span>{date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                  <strong>{date.getDate()}</strong>
                  <small>{loading ? '·' : count || '–'}</small>
                </button>
              );
            })}
          </div>
          {block && <div className="pt-tarot-block"><p>{block}</p><button type="button" onClick={onPlans}>See plans<ArrowRight size={14} /></button></div>}
          <div className="pt-time-day">
            <span>{new Date(`${chosen}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</span>
            <small>{loading ? 'Loading' : `${daySlots.length} ${daySlots.length === 1 ? 'time' : 'times'}`}</small>
          </div>
          <div className="pt-time-list">
            {loading ? <SkeletonList count={2} /> : !daySlots.length ? (
              <p className="pt-no-times">{slots.length ? 'No open times on this date. Choose another date above.' : 'No open times in the next 14 days. Try another coach.'}</p>
            ) : (
              <>
                <div className="pt-slot-grid">
                  {daySlots.map(slot => (
                    <button type="button" key={slot.startsAt} disabled={!!block || !!slot.conflict} onClick={() => onPick(slot)}
                      aria-label={`${time(slot.startsAt)}, ${slot.durationMinutes} minutes with ${trainer.first_name}${slot.conflict ? `. Clashes with ${slot.conflict}` : ''}`}>
                      <strong>{time(slot.startsAt)}</strong>
                      <span>{slot.conflict ? 'Already booked' : block ? 'Locked' : `${slot.durationMinutes} min`}</span>
                    </button>
                  ))}
                </div>
                {conflicts.length > 0 && <div className="pt-slot-conflicts">{conflicts.map(slot => <p key={slot.startsAt}>{time(slot.startsAt)} · {slot.conflict}</p>)}</div>}
              </>
            )}
          </div>
          <footer className="pt-time-footer">
            <Clock size={15} />
            <p>{instant ? 'Your session is confirmed when you book.' : 'Your coach confirms the time you request.'}</p>
          </footer>
        </div>
        <div className="pt-time-face pt-time-back pt-tarot-card pt-time-card" inert={!flipped} aria-hidden={!flipped}>
          <TarotFrame />
          <div className="pt-time-actions">
            <button type="button" onClick={() => flip(false)}><ArrowLeft size={15} />Back to times</button>
          </div>
          {coach}
          <div className="pt-coach-details">
            {trainer.bio && <p>{trainer.bio}</p>}
            {!!trainer.years_experience && <div className="pt-coach-detail-fact"><strong>{trainer.years_experience}</strong><span>{trainer.years_experience === 1 ? 'year coaching' : 'years coaching'}</span></div>}
            {!!trainer.focus_areas?.length && (
              <section>
                <h3>Focus areas</h3>
                <div className="pt-coach-detail-tags">{trainer.focus_areas.map(focus => <span key={focus}>{focus}</span>)}</div>
              </section>
            )}
            {!!trainer.certifications?.length && (
              <section>
                <h3>Qualifications</h3>
                <ul>{trainer.certifications.map(cert => <li key={cert}>{cert}</li>)}</ul>
              </section>
            )}
          </div>
          <button type="button" className="pt-tarot-cta" onClick={onProfile}>View full coach profile<ArrowRight size={16} /></button>
        </div>
      </div>
    </section>
  );
}
