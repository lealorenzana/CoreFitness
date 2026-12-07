import { exportToCSV } from '../utils/exportUtils';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import Modal from '../components/ui/Modal';
import DatePicker from '../components/ui/DatePicker';
import DeskBookCard from '../components/bookings/DeskBookCard';
import { Av, Pager } from './attendance/parts';
import './attendance/att.css';
import { todayKey, addDays, localDateKey } from '../utils/dates';
import { usePaged } from '../hooks/usePaged';
import { useFitRows } from '../hooks/useFitRows';
import {
  CheckCircle, XCircle, AlertTriangle, RotateCcw, CalendarDays, Hourglass, History, CalendarPlus,
  Search, CalendarRange, Download,
} from 'lucide-react';
import { showToast } from '../utils/toast';
import { recordReason, REASON_FIELD } from '../lib/api/reasons';
import { supabase } from '../lib/supabaseClient';
import { updateBookingStatus } from '../lib/api/bookings';
import { setPtSessionStatus } from '../lib/api/ptSessions';
import { notifyUser } from '../lib/api/notify';
import { loadBookingQueue, type QueueRow } from '../services/bookingQueueService';
import { sweepStaleRequests } from '../lib/api/bookings';
import BookingAttentionPanel from '../components/ui/BookingAttentionPanel';
import { getBookingRules, markAttendance, runBookingSweeps, type BookingRules } from '../lib/api/bookingRules';
import RepeatDialog from '../components/bookings/RepeatDialog';
import type { BookingStatus } from '../types/db';
import SkelRows from '../components/ui/SkelRows';
import SmallGroupDialog from '../components/bookings/SmallGroupDialog';
import { groupRules, type GroupRules } from '../lib/api/smallGroups';

/**
 * One approval queue for both booking kinds.
 *
 * Class bookings live in `bookings` (a member joining a scheduled class) and
 * personal training in `pt_sessions` (one member, one trainer, one slot). They
 * are separate tables for good reason — see migration 0015 — but they are the
 * same job for whoever is on the desk, so splitting them across two screens
 * would just mean two places to forget to look.
 *
 * Approval is a front-desk action. Trainers see requests for their own classes
 * read-only; RLS enforces that, this page is the other side of it.
 *
 * Row assembly and the pre-approval checks live in `bookingQueueService`.
 *
 * 2026-10-12: one table paged by what fits, the bulk bar above it, and a rail
 * with what needs chasing and who approves at this gym. Nothing scrolls the page.
 */

type BookingMode = 'instant' | 'coach' | 'desk' | 'coach_desk' | 'off';
const MODE_WORD: Record<BookingMode, string> = { instant: 'Instant', coach: 'Coach decides', desk: 'Desk decides', coach_desk: 'Coach, then desk', off: 'Off' };
/** Who decides, said as a sentence for the side card. */
const MODE_SAY: Record<BookingMode, string> = {
  instant: 'confirmed the moment a member books', coach: 'the coach decides · you see and remind',
  desk: 'you and the desk decide', coach_desk: 'the coach accepts, then you confirm', off: 'not booked in the app',
};

