import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bell, Send, Users, User, Dumbbell, Plus, Smartphone, Info, CalendarDays, Megaphone, Banknote, Trophy,
  Sparkles, CheckSquare, Undo2, Settings2, UserMinus, CreditCard, Layers, Inbox, MessagesSquare, Clock, Repeat, Pin,
} from 'lucide-react';
import WaitingAnnouncements from '../components/announcements/WaitingAnnouncements';
import FeatureSwitchesWindow from '../components/FeatureSwitchesWindow';
import AnnouncementSettings from '../components/AnnouncementSettings';
import {
  announcementsReady, listWaiting, saveAnnouncement, announcementAction, announcementSettings, type WaitingAnnouncement,
} from '../lib/api/announcements';
import { getGymContext } from '../lib/gymContext';
import { todayKey, addDays } from '../utils/dates';
import { useSearchParams } from 'react-router-dom';
import { useGymModules, moduleOn } from '../hooks/useGymModules';
import { announceInChat, askLinkPreview } from '../lib/api/gymChat';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import BulkBar from '../components/ui/BulkBar';
import ImageField from '../components/ui/ImageField';
import {
  RdHeader, RdCard, HeadStat, SearchField, RdSelect, RdButton, RdTable, Tr, Td, TableFooter, EmptyBlock, FitBody,
  RailCard, IconTile, Initials, RdField,
} from '../components/ui/rd';
import { TONE, RD_INPUT, RD_INPUT_STYLE } from '../components/ui/rdTokens';
import { usePaged } from '../hooks/usePaged';
import { useFitRows } from '../hooks/useFitRows';
import { showSuccessToast, showErrorToast } from '../utils/toast';
import { recordReason, REASON_FIELD } from '../lib/api/reasons';
import { listPlans } from '../lib/api/membershipPlans';
import { supabase } from '../lib/supabaseClient';
import {
  broadcastNotification,
  listRecentBroadcasts,
  countAudience,
  recallBroadcast,
  type BroadcastAudience,
  type BroadcastSummary,
} from '../lib/api/notifications';
import { pushToMany } from '../lib/api/notify';
import { useLive } from '../lib/live';

/**
 * The gym's announcement composer.
 *
 * `notifications` is one row per recipient, so a "broadcast" is really N rows
 * written in one go; `listRecentBroadcasts` groups them back together by
 * title+message+minute to show the send as one thing.
 *
 * The three stat cards used to describe the **whole notifications table** —
 * every booking confirmation, payment receipt and gym reminder the system has
 * ever written — while sitting under a heading about broadcasts. "Total
 * Delivered" was therefore a number no broadcast had produced, "Read Rate" was
 * the read rate of automated receipts, and "Broadcasts Sent" silently capped at
 * the query's 20-row limit and stayed there forever. All three now describe the
 * broadcasts actually listed below them.
 *
 * 2026-10-12: fits the screen — the sends as rows with their open rate, quick
 * sends in the rail, and the composer beside a live phone showing exactly what
 * members will see.
 */

type RecipientType = BroadcastAudience;
type NotificationType = 'info' | 'event' | 'system' | 'payment' | 'achievement';

interface Recipient {
  id: string;
  name: string;
  role: string;
}

interface NotificationForm {
  recipientType: RecipientType;
  specificUsers: string[];
  /** For the 'plans' audience (0186). */
  planIds: string[];
  notificationType: NotificationType;
  title: string;
  message: string;
  actionUrl?: string;
  /** Optional picture, copied onto every recipient's row (0065). */
  imageUrl?: string;
  /** Task 5: an announcement for everyone may also, or only, go to the gym chat (0289). */
  where: 'inbox' | 'chat' | 'both';
  /** 0294: now, at a set time, or again every week or month until stopped. */
  when: 'now' | 'later' | 'repeat';
  /** A datetime-local value, the device's own clock. */
  sendAt: string;
  repeat: 'weekly' | 'monthly';
  /** Pinned to the top of Today once it is sent, one pin per gym, until pinUntil when set. */
  pin: boolean;
  pinUntil: string;
  /** Editing a waiting one (0294). */
  editId?: string;
}

/** An ISO time as a datetime-local value on this device's clock. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
/** Tomorrow at 9 in the morning, as a datetime-local value. */
const tomorrowNine = () => `${addDays(todayKey(), 1)}T09:00`;

const EMPTY_FORM: NotificationForm = {
  recipientType: 'all_members',
  specificUsers: [],
  planIds: [],
  notificationType: 'info',
  title: '',
  message: '',
  actionUrl: '',
  imageUrl: '',
  where: 'inbox',
  when: 'now',
  sendAt: '',
  repeat: 'weekly',
  pin: false,
  pinUntil: '',
};

const WHERE: { key: NotificationForm['where']; label: string; hint: string }[] = [
  { key: 'inbox', label: 'Inbox only', hint: 'Each person’s inbox, and an alert on their phone.' },
  { key: 'chat', label: 'Gym chat only', hint: 'A marked Announcement post in the gym chat.' },
  { key: 'both', label: 'Both', hint: 'The inbox and the gym chat.' },
];

/**
 * Where an announcement can send someone.
 *
 * These are real member-app routes, checked against `App.tsx`. Offered as a
 * list rather than a text box because an admin has no way to know what paths
 * exist, and the old free-text field only told them a path was wrong *after*
 * they had sent the announcement to everyone.
 *
 * Deliberately short: only the screens an announcement plausibly points at. A
 * link to a member's own private page would open on *their* data anyway, so
 * "Membership" means "your membership", which is what a member expects.
 */
const ANNOUNCEMENT_DESTINATIONS: { path: string; label: string }[] = [
  { path: '',                        label: 'Nothing — just show the message' },
  { path: '/member/events',          label: 'Events' },
  { path: '/member/book-class',      label: 'Book a session' },
  { path: '/member/challenges',      label: 'Challenges' },
  { path: '/member/rewards',         label: 'CORE Points' },
  { path: '/member/membership',      label: 'Their membership' },
  { path: '/member/renew',           label: 'Renew / see plans' },
  { path: '/member/trainers',        label: 'Our trainers' },
  { path: '/member/workouts',        label: 'Free workout resources' },
  { path: '/member/progress',        label: 'Their progress' },
  { path: '/member/payments',        label: 'Their payment history' },
];

/** Kept short enough to survive an Android notification shade without a tail-off. */
const TITLE_MAX = 60;
const MESSAGE_MAX = 240;

const SECOND = 'var(--color-text-secondary)';
const MUTED = 'var(--color-text-muted)';
const LINE = '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.06)';

