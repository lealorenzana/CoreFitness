import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import './chat.css';
import { useNavigate } from 'react-router-dom';
import { Barbell, CalendarBlank, CaretRight, Check, Checks, ClipboardText, PaperPlaneRight } from '@phosphor-icons/react';
import { TextArea } from '../ui/Field';
import { toast } from '../ui/Toast';
import { supabase } from '../../lib/supabaseClient';
import { coachTimeline, type TimelineItem } from '../../lib/api/coachPlace';
import { listMessages, markRead, myConversations, sendMessageTo, setMuted, type Conversation } from '../../lib/api/chat';
import { pending, subscribeOutbox, type Job } from '../../lib/outbox';

const NONE: Job[] = [];
import { roomPeople, type Room } from '../../lib/api/rooms';
import { markFeedback } from '../../lib/api/trainerFeedback';
import { useGymApp } from '../../hooks/useGymApp';
import { moduleOn } from '../../lib/gymApp';
import { errorMessage } from '../../utils/errorMessage';
import SkelRows from '../ui/SkelRows';
import Avatar from '../ui/Avatar';

const POLL_MS = 6000;

/**
 * Together — the 1-on-1 room as the ONE place for a member and their coach
 * (2026-10-10, 0174). It used to be four: Messages, Coach notes, this room's
 * stream, and whatever routine the coach mentioned. Now, oldest to newest like
 * a chat: messages as bubbles, the coach's notes as cards that stand out,
 * routines and programs the coach wrote or edited as cards you open, and the
 * room's posts and classwork. Writing a message is still the chat's own
 * `send_message`, so its notifications, "Seen" and mute work as before.
 *
 * The gym can switch chat off (`chat`): the room still holds notes and
 * routines, and says why there is no box to type in.
 */
