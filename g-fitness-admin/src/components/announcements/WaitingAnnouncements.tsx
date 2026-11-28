import { useState } from 'react';
import { Clock, Pin, Repeat, Send, Pencil, Square, SkipForward, PinOff, FileText } from 'lucide-react';
import { RailCard, RdButton } from '../ui/rd';
import FloatingWindow from '../ui/FloatingWindow';
import type { WaitingAnnouncement } from '../../lib/api/announcements';

const MUTED = 'var(--color-text-muted)';
const SOURCE: Record<string, string> = { hours: 'Hours changed', classes: 'Class changes', coach_hours: 'Coach hours', time_slots: 'Time slots' };

function when(a: WaitingAnnouncement): string {
  if (a.status === 'draft') return a.source === 'owner' ? 'Draft' : `Draft: ${SOURCE[a.source]}`;
  if (a.status !== 'scheduled') return a.pinned_now ? 'Pinned on Today' : 'Pin ended';
  const d = a.send_at ? new Date(a.send_at).toLocaleString('en-PH', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const rep = a.repeat === 'weekly' ? ', then every week' : a.repeat === 'monthly' ? ', then every month' : '';
  return `${a.repeat === 'once' ? 'Sends' : 'Next'} ${d}${rep}`;
}

/** One waiting announcement, with what can be done to it. */
function Row({ a, busy, onEdit, onAction }: { a: WaitingAnnouncement; busy: boolean; onEdit: (a: WaitingAnnouncement) => void;
  onAction: (a: WaitingAnnouncement, act: 'send_now' | 'stop' | 'skip' | 'unpin') => void }) {
  const Icon = a.status === 'draft' ? FileText : a.status !== 'scheduled' ? Pin : a.repeat === 'once' ? Clock : Repeat;
  const waiting = a.status === 'draft' || a.status === 'scheduled';
  return (
    <div className="flex flex-col gap-2 rounded-xl px-3 py-2.5" style={{ border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }} data-waiting={a.status} data-waiting-id={a.id}>
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon size={16} className="flex-none mt-0.5" style={{ color: 'var(--color-primary-300, #C4B5FD)' }} />
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-semibold text-white truncate">{a.title}</p>
          <p className="text-[12px]" style={{ color: MUTED }}>{when(a)}{a.pin && waiting ? ', pinned when sent' : ''}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {waiting && <RdButton size="sm" variant="amber" icon={Send} disabled={busy} onClick={() => onAction(a, 'send_now')}>Send now</RdButton>}
        {waiting && <RdButton size="sm" variant="ghost" icon={Pencil} disabled={busy} onClick={() => onEdit(a)}>Edit</RdButton>}
        {a.status === 'scheduled' && <RdButton size="sm" variant="ghost" icon={Square} disabled={busy} onClick={() => onAction(a, 'stop')}>Stop</RdButton>}
        {a.status === 'draft' && <RdButton size="sm" variant="ghost" icon={SkipForward} disabled={busy} onClick={() => onAction(a, 'skip')}>Skip</RdButton>}
        {a.pinned_at && <RdButton size="sm" variant="ghost" icon={PinOff} disabled={busy} onClick={() => onAction(a, 'unpin')}>Unpin</RdButton>}
      </div>
    </div>
  );
}

/**
 * The Notifications rail (0294): drafts first, then what is scheduled, then the pin. Three show; the
 * rest open in a window (a long side list never pushes the page). Nothing waiting: a single line.
 */
export default function WaitingAnnouncements({ items, busy, onEdit, onAction }: {
  items: WaitingAnnouncement[]; busy: boolean; onEdit: (a: WaitingAnnouncement) => void;
  onAction: (a: WaitingAnnouncement, act: 'send_now' | 'stop' | 'skip' | 'unpin') => void;
}) {
  const [all, setAll] = useState(false);
  const drafts = items.filter((a) => a.status === 'draft').length;
  return (
    <RailCard icon={Clock} title="Waiting to send" data-waiting-card
      sub={items.length === 0 ? 'Nothing scheduled, no drafts, nothing pinned.' : `${items.length} waiting${drafts ? `, ${drafts} ${drafts === 1 ? 'draft' : 'drafts'} to check` : ''}`}>
      {items.slice(0, 3).map((a) => <Row key={a.id} a={a} busy={busy} onEdit={onEdit} onAction={onAction} />)}
      {items.length > 3 && <RdButton size="sm" variant="ghost" onClick={() => setAll(true)}>See all {items.length}</RdButton>}
      <FloatingWindow open={all} onClose={() => setAll(false)} title="Waiting to send" icon={Clock} count={items.length} width={720} data-waiting-all>
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {items.map((a) => <Row key={a.id} a={a} busy={busy} onEdit={(x) => { setAll(false); onEdit(x); }} onAction={onAction} />)}
        </div>
      </FloatingWindow>
    </RailCard>
  );
}
