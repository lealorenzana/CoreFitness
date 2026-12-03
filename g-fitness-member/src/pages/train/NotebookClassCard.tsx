import { Barbell, Flame, Heartbeat, Lightning, ArrowUpRight, MapPin, Clock } from '@phosphor-icons/react';
import type { BookableClass } from '../../services/bookingService';
import { motion, useReducedMotion } from 'framer-motion';

export default function NotebookClassCard({ session: c, action, level, onAction, order = 0 }: {
  session: BookableClass; action: string; level: string; onAction?: () => void; order?: number;
}) {
  const reduce = useReducedMotion();
  const kind = `${c.classType ?? ''} ${c.name}`.toLowerCase();
  const Icon = /hiit|burn|cardio/.test(kind) ? Flame : /strength|barbell|weight/.test(kind) ? Barbell : /yoga|pilates|mobility/.test(kind) ? Heartbeat : Lightning;
  const time = new Date(c.scheduledAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const end = new Date(new Date(c.scheduledAt).getTime() + c.durationMinutes * 60_000).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const seats = c.dropIn ? 'No booking needed' : c.spotsLeft === 0 ? `Full · ${c.booked}/${c.capacity}${c.waiting ? ` · ${c.waiting} waiting` : ''}` : `${c.spotsLeft} of ${c.capacity} spots left`;
  return <motion.article className="notebook-class-note" data-booked={c.myStatus != null || undefined} initial={{ opacity: reduce ? 1 : 0, y: reduce ? 0 : 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduce ? 0 : .35, delay: reduce ? 0 : Math.min(order, 4) * .06 }}>
    <div className="notebook-note-top"><span className="notebook-class-sticker" aria-hidden="true"><Icon size={34} weight="duotone" /><i>{c.classType?.replaceAll('_', ' ') || 'Group class'}</i></span><div className="notebook-class-copy"><span className="notebook-session-time">{time} <span>– {end}</span></span><h3>{c.name}</h3><p>with {c.trainerName || 'Coach TBA'}</p></div></div>
    <div className="notebook-class-facts"><span><Clock size={14} />{c.durationMinutes} min</span>{c.location && <span><MapPin size={14} />{c.location}</span>}<span>{level}</span></div>
    {(c.recommended || c.matchesInterest) && <span className="notebook-fit-note">✓ {c.recommended ? 'A match for your level' : 'One of your interests'}</span>}
    {c.conflict != null && c.myStatus == null && <p className="notebook-conflict">Clashes with {c.conflict}</p>}
    <div className="notebook-note-footer"><span>{c.myStatus != null ? 'Your spot, in the diary' : seats}</span><button type="button" disabled={!onAction} onClick={onAction} aria-label={`${action}: ${c.name}`}><span>{action}</span>{onAction && <ArrowUpRight size={16} />}</button></div>
  </motion.article>;
}
