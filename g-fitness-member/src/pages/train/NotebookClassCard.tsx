import { ArrowRight, Clock } from '@phosphor-icons/react';
import type { BookableClass } from '../../services/bookingService';
import './class-ticket-detail.css';

/** The timetable is a ticket index. Opening a ticket never books a place. */
export default function NotebookClassCard({session:c,action,level,onOpen,order=0}: {
  session:BookableClass;action:string;level:string;onOpen:()=>void;order?:number;
}) {
  const start=new Date(c.scheduledAt);
  return <button type="button" className="class-ticket-summary" onClick={onOpen} aria-label={c.name+', view class ticket'} style={{['--order' as string]:Math.min(order,4)}}>
    <span className="class-ticket-date"><small>{start.toLocaleDateString('en-PH',{month:'short'})}</small><strong>{start.getDate()}</strong><small>{start.toLocaleDateString('en-PH',{weekday:'short'})}</small></span>
    <span className="class-ticket-summary-copy"><small>{c.classType?.replaceAll('_',' ')||'Group class'} · {level}</small><strong>{c.name}</strong><span><Clock size={12} aria-hidden />{start.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})} · {c.durationMinutes} min</span><span>{c.trainerName||'Coach TBA'}</span></span>
    <span className="class-ticket-summary-end"><ArrowRight size={18} aria-hidden /><small>{c.dropIn&&!c.myStatus?'Drop in':c.myStatus?action:c.spotsLeft===0?'Full':c.spotsLeft+' left'}</small></span>
  </button>;
}
