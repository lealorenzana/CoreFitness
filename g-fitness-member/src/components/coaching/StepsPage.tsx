import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CaretLeft, CaretRight, Check, type Icon } from '@phosphor-icons/react';
import { addDays } from '../../utils/dates';
import './steps-page.css';

export type StepState = 'done' | 'todo' | 'later';
export interface Step { key: string; day: string | null; time?: string; title: string; meta: string; state: StepState; icon: Icon; action?: string; onClick?: () => void }

const at = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (ymd: string, o: Intl.DateTimeFormatOptions) => at(ymd).toLocaleDateString('en-US', o);

/**
 * Your steps as its own page (owner, 2026-12-06, from a calendar reference): a strip of days, then the
 * chosen day's steps on a timeline. Opened by swiping left on Train → Coach; Back, Escape or a swipe
 * right closes it. The done count and the package's end stay pinned whichever day is chosen.
 */
export default function StepsPage({ open, pull = null, onClose, steps, today, coachFirst, seeAll }: {
  open: boolean; /** How far a finger has pulled the page in from the right edge, in px, while it is still being dragged. */ pull?: number | null; onClose: () => void; steps: Step[]; today: string; coachFirst: string; seeAll?: () => void;
}) {
  const [chosen, setChosen] = useState(today);
  const strip = useRef<HTMLDivElement>(null);

  // A step still open from an earlier day is today's to do, not a past one.
  const placed = useMemo(() => steps.filter((s) => s.key !== 'end').map((s) => ({
    ...s, on: s.state !== 'done' && (s.day ?? today) < today ? today : (s.day ?? today),
  })), [steps, today]);
  const done = steps.filter((s) => s.state === 'done');
  const end = steps.find((s) => s.key === 'end');
  const startDay = steps.find((s) => s.key === 'start')?.day;
  const through = startDay && end?.day && end.day > startDay
    ? Math.min(1, Math.max(0, (at(today).getTime() - at(startDay).getTime()) / (at(end.day).getTime() - at(startDay).getTime()))) : null;
  const busy = new Set(placed.map((s) => s.on));

  // The strip: three days back, then on to the last open step (at least two weeks, at most ten).
  const lastOpen = placed.filter((s) => s.state !== 'done').map((s) => s.on).sort().pop() ?? today;
  const span = Math.min(70, Math.max(14, Math.round((at(lastOpen).getTime() - at(today).getTime()) / 86400000) + 4));
  const days = Array.from({ length: span + 3 }, (_, i) => addDays(today, i - 3));

  const dayRows = placed.filter((s) => s.on === chosen);
  const firstOpen = dayRows.find((s) => s.state !== 'done');
  const nextBusy = days.find((d) => d > chosen && busy.has(d));
  // What follows the chosen day, so a quiet day still shows what is next.
  const ahead = placed.filter((s) => s.state !== 'done' && s.on > chosen).sort((a, b) => a.on.localeCompare(b.on)).slice(0, 3);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    // Scroll only the date strip. Safari's scrollIntoView can also scroll the
    // viewport toward this panel while it is still translated offscreen.
    const days = strip.current;
    const selected = days?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (days && selected) {
      const left = selected.getBoundingClientRect().left - days.getBoundingClientRect().left
        + days.scrollLeft - (days.clientWidth - selected.offsetWidth) / 2;
      days.scrollTo({ left: Math.max(0, left), behavior: 'instant' });
    }
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, chosen]);

  // The page follows the finger both ways, like the Classes drawer (owner, 2026-12-06): pulled in from Coach
  // (`pull`), pushed back out by a drag right here (`drag`), then it glides the rest of the way on release.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ x: number; y: number; t: number; locked: boolean } | null>(null);
  if ((open || pull !== null) && !mounted) setMounted(true);
  useEffect(() => {
    const f = requestAnimationFrame(() => setShown(open)); // one frame at the edge first, so a tap still slides in
    return () => cancelAnimationFrame(f);
  }, [open]);
  const root = document.getElementById('phone-overlay-root');
  if (!mounted) return null;

  const transform = drag !== null ? `translateX(${drag}px)`
    : pull !== null ? `translateX(calc(100% - ${pull}px))`
    : open && shown ? 'translateX(0)' : 'translateX(100%)';
  const moving = drag !== null || pull !== null;

  const gutter = (s: Step, live: boolean) => s.time ?? (s.state === 'done' ? 'Done' : live && chosen === today ? 'Now' : 'Due');

  return createPortal(
    <div className={`sp-viewport ${root ? 'absolute' : 'fixed'} inset-0`}>
    <div className="sp-slide absolute inset-0" data-moving={moving || undefined} style={{ transform }}
      onTransitionEnd={(e) => { if (e.target === e.currentTarget && !open && pull === null) setMounted(false); }}>
    {/* The edge tab rides on the page's left edge while it slides (owner, 2026-12-06), so the finger keeps hold of it. */}
    <span className="sp-handle" aria-hidden><CaretLeft size={14} weight="bold" /></span>
    <div className="steps-page pj absolute inset-0 pointer-events-auto" role="dialog" aria-modal="true" aria-label="Your steps" data-steps-page
      onTouchStart={(e) => { const t = e.touches[0]; start.current = (e.target as HTMLElement).closest('.sp-strip') ? null : { x: t.clientX, y: t.clientY, t: Date.now(), locked: false }; }}
      onTouchMove={(e) => { const s = start.current; if (!s) return; const t = e.touches[0]; const dx = t.clientX - s.x, dy = t.clientY - s.y;
        if (!s.locked) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start.current = null; return; } if (dx < 8) return; s.locked = true; }
        setDrag(Math.max(0, dx)); }}
      onTouchEnd={(e) => { const s = start.current; start.current = null; if (!s?.locked) return;
        const dx = e.changedTouches[0].clientX - s.x; const fast = dx / Math.max(1, Date.now() - s.t) > 0.5;
        setDrag(null); if (dx > e.currentTarget.offsetWidth * 0.33 || (fast && dx > 30)) onClose(); }}
      onTouchCancel={() => { start.current = null; setDrag(null); }}>
      <header className="sp-head">
        <button type="button" className="sp-back" onClick={onClose} aria-label="Back to Coach"><CaretLeft size={20} weight="bold" /></button>
        <h2>Your steps</h2>
        <span className="sp-with">With {coachFirst}</span>
      </header>

      <div className="sp-month">
        <strong>{fmt(chosen, { month: 'long' })}</strong>
        <span>{fmt(chosen, { year: 'numeric' })}</span>
      </div>
      <div className="sp-strip" ref={strip} role="group" aria-label="Pick a day">
        {days.map((d) => (
          <button key={d} type="button" aria-pressed={d === chosen} data-today={d === today || undefined} data-busy={busy.has(d) || undefined}
            onClick={() => setChosen(d)} aria-label={`${fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}${busy.has(d) ? ', has steps' : ''}`}>
            <b>{fmt(d, { day: 'numeric' })}</b>
            <small>{fmt(d, { weekday: 'short' })}</small>
          </button>
        ))}
      </div>

      <div className="sp-body">
        {done.length > 0 && (
          <p className="sp-done"><span aria-hidden><Check size={11} weight="bold" /></span><strong>{done.length} done</strong>{done.map((s) => s.title).join(' · ')}</p>
        )}

        <h3 className="sp-day"><i aria-hidden />{chosen === today ? 'Today' : fmt(chosen, { weekday: 'long' })} <span>{fmt(chosen, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          <em>{dayRows.length ? `${dayRows.length} step${dayRows.length === 1 ? '' : 's'}` : ''}</em></h3>

        {dayRows.length ? (
          <div className="pj-line" data-step-timeline>
            <ol>
              {dayRows.map((s) => {
                const live = s === firstOpen;
                const I = s.icon;
                return (
                  <li key={s.key} className="pj-line-row" data-step={s.state === 'done' ? 'done' : s.key} data-state={s.state} data-live={live || undefined}>
                    <span className="pj-line-dot" aria-hidden>{s.state === 'done' && <Check size={9} weight="bold" />}</span>
                    <div className="pj-line-body">
                      <button type="button" className="pj-line-main" onClick={s.onClick} disabled={!s.onClick}>
                        <strong>{s.title}</strong>
                        {s.meta && <span>{s.meta}</span>}
                      </button>
                      <span className="pj-line-gutter">{gutter(s, live)}</span>
                      {live && s.onClick && (
                        <button type="button" className="pj-line-go" onClick={s.onClick}><I size={16} weight="bold" aria-hidden /> {s.action ?? 'Open'}</button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          <div className="sp-empty">
            <p>Nothing on this day.</p>
            {nextBusy && !ahead.length && <button type="button" onClick={() => setChosen(nextBusy)}>Next: {fmt(nextBusy, { weekday: 'short', month: 'short', day: 'numeric' })} <CaretRight size={13} aria-hidden /></button>}
          </div>
        )}

        {ahead.length > 0 && (
          <section className="sp-ahead" aria-label="Coming up">
            <h4>Coming up</h4>
            {ahead.map((s) => (
              <button key={s.key} type="button" onClick={() => setChosen(s.on)}>
                <span className="sp-ahead-date"><b>{fmt(s.on, { day: 'numeric' })}</b><small>{fmt(s.on, { month: 'short' })}</small></span>
                <span className="sp-ahead-text"><strong>{s.title}</strong><small>{s.meta}</small></span>
                <CaretRight size={14} aria-hidden />
              </button>
            ))}
          </section>
        )}

        {end && (
          <button type="button" className="sp-end" onClick={end.onClick} disabled={!end.onClick}>
            <span><strong>{end.title}</strong><small>{end.meta}</small></span>
            <em>{end.day ? fmt(end.day, { month: 'short', day: 'numeric' }) : ''}</em>
            {through !== null && <i className="sp-end-bar" aria-hidden style={{ ['--fill' as string]: `${Math.max(2, Math.round(through * 100))}%` }} />}
          </button>
        )}
        {seeAll && <button type="button" className="pj-line-more" onClick={seeAll}>See every step in your package <CaretRight size={13} aria-hidden /></button>}
      </div>
    </div>
    </div>
    </div>,
    root ?? document.body,
  );
}
