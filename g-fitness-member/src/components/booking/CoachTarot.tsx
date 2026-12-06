import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, Barbell, CalendarBlank, Clock } from '@phosphor-icons/react';
import Avatar from '../ui/Avatar';
import CoachBookingDeck from './CoachBookingDeck';
import CoachCardDeck from './CoachCardDeck';
import './coach-card-deck.css';
import '../ui/training-reference-colors.css';
import { SkeletonList } from '../ui/Skeleton';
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
  const [touched, setTouched] = useState(false);
  const [height, setHeight] = useState(0);
  const picker = useRef<HTMLElement>(null);
  const deck = useMemo(() => trainers.map(trainer => ({ trainer, name: trainerName(trainer), rating: ratingMap?.get(trainer.id) ?? null })), [trainers, ratingMap]);
  // The deck fills what is left of <main> under the focus row, as the session picker does.
  useEffect(() => {
    const element = picker.current;
    const main = element?.closest('main');
    if (!element || !main) return;
    const fit = () => setHeight(Math.max(420, Math.floor(main.clientHeight - (element.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop) - 12)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(main);
    return () => observer.disconnect();
  }, []);
  if (!trainers.length) return <div className="pt-tarot-empty"><Barbell size={32} /><h2>No coaches available</h2><p>Your gym has not published coaches for booking yet.</p></div>;
  return <section ref={picker} className="coach-package-picker" aria-label="Pick a coach" onPointerDownCapture={() => setTouched(true)} onFocusCapture={() => setTouched(true)}>
    <CoachCardDeck coaches={deck} index={index} onIndexChange={setIndex} onAction={i => onPick(trainers[i])}
      label="Coaching package" actionLabel="View package options" autoplay={!touched && trainers.length > 1}
      ratingStatus={ratingMap === undefined ? 'Loading ratings…' : ratingMap === null ? 'Ratings unavailable' : undefined}
      ariaLabel="Package coaches. Use the arrow keys to browse and Enter to see a coach's package options."
      style={{ height, margin: '0 calc(-1 * var(--gutter, 20px))' }} />
  </section>;
}

export function CoachTimesTarot({ trainer, slots, loading, block, instant, coachIndex, onPick, onBack, onPlans, onProfile }: {
  trainer: PublicTrainer; slots: BookableSlot[]; loading: boolean; block: string | null; instant: boolean; coachIndex: number;
  onPick: (slot: BookableSlot) => void; onBack: () => void; onPlans: () => void; onProfile: () => void;
}) {
  // The deck's look (owner, 2026-12-05): the gym's own colours, the coach's tone alternating as on their card.
  const themeStyle = { '--tone': coachIndex % 2 ? 'var(--color-secondary)' : 'var(--color-primary)' } as CSSProperties;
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
    <section ref={stage} style={themeStyle} className={`pt-time-stage ccd-times${flipped ? ' is-flipped' : ''}`} data-alt={coachIndex % 2 ? '' : undefined}
      onPointerDown={flipDown} onPointerUp={flipUp} onPointerCancel={() => { swipe.current = null; }}>
      <div className="pt-time-flipper">
        <div className="pt-time-face pt-time-front ccd-time-face" inert={flipped} aria-hidden={flipped} aria-label={`Open times with ${name}`}>
          <div className="pt-time-actions">
            <button type="button" onClick={onBack}><ArrowLeft size={15} />Coaches</button>
            <button type="button" onClick={() => flip(true)}>About your coach</button>
          </div>
          {/* The Coaches card's own header (owner, 2026-12-06): what this is, and which coach in the deck. */}
          <div className="ccd-times-kicker"><span>Personal training</span><b>{String(coachIndex + 1).padStart(2, '0')}</b></div>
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
        <div className="pt-time-face pt-time-back ccd-time-face" inert={!flipped} aria-hidden={!flipped}>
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
          <button type="button" className="ccd-cta" onClick={onProfile}>View full coach profile<ArrowRight size={16} /></button>
        </div>
      </div>
    </section>
  );
}
