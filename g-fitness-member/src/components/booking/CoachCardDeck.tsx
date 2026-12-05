import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type WheelEvent } from 'react';
import { ArrowRight, CalendarBlank, Certificate, Pause, Play, Star } from '@phosphor-icons/react';
import type { PublicTrainer } from '../../lib/api/directory';
import type { TrainerRatingSummary } from '../../lib/api/trainerRatings';
import './coach-card-deck.css';

export interface DeckCoach {
  trainer: PublicTrainer;
  name: string;
  rating: TrainerRatingSummary | null;
  yours?: boolean;
  /** One line under the details, such as the next free time. */
  note?: string | null;
}

/**
 * The coach deck (owner, 2026-12-05, after a card deck reference): one coach card in front, its profile on the
 * face, a dock of small cards under it. A switch flips the front card up and over to the back while the next rises
 * from behind; the card leans toward the pointer. Every word on a face is read from the directory; nothing
 * depends on an animation having run, and reduced motion swaps cards still.
 */
export default function CoachCardDeck({ coaches, index, onIndexChange, onAction, actionLabel, label = 'Personal training', autoplay = false, interval = 4.5,
  ratingStatus, ariaLabel, className, style }: {
  coaches: DeckCoach[];
  index: number;
  onIndexChange: (index: number) => void;
  onAction: (index: number) => void;
  actionLabel: string;
  /** The two words at the top left of every card. */
  label?: string;
  autoplay?: boolean;
  /** Seconds each coach stays in front while cycling. */
  interval?: number;
  /** Shown in place of the rating while ratings load or after they fail. */
  ratingStatus?: string;
  ariaLabel: string;
  className?: string;
  style?: CSSProperties;
}) {
  const n = coaches.length;
  const cur = ((index % n) + n) % n;
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [userPlay, setUserPlay] = useState<boolean | null>(null);
  // Scrolled down to the profile, the deck holds still so what you are reading does not change under you.
  const [inView, setInView] = useState(true);
  const playing = (userPlay ?? autoplay) && n > 1 && !reduced && inView;
  const [shown, setShown] = useState(cur);
  const [anim, setAnim] = useState<{ from: number; dir: 'fwd' | 'back' } | null>(null);
  const [tapped, setTapped] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const frontRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null);
  const pressedWhilePlaying = useRef<boolean | null>(null);
  const change = useRef(onIndexChange);
  useEffect(() => { change.current = onIndexChange; });

  // A new front card starts a switch: forward flips the old one to the back, backward pulls the new one over the top.
  if (shown !== cur) {
    setShown(cur);
    if (!reduced && shown < n) {
      let dir: 'fwd' | 'back' = cur > shown ? 'fwd' : 'back';
      if (n > 2 && shown === n - 1 && cur === 0) dir = 'fwd';
      if (n > 2 && shown === 0 && cur === n - 1) dir = 'back';
      setAnim({ from: shown, dir });
    }
  }

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.intersectionRatio >= 0.6), { threshold: [0, 0.6, 1] });
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // The switch takes 0.95s in coach-card-deck.css; the leaving card goes when it is done.
  useEffect(() => {
    if (!anim) return;
    const timer = window.setTimeout(() => setAnim(null), 1000);
    return () => window.clearTimeout(timer);
  }, [anim]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => change.current((cur + 1) % n), interval * 1000);
    return () => window.clearTimeout(timer);
  }, [playing, cur, n, interval]);

  // Keep the dock's small card for the coach in front in view, sideways only (never scrolls the page).
  useEffect(() => {
    const strip = thumbsRef.current;
    const thumb = strip?.children[cur] as HTMLElement | undefined;
    if (strip && thumb) strip.scrollTo({ left: thumb.offsetLeft - strip.clientWidth / 2 + thumb.offsetWidth / 2, behavior: reduced ? 'auto' : 'smooth' });
  }, [cur, reduced]);

  const go = (next: number) => {
    const i = ((next % n) + n) % n;
    if (i !== cur) change.current(i);
  };
  const touch = (next: number) => { setUserPlay(false); go(next); };

  // The card leans toward the pointer: CSS variables on the deck, read by the front card only.
  const lean = (e: PointerEvent) => {
    const rect = frontRef.current?.getBoundingClientRect();
    const root = rootRef.current;
    if (!rect || !root || reduced) return;
    const x = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
    const y = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
    root.style.setProperty('--px', x.toFixed(3));
    root.style.setProperty('--py', y.toFixed(3));
  };
  const rest = () => { rootRef.current?.style.setProperty('--px', '0'); rootRef.current?.style.setProperty('--py', '0'); };

  const onDown = (e: PointerEvent) => { swipe.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; };
  const onUp = (e: PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    // Up and down are the deck's own direction (owner, 2026-12-05): swipe up sends the card over to the back.
    if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx) * 1.2) touch(cur + (dy < 0 ? 1 : -1));
    else if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) touch(cur + (dx < 0 ? 1 : -1));
    else if (Math.hypot(dx, dy) < 8 && !reduced) setTapped(true);
  };
  // A mouse wheel or trackpad turns the deck the same way, one coach per gesture.
  const wheelAt = useRef(0);
  const onWheel = (e: WheelEvent) => {
    if (n < 2 || Math.abs(e.deltaY) < 24 || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
    const now = e.timeStamp;
    if (now - wheelAt.current < 700) return;
    wheelAt.current = now;
    touch(cur + (e.deltaY > 0 ? 1 : -1));
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return;
    const to = { ArrowRight: cur + 1, ArrowDown: cur + 1, ArrowLeft: cur - 1, ArrowUp: cur - 1, Home: 0, End: n - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); touch(to); }
    else if (e.key === 'Enter') { e.preventDefault(); onAction(cur); }
  };

  const visible = anim && anim.from !== cur && anim.from < n ? [anim.from, cur] : [cur];
  const front = coaches[cur];

  return (
    <div ref={rootRef} className={['ccd', className].filter(Boolean).join(' ')} style={style} data-playing={playing || undefined}
      role="region" aria-roledescription="card deck" aria-label={ariaLabel} tabIndex={0} onKeyDown={onKey}
      onPointerMove={lean} onPointerLeave={rest} onWheel={onWheel}>
      <div className="ccd-stage">
        <div className="ccd-cards">
          {visible.map((i) => {
            const coach = coaches[i];
            const isFront = i === cur;
            const role = !anim ? '' : isFront ? ` is-in-${anim.dir}` : ` is-out-${anim.dir}`;
            return (
              <div key={coach.trainer.id} ref={isFront ? frontRef : undefined}
                className={`ccd-card${isFront ? ' is-front' : ''}${role}${isFront && tapped ? ' is-tap' : ''}`}
                style={{ '--tone': i % 2 ? 'var(--color-secondary)' : 'var(--color-primary)' } as CSSProperties} data-alt={i % 2 ? '' : undefined}
                role="group" aria-roledescription="card" aria-label={`${coach.name}, coach ${i + 1} of ${n}`}
                aria-hidden={!isFront || undefined} inert={!isFront}
                onAnimationEnd={isFront ? (e) => { if (e.animationName === 'ccd-squish') setTapped(false); } : undefined}
                onPointerDown={isFront ? onDown : undefined} onPointerUp={isFront ? onUp : undefined}
                onPointerCancel={() => { swipe.current = null; }}>
                <CoachFace coach={coach} ordinal={i} count={n} label={label} actionLabel={actionLabel} ratingStatus={ratingStatus} onAction={() => onAction(i)} />
              </div>
            );
          })}
        </div>
      </div>

      {n > 1 && (
        <div className="ccd-dock-row">
          <div className="ccd-dock" role="toolbar" aria-label="Choose a coach">
            <div ref={thumbsRef} className="ccd-thumbs">
              {coaches.map((coach, i) => (
                <button key={coach.trainer.id} type="button" className="ccd-thumb" aria-label={`Show ${coach.name}`} aria-pressed={i === cur}
                  style={{ '--tone': i % 2 ? 'var(--color-secondary)' : 'var(--color-primary)' } as CSSProperties} onClick={() => touch(i)}>
                  <span className="ccd-mini" aria-hidden="true">
                    <span className="ccd-mini-photo">{coach.trainer.photo_url ? <img src={coach.trainer.photo_url} alt="" loading="lazy" /> : initialsOf(coach.name).slice(0, 1)}</span>
                    <i /><i />
                  </span>
                  {i === cur && <span key={`${cur}-${playing}`} className="ccd-progress" data-run={playing || undefined} style={{ animationDuration: `${interval}s` }} aria-hidden="true"><i style={{ animationDuration: `${interval}s` }} /></span>}
                </button>
              ))}
            </div>
            <span className="ccd-dock-line" aria-hidden="true" />
            <button type="button" className="ccd-play" aria-pressed={playing} disabled={reduced}
              aria-label={playing ? 'Stop cycling through the coaches' : 'Cycle through the coaches'}
              onPointerDown={() => { pressedWhilePlaying.current = playing; }}
              onClick={() => { const was = pressedWhilePlaying.current ?? playing; pressedWhilePlaying.current = null; setUserPlay(!was); }}>
              {playing ? <Pause size={15} weight="fill" /> : <Play size={15} weight="fill" />}
            </button>
          </div>
        </div>
      )}
      <p className="sr-only" aria-live="polite">{front.name}, coach {cur + 1} of {n}.</p>
    </div>
  );
}

