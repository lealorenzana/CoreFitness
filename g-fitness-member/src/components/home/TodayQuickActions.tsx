import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CalendarBlank, Camera, ClockCounterClockwise, Scales } from '@phosphor-icons/react';
import { useT } from '../../lib/i18n';
import { moduleOn, type GymApp } from '../../lib/gymApp';
import { moduleForPath } from '../../lib/moduleRoutes';
import './today-quick-actions.css';

const actions = [
  { title: 'Set a reminder', detail: 'Your training days', icon: Bell, path: '/member/gym-plan', suffix: '#reminder' },
  { title: 'Log a reading', detail: 'Weight and measurements', icon: Scales, path: '/member/body', suffix: '?log=1' },
  { title: 'Add a progress photo', detail: 'Keep your own record', icon: Camera, path: '/member/progress-photos' },
  { title: 'Plan your week', detail: 'Days and routines', icon: CalendarBlank, path: '/member/gym-plan' },
  { title: 'Workout history', detail: 'Look back at your sessions', icon: ClockCounterClockwise, path: '/member/workout-history' },
];

const reducedMotion = '(prefers-reduced-motion: reduce)';

export default function TodayQuickActions({ gymApp }: { gymApp: GymApp | null }) {
  const t = useT();
  const rail = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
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

  useEffect(() => {
    const row = rail.current;
    if (!row || paused || reduce || available.length < 2) return;
    let visible = false;
    let previous: number | undefined;
    let distance = 0;
    let frame = 0;
    const advance = (now: number) => {
      if (previous !== undefined && visible && !document.hidden && !row.matches(':hover, :focus-within')) {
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
        onPointerDown={() => setPaused(true)} onWheel={() => setPaused(true)} onFocus={() => setPaused(true)}>
        {available.map(({ title, detail, icon: Icon, path, suffix }) => (
          <Link className="today-quick-action" key={title} to={path + (suffix ?? '')}>
            <Icon size={26} weight="duotone" aria-hidden />
            <strong>{t(title)}</strong>
            <span>{t(detail)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
