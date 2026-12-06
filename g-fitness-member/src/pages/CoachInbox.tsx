import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Bell, BellSlash, ChatCircleText, Check, MagnifyingGlass, Plus, UserCircle, X } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton } from '../components/ui/noc';
import Avatar from '../components/ui/Avatar';
import { TextInput } from '../components/ui/Field';
import { SkeletonList } from '../components/ui/Skeleton';
import { markRead, myCoaches, myConversations, setMuted, type Conversation } from '../lib/api/chat';
import MessageSwipeRow from '../components/ui/MessageSwipeRow';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { currentMemberCoaching, myCoachings } from '../lib/api/coaching';
import { useLiveData } from '../hooks/useLiveData';
import './coach-inbox.css';

type Entry = { coachId: string; name: string; photo: string | null; conversation?: Conversation; package: boolean };
const messageTime = (value: string | null) => { if (!value) return ''; const d = new Date(value); return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };

/** A real inbox route; it reads existing conversations without creating or marking them read. */
export default function CoachInbox() {
  const navigate = useNavigate();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const [conversations, contacts, packages] = await Promise.all([myConversations(), myCoaches().catch(() => []), myCoachings().catch(() => null)]);
      if (conversations === undefined) throw new Error('Inbox unavailable');
      const current = currentMemberCoaching(packages ?? []);
      const active = current?.status === 'active' ? current : null;
      const byCoach = new Map<string, Entry>();
      for (const c of contacts) byCoach.set(c.id, { coachId: c.id, name: c.name, photo: c.photoUrl, package: false });
      for (const c of conversations) byCoach.set(c.otherId, { coachId: c.otherId, name: c.otherName, photo: c.otherPhoto, conversation: c, package: false });
      if (active) { const existing = byCoach.get(active.trainerId); byCoach.set(active.trainerId, { ...existing, coachId: active.trainerId, name: active.trainerName, photo: active.trainerPhoto ?? existing?.photo ?? null, package: true }); }
      setEntries([...byCoach.values()].sort((a, b) => (b.conversation?.lastMessageAt ?? '').localeCompare(a.conversation?.lastMessageAt ?? '') || a.name.localeCompare(b.name)));
      setError(false);
    } catch { setError(true); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  useLiveData(load);
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden) void load(); }, 15_000); return () => clearInterval(timer); }, [load]);
  const unreadCount = entries.filter(e => (e.conversation?.unread ?? 0) > 0).length;
  const visible = useMemo(() => entries.filter(e => (!unreadOnly || (e.conversation?.unread ?? 0) > 0) && `${e.name} ${e.conversation?.lastMessage ?? ''}`.toLowerCase().includes(query.trim().toLowerCase())), [entries, unreadOnly, query]);
  const act = async (entry: Entry, action: 'mute' | 'read') => {
    if (!entry.conversation || busy) return;
    setBusy(entry.coachId);
    try { if (action === 'mute') await setMuted(entry.conversation.id, !entry.conversation.muted); else await markRead(entry.conversation.id); await load(); setRevealedId(null); }
    catch (err) { toast.error(errorMessage(err, 'Could not update this conversation')); }
    finally { setBusy(null); }
  };
  // Laid out like the owner's chat reference (2026-12-06): text tabs with counts, plain rows, a round button to start one.
  return <Page className="coach-inbox member-compact-page"><PageTitle back hub={false} fallback="/member/book-class?tab=coach" title="Messages"
      action={<button type="button" className="ci-icon" aria-label={searching ? 'Close search' : 'Search messages'} aria-expanded={searching}
        onClick={() => { if (searching) setQuery(''); setSearching(!searching); }}>{searching ? <X size={19} /> : <MagnifyingGlass size={19} />}</button>} />
    {searching && <label className="coach-inbox-search"><MagnifyingGlass size={18} aria-hidden="true" /><TextInput autoFocus aria-label="Search conversations" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search messages or coaches" /></label>}
    <div className="ci-tabs" role="group" aria-label="Conversation filter">
      <button type="button" aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}><b>{entries.length}</b> All</button>
      <button type="button" aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}><b>{unreadCount}</b> Unread</button>
    </div>
    {loading ? <SkeletonList count={4} /> : error ? <div className="coach-inbox-empty" role="alert"><p>Your conversations could not be loaded.</p><NocButton variant="ghost" onClick={() => { setLoading(true); void load(); }}>Try again</NocButton></div> : visible.length === 0 ? <div className="coach-inbox-empty"><ChatCircleText size={34} /><h2>{query ? 'No conversations found' : unreadOnly ? 'You’re all caught up' : 'No conversations yet'}</h2><p>{query ? 'Try another name or message.' : unreadOnly ? 'You have no unread coach messages.' : 'Your coaches appear here after a session or an active coaching package.'}</p></div> : <ul className="coach-inbox-list">{visible.map(entry => {
      const c = entry.conversation; const unread = (c?.unread ?? 0) > 0;
      return <MessageSwipeRow key={entry.coachId} name={entry.name} revealed={revealedId === entry.coachId} onReveal={value => setRevealedId(value ? entry.coachId : null)} busy={busy === entry.coachId} actions={<>
        {c && unread ? <button type="button" disabled={busy != null} onClick={() => void act(entry, 'read')}><Check size={18} aria-hidden="true" />Mark read</button> : <button type="button" onClick={() => navigate(`/member/trainers?coach=${entry.coachId}`)}><UserCircle size={18} aria-hidden="true" />View coach</button>}
        {c ? <button type="button" disabled={busy != null} onClick={() => void act(entry, 'mute')}>{c.muted ? <Bell size={18} aria-hidden="true" /> : <BellSlash size={18} aria-hidden="true" />}{c.muted ? 'Unmute' : 'Mute'}</button> : <button type="button" onClick={() => navigate(`/member/chat/${entry.coachId}?from=messages`)}><ChatCircleText size={18} aria-hidden="true" />Message</button>}
      </>}><button type="button" className="coach-inbox-row" data-unread={unread || undefined} onClick={() => { if (revealedId === entry.coachId) setRevealedId(null); else navigate(`/member/chat/${entry.coachId}?from=messages`); }} aria-label={`${entry.name}${unread ? `, ${c!.unread} unread` : ''}. Open conversation`}>
        <Avatar name={entry.name} photoUrl={entry.photo} size={48} /><span className="coach-inbox-copy"><span className="coach-inbox-name"><strong>{entry.name}</strong></span><span className="coach-inbox-preview">{c?.lastMessage ? `${c.lastFromMe ? 'You: ' : ''}${c.lastMessage}` : 'Start a conversation'}</span>{entry.package && <small>Coaching package</small>}{c?.muted && <small className="coach-inbox-muted"><BellSlash size={11} aria-hidden="true" />Muted</small>}</span><span className="ci-meta"><time dateTime={c?.lastMessageAt ?? undefined}>{messageTime(c?.lastMessageAt ?? null)}</time>{unread && <span className="coach-inbox-unread" aria-hidden="true">{c!.unread > 99 ? '99+' : c!.unread}</span>}</span>
      </button></MessageSwipeRow>;
    })}</ul>}
    {createPortal(<button type="button" className="ci-fab" aria-label="New message: pick a coach" onClick={() => navigate('/member/trainers')}><Plus size={22} weight="bold" /></button>, document.getElementById('phone-overlay-root') ?? document.body)}
  </Page>;
}
