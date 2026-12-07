import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, User, CreditCard, CalendarCheck, TrendingUp, CalendarClock, MessageSquare,
  Mail, Phone, MapPin, Cake, ShieldAlert, QrCode, FileCheck, Trash2, Banknote, Pause, Play, Ban, Copy, Download, ChevronDown,
} from 'lucide-react';
import { Initials } from './rd';
import DatePicker from './DatePicker';
import { todayKey, localDateKey, addDays, daysBetween } from '../../utils/dates';
import Badge from './Badge';
import { platformSuspendedIds } from '../../lib/api/platformSuspensions';
import { gymSwitchMarks } from '../../lib/api/gymSwitches';
import Button from './Button';
import { removeAvatarFor } from '../../lib/api/avatars';
import { listAccountStatusEvents, type AccountStatusEvent } from '../../lib/api/accountEvents';
import { getBalance, listLedger, ledgerLabel, type LedgerEntry } from '../../lib/api/points';
import {
  listAchievements, achievementProgress, progressFraction,
  type AchievementRow, type AchievementProgress,
} from '../../lib/api/achievements';
import { recordPayment } from '../../lib/api/payments';
import { memberProgramProgress, type ProgressDay } from '../../lib/api/programs';
import { memberRecords, recordValue, removeRecord, type MemberRecord } from '../../lib/api/records';
import { memberRoomsSummary } from '../../lib/api/rooms';
import { RESTORE_REASONS, memberStreak, restoreMemberStreak, type MemberStreak, type RestoreReason } from '../../lib/api/streak';
import {
  freezeMembership, unfreezeMembership, cancelMembership, changeMembershipPlan,
  freezesThisMonth, type MembershipActionDetail,
} from '../../lib/api/memberships';
import { listPlans } from '../../lib/api/membershipPlans';
import MembershipActionDialog from './MembershipActionDialog';
import ReasonDialog from './ReasonDialog';
import { recordReason } from '../../lib/api/reasons';
import { notifyUser } from '../../lib/api/notify';
import { bmi, bmiBand } from '../../lib/api/progress';
import { formatCheckInCode } from '../../utils/checkInCode';
import { formatDate, formatPhoneNumber } from '../../utils/formatters';
import { showToast } from '../../utils/toast';
import { supabase } from '../../lib/supabaseClient';
import { memberCoaching, STATUS_WORDS as COACHING_STATUS_WORDS, type CoachingRow } from '../../lib/api/coaching';
import { exportMemberData, downloadExport } from '../../lib/memberDataExport';
import { profileReport, fullDataReport, printReport, wordReport } from '../../lib/memberReport';
import { useBranding } from '../../hooks/useBranding';
import Popover from './Popover';
import CallButton from './CallButton';
import { loadMemberDetail, type MemberDetail } from '../../services/memberDetailService';
import { memberAgreements, type Agreement, type MemberAgreements } from '../../lib/api/termsAcceptance';
import { memberHouseRulesVersion } from '../../lib/api/houseRules';
import { memberPurchases, type Sale } from '../../lib/api/shop';
import { moduleOn, useGymModules } from '../../hooks/useGymModules';
import type { MembershipStatus, MembershipPlanRow } from '../../types/db';
import { realEmail } from '../../lib/api/logins';
import LoginSection from '../LoginSection';
import {
  getBookingPause, getBookingRecord, getBookingRules, liftBookingPause, listRepeats, stopRepeat,
  type BookingRules, type Pause as BookingPause, type RecordRow, type Repeat,
} from '../../lib/api/bookingRules';

/**
 * The whole of one member, on one screen.
 *
 * Before this, clicking a member did nothing: the roster showed six columns and
 * everything else the gym knew — every payment, every check-in, the emergency
 * contact, whether they had ever logged a workout — was only reachable by
 * cross-referencing four other pages.
 *
 * Every number here is read from Postgres. There is no placeholder branch: a
 * member with no measurements gets a sentence saying so, not a plausible 170cm.
 * (The unmounted modal this replaces shipped exactly that — 170 cm, 65 kg, BMI
 * 22.5, "48 workouts", three invented goals — for every member alive.)
 */

type TabId = 'overview' | 'membership' | 'attendance' | 'progress' | 'bookings' | 'notes';

const TABS: { id: TabId; label: string; icon: typeof User }[] = [
  { id: 'overview',   label: 'Overview',   icon: User },
  { id: 'membership', label: 'Membership', icon: CreditCard },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'progress',   label: 'Progress',   icon: TrendingUp },
  { id: 'bookings',   label: 'Bookings',   icon: CalendarClock },
  { id: 'notes',      label: 'Trainer notes', icon: MessageSquare },
];

/** Membership statuses map onto the design system's three tones, not five colours. */
const MEMBERSHIP_BADGE: Record<MembershipStatus, string> = {
  active: 'Active',
  pending: 'Pending',
  expired: 'Expired',
  frozen: 'Standard',
  cancelled: 'Cancelled',
};

const GENDER_LABEL: Record<string, string> = {
  male: 'Male',
  female: 'Female',
  prefer_not_to_say: 'Prefer not to say',
};

interface Props {
  memberId: string | null;
  onClose: () => void;
  /** Called after any write, so the roster behind the drawer stays in step. */
  onChanged: () => void | Promise<void>;
  /** In the page beside the roster (the View menu's Details pane), not sliding over it. */
  docked?: boolean;
  /** Opened from a member's request to pause or cancel (2026-12-07): start on Membership with that button marked. */
  focus?: 'freeze' | 'cancel' | null;
}

