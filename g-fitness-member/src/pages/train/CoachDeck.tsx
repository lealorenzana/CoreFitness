import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CalendarCheck, CaretLeft, CaretRight, ChatCircleText, Clock, UserCircle, UsersThree } from '@phosphor-icons/react';
import type { Coaching } from '../../lib/api/coaching';
import { STATUS_WORDS } from '../../lib/api/coaching';
import type { MyBooking } from '../../services/bookingService';

const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const when = (value: string | null) => value ? new Date(value).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Time to be confirmed';
type Slide = { id: string; label: string; title: string; description: string; image: string; badge: string; facts: string[]; action: string; onClick: () => void; progress?: number };
const motionQuery = '(prefers-reduced-motion: reduce)';
const subscribeMotion = (notify: () => void) => { const query = window.matchMedia(motionQuery); query.addEventListener('change', notify); return () => query.removeEventListener('change', notify); };
const motionSnapshot = () => window.matchMedia(motionQuery).matches;

export default function CoachDeck({ pkg, next, count, loading, onPackage, onFindPackage, onCoaches, onSessions, onNextSession, onChoose, onMessages, conversationCount }: {
  pkg: Coaching | null | undefined; next?: MyBooking; count: number; loading: boolean;
  onPackage: () => void; onFindPackage: () => void; onCoaches: () => void; onSessions: () => void; onNextSession: () => void; onChoose: () => void; onMessages: () => void; conversationCount: number;
}) {
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const swiped = useRef(false);
  const restoreCardFocus = useRef(false);
  const reduce = useSyncExternalStore(subscribeMotion, motionSnapshot, () => true);
  const [openedAt] = useState(() => Date.now());
  const active = pkg?.status === 'active';
  const progress = active && pkg.startsOn && pkg.endsOn ? Math.max(0, Math.min(1, (openedAt - new Date(`${pkg.startsOn}T00:00:00`).getTime()) / (new Date(`${pkg.endsOn}T00:00:00`).getTime() - new Date(`${pkg.startsOn}T00:00:00`).getTime()))) : undefined;
  const slides: Slide[] = [pkg ? {
    id: 'coach', label: active ? 'Your coach' : 'Your package request', title: pkg.trainerName,
    description: active ? 'Your training. One coach in your corner.' : 'Your request is in progress. View what happens next.',
    image: pkg.trainerPhoto || '/images/planner-photos/workouts.webp', badge: STATUS_WORDS[pkg.status], facts: [`${pkg.months} months`, active ? 'Ongoing coaching' : 'Package request'], action: active ? 'Your package' : 'View request', onClick: onPackage,
  } : next ? {
    id: 'next', label: 'Your next session', title: next.trainerName ?? 'Your coach', description: when(next.startsAt), image: next.trainerPhoto || '/images/planner-photos/schedule.webp', badge: next.status === 'pending' ? 'Requested' : 'Confirmed', facts: [`${next.durationMinutes} min`, '1-on-1 session'], action: 'View session', onClick: onNextSession,
  } : {
    id: 'discover', label: 'Personal training', title: 'Train with a coach', description: 'Find focused support for the way you want to move.', image: '/images/planner-photos/overview.webp', badge: loading ? 'Loading' : 'Explore', facts: ['Your gym', 'Your next step'], action: 'Explore coaching', onClick: onChoose,
  }];
  slides.push(pkg ? {
    id: 'package', label: 'Package details', title: `${pkg.months} months.\nOne coach.`, description: pkg.startsOn && pkg.endsOn ? `${date(pkg.startsOn)} – ${date(pkg.endsOn)}` : 'Your term starts when your package is confirmed.', image: '/images/planner-photos/schedule.webp', badge: STATUS_WORDS[pkg.status], facts: [pkg.trainerName, pkg.feeMode === 'included' ? 'Included in your plan' : pkg.feeMode === 'trainer_direct' ? 'Pay your coach' : 'Gym-priced package'], action: active ? 'Manage your package' : 'View package details', onClick: onPackage, progress: Number.isFinite(progress) ? progress : undefined,
  } : {
    id: 'package', label: 'Coaching packages', title: 'One coach.\nYour next chapter.', description: 'Find a coach for ongoing support, sessions and progress together.', image: '/images/planner-photos/workouts.webp', badge: 'Find your coach', facts: ['1, 3 or 6 months', 'Package options'], action: 'Find a package coach', onClick: onFindPackage,
  });
  slides.push({ id: 'sessions', label: 'Your sessions', title: count ? `${count} upcoming\n${count === 1 ? 'session' : 'sessions'}` : 'Make time\nto train.', description: next ? `Next: ${when(next.startsAt)}` : 'Your upcoming and past sessions, all in one place.', image: '/images/planner-photos/schedule.webp', badge: 'Schedule', facts: [next ? `${next.durationMinutes} min next session` : 'Session diary', '1-on-1 training'], action: 'Open your sessions', onClick: onSessions });
  slides.push({ id: 'directory', label: 'All coaches', title: 'Meet your\ngym’s coaches.', description: 'Explore their profiles, specialties, experience and training approach.', image: '/images/planner-photos/overview.webp', badge: 'Your gym', facts: ['Coach profiles', 'Full details'], action: 'Explore all coaches', onClick: onCoaches });
  const current = index % slides.length;
  const [held, setHeld] = useState(false);
  // Auto advance in a loop (owner, 2026-12-04): every 5 s, restarted by any move, held while a mouse rests on the
  // deck or a control in it has focus, skipped while the tab is hidden, and off for reduced motion.
  const total = slides.length;
  useEffect(() => {
    if (reduce || held || total < 2) return;
    const timer = window.setInterval(() => { if (!document.hidden) { setDirection(1); setIndex(i => (i + 1) % total); } }, 5000);
    return () => window.clearInterval(timer);
  }, [index, held, reduce, total]);
  const slide = slides[current];
  const move = (delta: number) => { restoreCardFocus.current = document.activeElement?.classList.contains('coach-feature-card') ?? false; setDirection(delta); setIndex((current + delta + slides.length) % slides.length); };
  return <section className="coach-deck-stage" aria-label="Coaching overview"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setHeld(true); }} onPointerLeave={event => { if (event.pointerType === 'mouse') setHeld(false); }}
    onFocus={event => { if (event.target.matches(':focus-visible')) setHeld(true); }} onBlur={() => setHeld(false)}>
    <div className="coach-deck-pills"><div role="group" aria-label="Coaching shortcuts"><button type="button" aria-pressed="true" onClick={() => { setDirection(-1); setIndex(0); }}>Overview</button><button type="button" onClick={onMessages}><ChatCircleText size={14} />Messages{conversationCount > 0 && <span>{conversationCount}</span>}</button><button type="button" onClick={onCoaches} data-all-coaches><UsersThree size={14} />All coaches</button></div></div>
    <div className="coach-deck-window" aria-roledescription="carousel" aria-label="Coach and package cards"
      onPointerDown={() => { swiped.current = false; }}
      onClickCapture={event => { if (swiped.current) { event.preventDefault(); event.stopPropagation(); swiped.current = false; } }}>
      {[-1, 1].map(side => { const other = slides[(current + side + slides.length) % slides.length]; return <div key={side} className={`coach-deck-peek ${side < 0 ? 'is-left' : 'is-right'}`} aria-hidden="true"><img src={other.image} alt="" draggable={false} /><span>{other.label}</span></div>; })}
      <AnimatePresence initial={false} custom={direction}>
        <motion.button key={slide.id} type="button" className="coach-feature-card" aria-label={`${slide.title.replace('\n', ' ')}. ${slide.action}`} onClick={slide.onClick} custom={direction}
          ref={node => { if (node && restoreCardFocus.current) { restoreCardFocus.current = false; node.focus({ preventScroll: true }); } }}
          drag="x" dragConstraints={{ left: 0, right: 0 }} dragElastic={reduce ? 0 : .24} dragSnapToOrigin dragMomentum={false}
          onDragStart={() => { swiped.current = true; }} onDragEnd={(_, info) => { if (Math.abs(info.offset.x) > 45 || (Math.abs(info.offset.x) > 12 && Math.abs(info.velocity.x) > 450)) move(info.offset.x < 0 ? 1 : -1); }}
          onKeyDown={event => { swiped.current = false; if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); restoreCardFocus.current = true; move(event.key === 'ArrowLeft' ? -1 : 1); } }}
          whileTap={reduce ? undefined : { scale: .985 }}
          variants={{ enter: (d: number) => ({ opacity: 0, x: reduce ? 0 : d * 60, y: reduce ? 0 : 12, scale: reduce ? 1 : .87, rotate: reduce ? 0 : d * 3, filter: reduce ? 'blur(0px)' : 'blur(5px)' }), center: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0, filter: 'blur(0px)' }, exit: (d: number) => ({ opacity: 0, x: reduce ? 0 : d * -75, y: reduce ? 0 : 10, scale: reduce ? 1 : .83, rotate: reduce ? 0 : d * -3, filter: reduce ? 'blur(0px)' : 'blur(7px)' }) }} initial="enter" animate="center" exit="exit" transition={{ duration: reduce ? 0 : .38, ease: [.22, 1, .36, 1] }}>
          <img className="coach-feature-image" src={slide.image} alt="" draggable={false} onError={event => { if (!event.currentTarget.src.endsWith('/images/planner-photos/workouts.webp')) event.currentTarget.src = '/images/planner-photos/workouts.webp'; }} />
          <div className="coach-feature-top"><span><UserCircle size={15} />{slide.label}</span><span className="coach-feature-badge">{slide.badge}</span></div>
          <div className="coach-feature-copy"><h2>{slide.title}</h2><p>{slide.description}</p><div className="coach-feature-facts">{slide.facts.map((fact, i) => <span key={fact}>{i === 0 ? <Clock size={12} /> : <CalendarCheck size={12} />}{fact}</span>)}</div>
            {slide.progress != null && <div className="coach-feature-progress" aria-label={`${Math.round(slide.progress * 100)} percent through package`}><i style={{ width: `${slide.progress * 100}%` }} /></div>}
          </div>
          <div className="coach-feature-bottom"><span>{current + 1} of {slides.length}</span><strong>{slide.action}<ArrowRight size={16} /></strong></div>
        </motion.button>
      </AnimatePresence>
    </div>
    <div className="coach-deck-navigation"><button type="button" aria-label="Previous coaching card" onClick={() => move(-1)}><CaretLeft size={17} /></button><div role="group" aria-label="Choose coaching card">{slides.map((entry, i) => <button type="button" key={entry.id} aria-label={`Show ${entry.label}`} aria-pressed={current === i} onClick={() => { setDirection(i > current ? 1 : -1); setIndex(i); }}><span /></button>)}</div><button type="button" aria-label="Next coaching card" onClick={() => move(1)}><CaretRight size={17} /></button></div>
  </section>;
}