/** Starting points for the message — every bracket is for the owner to fill, so none is sent as a claim. */
const TEMPLATES: { label: string; type: NotificationType; title: string; message: string; actionUrl: string }[] = [
  { label: 'Closed for a day', type: 'system', title: 'We are closed on [day]', message: 'The gym is closed on [day] for [reason]. We open again on [day] at [time]. Sorry for the trouble!', actionUrl: '' },
  { label: 'Holiday hours', type: 'system', title: 'Holiday hours this week', message: 'From [date] to [date] we open [time] to [time]. Regular hours return on [date].', actionUrl: '' },
  { label: 'New class', type: 'event', title: 'New class: [name]', message: '[Name] starts on [day] at [time] with Coach [name]. Book your spot in the app.', actionUrl: '/member/book-class' },
  { label: 'Event reminder', type: 'event', title: '[Event] is this [day]', message: 'Join us for [event] on [day] at [time]. Sign up in Events so we can plan for you.', actionUrl: '/member/events' },
  { label: 'New challenge', type: 'achievement', title: 'New challenge: [name]', message: 'Join [name] in the app — reach the target by [date] and earn [points] points.', actionUrl: '/member/challenges' },
  { label: 'Renewal nudge', type: 'payment', title: 'Keep your streak going', message: 'Your plan ends soon. Renew at the desk or in the app to keep training without a gap.', actionUrl: '/member/renew' },
];
const STEPS = ['Who gets it', 'The message', 'Check and send'];

const AUDIENCE_LABEL: Record<RecipientType, string> = {
  all_members: 'All members',
  all_trainers: 'All coaches',
  everyone: 'Everyone',
  specific: 'Pick people',
  free_tier: 'Free tier',
  paid: 'Paid plans',
  plans: 'Some plans',
};

/** Announcements and Events are one section — see SectionTabs for why the
 *  records stay in separate tables. */
const COMMS_TABS = [
  { label: 'Announcements', to: '/notifications' },
  { label: 'Events', to: '/events' },
];

const ROLE_WORD: Record<string, string> = { member: 'Member', trainer: 'Coach', staff: 'Front desk', admin: 'Owner' };

/** "Ana Lopez", "Ana Lopez and Ben Cruz", "Ana Lopez and 11 others". */
function whoLine(b: BroadcastSummary, names: Record<string, { name: string }>): string {
  const ids = [...new Set(b.recipientIds)];
  const first = ids.map((id) => names[id]?.name).filter(Boolean) as string[];
  if (first.length === 0) return `${b.recipients} ${b.recipients === 1 ? 'person' : 'people'}`;
  if (ids.length === 1) return first[0];
  if (ids.length === 2 && first.length === 2) return `${first[0]} and ${first[1]}`;
  return `${first[0]} and ${ids.length - 1} other${ids.length - 1 === 1 ? '' : 's'}`;
}

