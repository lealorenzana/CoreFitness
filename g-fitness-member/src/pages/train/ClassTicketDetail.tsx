import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Barbell } from '@phosphor-icons/react';
import type { BookableClass } from '../../services/bookingService';
import './class-ticket-detail.css';
import '../../components/ui/widget-gradients.css';

export default function ClassTicketDetail({session:c,level,action,note,onClose,onAction}: {
  session:BookableClass;level:string;action:string;note?:string|null;onClose:()=>void;onAction?:()=>void;
}) {
  const panel=useRef<HTMLDivElement>(null),close=useRef(onClose);
  useEffect(()=>{close.current=onClose;},[onClose]);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null;
    panel.current?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
    const key=(e:KeyboardEvent)=>{
      if(document.querySelector('#modal-root h2'))return;
      if(e.key==='Escape'){e.preventDefault();close.current();}
      if(e.key!=='Tab')return;
      const controls=Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')??[]),first=controls[0],last=controls[controls.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    };window.addEventListener('keydown',key);return()=>{window.removeEventListener('keydown',key);if(previous?.isConnected)previous.focus();};
  },[]);
  const start=new Date(c.scheduledAt),end=new Date(start.getTime()+c.durationMinutes*60000);
  const clock=(d:Date)=>d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
  const status=c.myStatus==='approved'?'Confirmed':c.myStatus?'Pending approval':c.dropIn?'Drop-in class':c.myWaitPosition!=null?'Waitlist · position '+c.myWaitPosition:'Not reserved';
  const root=document.getElementById('phone-overlay-root')??document.body;
  return createPortal(<div ref={panel} className="class-ticket-page" role="dialog" aria-modal="true" aria-label={c.name+' class ticket'}>
    <header><button type="button" aria-label="Back to classes" onClick={onClose}><ArrowLeft size={20}/></button><h1>Class ticket</h1><span>{c.myStatus?'Your booking':'Class details'}</span></header>
    <div className="class-ticket-page-scroll scrollbar-hide">
      <article className="class-ticket-paper">
        <div className="class-ticket-cover" aria-hidden><Barbell size={70} weight="duotone"/><span>{c.classType?.replaceAll('_',' ')||'Group training'}</span></div>
        <div className="class-ticket-paper-title"><p>{level}</p><h2>{c.name}</h2><span>with {c.trainerName||'Coach TBA'}</span></div>
        <dl className="class-ticket-paper-facts">
          <div><dt>Date</dt><dd>{start.toLocaleDateString('en-PH',{weekday:'short',month:'short',day:'numeric',year:'numeric'})}</dd></div>
          <div><dt>Time</dt><dd>{clock(start)} – {clock(end)}</dd></div>
          <div><dt>Location</dt><dd>{c.location||'Ask the front desk'}</dd></div>
          <div><dt>Duration</dt><dd>{c.durationMinutes} minutes</dd></div>
          <div><dt>Availability</dt><dd>{c.dropIn?'No reservation needed':c.spotsLeft+' of '+c.capacity+' spots left'}</dd></div>
          <div><dt>Booking status</dt><dd>{status}</dd></div>
        </dl>
        <div className="class-ticket-stub"><strong>{status}</strong><p>{c.myStatus==='approved'?'Your place is kept. Check in at the gym when you arrive.':c.myStatus?'Your request is waiting for confirmation.':c.dropIn?'Come during the scheduled class time.': 'Viewing this ticket does not reserve a place. Use the action below to continue.'}</p></div>
      </article>
      {(note||c.conflict)&&<p className="class-ticket-page-note">{note||'Clashes with '+c.conflict}</p>}
    </div>
    <footer><button type="button" disabled={!onAction} onClick={onAction}>{action}<ArrowRight size={18}/></button></footer>
  </div>,root);
}
