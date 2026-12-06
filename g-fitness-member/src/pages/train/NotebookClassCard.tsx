import { ArrowRight, UsersThree } from '@phosphor-icons/react';
import type { BookableClass } from '../../services/bookingService';
import './class-ticket-detail.css';

/** One class on the timeline (owner's reference, 2026-12-06): the time in its own column, the class as a card.
 *  Opening a ticket never books a place. */
export default function NotebookClassCard({session:c,action,level,onOpen,order=0}: {
  session:BookableClass;action:string;level:string;onOpen:()=>void;order?:number;
}) {
  const start=new Date(c.scheduledAt);
  const [clock,half]=start.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}).split(' ');
  const status=c.dropIn&&!c.myStatus?'Drop in':c.myStatus||c.spotsLeft===0||action==='Locked'||action==='Busy'?action:c.spotsLeft+' left';
  const tone=c.myStatus==='approved'?'mine':c.myStatus?'wait':c.spotsLeft===0&&!c.dropIn?'full':action==='Locked'||action==='Busy'?'wait':'open';
  const coach=c.trainerName&&c.trainerName!=='Coach TBA'?c.trainerName.trim():'';
  const initials=coach?coach.split(/\s+/).map(w=>w[0]).slice(0,2).join('').toUpperCase():'';
  return <div className="tl-row" style={{['--order' as string]:Math.min(order,4)}}>
    <span className="tl-time" aria-hidden="true"><strong>{clock}</strong><small>{half}</small></span>
    <button type="button" className="tl-card" onClick={onOpen} aria-label={`${c.name}, ${clock} ${half}, ${status}, view class ticket`}>
      <span className="tl-card-top">
        <span className="tl-icon" aria-hidden="true"><UsersThree size={20} /></span>
        <span className="tl-copy"><strong>{c.name}</strong><small>{c.durationMinutes} min · {c.classType?.replaceAll('_',' ')||'Group class'} · {level}</small></span>
        <ArrowRight size={18} aria-hidden="true" className="tl-go" />
      </span>
      <span className="tl-card-foot">
        <span className="tl-status" data-tone={tone}>{tone!=='mine'&&<i aria-hidden="true" />}{status}</span>
        <span className="tl-coach">{coach?<><i aria-hidden="true">{initials}</i>{coach.split(/\s+/)[0]}</>:'Coach TBA'}</span>
      </span>
    </button>
  </div>;
}