export default function TimelineTab({ room, mode, with: withPerson, docked = false, onMute, within }: {
  room: Room | null; mode: 'trainer' | 'member';
  /** Who the chat is with, when the screen knows (a trainee's place, 2026-10-28); with no room, just the messages. */
  with?: { id: string; name: string };
  /** In a chat screen (.noc-chat): the messages scroll here and the box to type in is docked under them. */
  docked?: boolean;
  /** The screen shows mute in its own settings (2026-11-14): given, the line under the messages goes. */
  onMute?: (m: { muted: boolean; toggle: () => void } | null) => void;
  /** A past package (0312): only what falls between these times, read only. A pt room is reused for every package with the same coach. */
  within?: { from: string; to: string };
}) {
  const navigate = useNavigate();
  const withId = withPerson?.id ?? null, withName = withPerson?.name ?? '';
  const app = useGymApp();
  const chatOn = moduleOn(app, 'chat');
  const [items, setItems] = useState<TimelineItem[] | null | undefined>(undefined);
  const [older, setOlder] = useState<TimelineItem[]>([]);
  const [more, setMore] = useState(true);
  const [me, setMe] = useState<string | null>(null);
  const [other, setOther] = useState<{ id: string; name: string } | null>(null);
  /** The other person's photo, beside their messages (2026-12-04); initials until it is known. */
  const [otherPhoto, setOtherPhoto] = useState<string | null>(null);
  const [mePhoto, setMePhoto] = useState<string | null>(null);
  const [meName, setMeName] = useState('');
  const [openedAt] = useState(() => Date.now());
  const [draft, setDraft] = useState('');
  // The chat's own state (0131): read receipts, "Seen", mute — kept from the old Messages screen.
  const [conv, setConv] = useState<Conversation | null>(null);
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const newest = useRef<string | null>(null);
  const marked = useRef(new Set<string>());
  const [doneNow, setDoneNow] = useState<Record<string, boolean>>({});

  const otherForLoad = useRef<string | null>(null);
  const load = useCallback(async () => {
    const page = room ? await coachTimeline(room.id) : undefined;
    if (page) {
      setItems(page);
      if (page.length < 30) setMore(false);
      return;
    }
    // No room (single sessions), or before 0174: the chat on its own, so a
    // member is never cut off from their coach.
    const withId = otherForLoad.current;
    const c = withId ? (await myConversations())?.find((x) => x.otherId === withId) : undefined;
    if (!c) { setItems(withId ? [] : null); setMore(false); return; }
    const msgs = await listMessages(c.id).catch(() => []);
    setItems([...msgs].reverse().map((m) => ({ kind: 'message' as const, id: m.id, at: m.createdAt, authorId: m.senderId, body: m.body, refId: c.id, extra: {} })));
    setMore(false);
  }, [room]);

  // The conversation with the other person, marked read whenever the room is looked at.
  const otherId = other?.id ?? null;
  const loadConv = useCallback(async () => {
    if (!otherId) return;
    const c = (await myConversations())?.find((x) => x.otherId === otherId) ?? null;
    setConv(c);
    if (c && c.unread > 0) void markRead(c.id).catch(() => { /* next look tries again */ });
  }, [otherId]);
  useEffect(() => {
    void (async () => { await loadConv(); })();
    const t = window.setInterval(() => { void loadConv(); }, POLL_MS);
    return () => window.clearInterval(t);
  }, [loadConv]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id ?? null;
      // Who is on the other side: the coach for a member; for the coach, the member.
      let o: { id: string; name: string } | null = null;
      // The screen already knows who it is with (a trainee's place): no lookup to miss.
      if (withId) o = { id: withId, name: withName };
      else if (!room) o = null;
      else if (mode === 'member') o = { id: room.trainerId, name: room.trainerName };
      else {
        const people = await roomPeople(room.id).catch(() => []);
        const m = people.find((p) => !p.isTrainer);
        if (m) o = { id: m.memberId, name: m.name };
      }
      if (!alive) return;
      if (room && o) {
        const oid = o.id;
        void roomPeople(room.id).then((people) => {
          if (!alive) return;
          const mine = people.find((p) => p.isMe);
          setOtherPhoto(people.find((p) => p.memberId === oid)?.photoUrl ?? null);
          setMePhoto(mine?.photoUrl ?? null); setMeName(mine?.name ?? '');
        }, () => undefined);
      }
      otherForLoad.current = o?.id ?? null;
      setMe(uid); setOther(o);
      await load();
    })();
    const t = window.setInterval(() => { void load(); }, POLL_MS);
    return () => { alive = false; window.clearInterval(t); };
  }, [load, mode, room, withId, withName]);

  // Messages written with no signal, still on the phone (lib/outbox.ts).
  const queuedJobs = useSyncExternalStore(subscribeOutbox, () => pending('message'), () => NONE);
  const waitingMsgs = queuedJobs.filter((j) => j.payload.otherId === other?.id);

  // Oldest first on screen; scroll to the bottom only when something new arrived.
  const loaded = [...older, ...[...(items ?? [])].reverse()]
    .filter((x, i, all) => all.findIndex((y) => y.kind === x.kind && y.id === x.id) === i);
  const shown = within ? loaded.filter((x) => x.at >= within.from && x.at < within.to) : loaded;
  const latest = items?.[0] ? `${items[0].kind}:${items[0].id}` : null;
  useEffect(() => {
    if (latest && latest !== newest.current) {
      newest.current = latest;
      bottom.current?.scrollIntoView({ block: 'end' });
    }
  }, [latest]);

  // A note the member has now seen is marked seen for the coach (as Coach notes did).
  useEffect(() => {
    if (mode !== 'member' || !items || within) return;
    for (const n of items) {
      if (n.kind === 'note' && n.extra.seen !== true && !marked.current.has(n.id)) {
        marked.current.add(n.id);
        void markFeedback(n.id).catch(() => { /* the next load shows the truth */ });
      }
    }
  }, [items, mode, within]);

  const toggleDone = async (id: string, next: boolean) => {
    setDoneNow((d) => ({ ...d, [id]: next }));
    try {
      await markFeedback(id, next);
      if (next) toast.success(`Done. ${(room?.trainerName ?? other?.name ?? 'your coach').split(' ')[0]} will see it.`);
    } catch (err) {
      setDoneNow((d) => ({ ...d, [id]: !next }));
      toast.error(errorMessage(err, 'Could not save that'));
    }
  };

  const loadEarlier = async () => {
    const first = loaded[0];
    if (!first || !room) return;
    const page = await coachTimeline(room.id, first.at);
    if (!page) return;
    setOlder((prev) => [...[...page].reverse(), ...prev]);
    if (page.length < 30) setMore(false);
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || !other || busy) return;
    setBusy(true);
    try {
      // With no signal it waits on the phone and shows below as "Waiting to send" (lib/outbox.ts).
      const how = await sendMessageTo(other.id, other.name, text);
      setDraft('');
      if (how === 'sent') await Promise.all([load(), loadConv()]);
    } catch (err) {
      toast.error(errorMessage(err, 'Your message could not be sent'));
    } finally {
      setBusy(false);
    }
  };

  // Mute, handed to the screen's own settings when it has them (2026-11-14).
  useEffect(() => {
    if (!onMute) return;
    if (!chatOn || !conv) { onMute(null); return; }
    const c = conv;
    onMute({
      muted: c.muted,
      toggle: () => {
        void setMuted(c.id, !c.muted).then(() => setConv({ ...c, muted: !c.muted }))
          .catch((err) => toast.error(errorMessage(err, 'Could not change that')));
      },
    });
  }, [conv, chatOn, onMute]);

  if (items === undefined) return <SkelRows label="Loading…" />;
  if (items === null) {
    return <p style={{ fontSize: 13, color: 'var(--color-secondary)' }}>This room's timeline could not be loaded. Pull to refresh, or try again later.</p>;
  }

  const coachName = mode === 'member' ? (room?.trainerName ?? other?.name ?? 'your coach').split(' ')[0] : 'You';
  // "Seen" under your last message once the other person has opened the chat since.
  const lastMine = [...shown].reverse().find((x) => x.kind === 'message' && x.authorId === me) ?? null;
  const seen = !!(lastMine && conv?.otherReadAt && conv.otherReadAt >= lastMine.at);
  const toggleMute = async () => {
    if (!conv) return;
    try { await setMuted(conv.id, !conv.muted); setConv({ ...conv, muted: !conv.muted }); }
    catch (err) { toast.error(errorMessage(err, 'Could not change that')); }
  };
  const otherName = mode === 'member' ? (room?.trainerName ?? other?.name ?? coachName) : other?.name ?? 'Member';
  const person = (authorId: string | null) => authorId === me
    ? { name: 'You', photo: mePhoto, avatarName: meName || 'You' }
    : { name: otherName.split(' ')[0], photo: otherPhoto, avatarName: otherName };
  const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
  const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const today = dayKey(new Date(openedAt).toISOString());
  const yesterday = dayKey(new Date(openedAt - 86400000).toISOString());
  const dayLabel = (iso: string) => {
    const k = dayKey(iso);
    if (k === today) return 'Today';
    if (k === yesterday) return 'Yesterday';
    return new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });
  };
  // Something the coach gave, inside a row: an icon, the title and where it opens.
  const attach = (icon: React.ReactNode, title: string, sub: string, onOpen?: () => void) => (
    <button type="button" onClick={onOpen} disabled={!onOpen} className="chat-attach noc-press">
      <span className="chat-attach-icon">{icon}</span>
      <span className="chat-attach-text"><strong>{title}</strong><small>{sub}</small></span>
      {onOpen && <CaretRight size={16} weight="bold" className="chat-attach-go" aria-label="Open" />}
    </button>
  );
  const them = other?.name.split(' ')[0] ?? 'them';
  // One row, the reference's shape (2026-12-04): photo, name, a tag for what it is, the time, then the words under them.
  const row = (it: TimelineItem, kind: string, opts: { tag?: string; cont?: boolean; body: React.ReactNode; extra?: React.ReactNode; mine?: boolean }) => {
    const p = person(it.authorId);
    return (
      <div className="chat-row" data-timeline-kind={kind} data-cont={opts.cont || undefined} data-mine={opts.mine || undefined}>
        <span className="chat-row-side" aria-hidden>{!opts.cont && <Avatar name={p.avatarName} photoUrl={p.photo} size={36} />}</span>
        <div className="chat-row-main">
          {opts.cont
            ? <span className="sr-only">{p.name}, {clock(it.at)}: </span>
            : <div className="chat-row-head"><strong>{p.name}</strong>{opts.tag && <span className="chat-tag">{opts.tag}</span>}<time dateTime={it.at}>{clock(it.at)}</time></div>}
          {opts.body}
          {opts.extra}
        </div>
      </div>
    );
  };

  // Messenger style (2026-11-14), one pill (2026-12-04): the words, and the send button inside it on the right.
  const composer = within ? null : chatOn ? (
        <div className={docked ? 'noc-composer' : 'noc-composer sticky'} data-composer>
          <div className="chat-input-row">
            <TextArea rows={1} value={draft} aria-label="Message" placeholder={other ? `Message ${other.name.split(' ')[0]}` : 'Write a message'}
              onChange={(e) => setDraft(e.target.value.slice(0, 2000))}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
            <button type="button" onClick={() => void send()} disabled={busy || !draft.trim() || !other} aria-label="Send"
              className="flex-none flex items-center justify-center chat-send">
              <PaperPlaneRight size={17} weight="fill" aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <p style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>Messaging is off at this gym. Notes and routines still arrive here.</p>
      );

  return (
    <>
    <div className={docked ? 'noc-chat-scroll flex flex-col chat-timeline' : 'flex flex-col chat-timeline'} data-timeline>
      {more && loaded.length >= 30 && (
        <button type="button" onClick={() => void loadEarlier()} style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-primary-300)', padding: '6px 0' }}>
          Earlier
        </button>
      )}
      {shown.length === 0 && (
        <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
          {within ? (more && loaded.length >= 30 ? 'Nothing from this package in the latest messages. Tap Earlier to go back.' : 'Nothing was written during this package.')
            : mode === 'member'
            ? `Everything between you and ${coachName} lands here: messages, their notes, and routines they write for you.`
            : `Everything between you and ${other?.name.split(' ')[0] ?? 'this member'} lands here: messages, your notes, and routines you write for them.`}
        </p>
      )}
      {shown.map((it, idx) => {
        const before = shown[idx - 1];
        const newDay = !before || dayKey(before.at) !== dayKey(it.at);
        const day = newDay ? <div className="chat-day" role="separator"><span>{dayLabel(it.at)}</span></div> : null;
        let content: React.ReactNode;
        if (it.kind === 'message') {
          // A run from one person within five minutes reads as one block: the photo and name sit on its first line.
          const cont = !newDay && before?.kind === 'message' && before.authorId === it.authorId
            && new Date(it.at).getTime() - new Date(before.at).getTime() < 5 * 60000;
          content = row(it, 'message', {
            cont, mine: it.authorId === me,
            body: <p className="chat-row-text">{it.body}</p>,
            extra: lastMine?.id === it.id && seen ? <p data-seen className="chat-seen"><Checks size={14} weight="bold" aria-hidden />Seen</p> : undefined,
          });
        } else if (it.kind === 'note') {
          const done = doneNow[it.id] ?? it.extra.done === true;
          content = row(it, 'note', {
            tag: 'Note',
            body: (
              <div className="chat-note" data-done={done || undefined}>
                <p className="chat-row-text">{it.body}</p>
                {/* The coach's next step: the member ticks it, the coach sees it (0088). */}
                {mode === 'member' && !within ? (
                  <button type="button" onClick={() => void toggleDone(it.id, !done)} data-note-done={done} aria-pressed={done} className="chat-check">
                    <span className="chat-check-box">{done && <Check size={12} weight="bold" aria-hidden />}</span>
                    {done ? 'Done' : 'Mark as done'}
                  </button>
                ) : done ? (
                  <p className="chat-check" data-note-done>
                    <span className="chat-check-box"><Check size={12} weight="bold" aria-hidden /></span>{mode === 'member' ? 'You' : them} marked it done
                  </p>
                ) : <p className="chat-note-wait">Waiting for {them} to mark it done</p>}
              </div>
            ),
          });
        } else if (it.kind === 'routine') {
          content = row(it, 'routine', {
            tag: it.extra.edited === true ? 'Routine edited' : 'Routine',
            body: attach(<Barbell size={18} />, it.body, mode === 'member' ? 'A routine for you · open to train' : `A routine for ${them}`, mode === 'member' ? () => navigate(`/member/track/routine/${it.refId}`) : undefined),
          });
        } else if (it.kind === 'program') {
          content = row(it, 'program', {
            tag: 'Program',
            body: attach(<CalendarBlank size={18} />, it.body, mode === 'member' ? 'A program for you · open to follow' : `A program for ${them}`, mode === 'member' ? () => navigate(`/member/program/${it.refId}`) : undefined),
          });
        } else if (it.kind === 'assignment') {
          content = row(it, 'assignment', {
            tag: 'Classwork',
            body: attach(<ClipboardText size={18} />, it.body, mode === 'member' ? 'Classwork · open to hand in' : 'Classwork · open to see hand ins', () => navigate('?tab=classwork')),
          });
        } else {
          content = row(it, 'post', { tag: 'Post', body: <p className="chat-row-text">{it.body}</p> });
        }
        return <div key={`${it.kind}${it.id}`} className="contents">{day}{content}</div>;
      })}
      {waitingMsgs.map((j) => (
        <div key={`q${j.id}`} className="chat-row" data-mine data-timeline-kind="message" data-waiting-message data-waiting>
          <span className="chat-row-side" aria-hidden><Avatar name={meName || 'You'} photoUrl={mePhoto} size={36} /></span>
          <div className="chat-row-main">
            <div className="chat-row-head"><strong>You</strong><time>Waiting to send</time></div>
            <p className="chat-row-text">{String(j.payload.body)}</p>
          </div>
        </div>
      ))}
      <div ref={bottom} />

      {chatOn && conv && !onMute && !within && (
        <button type="button" onClick={() => void toggleMute()} data-mute={conv.muted}
          style={{ alignSelf: 'flex-end', fontSize: 12.5, fontWeight: 600, color: 'var(--color-text-muted)', padding: '2px 0' }}>
          {conv.muted ? 'Muted. Turn alerts back on' : 'Mute alerts from this chat'}
        </button>
      )}
      {!docked && composer}
    </div>
    {docked && composer}
    </>
  );
}
