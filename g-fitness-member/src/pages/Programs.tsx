import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Barbell, CalendarBlank, Check, Lock, Sparkle } from '@phosphor-icons/react';
import { Page } from '../components/ui/page';
import { ProgressBar } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { useFeatures } from '../hooks/useFeatures';
import { isEnabled } from '../lib/api/planFeatures';
import { listGymPrograms, programProgress, programSourceLabel, type ProgramSummary, type ProgressDay } from '../lib/api/programs';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import { getCurrentMemberId } from '../services/bookingService';

import '../components/booking/coach-card-deck.css';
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
  const [transition, setTransition] = useState<{from:number; to:number; direction:'fwd'|'back'} | null>(null);
  const [collection, setCollection] = useState<'gym' | 'assistant'>(() => searchParams.get('source') === 'assistant' ? 'assistant' : 'gym');
  const [error, setError] = useState(false);
  const gesture = useRef<{ id: number; x: number; y: number; at: number; axis: 'x' | 'y' | null } | null>(null);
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
    setCollection(value); setActive(0); setDrag(0); setLift(0); setTransition(null);
    setSearchParams(previous => { const params = new URLSearchParams(previous); if (value === 'assistant') params.set('source', 'assistant'); else params.delete('source'); return params; }, { replace: true });
  };
  const move = (direction: number, focus = false) => {
    if (count < 2) return;
    const next = (current + direction + count) % count;
    setDrag(0); setActive(next);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setTransition({from:current,to:next,direction:direction>0?'fwd':'back'});
    if (focus) requestAnimationFrame(() => deck.current?.querySelector<HTMLButtonElement>('[data-position="front"] button')?.focus());
  };
  useEffect(() => {
    if (!transition) return;
    const timer = window.setTimeout(() => setTransition(null), 1000);
    return () => window.clearTimeout(timer);
  }, [transition]);
  useEffect(() => {
    const strip = deck.current?.closest('.ccd')?.querySelector<HTMLElement>('.ccd-thumbs');
    const thumb = strip?.children[current] as HTMLElement | undefined;
    if (strip && thumb) strip.scrollTo({left:thumb.offsetLeft-strip.clientWidth/2+thumb.offsetWidth/2,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }, [current]);
  const choose = (index: number) => {
    if (index !== current) move(index-current);
  };
  const pointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || event.button !== 0) return;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, axis: null };
  };
  const pointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const bounds=event.currentTarget.getBoundingClientRect();
      const root=deck.current?.closest<HTMLElement>('.ccd');
      root?.style.setProperty('--px',String(Math.max(-1,Math.min(1,((event.clientX-bounds.left)/bounds.width)*2-1))));
      root?.style.setProperty('--py',String(Math.max(-1,Math.min(1,((event.clientY-bounds.top)/bounds.height)*2-1))));
    }
    const g = gesture.current; if (!g || g.id !== event.pointerId) return;
    const dx = event.clientX - g.x; const dy = event.clientY - g.y;
    if (!g.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return;
      g.axis = Math.abs(dy) > Math.abs(dx) * 1.15 ? 'y' : 'x';
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (g.axis === 'y') setLift(Math.max(-80, Math.min(80, dy * .55)));
    else if (count > 1) setDrag(Math.max(-180, Math.min(180, dx)));
  };
  const release = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const g = gesture.current; if (!g || g.id !== event.pointerId) return;
    gesture.current = null; setDrag(0); setLift(0);
    if (!g.axis || cancelled) return;
    if (g.axis === 'y') { const dy = event.clientY - g.y; if (Math.abs(dy) > 40) move(dy < 0 ? 1 : -1); return; }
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
        if (['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(event.key)) { event.preventDefault(); move(event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1, true); }
      }}>
        <div key={collection} className="ccd programs-coach-deck" onPointerLeave={event => {event.currentTarget.style.setProperty('--px','0');event.currentTarget.style.setProperty('--py','0');}}>
          <div className="ccd-stage"><div ref={deck} data-collection={collection} className={`ccd-cards programs-deck${drag || lift ? ' is-dragging' : ''}`}>
          {ordered.map((p, index) => {
            const front = index === current;
            const leaving = transition?.to === current && transition.from === index && !front;
            if (!front && !leaving) return null;
            const animation = transition?.to === current ? ` is-${front?'in':'out'}-${transition.direction}` : '';
            const locked = p.premium && !unlocked; const mine = p.id === following;
            const days = progress.filter(day => day.programId === p.id); const done = days.filter(day => day.done).length;
            return <div key={p.id} data-position={front?'front':'leaving'} data-following={mine} data-alt={index%2?'':undefined}
              className={`ccd-card program-stack-card${front?' is-front':''}${animation}`} role="group" aria-label={`${p.name}, program ${index+1} of ${count}`} aria-hidden={!front} inert={!front}
              style={{ '--tone': index%2?'var(--color-secondary)':'var(--color-primary)', '--program-drag':`${front?drag:0}px`, '--program-lift':`${front?lift:0}px` } as CSSProperties}
              onPointerDown={front ? pointerDown : undefined} onPointerMove={front ? pointerMove : undefined} onPointerUp={front ? release : undefined} onPointerCancel={event => release(event, true)}>
              <div className="ccd-face">
                <header className="ccd-top"><div><p className="ccd-label">Training program</p><p className="ccd-tag">Program {index+1} of {count}</p></div>{locked ? <span className="ccd-badge"><Lock size={12} aria-hidden />Premium</span> : mine ? <span className="ccd-badge"><Check size={12} aria-hidden />Following</span> : <span className="ccd-number">{String(index+1).padStart(2,'0')}</span>}</header>
                <div className="ccd-photo-zone" aria-hidden="true"><div className="ccd-photo-bob"><span className="ccd-photo">{p.coverUrl ? <img src={p.coverUrl} alt="" draggable={false} /> : <b>{p.weeks}<small>{p.weeks===1?'week':'weeks'}</small></b>}</span></div></div>
                <div className="ccd-body">
                  <h2 className="ccd-name program-card-name">{p.name}</h2><i className="ccd-bar" aria-hidden="true" />
                  <p className="ccd-spec">{LEVEL[p.level] ?? p.level}</p>
                  <p className="ccd-fact"><CalendarBlank size={14} aria-hidden />{p.weeks} {p.weeks===1?'week':'weeks'}<span>&middot; {programSourceLabel(p,coachWord)}</span></p>
                  <p className="ccd-bio program-card-description">{p.description || 'Open the plan to explore its workouts and weekly schedule.'}</p>
                  {mine && days.length>0 && <div className="program-card-progress"><span><strong>{done} / {days.length}</strong> days done</span><ProgressBar fraction={done/days.length} /></div>}
                  {locked && <p className="ccd-fact">Included with Premium</p>}
                  <button type="button" className="ccd-cta" aria-label={`View program: ${p.name}${locked?', Premium':''}`} onPointerDown={event=>event.stopPropagation()} onPointerUp={event=>event.stopPropagation()} onClick={()=>navigate(`/member/program/${p.id}`)}>View program<ArrowUpRight size={18} aria-hidden /></button>
                </div><span className="ccd-glare" aria-hidden="true" />
              </div>
            </div>;
          })}
          </div></div>
          {count>1 && <div className="ccd-dock-row"><div className="ccd-dock" role="toolbar" aria-label="Choose a program"><div className="ccd-thumbs">{ordered.map((p,index)=><button key={p.id} type="button" className="ccd-thumb" aria-label={`Show ${p.name}`} aria-pressed={index===current} onClick={()=>choose(index)} style={{'--tone':index%2?'var(--color-secondary)':'var(--color-primary)'} as CSSProperties}><span className="ccd-mini" aria-hidden="true"><span className="ccd-mini-photo">{p.coverUrl?<img src={p.coverUrl} alt=""/>:p.weeks}</span><i/><i/></span></button>)}</div></div></div>}
        </div>
        <p className="sr-only" aria-live="polite">Program {current+1} of {count}: {ordered[current].name}</p>
      </section>
    </>}
  </Page>;
}