export default function MemberDetailDrawer({ memberId, onClose, onChanged, docked, focus = null }: Props) {
  const [detail, setDetail] = useState<MemberDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>(focus ? 'membership' : 'overview');
  /** 0226: Core Fitness suspended this person — shown as a fact, never with the reason. */
  const [byPlatform, setByPlatform] = useState(false);
  /** 0227: switching in from another gym, or switched out to one. */
  const [switchMark, setSwitchMark] = useState<'in' | 'out' | null>(null);
  useEffect(() => {
    if (!memberId) return;
    void (async () => { setByPlatform((await platformSuspendedIds()).has(memberId)); })();
    void (async () => {
      const s = await gymSwitchMarks();
      setSwitchMark(s.switchingIn.has(memberId) ? 'in' : s.switchedOut.has(memberId) ? 'out' : null);
    })();
  }, [memberId]);

  const load = useCallback(async () => {
    if (!memberId) return;
    setLoading(true);
    setError(null);
    try {
      setDetail(await loadMemberDetail(memberId));
    } catch (err) {
      setDetail(null);
      setError(err instanceof Error ? err.message : 'That member record could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  // A different member resets the drawer — decided during render (compare
  // with the member last shown), not in an effect, so there is no extra pass.
  const [shownFor, setShownFor] = useState(memberId);
  if (shownFor !== memberId) {
    setShownFor(memberId);
    setTab(focus ? 'membership' : 'overview');
    setDetail(null);
  }

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  // Escape closes. A full-height panel over a table is easy to open by accident
  // from a mis-click on a row, so it needs the cheapest possible way out.
  useEffect(() => {
    if (!memberId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [memberId, onClose]);

  const refresh = async () => {
    await load();
    await onChanged();
  };

  const body = loading && !detail ? (
    <DrawerMessage onClose={onClose} text="Loading member record…" />
  ) : error ? (
    <DrawerMessage onClose={onClose} text={error} />
  ) : detail ? (
    <DrawerBody detail={detail} onClose={onClose} tab={tab} setTab={setTab} onRefresh={refresh} byPlatform={byPlatform} switchMark={switchMark} wide={!docked} focus={focus} />
  ) : null;

  // The Members View menu's Details pane (2026-11-27): the same record, beside the roster instead of over it.
  if (docked) {
    return (
      <aside className="a-card a-dock flex flex-col" aria-label="Details pane" data-member-pane>
        {memberId ? body : <p className="a-sub" style={{ padding: 18 }}>Pick a member to see them here.</p>}
      </aside>
    );
  }

  return createPortal(
    <AnimatePresence>
      {memberId && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[150]"
          />
          <motion.aside
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 260 }}
            className="fixed top-0 right-0 bottom-0 w-full max-w-[1140px] z-[150] flex flex-col shadow-2xl"
            style={{ background: 'var(--color-surface)', borderLeft: '1px solid var(--color-border)' }}
          >
            {body}
          </motion.aside>
        </>
      )}
    </AnimatePresence>,
    document.body
  );
}

function DrawerMessage({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <div className="flex-1 flex flex-col">
      <div className="p-5 flex justify-end">
        <button aria-label="Close" onClick={onClose} style={{ color: 'var(--color-text-muted)' }}><X size={20} /></button>
      </div>
      <div className="flex-1 flex items-center justify-center px-8 text-center text-sm"
        style={{ color: 'var(--color-text-muted)' }}>
        {text}
      </div>
    </div>
  );
}

/* ─────────────────────────── Body ─────────────────────────── */

function DrawerBody({
  detail, onClose, tab, setTab, onRefresh, byPlatform, switchMark, wide, focus,
}: {
  focus: 'freeze' | 'cancel' | null;
  /** The sliding drawer (owner, 2026-11-27): a side column of who they are; the docked pane stays one column. */
  wide: boolean;
  switchMark: 'in' | 'out' | null;
  detail: MemberDetail;
  /** 0226: Core Fitness suspended this person. */
  byPlatform: boolean;
  onClose: () => void;
  tab: TabId;
  setTab: (t: TabId) => void;
  onRefresh: () => Promise<void>;
}) {
  const { identity } = detail;
  const { profile, member } = identity;
  const fullName = `${profile.first_name} ${profile.last_name}`.trim();
  const current = detail.memberships[0] ?? null;
  const [photoUrl, setPhotoUrl] = useState<string | null>(profile.photo_url ?? null);
  const [removingPhoto, setRemovingPhoto] = useState(false);

  const removePhoto = async () => {
    setRemovingPhoto(true);
    try {
      await removeAvatarFor(profile.id);
      setPhotoUrl(null);
      showToast(`Removed ${profile.first_name}'s photo`, 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not remove that photo', 'error');
    } finally {
      setRemovingPhoto(false);
    }
  };

  const badges = (
    <>
      {current
        ? <Badge variant={MEMBERSHIP_BADGE[current.status]}>{current.status}</Badge>
        : <Badge variant="Inactive">no membership</Badge>}
      {profile.status !== 'active' && <Badge variant="Suspended">{profile.status.replace('_', ' ')}</Badge>}
      {switchMark === 'in' && <span data-switching-in data-tip="Their training history comes with them once you accept their request."><Badge variant="Pending">Switching in from another gym</Badge></span>}
      {switchMark === 'out' && <span data-switched-out data-tip="Their payments and visits stay here; their training went with them."><Badge variant="Inactive">Switched to another gym</Badge></span>}
      {byPlatform && <span data-platform-suspended-mark data-tip="Core Fitness suspended this account in every gym. Only Core Fitness can lift it."><Badge variant="Suspended">Suspended by Core Fitness</Badge></span>}
      {current?.membership_plans?.name && (
        <span className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>{current.membership_plans.name}</span>
      )}
    </>
  );
  const photo = (size: number) => (
    <div className="relative flex-shrink-0">
      <Initials name={fullName} photo={photoUrl} size={size} />
      {photoUrl && (
        <button onClick={removePhoto} disabled={removingPhoto} aria-label="Remove this member's photo"
          data-tip="Remove this member's photo"
          className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full flex items-center justify-center disabled:opacity-50"
          style={{ background: 'var(--color-surface)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.16)', color: 'var(--color-text-secondary)' }}>
          <Trash2 size={11} />
        </button>
      )}
    </div>
  );
  const close = <button aria-label="Close" onClick={onClose} className="md-icon"><X size={16} /></button>;
  const tabs = (
    <div className="md-tabs">
      {TABS.map((t) => {
        const Icon = t.icon;
        const active = tab === t.id;
        return (
          <button key={t.id} onClick={() => setTab(t.id)} aria-pressed={active} className={active ? 'on' : ''}>
            <Icon size={14} /> {t.label}
          </button>
        );
      })}
    </div>
  );
  const panel = (
    <div className="flex-1 min-h-0 overflow-y-auto p-5 scrollbar-thin scrollbar-thumb-dark-border">
      {tab === 'overview'   && <OverviewTab detail={detail} wide={wide} />}
      {tab === 'membership' && <MembershipTab detail={detail} onRefresh={onRefresh} focus={focus} />}
      {tab === 'attendance' && <AttendanceTab detail={detail} />}
      {tab === 'progress'   && <ProgressTab detail={detail} />}
      {tab === 'bookings'   && <BookingsTab detail={detail} />}
      {tab === 'notes'      && <NotesTab detail={detail} />}
    </div>
  );

  // The docked pane beside the roster: one column, as before.
  if (!wide) {
    return (
      <>
        <div className="p-5 flex items-start justify-between gap-3 flex-shrink-0" style={{ borderBottom: '1px solid var(--color-border)' }}>
          <div className="flex items-center gap-3 min-w-0">
            {photo(44)}
            <div className="min-w-0">
              <h2 className="text-[18px] font-semibold text-white truncate">{fullName}</h2>
              <div className="flex items-center gap-x-3 gap-y-1 mt-0.5 flex-wrap">{badges}</div>
            </div>
          </div>
          <div className="flex items-center gap-1 flex-shrink-0"><ExportMenu detail={detail} />{close}</div>
        </div>
        <FigureStrip detail={detail} />
        {tabs}
        {panel}
      </>
    );
  }

  // The drawer (owner, 2026-11-27, from the CRM reference): who they are on the left, the record on the right.
  return (
    <div className="md-wide" data-member-drawer-wide>
      <aside className="md-side" aria-label={`${fullName}, at a glance`}>
        <div className="md-who">
          {photo(72)}
          <h2>{fullName}</h2>
          <div className="flex items-center justify-center gap-x-2 gap-y-1 flex-wrap">{badges}</div>
        </div>
        <div className="md-quick">
          <button type="button" className="md-btn go" onClick={() => setTab('membership')} data-quick-pay><Banknote size={14} />Record payment</button>
          {profile.phone && <CallButton phone={profile.phone} name={profile.first_name} className="md-btn" />}
        </div>
        <div className="md-sect">
          <h3>Contact</h3>
          <SideField icon={Mail} label="Email" value={realEmail(profile.email)} copy />
          <SideField icon={Phone} label="Phone" value={profile.phone ? formatPhoneNumber(profile.phone) : null} copy />
          <SideField icon={MapPin} label="Address" value={member.address} />
          <SideField icon={QrCode} label="Check-in code" value={formatCheckInCode(profile.id)} copy mono />
        </div>
        <div className="md-sect">
          <h3>Emergency contact</h3>
          {member.emergency_contact_name || member.emergency_contact_phone ? (
            <>
              <SideField icon={User} label={member.emergency_contact_relationship || 'Name'} value={member.emergency_contact_name} />
              <SideField icon={Phone} label="Their phone" value={member.emergency_contact_phone ? formatPhoneNumber(member.emergency_contact_phone) : null} copy />
            </>
          ) : (
            // Called out, not three dashes: in a room full of heavy objects this is the blank that can matter.
            <p className="md-warn"><ShieldAlert size={14} />No emergency contact on file. Ask at their next visit and add it with Edit.</p>
          )}
        </div>
        <div className="md-sect">
          <h3>Membership</h3>
          <SideField icon={CreditCard} label="Plan" value={current?.membership_plans?.name ?? null} />
          <SideField icon={CalendarClock} label="Ends" value={current ? (current.never_expires ? 'Never expires' : current.expiry_date ? formatDate(current.expiry_date) : null) : null} />
          <SideField icon={CalendarCheck} label="Member since" value={member.created_at ? formatDate(member.created_at) : null} />
        </div>
      </aside>
      <section className="md-main">
        <div className="md-top">
          {tabs}
          <div className="flex items-center gap-1 flex-shrink-0"><ExportMenu detail={detail} />{close}</div>
        </div>
        <FigureStrip detail={detail} />
        {panel}
      </section>
    </div>
  );
}

/** A label, its value, and a copy button (HR reference). An absent value says so; it never borrows another's. */
function SideField({ icon: Icon, label, value, copy, mono }: { icon: typeof User; label: string; value: string | null | undefined; copy?: boolean; mono?: boolean }) {
  const doCopy = async () => {
    try { await navigator.clipboard.writeText(value!); showToast(`${label} copied`, 'success'); }
    catch { showToast(`Could not copy. It is ${value}`, 'error'); }
  };
  return (
    <div className="md-field">
      <Icon size={14} />
      <div className="min-w-0 flex-1">
        <span>{label}</span>
        <b className={`${value ? '' : 'none'} ${mono ? 'mono' : ''}`}>{value || 'Not on file'}</b>
      </div>
      {copy && value && <button type="button" className="md-icon sm" onClick={() => void doCopy()} aria-label={`Copy ${label.toLowerCase()}`} data-tip={`Copy ${label.toLowerCase()}`} data-copy-field><Copy size={13} /></button>}
    </div>
  );
}

/** Four numbers the desk is asked for, each with what to compare it to (attendance reference). */
function FigureStrip({ detail }: { detail: MemberDetail }) {
  const { stats, attendance, memberships } = detail;
  const today = todayKey();
  const days = (from: number, to: number) => new Set(attendance.map((a) => localDateKey(a.check_in_time))
    .filter((k) => k > addDays(today, -from) && k <= addDays(today, -to))).size;
  const now30 = days(30, 0), before30 = days(60, 30);
  const diff = now30 - before30;
  const cur = memberships[0] ?? null;
  const left = cur?.expiry_date && !cur.never_expires ? daysBetween(today, cur.expiry_date) : null;
  return (
    <div className="md-figs" data-member-figures>
      <div><span>Visit days, last 30</span><b>{now30}</b>
        <small className={diff > 0 ? 'up' : diff < 0 ? 'dn' : ''}>{diff === 0 ? 'same as' : `${diff > 0 ? '+' : ''}${diff} vs`} the 30 days before</small></div>
      <div><span>Last visit</span><b className="first-letter:uppercase">{stats.lastVisitOn == null ? 'never' : stats.daysSinceLastVisit === 0 ? 'today' : `${stats.daysSinceLastVisit}d ago`}</b>
        <small>{stats.lastVisitOn ? formatDate(stats.lastVisitOn) : 'no check-in yet'}</small></div>
      <div><span>Total paid</span><b>₱{stats.totalPaid.toLocaleString('en-PH')}</b>
        <small>{stats.lastPaymentOn ? `last on ${formatDate(stats.lastPaymentOn)}` : 'no payment yet'}</small></div>
      <div><span>Plan ends</span><b>{!cur ? 'No plan' : cur.never_expires ? 'Never' : left == null ? 'Not set' : left < 0 ? 'Ended' : left === 0 ? 'Today' : `in ${left}d`}</b>
        <small>{cur?.expiry_date && !cur.never_expires ? formatDate(cur.expiry_date) : cur?.membership_plans?.name ?? 'no membership'}</small></div>
    </div>
  );
}

/** Export (owner, 2026-11-27): a profile report or everything held, as PDF or Word, the gym's logo on top. */
function ExportMenu({ detail }: { detail: MemberDetail }) {
  const branding = useBranding();
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { profile } = detail.identity;
  const fullName = `${profile.first_name} ${profile.last_name}`.trim();
  const gym = { name: branding.name, address: branding.address, logoUrl: branding.logoUrl };
  const run = async (what: 'report' | 'full', format: 'pdf' | 'docx' | 'json') => {
    // The print window opens on the click itself; one opened after the reading is blocked as a pop-up.
    const w = format === 'pdf' ? window.open('', '_blank') : null;
    setOpen(false); setBusy(true);
    try {
      if (what === 'report') {
        const doc = profileReport(detail);
        if (format === 'pdf') printReport(doc, gym, w); else showToast(`Saved ${await wordReport(doc, gym)}`, 'success');
        return;
      }
      // RA 10173's right to a copy: the same tables the member downloads from Settings, Your data.
      const exp = await exportMemberData(profile.id);
      const missing = Object.keys(exp.unavailable).length;
      if (format === 'json') downloadExport(exp, fullName);
      else if (format === 'pdf') printReport(fullDataReport(exp, fullName), gym, w);
      else await wordReport(fullDataReport(exp, fullName), gym);
      showToast(missing ? `Exported. ${missing} section(s) could not be read and are listed in the file` : 'Member data exported', 'success');
    } catch (err) {
      w?.close();
      showToast(err instanceof Error ? err.message : 'Could not export', 'error');
    } finally { setBusy(false); }
  };
  const item = (label: string, sub: string, go: () => void, key: string) => (
    <button type="button" role="menuitem" onClick={go} data-export-pick={key}><b>{label}</b><span>{sub}</span></button>
  );
  return (
    <>
      <button ref={setAnchor} type="button" className="md-btn" onClick={() => setOpen(!open)} disabled={busy} aria-haspopup="menu" aria-expanded={open}
        data-member-export data-tip="A profile report, or everything held for a data request">
        <Download size={14} />{busy ? 'Exporting' : 'Export'}<ChevronDown size={13} />
      </button>
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} width={280}>
        <div className="md-menu" role="menu">
          <p>Profile report</p>
          {item('PDF', 'Details, membership, payments, attendance', () => void run('report', 'pdf'), 'report-pdf')}
          {item('Word (.docx)', 'The same report, to edit', () => void run('report', 'docx'), 'report-docx')}
          <p>Everything held (a data request)</p>
          {item('PDF', 'Every table about them, landscape', () => void run('full', 'pdf'), 'full-pdf')}
          {item('Word (.docx)', 'Every table, to edit', () => void run('full', 'docx'), 'full-docx')}
          {item('JSON', 'The machine readable copy', () => void run('full', 'json'), 'full-json')}
        </div>
      </Popover>
    </>
  );
}

/** Newest first: check-ins, payments, plans started and trainer notes, in one list (CRM reference). */
function RecentActivity({ detail }: { detail: MemberDetail }) {
  type Ev = { at: string; icon: typeof User; title: string; sub: string };
  const ev: Ev[] = [
    ...detail.attendance.map((a): Ev => ({ at: a.check_in_time, icon: CalendarCheck, title: 'Checked in', sub: `${new Date(a.check_in_time).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' })}${a.activity ? `, ${a.activity}` : ''}` })),
    ...detail.payments.map((p): Ev => ({ at: p.created_at, icon: Banknote, title: `Paid ₱${Number(p.amount).toLocaleString('en-PH')}`, sub: `${p.method}${p.status !== 'completed' ? `, ${p.status}` : ''}${p.invoice_number ? `, ${p.invoice_number}` : ''}` })),
    ...detail.memberships.filter((m) => m.start_date).map((m): Ev => ({ at: `${m.start_date}T00:00:00`, icon: CreditCard, title: `Started ${m.membership_plans?.name ?? 'a plan'}`, sub: m.never_expires ? 'never expires' : m.expiry_date ? `until ${formatDate(m.expiry_date)}` : 'no end set' })),
    ...detail.notes.map((n): Ev => ({ at: n.date, icon: MessageSquare, title: n.title, sub: n.message })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);
  return (
    <Section title="Recent activity">
      {ev.length === 0 ? <Empty text="Nothing yet: check-ins, payments and notes show here as they happen." /> : (
        <ol className="md-feed" data-recent-activity>
          {ev.map((e, i) => (
            <li key={i}>
              <span className="k"><e.icon size={13} /></span>
              <div className="min-w-0"><b>{e.title}</b><span>{e.sub}</span></div>
              <time>{formatDate(e.at)}</time>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

/* ─────────────────────────── Overview ─────────────────────────── */

function OverviewTab({ detail, wide }: { detail: MemberDetail; wide: boolean }) {
  const { profile, member } = detail.identity;
  const { stats, progression } = detail;

  const hasEmergencyContact = !!(member.emergency_contact_name || member.emergency_contact_phone);

  return (
    <div className="space-y-7">
      {wide && <RecentActivity detail={detail} />}
      <Section title={wide ? 'Login' : 'Contact'}>
        {!wide && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-4">
            <InfoCell icon={Mail} label="Email" value={realEmail(profile.email) ?? 'No email'} />
            <InfoCell icon={Phone} label="Phone" value={profile.phone ? formatPhoneNumber(profile.phone) : null} />
            <InfoCell icon={MapPin} label="Address" value={member.address} className="col-span-2" />
          </div>
        )}
        <div className="mt-2"><LoginSection userId={profile.id} name={`${profile.first_name} ${profile.last_name}`} role="member" /></div>
      </Section>

      <Section title="Intake">
        <div className="grid grid-cols-3 gap-x-6 gap-y-4">
          {/* Age is derived from the birth date on every read (0031). A stored age
              is right for one year and then lies without anything noticing. */}
          <InfoCell
            icon={Cake}
            label="Date of birth"
            value={member.date_of_birth ? `${formatDate(member.date_of_birth)}${stats.age != null ? ` · ${stats.age} yrs` : ''}` : null}
          />
          <InfoCell icon={User} label="Gender" value={member.gender ? GENDER_LABEL[member.gender] ?? member.gender : null} />
          {member.guardian_consent_name && (
            <InfoCell icon={User} label="Guardian consent" value={member.guardian_consent_name} />
          )}
          {!wide && <InfoCell icon={QrCode} label="Check-in code" value={formatCheckInCode(profile.id)} mono />}
          {/* The consent record (0079). NULL renders as the InfoCell's own
              placeholder rather than as "not accepted" — everyone who joined
              before 0079, and everyone the desk signed up on paper, is NULL
              here, and showing that as a refusal would be a worse lie than
              showing nothing. */}
          <InfoCell
            icon={FileCheck}
            label="Agreed to terms"
            value={member.terms_accepted_at ? formatDate(member.terms_accepted_at) : null}
            className="col-span-2"
          />
          <AgreedVersionsCell profileId={profile.id} />
        </div>
      </Section>

      {!wide && <Section title="Emergency contact">
        {hasEmergencyContact ? (
          <div className="grid grid-cols-3 gap-x-6 gap-y-4">
            <InfoCell icon={User} label="Name" value={member.emergency_contact_name} />
            <InfoCell icon={Phone} label="Phone" value={member.emergency_contact_phone ? formatPhoneNumber(member.emergency_contact_phone) : null} />
            <InfoCell icon={ShieldAlert} label="Relationship" value={member.emergency_contact_relationship} />
          </div>
        ) : (
          // Called out rather than shown as three dashes. In a room full of heavy
          // objects this is the one blank field that can matter.
          <div className="flex items-start gap-2">
            <ShieldAlert size={14} style={{ color: 'var(--color-secondary)' }} className="mt-0.5 flex-shrink-0" />
            <p className="text-[13px]" style={{ color: 'var(--color-text-primary)' }}>
              No emergency contact on file. Ask for one at their next visit and add it with Edit.
            </p>
          </div>
        )}
      </Section>}

      <Section title="Training level">
        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
          {/* Two different levels, deliberately named apart. Labelling both
              "level" is what made the member app contradict itself. */}
          <div className="py-3" style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
            <p className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>Says they are</p>
            <p className="text-[20px] font-semibold text-white capitalize leading-tight mt-0.5">{member.experience_level || 'not set'}</p>
            <p className="text-[10px] mt-1" style={{ color: 'var(--color-text-muted)' }}>Self-declared at onboarding</p>
          </div>
          {progression ? (
            <div className="py-3" style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
              <p className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>Earned here</p>
              <p className="text-[20px] font-semibold text-white capitalize leading-tight mt-0.5">{progression.level}</p>
              <p className="text-[10px] mt-1" style={{ color: 'var(--color-text-muted)' }}>
                {progression.training_days} training days · {progression.consistent_weeks} consistent weeks
              </p>
            </div>
          ) : (
            <div className="py-3 flex items-center" style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
              <p className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                Earned level unavailable: migration 0028 is not live on this database.
              </p>
            </div>
          )}
        </div>
      </Section>

      <CoachingSection memberId={profile.id} />

      <PointsSection memberId={profile.id} />

      <AchievementsSection memberId={profile.id} />

      <AccountHistorySection profileId={profile.id} />

      <Section title="Activity">
        <div className="grid grid-cols-4 gap-x-6 gap-y-4">
          <MiniStat label="Visits logged" value={String(stats.visits)} />
          <MiniStat label="Days last 30" value={String(stats.visitDaysLast30)} />
          <MiniStat label="Class bookings" value={String(stats.bookingsApproved)} sub={stats.bookingsPending > 0 ? `${stats.bookingsPending} pending` : undefined} />
          <MiniStat label="PT sessions" value={String(stats.ptApproved)} sub={stats.ptPending > 0 ? `${stats.ptPending} pending` : undefined} />
        </div>
      </Section>
    </div>
  );
}

/* ─────────────────────────── Membership ─────────────────────────── */

function MembershipTab({ detail, onRefresh, focus = null }: { detail: MemberDetail; onRefresh: () => Promise<void>; focus?: 'freeze' | 'cancel' | null }) {
  const current = detail.memberships[0] ?? null;
  const history = detail.memberships.slice(1);
  const { stats } = detail;
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<'freeze' | 'cancel' | null>(null);
  const [freezesUsed, setFreezesUsed] = useState<number | null>(null);

  // Shown next to the button rather than only inside the dialog, so the desk
  // can see the limit before deciding to open anything.
  useEffect(() => {
    let alive = true;
    freezesThisMonth(detail.identity.profile.id)
      .then((n) => { if (alive) setFreezesUsed(n); });
    return () => { alive = false; };
  }, [detail.identity.profile.id, busy]);
  const [showPayment, setShowPayment] = useState(false);

  const act = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      showToast(ok, 'success');
      await onRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'That action did not go through', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-7">
      {/* Asked for in the phone app (0091). Recording the payment closes it. */}
      {detail.renewalRequest && (
        <div className="py-3 text-xs" style={{ background: 'var(--color-secondary-light)', border: '1px solid rgba(245,158,11,0.35)' }}>
          <p className="font-semibold" style={{ color: 'var(--color-secondary)' }}>
            Coming to renew: {detail.renewalRequest.planName}
            {detail.renewalRequest.planPrice > 0 ? ` · ₱${detail.renewalRequest.planPrice.toLocaleString('en-PH')}` : ''}
          </p>
          <p className="mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
            Asked {formatDate(detail.renewalRequest.createdAt)}{detail.renewalRequest.note ? ` · ${detail.renewalRequest.note}` : ''}.
            {current?.membership_plans?.name && current.membership_plans.name !== detail.renewalRequest.planName
              ? ` Approve it in Payments → To approve: one click moves them to ${detail.renewalRequest.planName} and records the payment.`
              : ' Approve it in Payments → To approve, or record their payment: either closes the request.'}
          </p>
        </div>
      )}

      <Section title="Current membership">
        {current ? (
          <div className="py-3" style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
            {/* One bordered box, each part divided by a line (owner, 2026-12-07): the plan, its dates, this term. */}
            <div className="md-cm" data-current-membership>
            <div className="md-cm-head flex items-start justify-between gap-3">
              <div>
                <p className="text-base font-bold text-white">{current.membership_plans?.name ?? 'Unknown plan'}</p>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
                  ₱{Number(current.membership_plans?.price ?? 0).toLocaleString('en-PH')}
                  {current.membership_plans?.duration_days == null
                    ? ' · does not expire'
                    : ` · ${current.membership_plans.duration_days} days`}
                </p>
              </div>
              <Badge variant={MEMBERSHIP_BADGE[current.status]}>{current.status}</Badge>
            </div>

            <div className="md-cells" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <MiniStat label="Started" value={current.start_date ? formatDate(current.start_date) : 'not started'} />
              {/* A null expiry means two different things (0024) and the two must
                  not share a dash: a lifetime plan, or a membership never paid for. */}
              <MiniStat
                label="Expires"
                value={current.expiry_date ? formatDate(current.expiry_date) : current.never_expires ? 'Never' : 'not activated'}
              />
              {/* Per calendar month since 0057, not per membership period —
                  the old "of 1" counter could not express "twice a month"
                  because it had no idea when the last freeze was. */}
              <MiniStat label="Freezes this month" value={`${freezesUsed ?? '…'} of 2`} />
            </div>

            {/* The same four figures the member sees under You → This term so far. */}
            {detail.termUse && current.status !== 'frozen' && (
              <div>
                <p className="md-cm-sub">
                  This term so far · {detail.termUse.elapsedDays} day{detail.termUse.elapsedDays === 1 ? '' : 's'} in
                  {' '}· came in on {Math.round((detail.termUse.visitDays / detail.termUse.elapsedDays) * 100)}% of days
                </p>
                <div className="md-cells" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                  <MiniStat label="Visit days" value={String(detail.termUse.visitDays)} />
                  <MiniStat label="Classes" value={String(detail.termUse.classes)} />
                  <MiniStat label="1-on-1" value={String(detail.termUse.sessions)} />
                  <MiniStat label="Workouts" value={String(detail.termUse.workouts)} />
                </div>
              </div>
            )}
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-4 pt-3" style={{ borderTop: '1px solid var(--color-border)' }}>
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => setShowPayment((v) => !v)}>
                <Banknote size={13} /> {showPayment ? 'Cancel' : 'Record payment'}
              </Button>
              {current.status === 'frozen' ? (
                <Button size="sm" variant="outline" disabled={busy}
                  onClick={() => act(() => unfreezeMembership(current), 'Membership resumed: frozen days added back')}>
                  <Play size={13} /> Resume
                </Button>
              ) : current.status === 'active' ? (
                <>
                  {/* No longer disabled by a count. The limit is two a month
                      and an admin can override it, so a hard-disabled button
                      would refuse the person allowed to say yes. The dialog
                      shows the count and the database enforces it. */}
                  <Button size="sm" variant="outline" disabled={busy} className={focus === 'freeze' ? 'md-asked' : undefined} data-asked={focus === 'freeze' ? '' : undefined}
                    ref={focus === 'freeze' ? (el: HTMLButtonElement | null) => el?.scrollIntoView({ block: 'center' }) : undefined}
                    onClick={() => setAction('freeze')}>
                    <Pause size={13} /> Freeze
                  </Button>
                  <Button size="sm" variant="danger" disabled={busy} className={focus === 'cancel' ? 'md-asked' : undefined} data-asked={focus === 'cancel' ? '' : undefined}
                    ref={focus === 'cancel' ? (el: HTMLButtonElement | null) => el?.scrollIntoView({ block: 'center' }) : undefined}
                    onClick={() => setAction('cancel')}>
                    <Ban size={13} /> Cancel
                  </Button>
                </>
              ) : null}
            </div>

            {showPayment && (
              <RecordPaymentInline
                memberId={detail.identity.profile.id}
                firstName={detail.identity.profile.first_name}
                membershipId={current.id}
                currentPlanId={current.plan_id}
                onDone={async () => { setShowPayment(false); await onRefresh(); }}
              />
            )}

            {/* Freezing and cancelling both need a reason now (0057), so both go
                through the same dialog rather than a yes/no confirm. */}
            {action && <MembershipActionDialog
              key={action}
              kind={action}
              membershipId={current?.id ?? ''}
              memberName={`${detail.identity.profile.first_name} ${detail.identity.profile.last_name}`.trim()}
              memberId={detail.identity.profile.id}
              neverExpires={current.never_expires ?? false}
              expiryLabel={current.expiry_date ? formatDate(current.expiry_date) : null}
              onClose={() => setAction(null)}
              onConfirm={async (d: Omit<MembershipActionDetail, 'memberId'>) => {
                const payload = { ...d, memberId: detail.identity.profile.id };
                if (action === 'freeze') await freezeMembership(current.id, payload);
                else await cancelMembership(current.id, payload);
                showToast(action === 'freeze'
                  ? 'Membership frozen'
                  : 'Membership cancelled: access runs to expiry', 'success');
                await onRefresh();
              }}
            />}
          </div>
        ) : (
          <Empty text="No membership assigned. Approve a registration or assign a plan before recording a payment." />
        )}
      </Section>

      <Section title={`Payments (₱${stats.totalPaid.toLocaleString('en-PH')} received)`}>
        {stats.paymentsUnsettled > 0 && (
          <p className="text-[10px] mb-2" style={{ color: 'var(--color-secondary)' }}>
            {stats.paymentsUnsettled} payment{stats.paymentsUnsettled === 1 ? '' : 's'} not counted in that total: only completed ones are.
          </p>
        )}
        {detail.payments.length === 0 ? (
          <Empty text="No payments recorded for this member." />
        ) : (
          <div >
            {detail.payments.map((p) => (
              <Row key={p.id}
                title={`₱${Number(p.amount).toLocaleString('en-PH')}`}
                // paid_on is the day the cash arrived; created_at is when it was
                // keyed in. They are not the same question, so only one is shown.
                subtitle={`${formatDate(p.paid_on)} · ${p.method}${p.invoice_number ? ` · ${p.invoice_number}` : ''}`}
                right={<Badge variant={p.status === 'completed' ? 'Completed' : p.status === 'pending' ? 'Pending' : 'Failed'}>{p.status}</Badge>}
                note={p.notes}
              />
            ))}
          </div>
        )}
      </Section>

      <ShopPurchasesSection memberId={detail.identity.profile.id} />

      {history.length > 0 && (
        <Section title="Previous memberships">
          <div >
            {history.map((m) => (
              <Row key={m.id}
                title={m.membership_plans?.name ?? 'Unknown plan'}
                subtitle={`${m.start_date ? formatDate(m.start_date) : 'no start'} → ${m.expiry_date ? formatDate(m.expiry_date) : m.never_expires ? 'never' : 'not activated'}`}
                right={<Badge variant={MEMBERSHIP_BADGE[m.status]}>{m.status}</Badge>}
              />
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

/**
 * Records a cash payment against the membership already on screen.
 *
 * Deliberately not the Payments page's modal: that one opens with a member
 * search, and searching for the member whose record you already have open is a
 * step that exists only to be got wrong. The write itself is the same
 * `recordPayment` call, so activation and expiry-extension behave identically.
 */
function RecordPaymentInline({
  memberId, firstName, membershipId, currentPlanId, onDone,
}: {
  memberId: string;
  firstName: string;
  membershipId: string;
  currentPlanId: string;
  onDone: () => Promise<void>;
}) {
  const today = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  const [plans, setPlans] = useState<MembershipPlanRow[]>([]);
  const [planId, setPlanId] = useState(currentPlanId);
  /**
   * `null` means "follow the selected plan"; a string is what the desk typed.
   *
   * Derived rather than synced by an effect. The amount has to track the plan
   * dropdown, and an effect doing that is both a cascading render and a race:
   * it would overwrite a hand-entered figure — a part payment, a haggled rate —
   * one tick after it was typed, which is the software correcting the person
   * who counted the cash.
   */
  const [typedAmount, setTypedAmount] = useState<string | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // The plan list is loaded here rather than threaded down from the drawer,
  // because the form is the only thing that needs it and it opens on demand.
  useEffect(() => {
    let cancelled = false;
    listPlans()
      .then((all) => {
        if (cancelled) return;
        // Retired plans stay selectable *only* if the member is already on one.
        // Hiding it would silently move them off a plan the gym still honours
        // the moment the desk took a payment.
        setPlans(all.filter((p) => p.is_active || p.id === currentPlanId));
      })
      .catch(() => showToast('Could not load the plan list', 'error'));
    return () => { cancelled = true; };
  }, [currentPlanId]);

  const plan = plans.find((p) => p.id === planId) ?? null;
  const durationDays = plan?.duration_days ?? null;
  const changingPlan = planId !== currentPlanId;

  // A free plan prefills 0, not blank. Blank parses as NaN, which the guard
  // below reads as "nothing typed" — so the Free Trial could not be recorded at
  // all without the desk typing a zero it had no reason to think was needed.
  const planPrice = plan ? String(Number(plan.price)) : '';
  const amount = typedAmount ?? planPrice;

  const submit = async () => {
    const value = parseFloat(amount);
    // A free plan costs ₱0, and starting someone on the Free Trial is a real
    // membership event with a real term — so zero is a valid amount *for a
    // plan that is free*. `value <= 0` refused exactly that, which left the
    // desk unable to put anybody on the trial at all.
    //
    // Still refused for a plan that costs money: a ₱0 payment against Premium
    // is either a typo or a month given away by accident, and the desk should
    // say which by changing the plan rather than the amount.
    const planIsFree = plan !== null && Number(plan.price) === 0;
    if (!Number.isFinite(value) || value < 0) {
      showToast('Enter the amount received', 'error');
      return;
    }
    if (value === 0 && !planIsFree) {
      showToast(
        `${plan?.name ?? 'That plan'} costs ₱${Number(plan?.price ?? 0).toLocaleString('en-PH')}. `
        + 'Enter what was received, or change the plan.',
        'error',
      );
      return;
    }
    setSaving(true);
    try {
      // Plan first, then payment. `recordPayment` reads the membership to work
      // out where the new term starts and writes `never_expires` from the
      // duration it is handed, so the row has to already be on the new plan or
      // the member ends up paying Premium rates for a Free Access term.
      //
      // If this throws — the Freemium trigger from 0041 refusing a second
      // trial is the case that will actually happen — nothing has been
      // recorded yet, and the cash has not been taken on the strength of a
      // half-applied change.
      if (changingPlan) {
        await changeMembershipPlan(membershipId, planId);
      }

      await recordPayment({
        member_id: memberId,
        membership_id: membershipId,
        duration_days: durationDays,
        amount: value,
        method: 'cash',
        status: 'completed',
        paid_on: paidOn,
        due_date: null,
        notes: notes || null,
        recorded_by: null,
      });

      // The cash has already changed hands by this point, so a failed notify
      // must not read as a failed payment.
      await notifyUser({
        userId: memberId,
        type: 'payment',
        title: 'Payment received',
        message: changingPlan
          ? `We received ₱${value.toLocaleString('en-PH')}. You are now on ${plan?.name ?? 'your new plan'}.`
          : `We received ₱${value.toLocaleString('en-PH')}. Your membership has been extended.`,
        actionUrl: '/member/payments',
      }).catch(() => showToast('Payment recorded, but the member could not be notified', 'error'));

      showToast(
        changingPlan
          ? `₱${value.toLocaleString('en-PH')} recorded: ${firstName} is now on ${plan?.name ?? 'the new plan'}`
          : `₱${value.toLocaleString('en-PH')} recorded: ${firstName}'s membership is active`,
        'success'
      );
      await onDone();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not record that payment', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3 pt-3 space-y-2" style={{ borderTop: '1px solid var(--color-border)' }}>
      {/* Taking the money and moving the plan are one action at a real front
          desk — a member upgrades *by* paying. Splitting them into two screens
          is how a member ends up paid-up on the wrong tier. */}
      <div>
        <label className="text-[12px] block mb-1" style={{ color: 'var(--color-text-muted)' }}>Plan</label>
        <select value={planId} onChange={(e) => setPlanId(e.target.value)}
          className="w-full px-3 py-2 rounded-xl text-white text-xs"
          style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {Number(p.price) > 0 ? `: ₱${Number(p.price).toLocaleString('en-PH')}` : ', free'}
              {p.id === currentPlanId ? ' (current)' : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-4">
        <div>
          <label className="text-[12px] block mb-1" style={{ color: 'var(--color-text-muted)' }}>Amount (₱)</label>
          <input type="number" min="0" step="0.01" value={amount}
            onChange={(e) => setTypedAmount(e.target.value)}
            className="w-full px-3 py-2 rounded-xl text-white text-xs"
            style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }} />
        </div>
        <div>
          <label className="text-[12px] block mb-1" style={{ color: 'var(--color-text-muted)' }}>Date received</label>
          <DatePicker mode="record" bounds={{ earliest: todayKey().slice(0, 8) + '01' }} value={paidOn} onChange={(v) => v && setPaidOn(v)} />
        </div>
      </div>
      <div>
        <label className="text-[12px] block mb-1" style={{ color: 'var(--color-text-muted)' }}>Notes (optional)</label>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. paid in two instalments"
          className="w-full px-3 py-2 rounded-xl text-white text-xs"
          style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }} />
      </div>
      <p className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
        Cash only. {durationDays == null
          ? 'This plan does not expire, so no end date is set.'
          : `Adds ${durationDays} days: from today, or from the current expiry if it has not passed.`}
      </p>
      {/* Two consequences of a plan change that are invisible until they have
          happened, so they are stated before the button rather than after. */}
      {changingPlan && (
        <p className="text-[10px]" style={{ color: 'var(--color-secondary)' }}>
          This moves {firstName} onto {plan?.name ?? 'the selected plan'}.
          {durationDays == null
            ? ' Any days remaining on the old plan are not carried over: the new one has no end date to add them to.'
            : ' Unused days on the current plan carry over.'}
        </p>
      )}
      <Button size="sm" variant="secondary" disabled={saving} onClick={submit} className="w-full">
        {saving ? 'Recording…' : 'Record payment'}
      </Button>
    </div>
  );
}

/* ─────────────────────────── Attendance ─────────────────────────── */

/** Manila hour and minute of a check-in (+8h, never the browser's own zone). */
const manilaHM = (iso: string) => { const d = new Date(new Date(iso).getTime() + 8 * 3600_000); return d.getUTCHours() + d.getUTCMinutes() / 60; };

/** Each day they came, with a 6 am to 10 pm bar and a dot per check-in, then its rows (attendance reference, like History). */
function AttendanceTab({ detail }: { detail: MemberDetail }) {
  const { attendance, stats } = detail;
  const [shown, setShown] = useState(20);
  const today = todayKey();
  const days: [string, typeof attendance][] = [];
  for (const a of [...attendance].sort((x, y) => y.check_in_time.localeCompare(x.check_in_time))) {
    const k = localDateKey(a.check_in_time);
    if (days.length && days[days.length - 1][0] === k) days[days.length - 1][1].push(a); else days.push([k, [a]]);
  }
  return (
    <div className="space-y-7">
      <div className="grid grid-cols-3 gap-x-6 gap-y-4">
        <MiniStat label="Check-ins" value={String(stats.visits)} />
        <MiniStat label="Distinct days" value={String(stats.visitDays)} />
        <MiniStat label="Days in last 30" value={String(stats.visitDaysLast30)} />
      </div>
      <Section title="Check-in history">
        {attendance.length === 0 ? (
          <Empty text="This member has never checked in." />
        ) : (
          <div className="md-days" data-member-days>
            {days.slice(0, shown).map(([k, list]) => (
              <div key={k} className="md-day">
                <div className="md-dh">
                  <span><b>{k === today ? 'Today' : k === addDays(today, -1) ? 'Yesterday' : new Date(`${k}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'long' })}</b>
                    <small>{new Date(`${k}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: k.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })}</small></span>
                  <div className="md-tl" aria-hidden>
                    <i className="track" />
                    {[6, 10, 14, 18, 22].map((h) => <em key={h} style={{ left: `${((h - 6) / 16) * 100}%` }}>{h % 12 || 12} {h < 12 ? 'am' : 'pm'}</em>)}
                    {list.map((a, i) => <u key={`${a.id}:${i}`} style={{ left: `${Math.min(100, Math.max(0, ((manilaHM(a.check_in_time) - 6) / 16) * 100))}%` }} />)}
                  </div>
                </div>
                {list.map((a, i) => (
                  <div key={`${a.id}:${i}`} className="md-drow">
                    <span className="t">{new Date(a.check_in_time).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}</span>
                    <span>{a.activity ?? <span style={{ color: 'var(--color-text-muted)' }}>Not recorded</span>}</span>
                    <Badge variant={a.method === 'qr' ? 'QR' : 'Manual'}>{a.method === 'qr' ? 'scanned' : 'typed'}</Badge>
                  </div>
                ))}
              </div>
            ))}
            {days.length > shown && (
              <button type="button" className="md-btn" onClick={() => setShown(shown + 20)} data-more-days>Show 20 more days ({days.length - shown} left)</button>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}

/* ─────────────────────────── Progress ─────────────────────────── */

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** 'HH:MM[:SS]' → '6:00 PM'. */
function clock(t: string): string {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function ProgressTab({ detail }: { detail: MemberDetail }) {
  const streaksOn = moduleOn(useGymModules(), 'streaks');
  const { measurements, workouts, progression, plan, routines } = detail;
  // listMeasurements is oldest-first, so the latest is the last element.
  const latest = measurements.length > 0 ? measurements[measurements.length - 1] : null;
  const latestBmi = latest ? bmi(latest.weight_kg, latest.height_cm) : null;
  const band = latestBmi != null ? bmiBand(latestBmi) : null;

  return (
    <div className="space-y-7">
      {progression && (
        <Section title="Progression">
          <div className="grid grid-cols-4 gap-x-6 gap-y-4">
            <MiniStat label="Training days" value={String(progression.training_days)} />
            <MiniStat label="Verified" value={String(progression.verified_days)} sub="staff check-in" />
            <MiniStat label="Self-logged" value={String(progression.logged_days)} />
            {streaksOn && <MiniStat label="Best week run" value={String(progression.best_week_streak)} />}
          </div>
        </Section>
      )}

      <StreakSection memberId={detail.identity.profile.id} />

      <Section title={latest ? `Latest measurements: ${formatDate(latest.measured_on)}` : 'Measurements'}>
        {!latest ? (
          <Empty text="No body measurements recorded. Members enter these themselves in the phone app." />
        ) : (
          <div className="grid grid-cols-4 gap-x-6 gap-y-4">
            <MiniStat label="Weight" value={latest.weight_kg != null ? `${latest.weight_kg} kg` : '—'} />
            <MiniStat label="Height" value={latest.height_cm != null ? `${latest.height_cm} cm` : '—'} />
            <MiniStat label="BMI" value={latestBmi != null ? String(latestBmi) : '—'} sub={band?.label} />
            <MiniStat label="Body fat" value={latest.body_fat_pct != null ? `${latest.body_fat_pct}%` : '—'} />
            <MiniStat label="Chest" value={latest.chest_cm != null ? `${latest.chest_cm} cm` : '—'} />
            <MiniStat label="Waist" value={latest.waist_cm != null ? `${latest.waist_cm} cm` : '—'} />
            <MiniStat label="Arms" value={latest.arms_cm != null ? `${latest.arms_cm} cm` : '—'} />
            <MiniStat label="Thighs" value={latest.thighs_cm != null ? `${latest.thighs_cm} cm` : '—'} />
          </div>
        )}
        {measurements.length > 1 && (
          <p className="text-[10px] mt-2" style={{ color: 'var(--color-text-muted)' }}>
            {measurements.length} entries on record, from {formatDate(measurements[0].measured_on)}.
          </p>
        )}
      </Section>

      {/* Set up by the member in the phone app (0030/0089); read-only here. */}
      <Section title="Training plan">
        {plan == null ? (
          <Empty text="The training plan could not be read just now." />
        ) : plan.days.length === 0 ? (
          <Empty text="No training days set. Members pick their days under Train → Training plan." />
        ) : (
          <div >
            <Row title={plan.days.map((d) => DAY_SHORT[d]).join(' · ')}
              subtitle={`${plan.days.length} day${plan.days.length === 1 ? '' : 's'} a week${plan.remindAt ? ` · reminder ${clock(plan.remindAt)}` : ''}`} />
            {/* A routine day, or any day the AI coach set (0145) — so the desk can tell whose plan it is. */}
            {plan.days.filter((d) => plan.routineByDay[d] || plan.coachDays.includes(d)).map((d) => (
              <Row key={d} title={`${DAY_SHORT[d]}: ${plan.routineByDay[d] ?? 'Any workout'}`}
                subtitle={plan.routineByDay[d] ? 'Planned routine' : 'Training day'}
                right={plan.coachDays.includes(d) ? <Badge variant="violet">Set by the coach</Badge> : undefined} />
            ))}
          </div>
        )}
      </Section>

      <ProgramSection memberId={detail.identity.profile.id} />
      <RecordsSection memberId={detail.identity.profile.id} />
      <RoomsSection memberId={detail.identity.profile.id} />

      <Section title={`Saved routines${routines ? ` (${routines.length})` : ''}`}>
        {routines == null ? (
          <Empty text="Routines could not be read just now." />
        ) : routines.length === 0 ? (
          <Empty text="No routines saved. Members build them under Train → My routines." />
        ) : (
          <div >
            {routines.map((r) => (
              <Row key={r.id} title={r.name}
                subtitle={`${r.exerciseCount} exercise${r.exerciseCount === 1 ? '' : 's'} · updated ${formatDate(r.updatedAt)}`}
                right={r.source === 'coach' ? <Badge variant="violet">Built with the coach</Badge> : undefined} />
            ))}
          </div>
        )}
      </Section>

      <Section title={`Workout log (${workouts.length})`}>
        {workouts.length === 0 ? (
          <Empty text="No workouts logged." />
        ) : (
          <div >
            {workouts.slice(0, 20).map((w) => (
              <Row key={w.id}
                title={w.activity || 'Workout'}
                subtitle={`${formatDate(w.performed_on)}${w.duration_minutes ? ` · ${w.duration_minutes} min` : ''}`}
                note={w.notes}
              />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/* ─────────────────────────── Bookings ─────────────────────────── */

const BOOKING_BADGE: Record<string, string> = {
  approved: 'Confirmed',
  pending: 'Pending',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
};

function BookingsTab({ detail }: { detail: MemberDetail }) {
  const { bookings, ptSessions } = detail;
  return (
    <div className="space-y-7">
      <BookingHabitsSection memberId={detail.identity.profile.id} />
      <Section title={`Class bookings (${bookings.length})`}>
        {bookings.length === 0 ? (
          <Empty text="No class bookings." />
        ) : (
          <div >
            {bookings.map((b) => (
              <Row key={b.id}
                title={b.classes?.name ?? 'Class'}
                subtitle={
                  b.classes?.scheduled_at
                    ? new Date(b.classes.scheduled_at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })
                    : `requested ${formatDate(b.requested_at)}`
                }
                right={<Badge variant={BOOKING_BADGE[b.status] ?? 'Pending'}>{b.status}</Badge>}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title={`Personal training (${ptSessions.length})`}>
        {ptSessions.length === 0 ? (
          <Empty text="No 1-on-1 sessions." />
        ) : (
          <div >
            {ptSessions.map((s) => (
              <Row key={s.id}
                title={new Date(s.starts_at).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' })}
                subtitle={`${s.duration_minutes} min`}
                right={<Badge variant={BOOKING_BADGE[s.status] ?? 'Pending'}>{s.status}</Badge>}
                note={s.notes}
              />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

/**
 * 0260: the member's no-shows, late cancels and weekly repeats, and a pause on booking if one is running — the desk
 * lifts it or stops a repeat here. Nothing at all while both switches are off and nothing was ever recorded.
 */
function BookingHabitsSection({ memberId }: { memberId: string }) {
  const [rules, setRules] = useState<BookingRules | null>(null);
  const [record, setRecord] = useState<RecordRow[] | null>(null);
  const [pause, setPause] = useState<BookingPause | null>(null);
  const [repeats, setRepeats] = useState<Repeat[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [r, rec, p, rep] = await Promise.all([getBookingRules(), getBookingRecord(memberId), getBookingPause(memberId), listRepeats(memberId)]);
    setRules(r); setRecord(rec); setPause(p); setRepeats(rep.filter((x) => !x.stoppedAt));
  }, [memberId]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (!rules) return null;
  const marks = (record ?? []).filter((x) => x.mark !== 'came');
  if (!rules.repeatsOn && !rules.noshowsOn && !pause && marks.length === 0 && repeats.length === 0) return null;
  const when = (iso: string) => new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const act = async (fn: () => Promise<{ ok: true } | { ok: false; message: string }>, ok: string) => {
    setBusy(true); const r = await fn(); setBusy(false);
    if (!r.ok) { showToast(r.message, 'error'); return; }
    showToast(ok, 'success'); await load();
  };
  return (
    <Section title="Showing up">
      <div className="space-y-2" data-drawer-habits>
        {pause && (
          <div className="py-3 flex items-start gap-3" style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }} data-drawer-pause>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>Booking in the app is paused until {when(pause.until)}</p>
              <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>{pause.reason}. You can still book for them.</p>
            </div>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act(() => liftBookingPause(memberId), 'Pause lifted: they can book again')}>Lift pause</Button>
          </div>
        )}
        {record === null ? <Empty text="Their no-shows could not be loaded." />
          : marks.length === 0 ? <Empty text={rules.noshowsOn ? 'No no-shows or late cancels in the last 90 days.' : 'No-shows are not tracked at this gym.'} />
          : marks.map((m) => (
            <Row key={`${m.kind}-${m.id}`} title={m.what} subtitle={m.mark === 'late_cancel' ? `cancelled late${m.markedAt ? ' · ' + when(m.markedAt) : ''}`
              : `no-show · ${m.markedByRole === 'system' ? 'no check-in in the window' : `marked by ${m.markedByRole === 'trainer' ? 'their coach' : 'the front desk'}`}`}
              right={<Badge variant="Pending">{m.mark === 'late_cancel' ? 'Late cancel' : 'No-show'}</Badge>} />
          ))}
        {repeats.map((r) => (
          <Row key={r.id} title={`${r.what}: every ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][r.weekday]}`}
            subtitle={`${r.weeks ? `${r.weeks} weeks from ${formatDate(r.firstDate)}` : 'until stopped'} · ${r.weekList.filter((w) => w.outcome === 'booked').length} booked${r.weekList.some((w) => w.outcome === 'refused') ? `, ${r.weekList.filter((w) => w.outcome === 'refused').length} could not be` : ''}`}
            right={<Button size="sm" variant="secondary" disabled={busy} onClick={() => void act(() => stopRepeat(r.id), 'Repeat stopped: the weeks already booked stay')}>Stop</Button>} />
        ))}
      </div>
    </Section>
  );
}

/* ─────────────────────────── Notes ─────────────────────────── */

function NotesTab({ detail }: { detail: MemberDetail }) {
  // The records (0072) when this account may read them — admin — with the
  // coach's name and the member's side (0088). Staff fall back to the
  // notifications, which is all 0072 lets the front desk see.
  const records = detail.coachNotes;
  if (records && records.length > 0) {
    return (
      <div className="space-y-2">
        {records.map((n) => (
          <div key={n.id} className="py-3"
            style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
            <div className="flex items-center justify-between gap-2 mb-1">
              <p className="text-[13px] font-semibold text-white">{n.coach}</p>
              <span className="flex items-center gap-2 flex-shrink-0">
                {n.seenAt !== undefined && (
                  <span className="text-[9px] px-2 py-0.5 rounded-full font-medium"
                    style={n.doneAt
                      ? { background: 'var(--color-primary-light)', color: 'var(--color-primary)' }
                      : { background: 'rgba(148,163,184,0.15)', color: 'var(--color-text-muted)' }}>
                    {n.doneAt ? 'Done' : n.seenAt ? 'Seen' : 'Not opened'}
                  </span>
                )}
                <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>{formatDate(n.createdAt)}</span>
              </span>
            </div>
            <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{n.note}</p>
            {n.recommendation && (
              <p className="text-xs mt-1.5 text-white"><span style={{ color: 'var(--color-text-muted)' }}>Next step: </span>{n.recommendation}</p>
            )}
          </div>
        ))}
      </div>
    );
  }
  if (detail.notes.length === 0) {
    return <Empty text="No trainer notes for this member yet." />;
  }
  return (
    <div className="space-y-2">
      {detail.notes.map((n) => (
        <div key={n.id} className="py-3"
          style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
          <div className="flex items-center justify-between gap-2 mb-1">
            <p className="text-[13px] font-semibold text-white">{n.title}</p>
            <span className="text-[10px] flex-shrink-0" style={{ color: 'var(--color-text-muted)' }}>{formatDate(n.date)}</span>
          </div>
          {/* No trainer attribution: `notifications` records the recipient, not
              the sender, so there is no name to show and inventing one is worse. */}
          <p className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>{n.message}</p>
        </div>
      ))}
    </div>
  );
}

/* ─────────────────────────── Shared bits ─────────────────────────── */

/**
 * Why this account was suspended, archived or reinstated (migration 0069).
 *
 * Loaded on demand rather than with the drawer: most members have never had a
 * status change, and a second query on every open to render nothing is a cost
 * paid for the rare case.
 *
 * Renders **nothing at all** when the history is empty. An empty panel headed
 * "Account history" reads as "we checked and there is nothing", which is right
 * — but a member who has genuinely never been suspended does not need a panel
 * saying so, and the drawer is already six tabs deep.
 */
/**
 * What this member bought at the counter (0133) — the "Who is buying?" link on
 * the till, read back. Hidden when the gym does not run the shop; a failed read
 * says so rather than reading as "bought nothing".
 */
function ShopPurchasesSection({ memberId }: { memberId: string }) {
  const modules = useGymModules();
  const [sales, setSales] = useState<Sale[] | null | undefined>(undefined);
  const on = moduleOn(modules, 'shop');
  useEffect(() => {
    if (!on) return;
    let alive = true;
    void memberPurchases(memberId).then((s) => { if (alive) setSales(s); });
    return () => { alive = false; };
  }, [memberId, on]);
  if (!on || sales === undefined) return null;
  if (sales === null) {
    return (
      <Section title="Shop purchases">
        <p className="text-xs" style={{ color: 'var(--color-secondary)' }}>Could not load this member's shop purchases.</p>
      </Section>
    );
  }
  const spent = sales.filter((s) => !s.voidedAt).reduce((n, s) => n + s.total, 0);
  return (
    <Section title={`Shop purchases${sales.length ? ` (₱${spent.toLocaleString('en-PH')})` : ''}`}>
      {sales.length === 0 ? <Empty text="Nothing bought at the counter under this member's name." /> : (
        <div >
          {sales.slice(0, 8).map((s) => (
            <Row key={s.id}
              title={`₱${s.total.toLocaleString('en-PH')}${s.voidedAt ? ' · voided' : ''}`}
              subtitle={`${formatDate(s.saleDay)} · ${s.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}`}
              note={s.voidedAt ? s.voidReason : null}
            />
          ))}
          {sales.length > 8 && <p className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>{sales.length - 8} older purchases are under Billing → Shop → Sales.</p>}
        </div>
      )}
    </Section>
  );
}

function AccountHistorySection({ profileId }: { profileId: string }) {
  const [events, setEvents] = useState<AccountStatusEvent[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    listAccountStatusEvents(profileId)
      .then((rows) => { if (alive) setEvents(rows); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [profileId]);

  // A failed read says so. Empty would read as "this member has a clean
  // record", which is a different claim and might be false.
  if (failed) {
    return (
      <Section title="Account history">
        <p className="text-xs" style={{ color: 'var(--color-secondary)' }}>
          Could not load the account history.
        </p>
      </Section>
    );
  }

  if (events === null || events.length === 0) return null;

  return (
    <Section title="Account history">
      <div className="space-y-2">
        {events.map((e) => (
          <div key={e.id} className="rounded-lg p-2.5"
            style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-white">
                {e.previous_status
                  ? `${STATUS_WORD[e.previous_status] ?? e.previous_status} → ${STATUS_WORD[e.status] ?? e.status}`
                  : (STATUS_WORD[e.status] ?? e.status)}
              </span>
              <span className="text-[10px] flex-shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                {new Date(e.created_at).toLocaleDateString('en-PH', {
                  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Manila',
                })}
              </span>
            </div>
            {/* NULL is normal for a reinstatement and for rows backfilled by
                0069. It says which, rather than leaving a blank that reads as
                a missing reason for a suspension. */}
            <p className="text-xs mt-1" style={{
              color: e.reason ? 'var(--color-text-secondary)' : 'var(--color-text-muted)',
              fontStyle: e.reason ? 'normal' : 'italic',
            }}>
              {e.reason ?? 'No reason recorded.'}
            </p>
          </div>
        ))}
      </div>
    </Section>
  );
}

/**
 * CORE Points, from the desk's side (0051).
 *
 * The balance and how it was arrived at. **Read-only, and there is no way to
 * make it otherwise**: `point_ledger` has no INSERT, UPDATE or DELETE policy
 * for any role, and every row is written by `award_points()`. A balance an
 * admin can type into is not a score.
 *
 * Loaded on demand with the tab rather than with the drawer — two more queries
 * on every open, to render a zero for members who have never earned anything,
 * is a cost paid for the uncommon case.
 */
interface MemberRedemption {
  id: string; status: string; cost_points: number; requested_at: string; rewards: { name: string } | null;
}

function PointsSection({ memberId }: { memberId: string }) {
  const pointsOn = moduleOn(useGymModules(), 'points');
  const [balance, setBalance] = useState<number | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [failed, setFailed] = useState(false);
  /** Their open reward requests — the desk hands approved ones over here (0092). */
  const [open, setOpen] = useState<MemberRedemption[]>([]);
  /** What they pinned on Rewards (0092); null when none or before 0092. */
  const [savingFor, setSavingFor] = useState<string | null>(null);
  const [handing, setHanding] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([getBalance(memberId), listLedger(memberId, 8)])
      .then(([b, l]) => { if (alive) { setBalance(b); setLedger(l); } })
      .catch(() => { if (alive) setFailed(true); });
    void (async () => {
      const [r, m] = await Promise.all([
        supabase.from('reward_redemptions').select('id, status, cost_points, requested_at, rewards(name)')
          .eq('member_id', memberId).in('status', ['pending', 'approved']).order('requested_at'),
        supabase.from('member_profiles').select('saving_for_reward, rewards:saving_for_reward(name)')
          .eq('profile_id', memberId).maybeSingle(),
      ]);
      if (!alive) return;
      setOpen((r.data ?? []) as unknown as MemberRedemption[]);
      const target = (m.data as { rewards?: { name: string } | null } | null)?.rewards;
      setSavingFor(m.error ? null : target?.name ?? null);
    })();
    return () => { alive = false; };
  }, [memberId, tick]);

  const handOver = async (id: string) => {
    setHanding(id);
    const { error } = await supabase.rpc('mark_redemption_collected', { p_id: id });
    setHanding(null);
    if (error) { showToast(error.message, 'error'); return; }
    showToast('Handed over: the member sees it as collected', 'success');
    setTick((t) => t + 1);
  };

  // A failed read says so. Rendering 0 would tell the desk this member has
  // never earned a point, which may be false — and they are standing there.
  if (failed) {
    return (
      <Section title="CORE Points">
        <p className="text-xs" style={{ color: 'var(--color-secondary)' }}>
          Could not load this member's points.
        </p>
      </Section>
    );
  }

  if (balance === null) return null;   // still loading; no flash of zero

  return (
    <Section title="CORE Points">
      {!pointsOn && (
        <p className="text-xs mb-2" data-points-off style={{ color: 'var(--color-text-secondary)' }}>
          Your gym runs no points now, so nothing new is earned. This is what they earned before, and any reward already approved can still be handed over.
        </p>
      )}
      <div className="rounded-lg p-3 mb-2"
        style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
        <div className="flex items-baseline gap-2">
          <span className="text-xl font-bold text-white tabular-nums">
            {balance.toLocaleString('en-PH')}
          </span>
          <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            available to spend
          </span>
        </div>
        <p className="text-[10px] mt-1" style={{ color: 'var(--color-text-muted)' }}>
          Earned automatically. Nobody can add or remove points by hand: approve
          a reward on the Rewards page to spend them.
        </p>
        {savingFor && (
          <p className="text-[11px] mt-1.5" style={{ color: 'var(--color-secondary)' }}>
            Saving for {savingFor}
          </p>
        )}
      </div>

      {open.length > 0 && (
        <div className="space-y-1.5 mb-2">
          {open.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2"
              style={{ background: 'var(--color-surface-raised)', border: `1px solid ${r.status === 'approved' ? 'rgba(245,158,11,0.4)' : 'var(--color-border)'}` }}>
              <div className="min-w-0">
                <p className="text-xs text-white font-semibold truncate">{r.rewards?.name ?? 'Reward'}</p>
                <p className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                  {r.cost_points} points · {r.status === 'approved' ? 'ready to hand over' : 'waiting for an admin to approve'}
                </p>
              </div>
              {r.status === 'approved' && (
                <Button size="sm" variant="secondary" disabled={handing === r.id} onClick={() => void handOver(r.id)}>
                  Handed over
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {ledger.length === 0 ? (
        <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          Nothing earned yet.
        </p>
      ) : (
        <div className="space-y-1">
          {ledger.map((e) => (
            <div key={e.id} className="flex items-center justify-between gap-2 text-xs py-1"
              style={{ borderBottom: '1px solid var(--color-border)' }}>
              <span style={{ color: 'var(--color-text-secondary)' }}>{ledgerLabel(e)}</span>
              <span className="flex items-center gap-2 flex-shrink-0">
                <span className="font-semibold tabular-nums"
                  style={{ color: 'var(--color-secondary)' }}>
                  +{e.points}
                </span>
                <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                  {new Date(e.created_at).toLocaleDateString('en-PH', {
                    day: 'numeric', month: 'short', timeZone: 'Asia/Manila',
                  })}
                </span>
              </span>
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

/**
 * What they have earned and what they are closest to — the same numbers the
 * member sees on their Achievements screen (0093's achievement_progress), so
 * the desk can congratulate someone or tell them what is next. Staff may read
 * unlocks (0028's select_staff policy) and anyone's progress (checked in SQL).
 */
function AchievementsSection({ memberId }: { memberId: string }) {
  const [catalog, setCatalog] = useState<AchievementRow[] | null>(null);
  const [earned, setEarned] = useState<Map<string, string>>(new Map());
  const [progress, setProgress] = useState<Map<string, AchievementProgress> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [cat, un, prog] = await Promise.all([
          listAchievements(false),
          supabase.from('achievement_unlocks').select('achievement_key, unlocked_on').eq('user_id', memberId)
            .order('unlocked_on', { ascending: false }),
          achievementProgress(memberId).catch(() => null),
        ]);
        if (un.error) throw un.error;
        if (!alive) return;
        setCatalog(cat.filter((a) => a.audience === 'member'));
        setEarned(new Map((un.data ?? []).map((r) => [r.achievement_key as string, r.unlocked_on as string])));
        setProgress(prog);
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => { alive = false; };
  }, [memberId]);

  if (failed) {
    return (
      <Section title="Achievements">
        <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>Achievements could not be loaded.</p>
      </Section>
    );
  }
  if (!catalog) return null;

  const got = catalog.filter((a) => earned.has(a.key));
  const latest = [...got].sort((a, b) => (earned.get(b.key) ?? '').localeCompare(earned.get(a.key) ?? '')).slice(0, 3);
  const closest = progress
    ? catalog.filter((a) => !earned.has(a.key) && (progressFraction(progress.get(a.key)) ?? 0) > 0)
        .sort((a, b) => (progressFraction(progress.get(b.key)) ?? 0) - (progressFraction(progress.get(a.key)) ?? 0))
        .slice(0, 2)
    : [];
  const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });

  return (
    <Section title={`Achievements · ${got.length} of ${catalog.length}`}>
      {got.length === 0 ? (
        <p className="text-xs mb-2" style={{ color: 'var(--color-text-muted)' }}>None earned yet.</p>
      ) : (
        <div className="space-y-1 mb-2">
          {latest.map((a) => (
            <div key={a.key} className="flex items-center justify-between gap-2 text-xs py-1" style={{ borderBottom: '1px solid var(--color-border)' }}>
              <span className="text-white truncate">{a.title} <span style={{ color: 'var(--color-text-muted)' }}>· {a.tier}</span></span>
              <span className="text-[10px] flex-shrink-0" style={{ color: 'var(--color-text-muted)' }}>{day(earned.get(a.key)!)}</span>
            </div>
          ))}
        </div>
      )}
      {closest.length > 0 && (
        <div className="space-y-2">
          <p className="text-[12px]" style={{ color: 'var(--color-text-muted)' }}>Closest to unlocking</p>
          {closest.map((a) => {
            const p = progress!.get(a.key)!;
            const f = progressFraction(p) ?? 0;
            return (
              <div key={a.key}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white truncate">{a.title}</span>
                  <span className="tabular-nums" style={{ color: 'var(--color-text-secondary)' }}>
                    {Math.min(p.value, p.threshold)} / {p.threshold}{p.threshold2 != null ? ` · ${Math.min(p.value2 ?? 0, p.threshold2)} / ${p.threshold2}` : ''}
                  </span>
                </div>
                <div className="h-1 mt-1 rounded-full overflow-hidden" style={{ background: 'var(--color-surface-raised)' }}>
                  <div className="h-full rounded-full" style={{ width: `${Math.round(f * 100)}%`, background: 'var(--color-secondary)' }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

const STATUS_WORD: Record<string, string> = {
  active: 'Active',
  pending_approval: 'Awaiting approval',
  suspended: 'Suspended',
  archived: 'Archived',
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold mb-2.5" style={{ color: 'var(--color-text-primary)' }}>
        {title}
      </h3>
      {children}
    </div>
  );
}

/**
 * Which words the member agreed to (0155), not only when. 'unversioned' is an
 * agreement from before versions were kept — real, but nobody can say to which
 * text, and the cell says exactly that. Nothing recorded, or 0155 not pasted:
 * the cell is left out rather than shown as a refusal (same rule as 0079's).
 */
function AgreedVersionsCell({ profileId }: { profileId: string }) {
  const [a, setA] = useState<MemberAgreements | null>(null);
  const [rules, setRules] = useState<{ version: number; accepted_at: string } | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [r, h] = await Promise.all([memberAgreements(profileId), memberHouseRulesVersion(profileId)]);
      if (alive) { setA(r); setRules(h); }
    })();
    return () => { alive = false; };
  }, [profileId]);
  if ((!a || (!a.member_terms && !a.member_privacy)) && !rules) return null;
  // A version is a calendar date ('2026-10-03'), never parsed through Date — that reads it as UTC
  // midnight and shows the day before anywhere west of Greenwich. Same MM/DD/YYYY as formatDate.
  const day = (v: string) => { const [y, m, d] = v.split('-'); return `${m}/${d}/${y}`; };
  const say = (label: string, x: Agreement | null) => !x ? `${label}: none recorded`
    : x.version === 'unversioned' ? `${label}: before versions were kept`
    : `${label}: version of ${day(x.version)}${x.source === 'in_app' ? ` (agreed ${formatDate(x.accepted_at)} in the app)` : ''}`;
  return (
    <InfoCell icon={FileCheck} label="Versions agreed" className="col-span-2"
      value={[a && `${say('Terms', a.member_terms)} · ${say('Privacy', a.member_privacy)}`,
        rules && `House rules: version ${rules.version} (agreed ${formatDate(rules.accepted_at)})`].filter(Boolean).join(' · ')} />
  );
}

function InfoCell({
  icon: Icon, label, value, className, mono,
}: {
  icon: typeof User; label: string; value: string | null | undefined; className?: string; mono?: boolean;
}) {
  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <div className="flex items-center gap-1.5 mb-0.5">
        <Icon size={13} style={{ color: 'var(--color-text-muted)' }} />
        <span className="text-[12px]" style={{ color: 'var(--color-text-secondary)' }}>{label}</span>
      </div>
      {/* An absent value reads as absent. It never falls back to another
          member's data, a placeholder name, or an invented default. */}
      <p className={`text-[13.5px] truncate ${value ? 'text-white' : ''} ${mono ? 'font-mono tracking-widest' : ''}`}
        style={value ? undefined : { color: 'var(--color-text-muted)' }}>
        {value || 'Not on file'}
      </p>
    </div>
  );
}

/**
 * The member's gym streak (0151, 0272): their own weekly target, the run, whether this week is about to
 * break it, a lapsed membership's pause, the restores made, and the desk's own restore of the most
 * recent missed week (within 14 days, for a reason). Says so when Streaks are switched off.
 */
function StreakSection({ memberId }: { memberId: string }) {
  const on = moduleOn(useGymModules(), 'streaks');
  const [s, setS] = useState<MemberStreak | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<RestoreReason>('sick');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => { const r = await memberStreak(memberId); if (alive) setS(r); })();
    return () => { alive = false; };
  }, [memberId]);
  if (!on) {
    return (
      <Section title="Gym streak">
        <p className="text-[12.5px]" style={{ color: 'var(--color-text-muted)' }}>Streaks are switched off at this gym (Your app, Progress).</p>
      </Section>
    );
  }
  if (!s) return null;
  const week = s.frozen ? 'Frozen, paused'
    : s.lapse?.inGrace ? 'Paused, membership ended'
    : s.needed === 0 ? 'Reached'
    : s.atRisk ? `Needs ${s.needed}, every day left`
    : s.outOfReach ? 'Out of reach'
    : `${s.daysThisWeek} of ${s.target}`;
  const restore = async () => {
    setSaving(true);
    try {
      const r = await restoreMemberStreak(memberId, reason, note);
      setS(r);
      setAsking(false);
      setNote('');
      showToast(`Streak restored: ${r.current} ${r.current === 1 ? 'week' : 'weeks'}`, 'success');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not restore it', 'error');
    } finally {
      setSaving(false);
    }
  };
  const field = { background: 'var(--color-bg)', border: '1px solid var(--color-border)' };
  return (
    <Section title="Gym streak">
      <div className="grid grid-cols-4 gap-x-6 gap-y-4">
        <MiniStat label="Current" value={`${s.current} ${s.current === 1 ? 'week' : 'weeks'}`} />
        <MiniStat label="Best" value={`${s.best} ${s.best === 1 ? 'week' : 'weeks'}`} />
        <MiniStat label="Target" value={`${s.target} days`} sub="a week, their choice" />
        <MiniStat label="This week" value={week} />
      </div>
      {s.lapse?.inGrace && (
        <p className="text-[12px] mt-3" style={{ color: 'var(--color-text-secondary)' }}>
          Membership ended {formatDate(s.lapse.endedOn)}. The streak waits until {formatDate(s.lapse.renewBy)}; renewing by then keeps it.
        </p>
      )}
      {s.memberRestore && (
        <p className="text-[12px] mt-3" style={{ color: 'var(--color-secondary)' }}>
          Missed last week. They can restore it in the app today ({s.memberRestore.left} left this month).
        </p>
      )}
      {s.deskRestore && !asking && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-[12px]" style={{ color: 'var(--color-text-secondary)' }}>
            Missed the week of {formatDate(s.deskRestore.week)}: a {s.deskRestore.lost}-week streak. You can restore it until {formatDate(s.deskRestore.until)}.
          </p>
          <Button size="sm" variant="secondary" onClick={() => setAsking(true)}>Restore streak</Button>
        </div>
      )}
      {s.deskRestore && asking && (
        <div className="mt-3 pt-3 space-y-2" style={{ borderTop: '1px solid var(--color-border)' }}>
          <div>
            <label className="text-[12px] block mb-1" style={{ color: 'var(--color-text-muted)' }}>Reason</label>
            <select value={reason} onChange={(e) => setReason(e.target.value as RestoreReason)}
              className="w-full px-3 py-2 rounded-xl text-white text-xs" style={field}>
              {RESTORE_REASONS.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[12px] block mb-1" style={{ color: 'var(--color-text-muted)' }}>{reason === 'other' ? 'What happened' : 'Note (optional)'}</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200}
              className="w-full px-3 py-2 rounded-xl text-white text-xs" style={field} />
          </div>
          <p className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
            Brings the streak back to {s.deskRestore.restoredTo} {s.deskRestore.restoredTo === 1 ? 'week' : 'weeks'}. The missed week adds no week. Recorded with your name.
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setAsking(false)} className="flex-1">Cancel</Button>
            <Button size="sm" variant="secondary" disabled={saving || (reason === 'other' && !note.trim())} onClick={() => void restore()} className="flex-1">
              {saving ? 'Restoring…' : 'Restore'}
            </Button>
          </div>
        </div>
      )}
      {s.restores.length > 0 && (
        <div className="mt-3">
          {s.restores.map((r) => (
            <Row key={r.week} title={`Restored the week of ${formatDate(r.week)}`}
              subtitle={r.kind === 'member' ? `By the member, a ${r.weeks}-week streak`
                : `By ${r.by ?? 'the desk'}, ${RESTORE_REASONS.find((x) => x.key === r.reason)?.label.toLowerCase() ?? 'no reason'}`}
              note={r.note} />
          ))}
        </div>
      )}
    </Section>
  );
}

function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[12px] truncate" style={{ color: 'var(--color-text-secondary)' }}>{label}</p>
      <p className="text-[20px] font-semibold text-white truncate tabular-nums leading-tight mt-0.5">{value}</p>
      {sub && <p className="text-[12px] truncate" style={{ color: 'var(--color-text-muted)' }}>{sub}</p>}
    </div>
  );
}

function Row({
  title, subtitle, right, note,
}: {
  title: string; subtitle?: string; right?: React.ReactNode; note?: string | null;
}) {
  return (
    <div className="py-2.5" data-row style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13.5px] text-white font-medium truncate">{title}</p>
          {subtitle && <p className="text-[12px] truncate" style={{ color: 'var(--color-text-secondary)' }}>{subtitle}</p>}
        </div>
        {right && <div className="flex-shrink-0">{right}</div>}
      </div>
      {note && <p className="text-[12px] mt-1" style={{ color: 'var(--color-text-secondary)' }}>{note}</p>}
    </div>
  );
}

/**
 * The gym program this member follows (0122), and how far in. Computed from
 * their finished workout logs by `program_progress()`, so it cannot disagree
 * with the workout log below it.
 */
function ProgramSection({ memberId }: { memberId: string }) {
  const [days, setDays] = useState<ProgressDay[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const d = await memberProgramProgress(memberId);
      if (alive) setDays(d);
    })();
    return () => { alive = false; };
  }, [memberId]);

  // Before 0122, or unreadable: say nothing rather than "not following".
  if (days === undefined || days === null) return null;
  if (days.length === 0) {
    return (
      <Section title="Program">
        <Empty text="Not following a gym program. Members start one under Train; a coach can assign one." />
      </Section>
    );
  }
  const done = days.filter((d) => d.done).length;
  const next = days.find((d) => !d.done);
  return (
    <Section title="Program">
      <Row title={days[0].programName}
        subtitle={`${done} of ${days.length} training days done${next ? ` · next: week ${next.week}, ${next.workoutName}` : ' · finished'}`} />
    </Section>
  );
}

/**
 * The member's coaching rooms (0128) and classwork record (0129): which rooms
 * they are in, and how much of what their coaches set they turned in on time.
 * Computed in SQL from the hand-ins; nothing here is stored or typed.
 */
function RoomsSection({ memberId }: { memberId: string }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof memberRoomsSummary>> | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => { const d = await memberRoomsSummary(memberId); if (alive) setData(d); })();
    return () => { alive = false; };
  }, [memberId]);
  // Before 0128, or unreadable: nothing, rather than "in no rooms".
  if (!data) return null;
  const KIND = { class: 'Class', pt: '1-on-1', group: 'Group' } as const;
  const r = data.record;
  return (
    <Section title={`Coaching rooms (${data.rooms.length})`}>
      {data.rooms.length === 0 ? (
        <Empty text="In no rooms. Booking a class or a 1-on-1 puts them in its room; a coach can give them a group code." />
      ) : (
        <div >
          {data.rooms.map((x) => <Row key={x.id} title={x.name} subtitle={`${KIND[x.kind]} · ${x.trainerName}`} />)}
          {r && r.assigned > 0 && (
            <Row title="Classwork" subtitle={`${r.onTime} of ${r.assigned} on time · ${r.late} late · ${r.missing} missing`} />
          )}
        </div>
      )}
    </Section>
  );
}

/**
 * The member's personal records (0123), detected by the database from their
 * logged sets. Weights are self-typed, so the desk can remove one that is
 * obviously not real: its points are taken back and it stops being the bar a
 * real lift has to beat.
 */
function RecordsSection({ memberId }: { memberId: string }) {
  const [records, setRecords] = useState<MemberRecord[] | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  /** Removing a record takes points back — it asks why (owner, 2026-10-28). */
  const [toRemove, setToRemove] = useState<MemberRecord | null>(null);
  const load = useCallback(async () => { setRecords(await memberRecords(memberId)); }, [memberId]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  // Before 0123, or unreadable: nothing, rather than "no records".
  if (records === undefined || records === null) return null;
  const remove = async (reason: string) => {
    const r = toRemove;
    if (!r) return;
    setBusy(r.id);
    try {
      await removeRecord(r.id);
      await recordReason({ action: 'record.removed', subjectType: 'personal_record', subjectId: r.id, memberId,
        summary: `Removed the record ${r.exerciseName} ${recordValue(r.kind, r.value)} and its points`, reason });
      showToast(`${r.exerciseName} ${recordValue(r.kind, r.value)} removed, and its points taken back.`, 'success');
      setToRemove(null);
      await load();
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section title={`Personal records (${records.length})`}>
      {records.length === 0 ? (
        <Empty text="None yet. A set heavier (or longer) than their best on an exercise becomes one." />
      ) : (
        <div >
          {records.slice(0, 8).map((r) => (
            <Row key={r.id} title={`${r.exerciseName}: ${recordValue(r.kind, r.value)}`}
              subtitle={`up from ${recordValue(r.kind, r.previous)} · ${formatDate(r.achievedAt)}`}
              right={
                <Button size="sm" variant="ghost" disabled={busy === r.id} onClick={() => setToRemove(r)}
                  aria-label={`Remove record ${r.exerciseName} ${recordValue(r.kind, r.value)}`}>
                  Remove
                </Button>
              } />
          ))}
        </div>
      )}
      <ReasonDialog isOpen={!!toRemove} onClose={() => setToRemove(null)} title="Remove the record" danger
        message={toRemove ? <>Remove <b className="text-white">{toRemove.exerciseName}: {recordValue(toRemove.kind, toRemove.value)}</b>? Its points are taken back, and it stops being the bar a real lift has to beat.</> : ''}
        confirmText="Remove" quick={['Not a real lift', 'Typed by mistake', 'Wrong exercise']} onConfirm={remove} />
    </Section>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-xl px-4 py-6 text-center text-[11px]"
      style={{ background: 'var(--color-surface-raised)', border: '1px dashed var(--color-border)', color: 'var(--color-text-muted)' }}>
      {text}
    </div>
  );
}

/**
 * The member's coach and until when (0181) — under "paid to the coach" this is
 * all the gym sees, never the money. Nothing at all before 0181 or with no
 * coaching; a link to Coaching for the rest.
 */
function CoachingSection({ memberId }: { memberId: string }) {
  const [row, setRow] = useState<CoachingRow | null>(null);
  const [coachName, setCoachName] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const c = await memberCoaching(memberId);
      setRow(c);
      if (c) {
        const { data } = await supabase.from('gym_people').select('first_name, last_name').eq('id', c.trainer_id).maybeSingle();
        const p = data as { first_name: string; last_name: string } | null;
        setCoachName(p ? `${p.first_name} ${p.last_name}` : null);
      }
    })();
  }, [memberId]);
  if (!row) return null;
  return (
    <Section title="Coach">
      <div data-drawer-coaching className="py-3" style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
        <p className="text-sm font-semibold text-white">{coachName ?? 'Their coach'}{row.kind === 'group' ? ' · group' : ''}</p>
        <p className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
          {row.status === 'active' && row.ends_on
            ? `Until ${new Date(`${row.ends_on}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' })}`
            : COACHING_STATUS_WORDS[row.status]}
          {row.fee_mode === 'trainer_direct' ? ' · paid to the coach' : ''}
        </p>
      </div>
    </Section>
  );
}
