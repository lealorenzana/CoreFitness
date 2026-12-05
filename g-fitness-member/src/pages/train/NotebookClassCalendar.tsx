import { useEffect, useId, useRef, useState, type ComponentProps } from 'react';
import { CaretLeft, CaretRight, CalendarBlank, Check } from '@phosphor-icons/react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import ArtCalendar from '../../components/ui/ArtCalendar';
import { dateKey } from '../../utils/dates';
import type { BookableClass } from '../../services/bookingService';
import './class-day-strips.css';

type Props = ComponentProps<typeof ArtCalendar> & { sessions?: BookableClass[]; onClassSelect?: (session: BookableClass) => void };

/** A week first, with the existing month picker available in one tap. */
export default function NotebookClassCalendar(props: Props) {
  const [expanded, setExpanded] = useState(false);
  const strips = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chosen = strips.current?.querySelector<HTMLElement>('[data-selected="true"]');
    if (strips.current && chosen) strips.current.scrollTop = chosen.offsetTop;
  }, [props.selected, expanded]);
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
    const d = new Date(anchor); d.setDate(anchor.getDate() + by * 7);
    if (d < today) d.setTime(today.getTime());
    props.onMonthChange(new Date(d.getFullYear(), d.getMonth(), 1));
    props.onSelect(d);
  };
  return <div className="notebook-date-picker">
    <div className="notebook-calendar-heading">
      <div><span className="notebook-eyebrow">Your class diary</span><h2>{expanded ? 'Choose a date' : anchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</h2></div>
      <button type="button" className="notebook-month-toggle" aria-expanded={expanded} aria-controls={monthId} onClick={() => setExpanded(v => !v)}><CalendarBlank size={16} />{expanded ? 'Day strips' : 'Calendar'}</button>
    </div>
    <AnimatePresence initial={false} mode="wait">{expanded ? <motion.div key="month" id={monthId} style={{ overflow: 'hidden' }} initial={{ opacity: 0, height: reduce ? 'auto' : 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: reduce ? 'auto' : 0 }} transition={{ duration: reduce ? 0 : .22 }}><ArtCalendar {...props} appearance="gym" caption="Pick a date to see its classes" /></motion.div> : <motion.div key="week" style={{ overflow: 'hidden' }} initial={{ opacity: 0, height: reduce ? 'auto' : 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: reduce ? 'auto' : 0 }} transition={{ duration: reduce ? 0 : .22 }}>
      <div className="notebook-week-controls"><button type="button" className="class-calendar-today" onClick={()=>{props.onMonthChange(new Date(today.getFullYear(),today.getMonth(),1));props.onSelect(today);}}>Today</button><button type="button" aria-label="Previous week" disabled={!canPrevious} onClick={() => move(-1)}><CaretLeft size={16} /></button><span>{first.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – {days[6].toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span><button type="button" aria-label="Next week" onClick={() => move(1)}><CaretRight size={16} /></button></div>
      <div ref={strips} className="class-day-strips scrollbar-hide" id={monthId} aria-label="Class dates" onPointerDown={e => { touch.current = { x: e.clientX, y: e.clientY }; swiped.current = false; }} onPointerCancel={() => { touch.current = null; }} onPointerUp={e => {
        if (!touch.current) return;
        const dx = e.clientX - touch.current.x, dy = e.clientY - touch.current.y; touch.current = null;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2 && !(e.target as HTMLElement).closest('.class-day-timeline')) { swiped.current = true; move(dx < 0 ? 1 : -1); }
      }} onClickCapture={e => { if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false; } }}>
        {days.map((d,i) => { const key=dateKey(d), state=props.dayState?.(d)??{}; const sessions=(props.sessions??[]).filter(c=>dateKey(new Date(c.scheduledAt))===key);return <div key={key} className="class-day-strip" data-tone={i%4} data-selected={props.selected===key} data-disabled={state.disabled}>
          <button type="button" className="class-day-date" disabled={state.disabled} aria-pressed={props.selected===key} aria-label={d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})+', '+(state.description??'view classes')} onClick={()=>props.onSelect(d)}>
            <small>{d.toLocaleDateString('en-US',{weekday:'long'})}{state.going&&<Check size={12} aria-label="You have a booking"/>}</small><strong>{d.getDate()}<span>{d.toLocaleDateString('en-US',{month:'short'}).toUpperCase()}</span></strong>
          </button>
          <div className="class-day-timeline scrollbar-hide">{sessions.length?sessions.map(c=><button type="button" key={c.id} onClick={()=>{props.onSelect(d);props.onClassSelect?.(c);}} aria-label={c.name+', view class ticket'}><time>{new Date(c.scheduledAt).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}</time><span>{c.name}</span><small>{c.myStatus==='approved'?'Confirmed':c.myStatus?'Pending':c.durationMinutes+' min'}</small></button>):<p>{state.disabled?'Past date':'No classes published'}</p>}</div>
        </div>;})}
      </div>
      <p className="notebook-calendar-key"><span><i /> Classes per day</span><span><i className="cal-going" data-state="yes"><Check size={9} weight="bold" /></i> You're going</span><span>Tap a class to view its ticket</span></p>
    </motion.div>}</AnimatePresence>
  </div>;
}
