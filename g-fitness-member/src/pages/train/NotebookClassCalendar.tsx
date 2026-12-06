import { useId, useRef, useState, type ComponentProps } from 'react';
import { CaretLeft, CaretRight, CalendarBlank, Check } from '@phosphor-icons/react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import ArtCalendar from '../../components/ui/ArtCalendar';
import { dateKey } from '../../utils/dates';

type Props = ComponentProps<typeof ArtCalendar>;

/** A week first, with the existing month picker available in one tap. */
export default function NotebookClassCalendar(props: Props) {
  const [expanded, setExpanded] = useState(false);
  const [direction, setDirection] = useState(1);
  const reduce = useReducedMotion();
  const monthId = useId();
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const anchor = props.selected ? new Date(`${props.selected}T12:00:00`) : new Date();
  const first = new Date(anchor); first.setDate(anchor.getDate() - (anchor.getDay() + 6) % 7);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const previousEnd = new Date(first); previousEnd.setDate(first.getDate() - 1);
  const canPrevious = previousEnd >= today;
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; });
  const move = (by: number) => {
    if (by < 0 && !canPrevious) return;
    setDirection(by);
    const d = new Date(anchor); d.setDate(anchor.getDate() + by * 7);
    if (d < today) d.setTime(today.getTime());
    props.onMonthChange(new Date(d.getFullYear(), d.getMonth(), 1));
    props.onSelect(d);
  };
  return <div className="notebook-date-picker">
    <div className="notebook-calendar-heading">
      <div><span className="notebook-eyebrow sr-only">Your class diary</span><h2>{expanded ? 'Choose a date' : anchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2></div>
      <button type="button" className="notebook-month-toggle" aria-expanded={expanded} aria-controls={monthId} onClick={() => setExpanded(v => !v)}><CalendarBlank size={16} />{expanded ? 'Week view' : 'Full month'}</button>
    </div>
    <AnimatePresence initial={false} mode="wait">{expanded ? <motion.div key="month" id={monthId} style={{ overflow: 'hidden' }} initial={{ opacity: 0, height: reduce ? 'auto' : 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: reduce ? 'auto' : 0 }} transition={{ duration: reduce ? 0 : .22 }}><ArtCalendar {...props} appearance="gym" caption="Pick a date to see its classes" /></motion.div> : <motion.div key="week" style={{ overflow: 'hidden' }} initial={{ opacity: 0, height: reduce ? 'auto' : 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: reduce ? 'auto' : 0 }} transition={{ duration: reduce ? 0 : .22 }}>
      <div className="notebook-week-controls"><span>{first.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} to {days[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span><div className="tl-nav"><button type="button" aria-label="Previous week" disabled={!canPrevious} onClick={() => move(-1)}><CaretLeft size={16} weight="bold" /></button><button type="button" className="is-next" aria-label="Next week" onClick={() => move(1)}><CaretRight size={16} weight="bold" /></button></div></div>
      <AnimatePresence initial={false} mode="wait" custom={direction}><motion.div key={dateKey(first)} id={monthId} className="notebook-week" aria-label="Class dates" custom={direction} variants={{ enter: (d: number) => ({ opacity: 0, x: reduce ? 0 : d * 20 }), center: { opacity: 1, x: 0 }, exit: (d: number) => ({ opacity: 0, x: reduce ? 0 : d * -20 }) }} initial="enter" animate="center" exit="exit" transition={{ duration: reduce ? 0 : .18 }} onPointerDown={e => { touch.current = { x: e.clientX, y: e.clientY }; swiped.current = false; }} onPointerCancel={() => { touch.current = null; }} onPointerUp={e => {
        if (!touch.current) return;
        const dx = e.clientX - touch.current.x; const dy = e.clientY - touch.current.y; touch.current = null;
        if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) { swiped.current = true; move(dx < 0 ? 1 : -1); }
      }} onClickCapture={e => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false; } }}>
        {days.map(d => { const key = dateKey(d); const state = props.dayState?.(d) ?? {}; return <button type="button" key={key} disabled={state.disabled} aria-pressed={props.selected === key} aria-current={dateKey(today) === key ? 'date' : undefined} aria-label={`${d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}, ${state.description ?? 'view classes'}`} onClick={() => props.onSelect(d)}><span>{d.toLocaleDateString('en-US', { weekday: 'short' })}</span><strong>{d.getDate()}</strong><small data-has={state.count ? '' : undefined}>{state.count || 'None'}</small>{state.going && <i className="cal-going" data-state={state.going} aria-hidden="true"><Check size={9} weight="bold" /></i>}</button>; })}
      </motion.div></AnimatePresence>
      <p className="notebook-calendar-key"><span><i /> Classes per day</span><span><i className="cal-going" data-state="yes"><Check size={9} weight="bold" /></i> You're going</span><span>Swipe for another week</span></p>
    </motion.div>}</AnimatePresence>
  </div>;
}