export default function Notifications() {
  // The gym chat's "Send a message directly" lands here with ?to=<person>: Pick people, that one person.
  // The address keeps ?to= on purpose: the page can mount twice while the app loads.
  const [params] = useSearchParams();
  const [presetTo] = useState(() => params.get('to'));
  const [showSendModal, setShowSendModal] = useState(!!presetTo);
  const [form, setForm] = useState<NotificationForm>(() => (presetTo ? { ...EMPTY_FORM, recipientType: 'specific', specificUsers: [presetTo] } : EMPTY_FORM));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [step, setStep] = useState(0);
  const modules = useGymModules();
  /** The chat may carry an announcement once 0289 is live and the gym runs the chat. */
  const [chatReady, setChatReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabase.rpc('migration_0289_applied');
      if (alive) setChatReady(data === true);
    })();
    return () => { alive = false; };
  }, []);
  /** 0294: scheduling, repeats, pins and the waiting list. */
  const [ready294, setReady294] = useState(false);
  const [waiting, setWaiting] = useState<WaitingAnnouncement[]>([]);
  const [acting, setActing] = useState(false);
  /** The desk may be kept off repeats by the owner (0294). */
  const [repeatAllowed, setRepeatAllowed] = useState(true);
  const loadWaiting = useCallback(async () => {
    try { setWaiting(await listWaiting()); } catch { setWaiting([]); }
  }, []);
  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!(await announcementsReady())) return;
      const [rules, ctx] = await Promise.all([announcementSettings(), getGymContext()]);
      if (!alive) return;
      setReady294(true);
      setRepeatAllowed(ctx?.role !== 'staff' || rules?.desk_repeat !== false);
      await loadWaiting();
    })();
    return () => { alive = false; };
  }, [loadWaiting]);
  const chatOffered = chatReady && moduleOn(modules, 'gym_chat') && form.recipientType === 'everyone';
  const where = chatOffered ? form.where : 'inbox';

  const [recent, setRecent] = useState<BroadcastSummary[]>([]);
  const [people, setPeople] = useState<Recipient[]>([]);
  const [peopleSearch, setPeopleSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [audienceCounts, setAudienceCounts] = useState<Record<string, number>>({});
  /** Free tier / Paid plans, counted by the database (0186); null before 0186, and the buttons do not show. */
  const [planCounts, setPlanCounts] = useState<{ free_tier: number | null; paid: number | null }>({ free_tier: null, paid: null });
  const [plans, setPlans] = useState<{ id: string; name: string }[]>([]);
  const [toRecall, setToRecall] = useState<BroadcastSummary | null>(null);
  /** Every recipient's name and role, any status — the owner and the desk get system messages too (2026-10-25). */
  const [names, setNames] = useState<Record<string, { name: string; role: string }>>({});
  /** The send whose recipients are open in the list window. */
  const [whoFor, setWhoFor] = useState<BroadcastSummary | null>(null);
  /** The send shown in the middle; the newest until one is picked. */
  const [selKey, setSelKey] = useState<string | null>(null);
  const [setOpen, setSetOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      // The plan audiences (0186) are counted by the database; before 0186 they read 0.
      void Promise.all([countAudience('free_tier').catch(() => null), countAudience('paid').catch(() => null), listPlans().catch(() => [])])
        .then(([free, paid, plans]) => {
          setPlanCounts({ free_tier: free, paid });
          setPlans(plans.filter((p) => p.is_active !== false).map((p) => ({ id: p.id, name: p.name })));
        });
      const [broadcasts, { data: profiles }, members, trainers, everyone] = await Promise.all([
        listRecentBroadcasts(),
        supabase.from('gym_people').select('id, first_name, last_name, role')
          .in('role', ['member', 'trainer']).eq('status', 'active').order('first_name'),
        countAudience('all_members').catch(() => 0),
        countAudience('all_trainers').catch(() => 0),
        countAudience('everyone').catch(() => 0),
      ]);
      setRecent(broadcasts);
      const ids = [...new Set(broadcasts.flatMap((b) => b.recipientIds))];
      if (ids.length) {
        const { data: who } = await supabase.from('gym_people').select('id, first_name, last_name, role').in('id', ids);
        setNames(Object.fromEntries((who ?? []).map((p) => [p.id, { name: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim() || 'Someone', role: p.role }])));
      }
      setPeople((profiles ?? []).map((p) => ({
        id: p.id,
        name: `${p.first_name} ${p.last_name}`.trim(),
        role: p.role,
      })));
      setAudienceCounts({ all_members: members, all_trainers: trainers, everyone });
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : 'Failed to load notifications');
    }
  }, []);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  useLive(['profile', 'member', 'membership', 'inbox'], load);

  /** How many this send will reach, known before the button is pressed. */
  const plannedRecipients =
    form.recipientType === 'specific'
      ? form.specificUsers.length
      : audienceCounts[form.recipientType] ?? 0;

  /** Checks one step (or all of them when `upTo` is 2). */
  const validate = (upTo = 2) => {
    const next: Record<string, string> = {};
    if (upTo >= 1 && !form.title.trim()) next.title = 'Required.';
    if (upTo >= 1 && !form.message.trim()) next.message = 'Required.';
    if (upTo >= 1 && /\[[^\]]+\]/.test(form.title + form.message)) next.message = 'Fill in the [brackets] from the template first.';
    if (form.recipientType === 'specific' && form.specificUsers.length === 0) {
      next.recipients = 'Pick at least one person.';
    }
    if (form.recipientType === 'plans' && form.planIds.length === 0) {
      next.recipients = 'Pick at least one plan.';
    }
    // An action URL that isn't an in-app path sends the member nowhere.
    if (upTo >= 2 && form.when !== 'now') {
      const at = new Date(form.sendAt);
      if (!form.sendAt || Number.isNaN(at.getTime())) next.when = 'Pick a day and time.';
      else if (at.getTime() < Date.now() - 60000) next.when = 'Pick a time from now on.';
    }
    const url = form.actionUrl?.trim();
    if (url && !url.startsWith('/')) next.actionUrl = 'Must be an in-app path starting with "/".';
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  /** Later, repeating, pinned or an edit: the database keeps and sends it (0294). */
  const viaDatabase = ready294 && (form.when !== 'now' || form.pin || !!form.editId);
  const saveInDatabase = async () => {
    const saved = await saveAnnouncement({
      id: form.editId, title: form.title.trim(), message: form.message.trim(), type: form.notificationType,
      image_url: form.imageUrl?.trim() || null, action_url: form.actionUrl?.trim() || null,
      audience: form.recipientType, plan_ids: form.planIds, user_ids: form.specificUsers, channel: where,
      send_at: form.when === 'now' ? null : new Date(form.sendAt).toISOString(),
      repeat: form.when === 'repeat' ? form.repeat : 'once', pin: form.pin, pin_until: form.pin && form.pinUntil ? form.pinUntil : null,
      send_now: form.when === 'now',
    });
    showSuccessToast(form.when === 'now' ? (form.pin ? 'Sent and pinned on Today.' : 'Sent.')
      : saved.repeat === 'once' ? 'Scheduled. It is in Waiting to send.' : 'Repeating. It is in Waiting to send until you stop it.');
  };

  const handleSendNotification = async () => {
    setSending(true);
    try {
      if (viaDatabase) {
        await saveInDatabase();
        setShowSendModal(false);
        setForm(EMPTY_FORM);
        setErrors({});
        await Promise.all([load(), loadWaiting()]);
        return;
      }
      if (where !== 'inbox') {
        // The chat first: if it refuses, nothing has gone out yet and the owner can try again.
        const posted = await announceInChat(form.title.trim(), form.message.trim());
        if (/https?:\/\//i.test(form.message)) askLinkPreview(posted.id);
      }
      if (where === 'chat') {
        showSuccessToast('Posted in the gym chat.');
        setShowSendModal(false);
        setForm(EMPTY_FORM);
        setErrors({});
        return;
      }
      const { recipients, recipientIds } = await broadcastNotification({
        audience: form.recipientType,
        userIds: form.specificUsers,
        planIds: form.planIds,
        type: form.notificationType,
        title: form.title.trim(),
        message: form.message.trim(),
        actionUrl: form.actionUrl?.trim() || null,
        imageUrl: form.imageUrl?.trim() || null,
      });

      // The rows are already written; these are the alerts on top. Never fatal —
      // a broadcast to 200 people must not report failure because one of them
      // has a dead push endpoint.
      await pushToMany(recipientIds, {
        type: (['booking', 'payment', 'membership', 'event'] as const).includes(
          form.notificationType as 'booking' | 'payment' | 'membership' | 'event'
        )
          ? (form.notificationType as 'booking' | 'payment' | 'membership' | 'event')
          : 'system',
        title: form.title.trim(),
        message: form.message.trim(),
        actionUrl: form.actionUrl?.trim() || undefined,
      });

      showSuccessToast(`Sent to ${recipients} ${recipients === 1 ? 'person' : 'people'}${where === 'both' ? ' and posted in the gym chat' : ''}.`);
      setShowSendModal(false);
      setForm(EMPTY_FORM);
      setErrors({});
      await load();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : 'Failed to send notification');
    } finally {
      setSending(false);
    }
  };

  /**
   * Recall: deletes the rows this broadcast wrote.
   *
   * Honest about its limits — it clears the message from everyone's inbox, but a
   * push alert that already reached a phone is gone from our reach entirely.
   * The confirmation says so rather than implying the message was unsent.
   */
  const recall = async (why?: string) => {
    if (!toRecall) return;
    try {
      // Reports what was actually removed, not what we asked to remove — RLS
      // filters silently and a zero-row DELETE is not an error.
      const removed = await recallBroadcast(toRecall.ids);
      if (why) await recordReason({ action: 'announcement.recalled', subjectType: 'announcement', subjectId: null,
        summary: `Recalled “${toRecall.title}” from ${removed} inbox${removed === 1 ? '' : 'es'}`, reason: why });
      showSuccessToast(`Removed from ${removed} inbox${removed === 1 ? '' : 'es'}.`);
      setToRecall(null);
      await load();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : 'Could not recall that broadcast');
    }
  };

  // Select-many (2026-10-04): recall several, or all of them, at once.
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkRecall, setBulkRecall] = useState(false);
  const togglePick = (key: string) => setPicked((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const pickedRows = recent.filter((b) => picked.has(b.key));
  const recallMany = async (why?: string) => {
    try {
      const removed = await recallBroadcast(pickedRows.flatMap((b) => b.ids));
      if (why) await recordReason({ action: 'announcement.recalled', subjectType: 'announcement', subjectId: null,
        summary: `Recalled ${pickedRows.length} announcement${pickedRows.length === 1 ? '' : 's'}: ${pickedRows.map((b) => b.title).join(', ')}`.slice(0, 300), reason: why });
      showSuccessToast(`Recalled ${pickedRows.length} announcement${pickedRows.length === 1 ? '' : 's'} from ${removed} inbox${removed === 1 ? '' : 'es'}.`);
      setBulkRecall(false); setPicked(new Set()); setSelecting(false);
      await load();
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : 'Could not recall those');
    }
  };

  const visibleHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return recent;
    return recent.filter(
      (n) => n.title.toLowerCase().includes(q) || n.message.toLowerCase().includes(q) || n.type.toLowerCase().includes(q)
    );
  }, [recent, historySearch]);

  /** Rows that fit the list's own box — the page never scrolls (2026-10-12). */
  const fit = useFitRows(8);
  const paged = usePaged(visibleHistory, fit.perPage);
  const sel = recent.find((b) => b.key === selKey) ?? visibleHistory[0] ?? null;

  const filteredPeople = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) => p.name.toLowerCase().includes(q));
  }, [people, peopleSearch]);

  /* Stats describe the broadcasts below, not the whole notifications table. */
  const broadcastStats = useMemo(() => {
    const delivered = recent.reduce((sum, b) => sum + b.recipients, 0);
    const read = recent.reduce((sum, b) => sum + b.readCount, 0);
    return {
      count: recent.length,
      delivered,
      readRate: delivered > 0 ? Math.round((read / delivered) * 100) : null,
    };
  }, [recent]);

  // "5m ago" counted from when the page opened (a lazy initialiser keeps render pure).
  const [renderedAt] = useState(() => Date.now());
  const timeAgo = (iso: string) => {
    const mins = Math.floor((renderedAt - new Date(iso).getTime()) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    return `${Math.floor(hrs / 24)}d ago`;
  };

  const openComposer = (template?: typeof TEMPLATES[number]) => {
    setForm(template ? { ...EMPTY_FORM, notificationType: template.type, title: template.title, message: template.message, actionUrl: template.actionUrl } : EMPTY_FORM);
    setErrors({});
    setStep(0);
    setShowSendModal(true);
  };
  const editWaiting = (a: WaitingAnnouncement) => {
    setForm({
      ...EMPTY_FORM, editId: a.id, recipientType: a.audience as RecipientType, planIds: a.plan_ids ?? [], specificUsers: a.user_ids ?? [],
      notificationType: (['info', 'event', 'system', 'payment', 'achievement'].includes(a.type) ? a.type : 'system') as NotificationType,
      title: a.title, message: a.message, actionUrl: a.action_url ?? '', imageUrl: a.image_url ?? '', where: a.channel,
      when: a.repeat !== 'once' ? 'repeat' : a.status === 'draft' ? 'now' : 'later', repeat: a.repeat === 'monthly' ? 'monthly' : 'weekly',
      sendAt: a.send_at ? toLocalInput(a.send_at) : tomorrowNine(), pin: a.pin, pinUntil: a.pin_until ?? '',
    });
    setErrors({});
    setStep(1);
    setShowSendModal(true);
  };
  const actOn = async (a: WaitingAnnouncement, act: 'send_now' | 'stop' | 'skip' | 'unpin') => {
    setActing(true);
    try {
      await announcementAction(a.id, act);
      showSuccessToast(act === 'send_now' ? 'Sent.' : act === 'stop' ? 'Stopped. Nothing more will be sent.' : act === 'skip' ? 'Skipped. Nothing was sent.' : 'Unpinned from Today.');
      await Promise.all([load(), loadWaiting()]);
    } catch (err) {
      showErrorToast(err instanceof Error ? err.message : 'Could not do that');
    } finally {
      setActing(false);
    }
  };
  const best = recent.filter((b) => b.recipients > 0).sort((a, b) => b.readCount / b.recipients - a.readCount / a.recipients)[0];
  const TYPE_ICON: Record<string, typeof Bell> = { info: Info, event: CalendarDays, system: Megaphone, payment: Banknote, achievement: Trophy };
  const audiences = (['all_members', 'all_trainers', 'everyone', 'specific', 'free_tier', 'paid', 'plans'] as RecipientType[])
    .filter((type) => !['free_tier', 'paid', 'plans'].includes(type) || planCounts.free_tier !== null);

  /** The member's phone, live: the alert on the lock screen, and the message in their inbox. */
  const phone = (
    <div className="rounded-[28px] p-3 mx-auto w-full max-w-[290px]" data-phone-preview
      style={{ background: 'var(--surface-solid, #161622)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.12)', boxShadow: '0 24px 48px -24px rgba(0,0,0,0.6)' }}>
      <p className="text-center text-[22px] font-semibold text-white mt-2 tabular-nums">9:41</p>
      <p className="text-center text-[11.5px]" style={{ color: MUTED }}>On their lock screen</p>
      <div className="rounded-2xl p-2.5 mt-3 flex items-start gap-2.5" style={{ background: 'rgba(255,255,255,0.08)', backdropFilter: 'blur(8px)' }}>
        <span className="w-7 h-7 rounded-lg grid place-items-center flex-none" style={{ background: 'var(--color-primary)' }}><Smartphone size={13} style={{ color: '#fff' }} /></span>
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-white truncate">{form.title || 'Your title'}</p>
          <p className="text-[11.5px] line-clamp-2" style={{ color: SECOND }}>{form.message || 'Your message'}</p>
        </div>
      </div>
      <p className="text-center text-[11.5px] mt-4" style={{ color: MUTED }}>In their inbox</p>
      <div className="rounded-2xl overflow-hidden mt-2" style={{ background: '#15112A', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
        {form.imageUrl && <img src={form.imageUrl} alt="" className="w-full object-cover" style={{ aspectRatio: '16 / 9' }} />}
        <div className="p-3">
          <p className="text-[13px] font-semibold text-white">{form.title || 'Your title'}</p>
          <p className="text-[12px] mt-1 leading-snug" style={{ color: SECOND }}>{form.message || 'Say what is happening and what they should do.'}</p>
          {form.actionUrl && (
            <p className="text-[11.5px] mt-2 font-semibold" style={{ color: '#FBBF24' }}>
              Tap opens: {ANNOUNCEMENT_DESTINATIONS.find((d) => d.path === form.actionUrl)?.label ?? form.actionUrl}
            </p>
          )}
        </div>
      </div>
      <p className="text-center text-[11.5px] mt-3 mb-1" style={{ color: MUTED }}>
        To {plannedRecipients} {plannedRecipients === 1 ? 'person' : 'people'}
      </p>
    </div>
  );

  const rail = (
    <>
      {ready294 && <WaitingAnnouncements items={waiting} busy={acting} onEdit={editWaiting} onAction={(a, act) => void actOn(a, act)} />}
      <RailCard icon={Sparkles} title="Quick send" sub="Start from a message — fill in the [brackets], check, send.">
        {TEMPLATES.map((t) => {
          const Icon = TYPE_ICON[t.type] ?? Bell;
          return (
            <button key={t.label} type="button" onClick={() => openComposer(t)} aria-label={`Quick send: ${t.label}`}
              className="h-12 px-3 rounded-xl flex items-center gap-3 text-left text-[14px] text-white transition-colors hover:bg-white/[0.04]"
              style={{ border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)', background: 'rgba(255,255,255,0.015)' }} data-quick-send={t.label}>
              <Icon size={17} style={{ color: '#C4B5FD' }} className="flex-none" />
              <span className="flex-1 truncate">{t.label}</span>
            </button>
          );
        })}
      </RailCard>
    </>
  );

  return (
    <div className="rd-fit" data-announcements>
      {/* Announcements and Events are one section — what the gym has told its members. The records stay
          in two tables: an announcement is a message with no date, an event is a date with a message. */}
      {/* The owner's layout (2026-12-08): the four figures in the header, the sends on the left, the one you
          picked in the middle (its words, how it landed, who it went to), what waits and quick sends on the right. */}
      <RdHeader title="Announcements"
        subtitle={<span className="inline-flex items-center gap-1.5">Tell your members and coaches what is happening, in their inbox and on their phone.
          <span tabIndex={0} aria-label="Inbox and phone" data-announce-tip className="inline-grid place-items-center cursor-help" style={{ color: MUTED }}
            data-tip="Inbox and phone: the message always lands in each person's inbox in the app. It also buzzes the phones of people who installed the app and left that kind on. A buzz cannot be taken back, so Recall only clears the inbox.">
            <Info size={14} /></span></span>}
        tabs={COMMS_TABS} tabsAtEnd
        actions={<>
          {/* Scoped to the sends listed below: a read rate over "everything ever" is a different number. */}
          <HeadStat label="Recent sends" value={broadcastStats.count} sub="The last 20 sends" />
          <HeadStat label="People reached" value={broadcastStats.delivered.toLocaleString('en-PH')} sub="Inboxes written" />
          {/* NULL when nothing has been sent, never 0%, which would read as "nobody opened it". */}
          <HeadStat label="Opened" value={broadcastStats.readRate == null ? '—' : `${broadcastStats.readRate}%`} sub="Of everyone reached" />
          <HeadStat tone="amber" label="Best opened" value={best ? `${Math.round((best.readCount / best.recipients) * 100)}%` : '—'}
            sub={best ? best.title : 'Nothing sent yet'} />
          <RdButton icon={Settings2} onClick={() => setSetOpen(true)} data-announce-settings>Settings</RdButton>
          <RdButton variant="primary" icon={Send} onClick={() => openComposer()}>Send announcement</RdButton>
        </>} />
      {/* Everything that changes this page in one window (owner, 2026-12-08): the switches for Events and the gym chat
          (where an announcement can go), then Settings, Announcements: what is announced for you, pins and repeats. */}
      <FeatureSwitchesWindow open={setOpen} onClose={() => setSetOpen(false)} title="Announcement settings" keys={['events', 'gym_chat']} data-announce-settings-window>
        <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--a-border)' }}>
          <b style={{ fontSize: 13 }}>Announcements</b>
          <p className="a-sub" style={{ margin: '2px 0 6px' }}>What is announced for you when your schedule changes, and how pins and repeats work. The same as Settings, Announcements.</p>
          {setOpen && <AnnouncementSettings />}
        </div>
      </FeatureSwitchesWindow>

      <FitBody rail={rail}>
        <div className="grid gap-4 rd-fit-fill" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', display: 'grid' }} data-annc-halves>
        <RdCard className="overflow-hidden rd-fit-fill" data-sent>
          <div className="flex items-center gap-3 flex-wrap px-4 py-3" style={{ borderBottom: LINE }}>
            <Bell size={18} style={{ color: '#C4B5FD' }} />
            <h2 className="text-[16px] font-semibold text-white">Sent announcements</h2>
            <span className="text-[12.5px]" style={{ color: MUTED }}>last 20 sends</span>
            <span className="flex-1" />
            <div className="w-[200px]"><SearchField value={historySearch} onChange={setHistorySearch} placeholder="Search sent" label="Search sent announcements" /></div>
            {recent.length > 0 && !selecting && <RdButton size="sm" variant="ghost" icon={CheckSquare} onClick={() => setSelecting(true)}>Select</RdButton>}
          </div>
          {selecting && (
            <div className="px-4 pt-3">
              <BulkBar count={picked.size} total={recent.length}
                onAll={() => setPicked(new Set(recent.map((b) => b.key)))}
                onClear={() => setPicked(new Set())}
                onDone={() => { setSelecting(false); setPicked(new Set()); }}
                action={() => setBulkRecall(true)} actionLabel={`Recall ${picked.size || ''}`.trim()} />
            </div>
          )}
          <RdTable boxRef={fit.ref} head={[...(selecting ? [''] : []), 'Announcement', 'Opened', { label: '', align: 'right' }]}
            empty={visibleHistory.length === 0 ? (
              <EmptyBlock icon={Bell} compact
                title={recent.length === 0 ? 'Nothing sent yet' : 'No announcement matches that'}
                body={recent.length === 0 ? 'An announcement lands in every recipient’s inbox and pushes an alert to installed phones.' : 'Try a different search.'}
                action={recent.length === 0 ? <RdButton variant="primary" icon={Plus} onClick={() => openComposer()}>Send one</RdButton> : undefined} />
            ) : undefined}>
            {paged.visible.map((notif) => {
              const pct = notif.recipients > 0 ? Math.round((notif.readCount / notif.recipients) * 100) : 0;
              const Icon = TYPE_ICON[notif.type] ?? Bell;
              return (
                <Tr key={notif.key} onClick={() => setSelKey(notif.key)} aria-selected={sel?.key === notif.key}
                  style={{ height: visibleHistory.length > paged.perPage ? fit.rowHeight : undefined,
                    background: picked.has(notif.key) || sel?.key === notif.key ? 'color-mix(in srgb, var(--color-primary) 10%, transparent)' : undefined }} data-sent-row>
                  {selecting && (
                    <Td className="w-10">
                      <input type="checkbox" className="accent-[var(--color-primary)]" checked={picked.has(notif.key)} onChange={() => togglePick(notif.key)} aria-label={`Select ${notif.title}`} />
                    </Td>
                  )}
                  <Td>
                    <span className="flex items-center gap-3 min-w-0">
                      {notif.imageUrl
                        ? <img src={notif.imageUrl} alt="" className="w-10 h-10 rounded-xl object-cover flex-none" />
                        : <IconTile icon={Icon} size={40} tone={notif.type === 'payment' || notif.type === 'event' ? 'amber' : 'violet'} />}
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold text-white truncate">{notif.title}</span>
                        {/* Who, not just how many: a name for one or two, the first and a count beyond that. */}
                        <span className="block text-[12.5px] truncate" style={{ color: MUTED }} data-sent-to>To {whoLine(notif, names)} · {timeAgo(notif.sentAt)}</span>
                      </span>
                    </span>
                  </Td>
                  <Td>
                    {/* The number that says whether it landed. */}
                    <span className="flex items-center gap-2 w-[110px]">
                      <span className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.07)' }}>
                        <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-primary)' }} />
                      </span>
                      <span className="text-[12.5px] tabular-nums w-10 text-right" style={{ color: notif.readCount > 0 ? '#C4B5FD' : MUTED }}>{pct}%</span>
                    </span>
                    <span className="block text-[12px] mt-0.5" style={{ color: MUTED }}>{notif.readCount} opened</span>
                  </Td>
                  <Td align="right">
                    {/* Recall clears it from every inbox; a push that already arrived stays, and the dialog says so. */}
                    <button type="button" onClick={(e) => { e.stopPropagation(); setToRecall(notif); }} aria-label={`Recall ${notif.title}`} data-tip="Recall — clears it from every inbox"
                      className="w-9 h-9 rounded-xl grid place-items-center hover:bg-white/[0.06]" style={{ color: TONE.amber.fg, border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.1)' }}>
                      <Undo2 size={15} />
                    </button>
                  </Td>
                </Tr>
              );
            })}
          </RdTable>
          <TableFooter page={paged.page} perPage={paged.perPage} total={paged.total} noun="announcements" onPage={paged.setPage} />
          <Modal isOpen={!!whoFor} onClose={() => setWhoFor(null)} hideFooter size="lg" title={whoFor ? `Sent to — ${whoFor.title}` : 'Sent to'}
            subtitle={whoFor ? `${timeAgo(whoFor.sentAt)} — ${whoFor.type} · ${whoFor.readCount} of ${whoFor.recipients} opened it` : undefined}>
            {whoFor && (
              <div data-recipients style={{ maxHeight: '60vh', overflowY: 'auto' }}>
                <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                  {[...new Set(whoFor.recipientIds)].map((id) => {
                    const p = names[id];
                    const opened = whoFor.readIds.includes(id);
                    return (
                      <div key={id} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.07)' }} data-recipient>
                        <span className="w-8 h-8 rounded-full grid place-items-center text-[11px] font-bold flex-none" style={{ background: TONE.violet.bg, color: TONE.violet.fg }}>
                          {(p?.name ?? '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-white font-semibold truncate">{p?.name ?? 'Name could not be looked up'}</span>
                          <span className="block text-[12px]" style={{ color: MUTED }}>{p ? ROLE_WORD[p.role] ?? p.role : '—'}</span>
                        </span>
                        <span className="text-[12px] font-semibold" style={{ color: opened ? '#C4B5FD' : MUTED }}>{opened ? 'Opened' : 'Not yet'}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </Modal>
        </RdCard>
        <RdCard className="overflow-hidden rd-fit-fill" data-sent-detail>
          {!sel ? (
            <EmptyBlock icon={Bell} compact title="Nothing picked" body={recent.length === 0 ? 'Your first announcement shows here once it is sent.' : 'Pick an announcement on the left to see how it landed.'} />
          ) : (() => {
            const pct = sel.recipients > 0 ? Math.round((sel.readCount / sel.recipients) * 100) : 0;
            const ids = [...new Set(sel.recipientIds)];
            const Icon = TYPE_ICON[sel.type] ?? Bell;
            return (<>
              <div className="px-5 pt-5 pb-4 flex items-start gap-3" style={{ borderBottom: LINE }}>
                {sel.imageUrl
                  ? <img src={sel.imageUrl} alt="" className="w-12 h-12 rounded-xl object-cover flex-none" />
                  : <IconTile icon={Icon} size={48} tone={sel.type === 'payment' || sel.type === 'event' ? 'amber' : 'violet'} />}
                <div className="min-w-0 flex-1">
                  <h2 className="text-[16px] font-semibold text-white">{sel.title}</h2>
                  <p className="text-[12.5px] mt-0.5" style={{ color: MUTED }}>Sent {timeAgo(sel.sentAt)} · {sel.type}</p>
                  <p className="text-[13px] mt-2.5 leading-relaxed" style={{ color: SECOND, whiteSpace: 'pre-line' }} data-detail-message>{sel.message}</p>
                </div>
              </div>
              <div className="px-5 py-4 flex items-center gap-4 flex-wrap" style={{ borderBottom: LINE }}>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px]" style={{ color: SECOND }}><b className="text-white tabular-nums text-[18px] mr-1">{sel.readCount}</b> of {sel.recipients} opened it</p>
                  <span className="block h-1.5 rounded-full overflow-hidden mt-2" style={{ background: 'rgba(255,255,255,0.07)' }}>
                    <span className="block h-full rounded-full" style={{ width: `${pct}%`, background: 'var(--color-primary)' }} />
                  </span>
                </div>
                <RdButton size="sm" icon={Repeat} data-send-again
                  onClick={() => openComposer({ label: sel.title, type: (['info', 'event', 'system', 'payment', 'achievement'].includes(sel.type) ? sel.type : 'system') as NotificationType, title: sel.title, message: sel.message, actionUrl: '' })}>Send it again</RdButton>
                <RdButton size="sm" icon={Undo2} onClick={() => setToRecall(sel)}>Recall</RdButton>
              </div>
              <div className="px-5 pt-4 pb-2 flex items-center gap-2">
                <Users size={15} style={{ color: 'var(--color-primary-300)' }} />
                <h3 className="text-[13.5px] font-semibold text-white">Who it went to</h3>
                <span className="text-[12.5px]" style={{ color: MUTED }}>{ids.length}</span>
                <span className="flex-1" />
                <RdButton size="sm" variant="ghost" onClick={() => setWhoFor(sel)}>Open in a window</RdButton>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-4 flex flex-col gap-2 rd-fit-scroll" data-detail-recipients>
                {ids.map((id) => {
                  const p = names[id];
                  const opened = sel.readIds.includes(id);
                  return (
                    <div key={id} className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.07)' }}>
                      <Initials name={p?.name ?? '?'} size={30} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] text-white font-semibold truncate">{p?.name ?? 'Name could not be looked up'}</span>
                        <span className="block text-[12px]" style={{ color: MUTED }}>{p ? ROLE_WORD[p.role] ?? p.role : ''}</span>
                      </span>
                      <span className="text-[12px] font-semibold" style={{ color: opened ? 'var(--color-primary-300)' : MUTED }}>{opened ? 'Opened' : 'Not yet'}</span>
                    </div>
                  );
                })}
              </div>
            </>);
          })()}
        </RdCard>
        </div>
      </FitBody>

      {/* Compose: the steps on the left, the member's phone on the right, live. */}
      <Modal isOpen={showSendModal} onClose={() => setShowSendModal(false)} size="xl" title={form.editId ? 'Edit a waiting announcement' : 'Send an announcement'}
        subtitle="It lands in each person's inbox, and buzzes the phones of people who left that kind on."
        footer={<>
          <RdButton variant="ghost" onClick={() => (step > 0 ? setStep(step - 1) : setShowSendModal(false))}>{step > 0 ? 'Back' : 'Cancel'}</RdButton>
          {step < 2 ? (
            <RdButton variant="primary" onClick={() => { if (validate(step)) setStep(step + 1); }}>Next</RdButton>
          ) : (
            <RdButton variant="amber" icon={Send} disabled={sending} onClick={() => { if (validate()) void handleSendNotification(); }}>
              {sending ? 'Sending…' : form.editId && form.when !== 'now' ? 'Save changes' : form.when === 'later' ? 'Schedule it' : form.when === 'repeat' ? 'Start repeating'
                : where === 'chat' ? 'Post in the gym chat' : `Send to ${plannedRecipients} ${plannedRecipients === 1 ? 'person' : 'people'}`}
            </RdButton>
          )}
        </>}>
        <ol className="flex gap-3 mb-6" aria-label="Steps">
          {STEPS.map((t, i) => (
            <li key={t} className="flex-1">
              <div className="h-1 rounded-full" style={{ background: i <= step ? '#8B5CF6' : 'rgba(255,255,255,0.1)' }} />
              <p className="text-[12px] mt-1 font-semibold" style={{ color: i === step ? '#fff' : SECOND }}>{i + 1}. {t}</p>
            </li>
          ))}
        </ol>
        <div className="grid gap-8 annc-compose" style={{ gridTemplateColumns: 'minmax(0, 1.4fr) minmax(0, 1fr)' }} data-compose>
          <div className="min-w-0 space-y-6">
            {step === 0 && (<>
              <div>
                <span className="block text-[13px] font-semibold text-white mb-1.5">Who gets it</span>
                <div className="grid grid-cols-3 gap-2">
                  {audiences.map((type) => {
                    const isActive = form.recipientType === type;
                    const Icon = type === 'all_members' ? Users : type === 'all_trainers' ? Dumbbell : type === 'everyone' ? Bell
                      : type === 'free_tier' ? UserMinus : type === 'paid' ? CreditCard : type === 'plans' ? Layers : User;
                    const count = type === 'specific' || type === 'plans' ? null
                      : type === 'free_tier' || type === 'paid' ? planCounts[type]
                      : audienceCounts[type as 'all_members' | 'all_trainers' | 'everyone'];
                    return (
                      <button key={type} type="button" onClick={() => setForm({ ...form, recipientType: type })} aria-pressed={isActive}
                        className="p-3 rounded-xl text-left transition-colors flex flex-col gap-1"
                        style={isActive ? { background: 'rgba(124,58,237,0.22)', border: '1px solid rgba(139,92,246,0.7)', color: '#EDE9FE' }
                          : { background: 'rgba(255,255,255,0.02)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)', color: SECOND }}>
                        <Icon size={17} />
                        <span className="text-[13px] font-semibold">{AUDIENCE_LABEL[type]}</span>
                        {/* The count you used to only discover after sending. */}
                        {count != null && <span className="text-[12px] tabular-nums" style={{ color: MUTED }}>{count} people</span>}
                      </button>
                    );
                  })}
                </div>
                {errors.recipients && <p className="text-[12.5px] mt-1.5" style={{ color: TONE.amber.fg }}>{errors.recipients}</p>}
              </div>
              {form.recipientType === 'free_tier' && (
                <p className="text-[12.5px]" style={{ color: MUTED }}>Members on your free plan, and members whose paid plan has lapsed. Frozen memberships are left out.</p>
              )}
              {form.recipientType === 'plans' && (
                <div className="flex flex-wrap gap-1.5" data-audience-plans>
                  {plans.map((p) => {
                    const on = form.planIds.includes(p.id);
                    return (
                      <button key={p.id} type="button" aria-pressed={on}
                        onClick={() => setForm({ ...form, planIds: on ? form.planIds.filter((x) => x !== p.id) : [...form.planIds, p.id] })}
                        className="text-[12.5px] font-semibold rounded-full px-3 h-8"
                        style={on ? { background: 'rgba(124,58,237,0.22)', color: '#EDE9FE', border: '1px solid rgba(139,92,246,0.7)' } : { color: SECOND, border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.1)' }}>
                        {p.name}
                      </button>
                    );
                  })}
                  <p className="w-full text-[12.5px]" style={{ color: MUTED }}>Members whose current plan is one of these and is still running.</p>
                </div>
              )}
              {form.recipientType === 'specific' && (
                <div>
                  <SearchField value={peopleSearch} onChange={setPeopleSearch} placeholder="Search people" />
                  <div className="rounded-xl max-h-48 overflow-y-auto mt-2" style={{ border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
                    {filteredPeople.length === 0 ? (
                      <p className="text-[12.5px] p-3 text-center" style={{ color: MUTED }}>{people.length === 0 ? 'No active members or coaches yet.' : 'Nobody matches that.'}</p>
                    ) : filteredPeople.map((p) => {
                      const checked = form.specificUsers.includes(p.id);
                      return (
                        <label key={p.id} className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-white/5">
                          <input type="checkbox" className="accent-[var(--color-primary)]" checked={checked}
                            onChange={() => setForm({ ...form, specificUsers: checked ? form.specificUsers.filter((id) => id !== p.id) : [...form.specificUsers, p.id] })} />
                          <Initials name={p.name} size={26} />
                          <span className="text-[13px] text-white flex-1 truncate">{p.name}</span>
                          <span className="text-[12px] capitalize" style={{ color: MUTED }}>{p.role === 'trainer' ? 'coach' : p.role}</span>
                        </label>
                      );
                    })}
                  </div>
                  <p className="text-[12px] mt-1" style={{ color: MUTED }}>{form.specificUsers.length} selected</p>
                </div>
              )}
            </>)}

            {step === 1 && (<>
              <div>
                <span className="block text-[13px] font-semibold text-white mb-1.5">Start from one</span>
                <div className="flex flex-wrap gap-1.5">
                  {TEMPLATES.map((t) => (
                    <button key={t.label} type="button"
                      onClick={() => setForm({ ...form, notificationType: t.type, title: t.title, message: t.message, actionUrl: t.actionUrl })}
                      className="h-8 px-3 rounded-full text-[12.5px] font-semibold"
                      style={form.title === t.title ? { background: 'rgba(124,58,237,0.22)', color: '#EDE9FE', border: '1px solid rgba(139,92,246,0.7)' } : { color: SECOND, border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.1)' }}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
              <RdField label="Kind" hint="Members can mute kinds in Settings, so pick honestly.">
                <RdSelect label="Kind" value={form.notificationType} onChange={(v) => setForm({ ...form, notificationType: v as NotificationType })} className="w-full">
                  <option value="info">Info</option>
                  <option value="event">Event</option>
                  <option value="system">Gym notice</option>
                  <option value="payment">Payment</option>
                  <option value="achievement">Achievement</option>
                </RdSelect>
              </RdField>
              <RdField label={`Title — ${form.title.length}/${TITLE_MAX}`} hint="Longer is cut off in the phone's notification shade.">
                <input value={form.title} maxLength={TITLE_MAX} onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Gym closed this Sunday" aria-label="Title" className={RD_INPUT} style={RD_INPUT_STYLE} />
              </RdField>
              {errors.title && <p className="text-[12.5px] -mt-2" style={{ color: TONE.amber.fg }}>{errors.title}</p>}
              <RdField label={`Message — ${form.message.length}/${MESSAGE_MAX}`}>
                <textarea value={form.message} maxLength={MESSAGE_MAX} rows={3} onChange={(e) => setForm({ ...form, message: e.target.value })}
                  placeholder="Say what is happening and what they should do." aria-label="Message" className={`${RD_INPUT} h-auto py-2.5 resize-none`} style={RD_INPUT_STYLE} />
              </RdField>
              {errors.message && <p className="text-[12.5px] -mt-2" style={{ color: TONE.amber.fg }}>{errors.message}</p>}
              <ImageField value={form.imageUrl ?? ''} onChange={(imageUrl) => setForm({ ...form, imageUrl })} kind="announcements"
                label="Picture" hint="Shown with the announcement in the member's inbox. The phone alert stays text-only." />
              {/* A list of the real destinations — the old free-text path was only checked after sending to everyone. */}
              <RdField label="When they tap it" hint="Optional. Most announcements need no link.">
                <RdSelect label="When they tap it" value={form.actionUrl ?? ''} onChange={(v) => setForm({ ...form, actionUrl: v })} className="w-full">
                  {ANNOUNCEMENT_DESTINATIONS.map((d) => <option key={d.path || 'none'} value={d.path}>{d.label}</option>)}
                </RdSelect>
              </RdField>
              {errors.actionUrl && <p className="text-[12.5px]" style={{ color: TONE.amber.fg }}>{errors.actionUrl}</p>}
            </>)}

            {/* The last step is the confirmation: a push cannot be taken back. */}
            {step === 2 && (
              <div className="space-y-3">
                {ready294 && (
                  <div data-announce-when>
                    <span className="block text-[13px] font-semibold text-white mb-1.5">When it goes</span>
                    <div className="grid grid-cols-3 gap-2">
                      {([['now', 'Now', 'As soon as you press the button.', Send], ['later', 'Later', 'Once, at the day and time you pick.', Clock],
                         ['repeat', 'Repeat', 'Every week or month until you stop it.', Repeat]] as const)
                        .filter(([k]) => k !== 'repeat' || repeatAllowed)
                        .map(([k, label, hint, Icon]) => {
                          const on = form.when === k;
                          return (
                            <button key={k} type="button" aria-pressed={on} data-when={k}
                              onClick={() => setForm({ ...form, when: k, sendAt: form.sendAt || tomorrowNine() })}
                              className="p-3 rounded-xl text-left transition-colors flex flex-col gap-1"
                              style={on ? { background: 'rgba(124,58,237,0.22)', border: '1px solid rgba(139,92,246,0.7)', color: '#EDE9FE' }
                                : { background: 'rgba(255,255,255,0.02)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)', color: SECOND }}>
                              <Icon size={17} />
                              <span className="text-[13px] font-semibold">{label}</span>
                              <span className="text-[12px]" style={{ color: MUTED }}>{hint}</span>
                            </button>
                          );
                        })}
                    </div>
                    {form.when !== 'now' && (
                      <div className="flex flex-wrap gap-3 mt-2.5 items-end">
                        <RdField label={form.when === 'repeat' ? 'First send' : 'Send on'}>
                          <input type="datetime-local" value={form.sendAt} min={`${todayKey()}T00:00`} aria-label="Send on"
                            onChange={(e) => setForm({ ...form, sendAt: e.target.value })} className={RD_INPUT} style={RD_INPUT_STYLE} data-send-at />
                        </RdField>
                        {form.when === 'repeat' && (
                          <RdField label="Then">
                            <RdSelect label="Repeat" value={form.repeat} onChange={(v) => setForm({ ...form, repeat: v as 'weekly' | 'monthly' })}>
                              <option value="weekly">Every week</option>
                              <option value="monthly">Every month</option>
                            </RdSelect>
                          </RdField>
                        )}
                      </div>
                    )}
                    {errors.when && <p className="text-[12.5px] mt-1.5" style={{ color: TONE.amber.fg }}>{errors.when}</p>}
                    {where !== 'chat' && (
                      <div className="flex flex-wrap items-center gap-3 mt-3" data-announce-pin>
                        <label className="flex items-center gap-2 text-[13px] text-white cursor-pointer">
                          <input type="checkbox" className="accent-[var(--color-primary)]" checked={form.pin}
                            onChange={(e) => setForm({ ...form, pin: e.target.checked })} />
                          <Pin size={14} /> Pin it at the top of Today
                        </label>
                        {form.pin && (
                          <label className="flex items-center gap-2 text-[12.5px]" style={{ color: SECOND }}>
                            until
                            <input type="date" value={form.pinUntil} min={todayKey()} aria-label="Pinned until"
                              onChange={(e) => setForm({ ...form, pinUntil: e.target.value })} className={RD_INPUT} style={{ ...RD_INPUT_STYLE, width: 160 }} />
                            {!form.pinUntil && <span style={{ color: MUTED }}>no end, until you unpin it</span>}
                          </label>
                        )}
                        {form.pin && <p className="w-full text-[12px]" style={{ color: MUTED }}>One announcement is pinned at a time. Pinning this one unpins the one before.</p>}
                      </div>
                    )}
                  </div>
                )}
                {chatOffered && (
                  <div data-announce-where>
                    <span className="block text-[13px] font-semibold text-white mb-1.5">Where it goes</span>
                    <div className="grid grid-cols-3 gap-2">
                      {WHERE.map((w) => {
                        const on = form.where === w.key;
                        const Icon = w.key === 'inbox' ? Inbox : w.key === 'chat' ? MessagesSquare : Bell;
                        return (
                          <button key={w.key} type="button" aria-pressed={on} onClick={() => setForm({ ...form, where: w.key })} data-where={w.key}
                            className="p-3 rounded-xl text-left transition-colors flex flex-col gap-1"
                            style={on ? { background: 'rgba(124,58,237,0.22)', border: '1px solid rgba(139,92,246,0.7)', color: '#EDE9FE' }
                              : { background: 'rgba(255,255,255,0.02)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)', color: SECOND }}>
                            <Icon size={17} />
                            <span className="text-[13px] font-semibold">{w.label}</span>
                            <span className="text-[12px]" style={{ color: MUTED }}>{w.hint}</span>
                          </button>
                        );
                      })}
                    </div>
                    {where !== 'inbox' && form.imageUrl && <p className="text-[12.5px] mt-1.5" style={{ color: MUTED }}>The picture shows in the inbox only, not in the chat.</p>}
                  </div>
                )}
                {where === 'chat' ? (
                  <div className="rounded-xl p-3.5 text-[13.5px] leading-relaxed" style={{ background: TONE.violet.bg, border: `1px solid ${TONE.violet.line}`, color: '#DDD6FE' }}>
                    Posted in the gym chat as a marked Announcement for everyone in it. Nothing goes to inboxes.
                  </div>
                ) : (
                <div className="rounded-xl p-3.5 text-[13.5px] leading-relaxed" style={{ background: TONE.violet.bg, border: `1px solid ${TONE.violet.line}`, color: '#DDD6FE' }}>
                  Goes to <b className="text-white">{plannedRecipients} {plannedRecipients === 1 ? 'person' : 'people'}</b>
                  {form.recipientType !== 'specific' ? ` (${AUDIENCE_LABEL[form.recipientType].toLowerCase()})` : ''}.
                  {' '}It lands in each one&rsquo;s in-app inbox and stays there. It also buzzes the phones of people who installed the app and left
                  &ldquo;{form.notificationType}&rdquo; notifications on. A buzz cannot be taken back once it arrives.
                  {where === 'both' ? ' It is also posted in the gym chat.' : ''}
                </div>
                )}
                <p className="text-[13px]" style={{ color: SECOND }}>The phone on the right is exactly what they will see.</p>
              </div>
            )}
          </div>
          <div className="min-w-0">{phone}</div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!toRecall}
        onClose={() => setToRecall(null)}
        onConfirm={(why) => void recall(why)} reason={REASON_FIELD}
        title="Recall announcement"
        message={
          toRecall
            ? `Delete “${toRecall.title}” from ${toRecall.ids.length} inbox${toRecall.ids.length === 1 ? '' : 'es'}? ` +
              `${toRecall.readCount} ${toRecall.readCount === 1 ? 'person has' : 'people have'} already opened it, and any push alert that reached a phone stays there — this only clears the in-app record.`
            : ''
        }
        confirmText="Recall"
        type="danger"
      />

      <ConfirmDialog
        isOpen={bulkRecall}
        onClose={() => setBulkRecall(false)}
        onConfirm={(why) => void recallMany(why)} reason={REASON_FIELD}
        title={`Recall ${pickedRows.length} announcement${pickedRows.length === 1 ? '' : 's'}`}
        message={`Delete them from ${pickedRows.reduce((n, b) => n + b.ids.length, 0)} inboxes in all. ` +
          `${pickedRows.reduce((n, b) => n + b.readCount, 0)} have already been opened, and push alerts that reached a phone stay there — this only clears the in-app record. It cannot be undone.`}
        confirmText="Recall all of them"
        type="danger"
      />
    </div>
  );
}