/** Statuses as the desk says them. */
const STATUS_BADGE: Record<BookingStatus, string> = {
  pending: 'Pending',
  approved: 'Confirmed',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

/**
 * How each decider is described to the admin.
 *
 * 'system' never reaches this map — an automatic expiry is worded as an event
 * rather than as an actor, because nobody decided anything.
 */
/** Who cancelled (0081's cancelled_by_role, set by cancel_booking() from the caller's own role). */
const CANCELLER_WORD: Record<string, string> = { member: 'the member', trainer: 'the coach', admin: 'admin', staff: 'front desk', system: 'the system' };
const DECIDER_WORD: Record<'admin' | 'staff' | 'trainer' | 'system', string> = {
  admin: 'admin',
  staff: 'front desk',
  trainer: 'their trainer',
  system: 'the system',
};

/**
 * `scope`: one kind only — Personal training's Sessions tab passes 'pt', the
 * Classes section's page 'class' (simplify, 2026-10-28). `embedded`: drawn
 * under Personal training's own title, so this page's title is left out.
 */
export default function Bookings({ scope, embedded = false }: { scope?: 'pt' | 'class'; embedded?: boolean } = {}) {
  const [rows, setRows] = useState<QueueRow[]>([]);
  const [filter, setFilter] = useState<'all' | BookingStatus>('all');
  const [kindFilter, setKindFilter] = useState<'all' | 'class' | 'pt'>(scope ?? 'all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<'approved' | 'rejected' | null>(null);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [toReverse, setToReverse] = useState<QueueRow | null>(null);
  /** The redesign's three views (2026-10-20): the days ahead, what waits, and everything before today. */
  const [view, setView] = useState<'day' | 'waiting' | 'history'>('day');
  const [today] = useState(() => todayKey());
  const [preset, setPreset] = useState<'today' | 'tomorrow' | 'week' | 'month' | 'pick'>('week');
  const [pickDay, setPickDay] = useState('');
  const [historyFrom, setHistoryFrom] = useState('');
  /** Bumped by the head's button: the desk-booking card reloads its lists. */
  const [bookOpen, setBookOpen] = useState(false);
  const range = preset === 'today' ? { from: today, to: today } : preset === 'tomorrow' ? { from: addDays(today, 1), to: addDays(today, 1) }
    : preset === 'week' ? { from: today, to: addDays(today, 6) } : preset === 'month' ? { from: today, to: addDays(today, 29) } : { from: pickDay || today, to: pickDay || today };

  // Declared before the handlers because `runBulk` reads it. It resolves either
  // way — the closure runs long after this line — but a handler referring to a
  // binding defined thirty lines below it is a trap for the next reader.
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    const day = (r: QueueRow) => (r.when ? localDateKey(r.when) : null);
    const inView = (r: QueueRow) => view === 'waiting' ? r.status === 'pending'
      : view === 'history' ? !!day(r) && day(r)! < today && day(r)! >= (historyFrom || addDays(today, -30))
        : !!day(r) && day(r)! >= range.from && day(r)! <= range.to;
    return rows.filter(
      (r) =>
        inView(r) &&
        (filter === 'all' || r.status === filter) &&
        (kindFilter === 'all' || r.kind === kindFilter) &&
        (!q ||
          r.memberName.toLowerCase().includes(q) ||
          r.title.toLowerCase().includes(q) ||
          (r.trainerName ?? '').toLowerCase().includes(q))
    );
  }, [rows, filter, kindFilter, search, view, today, historyFrom, range.from, range.to]).sort((a, b) => view === 'history'
    ? (b.when ?? '').localeCompare(a.when ?? '') : (a.when ?? '').localeCompare(b.when ?? ''));

  /** Rows that fit the queue's own box — the page never scrolls (2026-10-12). */
  const { ref: fitRef, perPage } = useFitRows(10);
  const paged = usePaged(visible, perPage);
  const navigate = useNavigate();
  /** Who approves, per kind (0180) — read so the rail can say it. Null before 0180. */
  const [modes, setModes] = useState<{ class: BookingMode; pt: BookingMode } | null>(null);
  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.from('gym_settings').select('class_booking_approval, pt_booking_approval').maybeSingle();
      if (error || !data) return;
      const r = data as { class_booking_approval: BookingMode | null; pt_booking_approval: BookingMode | null };
      setModes({ class: r.class_booking_approval ?? 'coach', pt: r.pt_booking_approval ?? 'coach' });
    })();
  }, []);

  // Bulk selection deliberately spans the whole filtered queue, not just the
  // page you can see: "select all 20 pending" after a weekend should mean all
  // twenty, and silently meaning "the twelve on this page" is how a desk ends
  // up believing it cleared a queue it did not.
  /**
   * What the gym may do with a row (0203 — the database enforces the same):
   * "Coach approves" leaves every decision to an active coach; "Coach, then
   * desk" lets the gym confirm only what the coach accepted. No active coach →
   * the gym decides, so nothing is stranded.
   */
  const modeOf = (r: QueueRow): BookingMode => (modes ? modes[r.kind === 'class' ? 'class' : 'pt'] : 'desk');
  const gymMayApprove = (r: QueueRow) => !r.coachActive || (modeOf(r) !== 'coach' && (modeOf(r) !== 'coach_desk' || !!r.coachOkName));
  const gymMayReject = (r: QueueRow) => !r.coachActive || (modeOf(r) !== 'coach' && modeOf(r) !== 'coach_desk');
  const gymMayReverse = (r: QueueRow) => !r.coachActive || (modeOf(r) !== 'coach' && modeOf(r) !== 'coach_desk');
  /** Reminded this visit — the button says so instead of sending twice. */
  const [reminded, setReminded] = useState<Set<string>>(new Set());
  const remindCoach = async (r: QueueRow) => {
    if (!r.trainerId) return;
    await notifyUser({
      userId: r.trainerId, type: 'booking', title: 'A booking is waiting for you',
      message: `${r.memberName} asked for ${r.title}${r.when ? ' on ' + new Date(r.when).toLocaleString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}. Accept or decline it in the app.`,
      actionUrl: '/trainer/schedule', dedupe: `remind:${r.kind}:${r.id}:${todayKey()}`,
    }).then(() => { setReminded((s) => new Set(s).add(r.id)); showToast(`${r.trainerName ?? 'The coach'} was reminded`, 'success'); })
      .catch(() => showToast('The reminder could not be sent', 'error'));
  };
  const selectablePending = visible.filter((r) => r.status === 'pending' && gymMayApprove(r));
  const selectedPending = selectablePending.filter((r) => selected.has(r.id));
  const allSelected = selectablePending.length > 0 && selectedPending.length === selectablePending.length;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Reminds, escalates and expires requests nobody answered (0071).
      //
      // Here rather than only in pg_cron, because pg_cron is optional on this
      // deployment — so a member waiting on a trainer is told late at worst,
      // never not at all. It runs before the read so an expiry it performs is
      // already reflected in the queue below rather than appearing next visit.
      //
      // Never throws into the page: a failed sweep must not stop the queue
      // rendering, and the queue is what the admin came for.
      await sweepStaleRequests();
      // 0260: judge ended sessions and book what weekly repeats have not booked yet (pg_cron is optional).
      await runBookingSweeps();

      const { rows: queue } = await loadBookingQueue();
      setRows(queue);
      setSelected(new Set());
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load bookings', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  /** 0260: no-shows on at this gym (and not 'off') — only then is "came / didn't come" drawn. */
  const [marking, setMarking] = useState(false);
  const [bookingRules, setBookingRules] = useState<BookingRules | null>(null);
  const [repeatRow, setRepeatRow] = useState<QueueRow | null>(null);
  /** 0296: small groups, when the owner runs them; null hides the control. */
  const [smallGroups, setSmallGroups] = useState<GroupRules | null>(null);
  const [groupRow, setGroupRow] = useState<QueueRow | null>(null);
  const [detailRow, setDetailRow] = useState<QueueRow | null>(null);
  // The open details follow the list, so a decision made inside them shows at once.
  const detail = detailRow ? rows.find((r) => r.kind === detailRow.kind && r.id === detailRow.id) ?? detailRow : null;
  useEffect(() => { void groupRules().then((r) => setSmallGroups(r?.on ? r : null), () => undefined); }, []);
  useEffect(() => { void (async () => { const r = await getBookingRules(); setBookingRules(r); setMarking(!!r && r.noshowsOn && r.noshowMode !== 'off'); })(); }, []);
  /** The desk sets a repeat only where the owner lets it (0260): a booking that is still ahead and not already weekly. */
  const canRepeat = (r: QueueRow) => !!bookingRules?.repeatsOn && bookingRules.repeatWho.includes('desk') && !r.repeating
    && (r.status === 'approved' || r.status === 'pending') && !!r.when && new Date(r.when).getTime() > nowMs;
  const [nowMs] = useState(() => Date.now());
  /** 'hand': the coach or the desk taps who came, so the row keeps its buttons. Otherwise check-in or the coach marks. */
  const deskMarks = bookingRules?.noshowMode === 'hand';
  /** A 1-on-1 the coach marks ("the coach for 1-on-1"), still unmarked. */
  const coachToMark = (r: QueueRow) => r.kind === 'pt' && !r.attended && bookingRules?.noshowMode === 'auto_coach' && !!r.trainerId;
  const remindToMark = async (r: QueueRow) => {
    if (!r.trainerId) return;
    await notifyUser({
      userId: r.trainerId, type: 'booking', title: 'Mark who came',
      message: `Did ${r.memberName} come to ${r.title}${r.when ? ' on ' + new Date(r.when).toLocaleString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : ''}? Mark it in the app.`,
      actionUrl: '/trainer/schedule', dedupe: `mark:${r.kind}:${r.id}:${todayKey()}`,
    }).then(() => { setReminded((s) => new Set(s).add(r.id)); showToast(`${r.trainerName ?? 'The coach'} was reminded`, 'success'); })
      .catch(() => showToast('The reminder could not be sent', 'error'));
  };
  const canMark = (r: QueueRow) => marking && r.status === 'approved' && !!r.when && new Date(r.when).getTime() <= nowMs;
  const mark = async (r: QueueRow, came: boolean) => {
    setBusyId(r.id);
    const res = await markAttendance(r.kind, r.id, came);
    setBusyId('');
    if (!res.ok) { showToast(res.message, 'error'); return; }
    showToast(came ? `${r.memberName} came` : `${r.memberName} marked as a no-show`, 'success');
    setRows((rs) => rs.map((x) => (x.id === r.id && x.kind === r.kind ? { ...x, attended: came ? 'came' : 'no_show' } : x)));
  };

  /** The write plus the member's notification. Shared by single and bulk paths. */
  const applyDecision = async (row: QueueRow, decision: 'approved' | 'rejected') => {
    if (row.kind === 'pt') {
      await setPtSessionStatus(row.id, decision);
    } else {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Your session could not be verified. Please refresh.');
      await updateBookingStatus(row.id, decision, user.id);
    }

    // Telling the member is the whole point of the queue. Deliberately after the
    // status write: the decision is already committed, so a failure here cannot
    // leave the booking half-decided.
    const whenText = row.when
      ? new Date(row.when).toLocaleString('en-PH', {
          weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
        })
      : 'a time to be confirmed';

    await notifyUser({
      userId: row.memberId,
      type: 'booking',
      title: decision === 'approved' ? 'Booking confirmed' : 'Booking not approved',
      message:
        decision === 'approved'
          ? `${row.title} on ${whenText} is confirmed. See you there.`
          : `${row.title} on ${whenText} could not be approved. Ask the front desk for another slot.`,
      actionUrl: '/member/sessions',
    }).catch(() => {
      // The booking IS decided; only the notice failed. Saying "failed to update
      // booking" here would be a lie that sends staff to re-approve.
      showToast('Decision saved, but the member could not be notified', 'error');
    });
  };

  const decide = async (row: QueueRow, decision: 'approved' | 'rejected') => {
    setBusyId(row.id);
    try {
      await applyDecision(row, decision);
      showToast(decision === 'approved' ? 'Booking approved' : 'Booking rejected', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update booking', 'error');
    } finally {
      setBusyId('');
    }
  };

  /**
   * Reverses a decision already made.
   *
   * A mis-tap on Reject was final: nothing on this page could move a row out of
   * rejected, and the member just saw a refusal. `bookings_update_admin` and
   * `pt_sessions_update_frontdesk` both allow it, so the only thing missing was
   * the button.
   */
  const reverse = async (why?: string) => {
    const row = toReverse;
    if (!row) return;
    const next = row.status === 'approved' ? 'rejected' : 'approved';
    setBusyId(row.id);
    try {
      await applyDecision(row, next);
      if (why) await recordReason({ action: 'booking.reversed', subjectType: 'booking', subjectId: row.id,
        summary: `Changed ${row.memberName}'s booking to ${next}`, reason: why });
      showToast(`Changed to ${next}. The member has been told.`, 'success');
      setToReverse(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change that decision', 'error');
    } finally {
      setBusyId('');
    }
  };

  /**
   * Bulk decide. Sequential, not `Promise.all`: each one writes a row and sends
   * a notification, and firing twenty at once at a free-tier project is how you
   * get a partial failure nobody can untangle. Failures are counted and named
   * rather than aborting the rest.
   */
  const runBulk = async (why?: string) => {
    if (!bulk) return;
    const targets = visible.filter((r) => selected.has(r.id) && r.status === 'pending');
    setBulkRunning(true);
    let done = 0;
    const failed: string[] = [];
    for (const row of targets) {
      try {
        await applyDecision(row, bulk);
        done++;
      } catch {
        failed.push(row.memberName);
      }
    }
    setBulkRunning(false);
    setBulk(null);
    if (why && done > 0) {
      await recordReason({ action: 'booking.rejected', subjectType: 'booking', subjectId: null,
        summary: `Rejected ${done} booking${done === 1 ? '' : 's'}`, reason: why }).catch(() => {});
    }
    showToast(
      failed.length === 0
        ? `${done} booking${done === 1 ? '' : 's'} ${bulk}`
        : `${done} ${bulk}, ${failed.length} failed (${failed.slice(0, 3).join(', ')})`,
      failed.length === 0 ? 'success' : 'error'
    );
    await load();
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  // The kind this page is about (2026-11-14): Class bookings counts classes, Personal training counts 1-on-1.
  const scoped = scope ? rows.filter((r) => r.kind === scope) : rows;
  const pendingCount = scoped.filter((r) => r.status === 'pending').length;
  const bookedToday = scoped.filter((r) => r.status === 'approved' && r.when && localDateKey(r.when) === today);
  const weekRows = rows.filter((r) => r.kind === 'class' && r.when && localDateKey(r.when) >= today && localDateKey(r.when) <= addDays(today, 6) && r.seats);
  const seatsByClass = new Map<string, { t: number; c: number }>();
  for (const r of weekRows) seatsByClass.set(r.title + r.when, { t: r.seats!.taken, c: r.seats!.capacity });
  const seatT = [...seatsByClass.values()].reduce((a, x) => a + x.t, 0); const seatC = [...seatsByClass.values()].reduce((a, x) => a + x.c, 0);
  const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
  const dayTitle = (key: string) => {
    const [y, m, d] = key.split('-').map(Number);
    const base = new Date(y, m - 1, d).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
    return key === today ? `Today · ${base}` : key === addDays(today, 1) ? `Tomorrow · ${base}` : key === addDays(today, -1) ? `Yesterday · ${base}` : base;
  };
  const rangeLabel = range.from === range.to ? dayTitle(range.from) : `${dayTitle(range.from)} – ${dayTitle(range.to)}`;
  // The page's rows grouped by the day they happen, on this page of the list.
  const groups: { key: string; rows: QueueRow[] }[] = [];
  for (const r of paged.visible) {
    const k = r.when ? localDateKey(r.when) : 'none';
    const g = groups[groups.length - 1];
    if (g && g.key === k) g.rows.push(r); else groups.push({ key: k, rows: [r] });
  }
  const exportCsv = () => exportToCSV(visible.map((r) => ({
    Date: r.when ? localDateKey(r.when) : '', Time: r.when ? fmtTime(r.when) : '', Member: r.memberName, Booking: r.title, Coach: r.trainerName ?? '',
    Status: STATUS_BADGE[r.status],
    'Decided by': r.decidedByRole ? (r.decidedByRole === 'system' ? 'automatic' : `${r.decidedByName ?? DECIDER_WORD[r.decidedByRole]}`) : '',
  })), `bookings-${today}`, false, 'Bookings');

  /** The buttons a row offers, shared by the table and its details window. */
  const actions = (row: QueueRow, inDetail = false) => (
    row.status === 'pending' && !gymMayApprove(row) ? (
                              <button type="button" className="a-btn sm" disabled={reminded.has(row.id)} onClick={() => void remindCoach(row)} data-remind-coach
                                data-tip={`Send ${row.trainerName ?? 'the coach'} a reminder in the app`}>{reminded.has(row.id) ? 'Reminded' : 'Remind coach'}</button>
                            ) : row.status === 'pending' ? (
                              <span className="inline-flex gap-1">
                                <button type="button" className="a-btn violet sm" disabled={busyId === row.id} onClick={() => void decide(row, 'approved')}>{row.coachOkName ? 'Confirm' : 'Approve'}</button>
                                {gymMayReject(row) && <button type="button" className="a-btn ghost sm" aria-label="Reject" data-tip="Reject: the member is told" disabled={busyId === row.id} onClick={() => void decide(row, 'rejected')}><XCircle size={14} /></button>}
                              </span>
                            ) : canRepeat(row) || (smallGroups && row.kind === 'pt' && row.status === 'approved' && !!row.when && new Date(row.when).getTime() > nowMs) ? (
                              <span className="inline-flex gap-1">
                                {smallGroups && row.kind === 'pt' && (
                                  <button type="button" className="a-btn ghost sm" onClick={() => setGroupRow(row)} data-desk-group-btn data-tip="Make it a small group, add people, mark who paid">Group</button>
                                )}
                                {canRepeat(row) && <button type="button" className="a-btn ghost sm" disabled={busyId === row.id} onClick={() => setRepeatRow(row)} data-desk-repeat-btn
                                  data-tip="Book the same time every week">Repeat</button>}
                                {gymMayReverse(row) && (
                                  <button type="button" className="a-btn ghost sm" aria-label="Change decision" disabled={busyId === row.id} onClick={() => setToReverse(row)}
                                    data-tip="Change decision: make it rejected"><RotateCcw size={14} /></button>
                                )}
                              </span>
                            ) : canMark(row) && !inDetail && !deskMarks && coachToMark(row) ? (
                              <button type="button" className="a-btn sm" disabled={reminded.has(row.id)} onClick={() => void remindToMark(row)} data-remind-mark
                                data-tip={`Ask ${row.trainerName ?? 'the coach'} to mark it in the app`}>{reminded.has(row.id) ? 'Reminded' : 'Remind coach'}</button>
                            ) : canMark(row) && (deskMarks || inDetail) ? (
                              <span className="inline-flex gap-1 items-center" data-mark-buttons>
                                {inDetail && !deskMarks && <span className="a-sub" style={{ marginRight: 6 }}>Correct it:</span>}
                                <button type="button" className={`a-btn sm ${row.attended === 'came' ? 'violet' : 'ghost'}`} disabled={busyId === row.id || row.attended === 'came'}
                                  aria-label="Came" onClick={() => void mark(row, true)} data-tip={row.attended === 'no_show' ? 'They were here: undoes the no-show' : 'They came'}><CheckCircle size={14} /></button>
                                <button type="button" className={`a-btn sm ${row.attended === 'no_show' ? 'soft' : 'ghost'}`} disabled={busyId === row.id || row.attended === 'no_show'}
                                  aria-label="No-show" onClick={() => void mark(row, false)} data-tip="They did not come: your no-show rules apply"><XCircle size={14} /></button>
                              </span>
                            ) : (row.status === 'approved' || row.status === 'rejected') && gymMayReverse(row) ? (
                              <button type="button" className="a-btn ghost sm" aria-label="Change decision" disabled={busyId === row.id} onClick={() => setToReverse(row)}
                                data-tip={`Change decision: make it ${row.status === 'approved' ? 'rejected' : 'approved'}`}><RotateCcw size={14} /></button>
                            ) : null
  );

  const outcome = (row: QueueRow) => {
    if (row.cancelled) return (
      <span data-cancelled-why className="a-sub">Cancelled{row.cancelled.byRole ? ` by ${CANCELLER_WORD[row.cancelled.byRole] ?? row.cancelled.byRole}` : ''}
        {row.cancelled.reason ? `: ${row.cancelled.reason}` : ''}{row.cancelled.note ? ` (“${row.cancelled.note}”)` : ''}</span>
    );
    if (row.status === 'pending' && !gymMayApprove(row)) return <span data-waiting-coach className="a-sub" style={{ color: 'var(--a-p300)' }}>Waiting for {row.trainerName ?? 'the coach'} to decide</span>;
    if (row.coachOkName) return <span data-coach-ok className="a-sub" style={{ color: 'var(--a-p300)' }}>{row.coachOkName} accepted. Your turn to confirm</span>;
    if (row.decidedByRole) return (
      <span className="a-sub">{row.decidedByRole === 'system' && row.status === 'approved' ? 'Confirmed automatically: your gym books instantly'
        : row.decidedByRole === 'system' ? 'Expired: nobody answered in time'
          : `${row.status === 'approved' ? 'Accepted' : 'Declined'} by ${row.decidedByName ?? DECIDER_WORD[row.decidedByRole]}${row.decidedByName ? ` (${DECIDER_WORD[row.decidedByRole]})` : ''}`}</span>
    );
    return null;
  };

  return (
    <div className="att" data-bookings>
      <div className="a-head">
        {!embedded && <div className="min-w-0">
          <h1>{scope === 'class' ? 'Class bookings' : 'Bookings'}</h1>
          <p>{scope === 'class' ? 'Every class booking, by day' : 'Every class booking and 1-on-1, by day'}{modes ? <> · <span style={{ color: 'var(--a-p300)' }}>{scope === 'class' ? `${MODE_WORD[modes.class].toLowerCase()}` : `classes: ${MODE_WORD[modes.class].toLowerCase()} · 1-on-1: ${MODE_WORD[modes.pt].toLowerCase()}`}</span></> : ''}</p>
        </div>}
        <nav className="a-tabs" aria-label="Bookings views" data-rd-tabs>
          <button type="button" className={view === 'day' ? 'on' : ''} onClick={() => { setView('day'); setFilter('all'); }}><CalendarDays size={14} />By day</button>
          <button type="button" className={view === 'waiting' ? 'on' : ''} onClick={() => { setView('waiting'); setFilter('pending'); }} data-view="waiting"><Hourglass size={14} />Waiting <em>{pendingCount}</em></button>
          <button type="button" className={view === 'history' ? 'on' : ''} onClick={() => { setView('history'); setFilter('all'); }} data-view="history"><History size={14} />History</button>
        </nav>
        <button type="button" className="a-btn amber" onClick={() => setBookOpen(true)} data-book-open><CalendarPlus size={15} />Book for a member</button>
      </div>

      <div className="flex items-center gap-2 flex-none flex-wrap">
        <label className="a-input" style={{ flex: 1, maxWidth: 440, padding: '9px 13px' }}><Search size={15} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Member, class, coach or room…" aria-label="Search bookings" /></label>
        {view === 'day' && (<>
          {([['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['month', 'Next 30 days']] as const).map(([k, l]) => (
            <button key={k} type="button" className={`a-chip ${preset === k ? 'v' : ''}`} onClick={() => setPreset(k)}>{l}</button>
          ))}
          {/* One tap opens the calendar (the picker's own trigger, in the toolbar's look). */}
          <DatePicker value={preset === 'pick' ? range.from : ''} mode="future" bounds={{ today: addDays(today, -60), aheadDays: 60 + 120 }}
            triggerClassName={`a-btn ${preset === 'pick' ? 'soft' : ''} a-btn-tight`} triggerAriaLabel="Pick a date"
            triggerLabel={<><CalendarRange size={15} />{preset === 'pick' ? rangeLabel : 'Pick a date'}</>}
            onChange={(v) => { if (v) { setPickDay(v); setPreset('pick'); } }} />
        </>)}
        {view === 'history' && (
          <DatePicker value={historyFrom} mode="history" onChange={setHistoryFrom} triggerClassName="a-btn a-btn-tight" triggerAriaLabel="History from"
            triggerLabel={<><CalendarRange size={15} />{historyFrom ? `From ${dayTitle(historyFrom)}` : 'Last 30 days'}</>} />
        )}
        {!scope && <select className={`a-chip ${kindFilter !== 'all' ? 'on' : ''}`} value={kindFilter} onChange={(e) => setKindFilter(e.target.value as typeof kindFilter)} aria-label="Kind">
          <option value="all">Both kinds</option><option value="class">Classes</option><option value="pt">1-on-1</option>
        </select>}
        {view !== 'waiting' && (
          <select className={`a-chip ${filter !== 'all' ? 'on' : ''}`} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Status">
            <option value="all">Any status</option><option value="pending">Waiting</option><option value="approved">Confirmed</option><option value="rejected">Declined</option><option value="cancelled">Cancelled</option>
          </select>
        )}
        {view === 'history' && <button type="button" className="a-btn" style={{ padding: '7px 11px' }} onClick={exportCsv}><Download size={15} />Export</button>}
        {/* What the cards and the rail said that nothing else does (owner, 2026-11-27: no repeats). Waiting has its own
            tab count, a warning sits on its row, and Book for a member is the button above. */}
        <span className="bk-notes" data-booking-notes>
          <span data-booked-today><b>{bookedToday.length}</b> booked today</span>
          {scope !== 'pt' && seatC > 0 && <span><b>{Math.round((seatT / seatC) * 100)}%</b> of seats filled, next 7 days</span>}
          {modes && (
            <span data-who-decides>Who decides: {scope === 'class' ? MODE_SAY[modes.class] : scope === 'pt' ? MODE_SAY[modes.pt] : `classes, ${MODE_SAY[modes.class]}; 1-on-1, ${MODE_SAY[modes.pt]}`}
              {' '}<button type="button" className="a-link" onClick={() => navigate(`/settings?tab=bookings&focus=booking-approval${scope ? `-${scope}` : ''}`)}>Change</button></span>
          )}
        </span>
      </div>

      {/* The rail gets real room (an empty list left dead space while the rail scrolled): side by side when wide. */}
      {/* The list takes the whole width; the rail takes a column only while something requires attention. */}
      <div className="a-grid bk-grid" style={{ gridTemplateRows: 'minmax(0,1fr)', flex: 1, minHeight: 0 }}>
        <div className="a-card" style={{ padding: '6px 14px 12px' }} data-queue>
          {selectablePending.length > 0 && (
            <div className="flex items-center gap-3 py-2" style={{ borderBottom: '1px solid var(--a-border)' }} data-bulk>
              <label className="flex items-center gap-2 a-sub cursor-pointer">
                <input type="checkbox" className="accent-[var(--color-primary)]" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(selectablePending.map((r) => r.id)))} />
                Select all {selectablePending.length} pending
              </label>
              {selectedPending.length > 0 && (
                <>
                  <b style={{ fontSize: 12.5 }}>{selectedPending.length} selected</b>
                  <div className="ml-auto flex gap-2">
                    <button type="button" className="a-btn violet sm" onClick={() => setBulk('approved')}><CheckCircle size={13} />Approve selected</button>
                    <button type="button" className="a-btn soft sm" onClick={() => setBulk('rejected')}><XCircle size={13} />Reject selected</button>
                  </div>
                </>
              )}
            </div>
          )}
          {loading ? <SkelRows label="Loading bookings…" /> : (
            <div ref={fitRef} className="a-scroll" style={{ flex: 1 }} data-rd-table>
              {visible.length === 0 ? (
                <p className="a-sub text-center" style={{ padding: 30 }}>{rows.length === 0 ? 'No bookings yet. Members book from the phone app, or book one for them here.' : view === 'waiting' ? 'Nothing is waiting for a decision.' : 'Nothing matches — try another day or clear the search.'}</p>
              ) : groups.map((g) => (
                <div key={g.key}>
                  <div className="a-daygroup"><CalendarDays size={13} />{g.key === 'none' ? 'Not scheduled' : dayTitle(g.key)} <em>{g.rows.length}</em></div>
                  <table className="a-table" style={{ tableLayout: 'fixed' }}>
                    <colgroup><col style={{ width: 30 }} /><col style={{ width: '28%' }} /><col style={{ width: '30%' }} /><col style={{ width: '24%' }} /><col /></colgroup><tbody>
                    {g.rows.map((row) => {
                      const full = !!row.seats && row.seats.taken >= row.seats.capacity;
                      return (
                        <tr key={`${row.kind}-${row.id}`} data-booking-row tabIndex={0} style={{ cursor: 'pointer' }} data-tip="Open the details"
                          onClick={(e) => { if (!(e.target as HTMLElement).closest('button, input, a')) setDetailRow(row); }}
                          onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setDetailRow(row); }}>
                          <td>
                            {row.status === 'pending' && gymMayApprove(row) && (
                              <input type="checkbox" className="accent-[var(--color-primary)]" checked={selected.has(row.id)} onChange={() => toggle(row.id)} aria-label={`Select ${row.memberName}'s booking`} />
                            )}
                          </td>
                          <td><div className="a-who"><Av name={row.memberName} small /><div className="min-w-0"><b className="block truncate">{row.memberName}</b>
                            {row.warnings.length > 0 && <div className="a-sub truncate" style={{ color: 'var(--a-a300)' }} data-tip={row.warnings.map((w) => w.message).join(' · ')}><AlertTriangle size={11} className="inline" /> {row.warnings[0].message}</div>}</div></div></td>
                          <td><b className="block truncate">{row.title}</b>
                            <div className="a-sub truncate">{row.when ? fmtTime(row.when) : '—'}{row.trainerName ? ` · ${row.trainerName}` : ''}{row.seats ? <> · <span style={{ color: full ? 'var(--a-a300)' : undefined }}>{row.seats.taken}/{row.seats.capacity}</span></> : ' · 1-on-1'}{row.notes ? ` · “${row.notes}”` : ''}</div></td>
                          <td><span className={`a-pill ${row.status === 'approved' ? 'v' : row.status === 'pending' ? 'a' : ''}`}>{STATUS_BADGE[row.status]}</span>
                            {row.attended && <span className={`a-pill ${row.attended === 'no_show' ? 'a' : 'v'}`} style={{ marginLeft: 4 }} data-mark={row.attended}>{row.attended === 'no_show' ? 'No-show' : 'Came'}</span>}
                            {row.lateCancel && <span className="a-pill a" style={{ marginLeft: 4 }} data-late-cancel>Late cancel</span>}
                            {row.repeating && <span className="a-sub" style={{ marginLeft: 6 }} data-repeating>· weekly</span>}
                            {row.attended && row.attendedBy && <span className="a-sub" style={{ marginLeft: 6 }} data-marked-by>· by {row.attendedBy}</span>}
                            {canMark(row) && !deskMarks && coachToMark(row) && <div className="a-sub" style={{ color: 'var(--a-p300)' }} data-wait-mark>Waiting for {row.trainerName ?? 'the coach'} to mark</div>}
                            <div>{outcome(row)}</div></td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            {actions(row)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody></table>
                </div>
              ))}
            </div>
          )}
          {visible.length > 0 && (
            <div className="a-sub" style={{ paddingTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} data-rd-footer>
              <span>{(paged.page - 1) * paged.perPage + 1}–{Math.min(paged.total, paged.page * paged.perPage)} of {paged.total}{view === 'day' ? ` · ${rangeLabel}` : ''}{search.trim() ? ` · “${search.trim()}”` : ''}</span>
              <Pager page={paged.page} pages={paged.totalPages} onPage={paged.setPage} />
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflow: 'hidden' }} data-bookings-rail>
          {/* What nobody answered comes first: it is the urgent part of the rail. */}
          <BookingAttentionPanel onChanged={load} only={scope} />
        </div>
      </div>

      <Modal isOpen={!!detail} onClose={() => setDetailRow(null)} title="Booking details"
        subtitle={detail?.when ? `${dayTitle(localDateKey(detail.when))}, ${fmtTime(detail.when)}` : 'Not scheduled'} hideFooter size="md">
        {detail && (
          // .att: the page's tokens and buttons, since the window sits outside the page.
          <div className="att bkd" data-booking-detail>
            <div className="bkd-head">
              <Av name={detail.memberName} />
              <div className="min-w-0 flex-1">
                <b className="block truncate">{detail.memberName}</b>
                <span className="a-sub">{detail.title} · {detail.seats ? `${detail.seats.taken}/${detail.seats.capacity} seats` : '1-on-1'}{detail.trainerName ? ` with ${detail.trainerName}` : ''}</span>
              </div>
              <span className={`a-pill ${detail.status === 'approved' ? 'v' : detail.status === 'pending' ? 'a' : ''}`}>{STATUS_BADGE[detail.status]}</span>
            </div>
            <dl className="bkd-sum">
              <div><dt>Where it stands</dt><dd>{outcome(detail) ?? STATUS_BADGE[detail.status]}</dd></div>
              {detail.attended && <div><dt>Attendance</dt><dd>{detail.attended === 'no_show' ? 'No-show' : 'Came'}{detail.attendedBy ? `, marked by ${detail.attendedBy}` : ''}</dd></div>}
              <div><dt>Coach</dt><dd>{detail.trainerName ?? 'No coach'}</dd></div>
              <div><dt>Asked</dt><dd>{new Date(detail.requestedAt).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</dd></div>
              {(detail.lateCancel || detail.repeating) && <div><dt>Also</dt><dd>{[detail.lateCancel && 'Late cancel', detail.repeating && 'Repeats weekly'].filter(Boolean).join(' · ')}</dd></div>}
            </dl>
            {detail.notes && (
              <div className="bkd-note"><span className="a-sub">Their note</span><p data-booking-note>{detail.notes}</p></div>
            )}
            {detail.warnings.length > 0 && (
              <div className="bkd-warn"><AlertTriangle size={14} /><span>{detail.warnings.map((w) => w.message).join(' · ')}</span></div>
            )}
            <div className="bkd-foot">{actions(detail, true)}</div>
          </div>
        )}
      </Modal>

      <DeskBookCard open={bookOpen} onClose={() => setBookOpen(false)} onBooked={() => void load()} only={scope} />

      <ConfirmDialog
        isOpen={!!bulk}
        onClose={() => setBulk(null)}
        onConfirm={(why) => void runBulk(why)} reason={bulk === 'rejected' ? REASON_FIELD : undefined}
        title={bulk === 'approved' ? 'Approve selected' : 'Reject selected'}
        message={
          `${selectedPending.length} booking${selectedPending.length === 1 ? '' : 's'} will be ${bulk}, and every member is notified.` +
          (selectedPending.some((r) => r.warnings.length > 0)
            ? ` ${selectedPending.filter((r) => r.warnings.length > 0).length} of them carry a warning: a full class, a lapsed membership or a plan that doesn't cover it.`
            : '') +
          (bulkRunning ? ' Working…' : '')
        }
        confirmText={bulk === 'approved' ? 'Approve all' : 'Reject all'}
        type={bulk === 'approved' ? 'info' : 'warning'}
      />

      {smallGroups && <SmallGroupDialog sessionId={groupRow?.id ?? null} rules={smallGroups} onClose={() => { setGroupRow(null); void load(); }}
        title={groupRow ? `${groupRow.memberName} · ${groupRow.trainerName ?? 'Coach'}` : ''} />}
      <RepeatDialog rules={bookingRules} onClose={() => setRepeatRow(null)} onDone={() => { setRepeatRow(null); void load(); }}
        booking={repeatRow ? { kind: repeatRow.kind, id: repeatRow.id, title: `${repeatRow.memberName} · ${repeatRow.title}` } : null} />

      <ConfirmDialog
        isOpen={!!toReverse}
        onClose={() => setToReverse(null)}
        onConfirm={(why) => void reverse(why)} reason={REASON_FIELD}
        title="Change this decision"
        message={
          toReverse
            ? `Change ${toReverse.memberName}'s ${toReverse.title} from ${toReverse.status} to ${toReverse.status === 'approved' ? 'rejected' : 'approved'}? They will be notified again with the new outcome.`
            : ''
        }
        confirmText="Change it"
        type="warning"
      />
    </div>
  );
}