const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');

/** The same card on its own, with no button: the head of the coach's profile on Coaches. */
export function CoachCardSolo({ coach, ordinal, count, label = 'Personal training' }: {
  coach: DeckCoach; ordinal: number; count: number; label?: string;
}) {
  return (
    <div className="ccd ccd-solo" style={{ '--tone': ordinal % 2 ? 'var(--color-secondary)' : 'var(--color-primary)' } as CSSProperties} data-alt={ordinal % 2 ? '' : undefined}>
      <CoachFace coach={coach} ordinal={ordinal} count={count} label={label} />
    </div>
  );
}

function CoachFace({ coach, ordinal, count, label, actionLabel, ratingStatus, onAction }: {
  coach: DeckCoach; ordinal: number; count: number; label: string; actionLabel?: string; ratingStatus?: string; onAction?: () => void;
}) {
  const { trainer, rating } = coach;
  const years = trainer.years_experience;
  // `!= null`, not truthiness: 0 is a real answer, a coach in their first year.
  const yearsLine = years == null ? null : years === 0 ? 'First year of coaching' : `${years} ${years === 1 ? 'year' : 'years'} coaching`;
  const presence = trainer.presence && trainer.presence !== 'available' ? (trainer.presence === 'on_leave' ? 'On leave' : 'Away') : null;
  // The member-facing average is withheld below three evaluations (0066), and says so.
  const ratingLine = ratingStatus ?? (rating?.average_stars != null
    ? `${rating.average_stars.toFixed(1)} from ${rating.rating_count} ${rating.rating_count === 1 ? 'evaluation' : 'evaluations'}`
    : rating?.rating_count ? `Score shows once 3 members have evaluated · ${rating.rating_count} of 3` : 'No evaluations yet');
  const focus = (trainer.focus_areas ?? []).filter(Boolean).slice(0, 3);
  return (
    <div className="ccd-face">
      <header className="ccd-top">
        <div>
          <p className="ccd-label">{label}</p>
          <p className="ccd-tag">Coach {ordinal + 1} of {count}</p>
        </div>
        {presence ? <span className="ccd-badge" data-tone="away">{presence}</span>
          : coach.yours ? <span className="ccd-badge">Your coach</span>
          : <span className="ccd-number" aria-hidden="true">{String(ordinal + 1).padStart(2, '0')}</span>}
      </header>
      <div className="ccd-photo-zone" aria-hidden="true">
        <div className="ccd-photo-bob">
          <span className="ccd-photo">
            {trainer.photo_url ? <img src={trainer.photo_url} alt="" draggable={false} /> : <b>{initialsOf(coach.name)}</b>}
          </span>
        </div>
      </div>
      <div className="ccd-body">
        <h3 className="ccd-name">{coach.name}</h3>
        <i className="ccd-bar" aria-hidden="true" />
        <p className="ccd-spec">{trainer.specialization ?? 'General training'}{yearsLine && <span> · {yearsLine}</span>}</p>
        <p className="ccd-fact ccd-rating"><Star size={14} weight="fill" aria-hidden="true" />{ratingLine}</p>
        {!!trainer.certifications?.length && <p className="ccd-fact ccd-cert"><Certificate size={14} aria-hidden="true" />{trainer.certifications[0]}</p>}
        {coach.note && <p className="ccd-fact"><CalendarBlank size={14} aria-hidden="true" />{coach.note}</p>}
        {focus.length > 0 && <ul className="ccd-focus" aria-label="Focus areas">{focus.map((f) => <li key={f}>{f}</li>)}</ul>}
        {trainer.bio && <p className="ccd-bio">{trainer.bio}</p>}
        {onAction && actionLabel && (
          <button type="button" className="ccd-cta" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={onAction}>
            {actionLabel}<ArrowRight size={16} weight="bold" aria-hidden="true" />
          </button>
        )}
      </div>
      <span className="ccd-glare" aria-hidden="true" />
    </div>
  );
}
