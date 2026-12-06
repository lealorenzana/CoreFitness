import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Bell, Ruler, Camera, CalendarDots, ClockCounterClockwise } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import { useT } from '../../lib/i18n';
import { moduleOn, type GymApp } from '../../lib/gymApp';
import { moduleForPath } from '../../lib/moduleRoutes';
import './today-quick-actions.css';

const actions = [
  { title: 'Set a reminder', detail: 'Your training days', art: 'reminder', path: '/member/gym-plan', suffix: '#reminder' },
  { title: 'Log a reading', detail: 'Weight and measurements', art: 'reading', path: '/member/body', suffix: '?log=1' },
  { title: 'Add a progress photo', detail: 'Keep your own record', art: 'photo', path: '/member/progress-photos' },
  { title: 'Plan your week', detail: 'Days and routines', art: 'plan', path: '/member/gym-plan' },
  { title: 'Workout history', detail: 'Look back at your sessions', art: 'history', path: '/member/workout-history' },
];

const reducedMotion = '(prefers-reduced-motion: reduce)';
const resumeDelay = 750;

export default function TodayQuickActions({ gymApp }: { gymApp: GymApp | null }) {
  const t = useT();
  const rail = useRef<HTMLDivElement>(null);
  const activePointer = useRef<number | null>(null);
  const resumeTimer = useRef<number | undefined>(undefined);
  const [paused, setPaused] = useState(false);
  const [failedArt, setFailedArt] = useState<Set<string>>(() => new Set());
  const [pressedCard, setPressedCard] = useState<string>();
  const [reduce, setReduce] = useState(() => window.matchMedia(reducedMotion).matches);
  const available = actions.filter(({ path }) => {
    const module = moduleForPath(path);
    return !module || moduleOn(gymApp, module);
  });

  useEffect(() => {
    const preference = window.matchMedia(reducedMotion);
    const update = () => setReduce(preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => () => window.clearTimeout(resumeTimer.current), []);

  function scheduleResume() {
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => {
      setPressedCard(undefined);
      setPaused(false);
    }, resumeDelay);
  }

  function release(pointerId: number) {
    if (activePointer.current !== pointerId) return;
    activePointer.current = null;
    scheduleResume();
  }

  useEffect(() => {
    const row = rail.current;
    if (!row || paused || reduce || available.length < 2) return;
    let visible = false;
    let previous: number | undefined;
    let distance = 0;
    let frame = 0;
    const canHover = window.matchMedia('(hover: hover)');
    const advance = (now: number) => {
      const inspecting = (canHover.matches && row.matches(':hover')) || row.querySelector(':focus-visible');
      if (previous !== undefined && visible && !document.hidden && !inspecting) {
        distance += Math.min(now - previous, 50) * 0.024;
        const pixels = Math.floor(distance);
        const end = row.scrollWidth - row.clientWidth;
        if (pixels > 0 && end > 0) {
          row.scrollLeft = row.scrollLeft >= end - 1 ? 0 : row.scrollLeft + pixels;
          distance -= pixels;
        }
      }
      previous = now;
      frame = requestAnimationFrame(advance);
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) frame = requestAnimationFrame(advance);
      else {
        cancelAnimationFrame(frame);
        previous = undefined;
      }
    });
    observer.observe(row);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [available.length, paused, reduce]);

  return (
    <section className="today-quick-actions" aria-labelledby="today-quick-actions-title">
      <h2 id="today-quick-actions-title">{t('Little things you can do now')}</h2>
      <div className="today-quick-actions-rail" ref={rail}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          window.clearTimeout(resumeTimer.current);
          activePointer.current = event.pointerId;
          setPressedCard((event.target as Element).closest<HTMLElement>('[data-shortcut]')?.dataset.shortcut);
          setPaused(true);
        }}
        onPointerUp={event => release(event.pointerId)}
        onPointerCancel={event => release(event.pointerId)}
        onPointerLeave={event => { if (event.pointerType === 'mouse') release(event.pointerId); }}
        onWheel={() => {
          setPaused(true);
          if (activePointer.current === null) scheduleResume();
        }}
        onScroll={() => {
          if (paused && activePointer.current === null) scheduleResume();
        }}>
        {available.map(({ title, detail, art, path, suffix }) => {
          const image = `/images/quick-actions/${art}.png`;
          const FallbackIcon = ({ reminder: Bell, reading: Ruler, photo: Camera, plan: CalendarDots, history: ClockCounterClockwise } as Record<string, typeof Bell>)[art] ?? CalendarDots;
          return (
            <Link className="today-quick-action" key={title} to={path + (suffix ?? '')}
              data-shortcut={art} data-pressed={pressedCard === art || undefined}>
              <span className="today-quick-action-art" aria-hidden="true">
                {failedArt.has(art) ? <FallbackIcon className="today-quick-action-fallback" size={48} weight="duotone" /> : <>
                  <img src={image} alt="" draggable={false} width={370} height={360}
                    onError={() => setFailedArt(previous => new Set(previous).add(art))} />
                  <span className="today-quick-action-tint" style={{ '--quick-art': `url(${image})` } as CSSProperties} />
                </>}
              </span>
              <strong>{t(title)}</strong>
              <span className="today-quick-action-detail">{t(detail)}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
