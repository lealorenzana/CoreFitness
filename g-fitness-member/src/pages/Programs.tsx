import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Barbell, CalendarBlank, CaretLeft, CaretRight, Check, Lock, Sparkle } from '@phosphor-icons/react';
import { Page } from '../components/ui/page';
import { ProgressBar } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { useFeatures } from '../hooks/useFeatures';
import { isEnabled } from '../lib/api/planFeatures';
import { listGymPrograms, programProgress, programSourceLabel, type ProgramSummary, type ProgressDay } from '../lib/api/programs';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import { getCurrentMemberId } from '../services/bookingService';

import './programs.css';

const LEVEL: Record<string, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', all_levels: 'All levels' };

/**
 * Train > Programs: the gym's multi-week plans, in a swipeable deck.
 * Only published programs reach members; a Premium one their plan does not
 * include shows with a lock and says why (0049), never hidden. The one they
 * follow comes first, with how far through they are.
 */
export default function Programs() {
  const coachWord = word(useGymApp(), 'trainer', true);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { features } = useFeatures();
  const [programs, setPrograms] = useState<ProgramSummary[] | null>(null);
  const [progress, setProgress] = useState<ProgressDay[]>([]);
  const [active, setActive] = useState(0);
  const [drag, setDrag] = useState(0);
  const [lift, setLift] = useState(0);
  const [collection, setCollection] = useState<'gym' | 'assistant'>(() => searchParams.get('source') === 'assistant' ? 'assistant' : 'gym');
  const [error, setError] = useState(false);
  const gesture = useRef<{ id: number; x: number; y: number; at: number; axis: 'x' | 'y' | null } | null>(null);
  const suppressClick = useRef(false);
  const deck = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const me = await getCurrentMemberId();
        const [p, g] = await Promise.all([listGymPrograms(), me ? programProgress(me) : Promise.resolve([] as ProgressDay[])]);
        if (alive) { setPrograms(p ?? []); setProgress(g); }
      } catch { if (alive) { setError(true); setPrograms([]); } }
    })();
    return () => { alive = false; };
  }, []);

  const following = progress[0]?.programId ?? null;
  const unlocked = isEnabled(features, 'premium_programs');
  const gymPrograms = (programs ?? []).filter(program => program.source !== 'ai');
  const assistantPrograms = (programs ?? []).filter(program => program.source === 'ai');
  const ordered = [...(collection === 'assistant' ? assistantPrograms : gymPrograms)].sort((a, b) => Number(b.id === following) - Number(a.id === following));
  const count = ordered.length;
  const current = count ? active % count : 0;
  const switchCollection = (value: 'gym' | 'assistant') => {
    setCollection(value); setActive(0); setDrag(0); setLift(0);
    setSearchParams(previous => { const params = new URLSearchParams(previous); if (value === 'assistant') params.set('source', 'assistant'); else params.delete('source'); return params; }, { replace: true });
  };
  const move = (direction: number, focus = false) => {
    if (count < 2) return;
    setDrag(0); setActive((current + direction + count) % count);
    if (focus) requestAnimationFrame(() => deck.current?.querySelector<HTMLButtonElement>('[data-position="front"]')?.focus());
  };
  const pointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, axis: null };
  };
  const pointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current; if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x; const dy = event.clientY - g.y;
    if (!g.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      g.axis = Math.abs(dy) > Math.abs(dx) * 1.15 ? 'y' : 'x';
      suppressClick.current = true; event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (g.axis === 'y') setLift(Math.max(-80, Math.min(80, dy * .55)));
    else if (count > 1) setDrag(Math.max(-180, Math.min(180, dx)));
  };
  const release = (event: PointerEvent<HTMLButtonElement>, cancelled = false) => {
    const g = gesture.current; if (!g || g.id !== event.pointerId) return;
    gesture.current = null; setDrag(0); setLift(0);
    if (!g.axis || cancelled) return;
    if (g.axis === 'y') { const dy = event.clientY - g.y; if (Math.abs(dy) > 48) switchCollection(dy > 0 ? 'assistant' : 'gym'); return; }
    const dx = event.clientX - g.x; const speed = Math.abs(dx) / Math.max(1, event.timeStamp - g.at);
    if (Math.abs(dx) > 48 || Math.abs(dx) > 16 && speed > .45) move(dx < 0 ? 1 : -1);
  };

  return <Page className={`member-programs programs-collection-${collection}`}>
    <header className="programs-header">
      <div className="programs-topbar"><button type="button" aria-label="Back to Workout" onClick={() => navigate('/member/book-class?tab=workout')}><ArrowLeft size={19} /></button><span>Training library</span><Barbell size={22} weight="duotone" aria-hidden="true" /></div>
      <div className="programs-title"><h1>Programs<span>.</span></h1>{programs !== null && <span className="programs-count"><strong>{String(count).padStart(2, '0')}</strong> available</span>}</div>
      <p>{collection === 'assistant' ? 'Personal plans made by your AI coach.' : 'Training plans from your gym and coaches.'}</p>
      <div className="program-collection-picker" role="group" aria-label="Program collection"><button type="button" aria-pressed={collection === 'gym'} onClick={() => switchCollection('gym')}><Barbell size={16} />Gym<span>{gymPrograms.length}</span></button><button type="button" aria-pressed={collection === 'assistant'} onClick={() => switchCollection('assistant')}><Sparkle size={16} />Assistant<span>{assistantPrograms.length}</span></button></div>
    </header>
    {error ? <p role="alert" className="programs-empty">Could not load programs. Please try again.</p> : programs === null ? <SkeletonList count={2} /> : count === 0 ? <section className="programs-empty"><CalendarBlank size={32} /><h2>{collection === 'assistant' ? 'No Assistant programs yet' : 'No gym programs yet'}</h2><p>{collection === 'assistant' ? 'Plans created by your AI coach will appear here.' : 'When your gym publishes a plan, it will appear here. You can explore the Exercise library in the meantime.'}</p></section> : <>
      <section className="programs-carousel" aria-label="Training programs" aria-roledescription="carousel" onKeyDown={event => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1, true); }
      }}>
        <div key={collection} ref={deck} data-collection={collection} className={`programs-deck${drag || lift ? ' is-dragging' : ''}`}>
          {ordered.map((p, index) => {
            const front = index === current;
            const next = count > 1 && index === (current + 1) % count;
            const previous = count > 2 && index === (current - 1 + count) % count;
            const position = front ? 'front' : next ? 'next' : previous ? 'previous' : 'hidden';
            const locked = p.premium && !unlocked; const mine = p.id === following;
            const days = progress.filter(day => day.programId === p.id); const done = days.filter(day => day.done).length;
            return <button key={p.id} type="button" data-position={position} data-following={mine} className="program-stack-card" aria-label={`View program: ${p.name}${locked ? ', Premium' : ''}`} aria-hidden={!front} inert={!front}
              style={{ '--program-drag': `${front ? drag : 0}px`, '--program-lift': `${front ? lift : 0}px`, '--program-tilt': `${front ? drag / 28 : 0}deg` } as CSSProperties}
              onPointerDown={front ? pointerDown : undefined} onPointerMove={front ? pointerMove : undefined} onPointerUp={front ? release : undefined} onPointerCancel={event => release(event, true)}
              onClick={event => { if (suppressClick.current && event.detail > 0) { suppressClick.current = false; return; } if (front) navigate(`/member/program/${p.id}`); }}>
              <span className="program-card-top"><span>{programSourceLabel(p, coachWord)}</span>{locked ? <span className="program-card-status"><Lock size={12} />Premium</span> : mine ? <span className="program-card-status"><Check size={12} />Following</span> : <span className="program-card-index">{String(index + 1).padStart(2, '0')}</span>}</span>
              <span className={`program-card-visual${p.coverUrl ? ' has-cover' : ''}`} aria-hidden="true">
                {p.coverUrl && <img src={p.coverUrl} alt="" draggable="false" />}
                <span className="program-week-orbit" /><span className="program-week-stat"><strong>{p.weeks}</strong><span>{p.weeks === 1 ? 'week' : 'weeks'}<small>training plan</small></span></span>
                <span className="program-week-ticks">{Array.from({length: Math.min(12, p.weeks)}, (_, i) => <i key={i} />)}</span>
              </span>
              <span className="program-card-level">{LEVEL[p.level] ?? p.level}</span>
              <strong className="program-card-name">{p.name}</strong>
              <span className="program-card-description">{p.description || 'Open the plan to explore its workouts and weekly schedule.'}</span>
              <span className="program-card-footer">{mine && days.length > 0 ? <span className="program-card-progress"><span><strong>{done} / {days.length}</strong> days done</span><ProgressBar fraction={done / days.length} /></span> : <span className="program-card-note">{locked ? 'Included with Premium' : 'A week-by-week training plan'}</span>}<span className="program-card-open">View program<ArrowUpRight size={18} /></span></span>
            </button>;
          })}
        </div>
        <div className="programs-controls"><button type="button" aria-label="Previous program" disabled={count < 2} onClick={() => move(-1)}><CaretLeft size={19} /></button><div><span aria-live="polite" aria-atomic="true">{current + 1} <span>/ {count}</span></span><small>{count > 1 ? 'Swipe to explore' : 'Your training plan'}</small></div><button type="button" aria-label="Next program" disabled={count < 2} onClick={() => move(1)}><CaretRight size={19} /></button></div>
        <p className="program-collection-hint">{collection === 'assistant' ? '↑ Swipe up for Gym programs' : '↓ Swipe down for Assistant programs'}</p>
      </section>
    </>}
  </Page>;
}
