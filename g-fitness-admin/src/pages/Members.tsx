import AddMemberWizard from '../components/members/AddMemberWizard';
import TransferRequests from '../components/members/TransferRequests';
import { openTransfers } from '../lib/api/membershipTransfer';
import { platformSuspendedIds } from '../lib/api/platformSuspensions';
import { gymSwitchMarks } from '../lib/api/gymSwitches';
import { setAccountStatus } from '../lib/api/accountEvents';
import {
  declineMembershipRequest, listOpenMembershipRequests,
  type OpenMembershipRequest,
} from '../lib/api/membershipRequests';
import { motion } from 'framer-motion';
import SideWindow from '../components/ui/SideWindow';
import { useState, useEffect, useCallback } from 'react';
import { useBranding } from '../hooks/useBranding';
import { useSearchParams } from 'react-router-dom';
import Popover from '../components/ui/Popover';
import { useFitRows } from '../hooks/useFitRows';
import { RdSelect, RdButton, DotMenu, EmptyBlock, SearchField, Initials, CountUp, MiniBars } from '../components/ui/rd';
import { Av, Pager } from './attendance/parts';
import FloatingWindow from '../components/ui/FloatingWindow';
import './attendance/att.css';
import { supabase } from '../lib/supabaseClient';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import ReasonDialog from '../components/ui/ReasonDialog';
import { recordReason } from '../lib/api/reasons';
import MembershipActionDialog from '../components/ui/MembershipActionDialog';
import MemberDetailDrawer from '../components/ui/MemberDetailDrawer';
import ViewMenu from '../components/ui/ViewMenu';
import InviteMembersPanel from '../components/InviteMembersPanel';
import FormField, { SectionLabel, FieldDivider } from '../components/ui/FormField';
import DatePicker from '../components/ui/DatePicker';
import { formatDate, formatPhoneNumber } from '../utils/formatters';
import { formatCheckInCode } from '../utils/checkInCode';
import { exportMembersToCSV } from '../utils/exportUtils';
import { UserPlus, Edit2, Archive, Download, Users, Filter, X, CheckCircle, XCircle, Clock, Eye, Pause, Play, Ban, ArrowUp, ArrowDown, UserX, UserCheck, Link2, Search, ArrowLeftRight, Inbox } from 'lucide-react';
import { showToast } from '../utils/toast';
import {
  listMembers,
  listArchivedMembers,
  listPendingRegistrations,
  rejectPendingRegistration,
  updateMemberProfile,
  startFreeMembership,
} from '../lib/api/members';
import { updateProfile } from '../lib/api/profiles';
import {
  listMemberships, freezeMembership, unfreezeMembership, cancelMembership,
  type MembershipActionDetail,
} from '../lib/api/memberships';
import { listPlans } from '../lib/api/membershipPlans';
import { approveRegistration } from '../services/deskActions';
import { notifyUser } from '../lib/api/notify';
import type {
  PendingRegistrationRow,
  MembershipPlanRow,
  ProfileStatus,
  MembershipStatus,
  MembershipRow,
} from '../types/db';
import { realEmail } from '../lib/api/logins';
import PlacePicker from '../components/ui/PlacePicker';
import SwitchesList from '../components/members/SwitchesList';
import { gymSwitchList } from '../lib/api/gymSwitches';
import SkelRows from '../components/ui/SkelRows';
import FigBreakdown from '../components/ui/FigBreakdown';
import { useLive } from '../lib/live';

/** A member row joined with their current membership, for the roster table. */
interface MemberRow {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  /** Uploaded avatar, or null — <Avatar> falls back to initials. */
  photoUrl: string | null;
  email: string;
  phone: string;
  address: string;
  qrCode: string;
  experienceLevel: string;
  dateOfBirth: string;
  gender: string;
  accountStatus: ProfileStatus;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelationship: string;
  joinedOn: string;
  planName: string;
  membershipStatus: MembershipStatus | null;
  expiryDate: string | null;
  /** The live membership row itself — freeze/cancel act on it, not on the member. */
  membership: MembershipRow | null;
}

const EXPERIENCE_LEVELS = ['beginner', 'intermediate', 'advanced'];
const GENDERS = [
  { value: '', label: 'Not set' },
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'prefer_not_to_say', label: 'Prefer not to say' },
];


/**
 * What the membership badge actually says.
 *
 * The cell used to render the raw enum, so this column showed a lowercase
 * **"pending"** — three characters from the word used by the "Pending" button
 * in the header, which opens something else entirely: the *registration* queue.
 * One means "this member has not paid yet", the other means "this person cannot
 * log in until you approve them", and the roster gave them the same word.
 *
 * The pill's colour is `statusTone`; this is its text, deliberately not the enum.
 */
const MEMBERSHIP_LABEL: Record<MembershipStatus, string> = {
  active: 'Active',
  pending: 'Awaiting payment',
  expired: 'Expired',
  frozen: 'Frozen',
  cancelled: 'Cancelled',
};

/** Rows a page shows (the mock-up's ten). */
const PER_PAGE = 10;
/** The View menu (2026-11-27): the table (as before), a one line list, or tiles with each member's photo. */
const VIEWS: [string, string][] = [['details', 'Details'], ['list', 'List'], ['tiles', 'Tiles']];
/** Tiles do not measure like table rows; a page of them scrolls inside its own box. */
const TILE_PAGE = 24;
type ChipKey = 'all' | 'active' | 'expiring' | 'pending' | 'approval' | 'expired' | 'suspended';

/** Days of remaining membership below which the roster starts warning. */
const EXPIRING_SOON_DAYS = 7;

type SortKey = 'name' | 'plan' | 'membership' | 'expiry' | 'joined';

/** Local calendar date as YYYY-MM-DD. Never toISOString() — that shifts to UTC. */
function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Whole days until a membership lapses, or null when the question doesn't apply
 * — no membership, a plan that never expires, or one that was never activated.
 * Negative means it has already lapsed.
 */
function daysUntilExpiry(row: MemberRow): number | null {
  if (!row.membership || row.membership.never_expires || !row.expiryDate) return null;
  return Math.round(
    (new Date(`${row.expiryDate}T00:00:00`).getTime() - new Date(`${todayKey()}T00:00:00`).getTime()) / 86_400_000
  );
}

export default function Members() {
  // The gym's own name: a welcome from Ferrer Gym must not greet a member
  // in Core Fitness's name (0110).
  const branding = useBranding();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [plans, setPlans] = useState<MembershipPlanRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  /** 0237: the Switching window, and how many are waiting to switch in (the tab's count). */
  const [switchesOpen, setSwitchesOpen] = useState(false);
  const [switchMarks, setSwitchMarks] = useState({ in: 0 });
  useEffect(() => { void gymSwitchList().then((l) => setSwitchMarks({ in: (l ?? []).filter((r) => r.direction === 'in' && r.status === 'pending').length })); }, []);
  /** 0226: people Core Fitness suspended — marked, never explained. */
  const [byPlatform, setByPlatform] = useState<Set<string>>(new Set());
  useEffect(() => { void (async () => { setByPlatform(await platformSuspendedIds()); })(); }, []);
  /** 0227: members switching in from another gym, and those who left for one. */
  const [switches, setSwitches] = useState<{ switchingIn: Set<string>; switchedOut: Set<string> }>({ switchingIn: new Set(), switchedOut: new Set() });
  useEffect(() => { void (async () => { setSwitches(await gymSwitchMarks()); })(); }, []);

  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  /** Rows that fit the table's own box (the page never scrolls, 2026-10-11). */
  const { ref: fitRef, perPage, rowHeight: fitRowHeight } = useFitRows(PER_PAGE);
  /** The stat chips double as filters (the mock-up's row of counts). */
  const [chip, setChip] = useState<ChipKey>('all');
  const [planFilter, setPlanFilter] = useState('all');
  /** The Filter button's panel: account status and sort. */
  const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);
  const [filters, setFilters] = useState({
    accountStatus: 'all' as 'all' | ProfileStatus,
    membershipStatus: 'all' as 'all' | MembershipStatus,
  });

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editing, setEditing] = useState<MemberRow | null>(null);
  const [toArchive, setToArchive] = useState<MemberRow | null>(null);
  const [toFreeze, setToFreeze] = useState<MemberRow | null>(null);
  const [toCancel, setToCancel] = useState<MemberRow | null>(null);
  const [toSuspend, setToSuspend] = useState<MemberRow | null>(null);
  // `?pending=1` is how the Dashboard's "sign-ups to approve" button lands here
  // with the queue already open — read once, in the initialiser, not an effect.
  const [searchParams, setSearchParams] = useSearchParams();
  const [showPendingPanel, setShowPendingPanel] = useState(() => searchParams.get('pending') === '1');
  const [showInvite, setShowInvite] = useState(() => searchParams.get('invite') === '1');
  /** Closes the panel and drops the flag, so a reload does not reopen it. */
  const closePendingPanel = () => {
    setShowPendingPanel(false);
    if (searchParams.has('pending')) {
      setSearchParams((prev) => { prev.delete('pending'); return prev; }, { replace: true });
    }
  };
  const [pendingCount, setPendingCount] = useState(0);
  /** Members asking to pause or stop (0118). Null = 0118 not pasted; the
      section then renders nothing rather than an empty promise. */
  const [msRequests, setMsRequests] = useState<OpenMembershipRequest[] | null>(null);
  /** Requests to transfer days (0291), counted for the Requests tab; the window lists them itself. */
  const [transferCount, setTransferCount] = useState(0);
  /** A request's Open: the member opens on Membership with Freeze or Cancel marked (2026-12-07). */
  const [reqFocus, setReqFocus] = useState<{ id: string; kind: 'freeze' | 'cancel' } | null>(null);
  const requestTotal = (msRequests?.length ?? 0) + transferCount;
  /** The decline box, open on one request. */
  const [decliningId, setDecliningId] = useState<string | null>(null);
  /** Every request in a floating window, so many of them never push the table down. */
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [declineWhy, setDeclineWhy] = useState('');
  /** The member whose full record is open in the drawer. `?open=<id>` is how
   *  the header search and the Activity feed land on one member (via
   *  /members/:id) — read once, in the initialiser, like `?pending`. */
  const [viewingId, setViewingId] = useState<string | null>(() => searchParams.get('open'));
  const view = VIEWS.some(([k]) => k === searchParams.get('view')) ? searchParams.get('view')! : 'details';
  const pane = searchParams.get('pane') === '1';
  const setLook = (v: string, p: boolean) => {
    // Kept on the account too (0285, owner 2026-11-28), so it is there after leaving the page or signing out.
    // A query only runs once awaited or then'd: this one is fired and forgotten.
    void supabase.rpc('set_view_pref', { p_key: 'admin.members', p_value: { view: v, pane: p } }).then(() => undefined, () => undefined);
    setSearchParams((prev) => {
      if (v === 'details') prev.delete('view'); else prev.set('view', v);
      if (p) prev.set('pane', '1'); else prev.delete('pane');
      return prev;
    }, { replace: true });
    setCurrentPage(1);
  };
  // With no layout in the address, the one this person chose last time (0285). Before 0285 the call fails: Details.
  useEffect(() => {
    if (searchParams.has('view') || searchParams.has('pane')) return;
    let alive = true;
    void (async () => {
      const { data, error } = await supabase.rpc('my_view_prefs');
      const saved = !error && data && typeof data === 'object' ? (data as Record<string, { view?: string; pane?: boolean }>)['admin.members'] : undefined;
      if (!alive || !saved) return;
      setSearchParams((prev) => {
        if (saved.view && saved.view !== 'details' && VIEWS.some(([k]) => k === saved.view)) prev.set('view', saved.view);
        if (saved.pane) prev.set('pane', '1');
        return prev;
      }, { replace: true });
    })();
    return () => { alive = false; };
    // Once, on arriving at the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const closeDrawer = () => {
    setViewingId(null); setReqFocus(null);
    if (searchParams.has('open')) {
      setSearchParams((prev) => { prev.delete('open'); return prev; }, { replace: true });
    }
  };
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'name', dir: 'asc' });
  /** Each member's newest check-in in the last 120 days, for Last visit. Missing = none in that time. */
  const [lastVisit, setLastVisit] = useState<Map<string, string>>(new Map());
  const [remindOpen, setRemindOpen] = useState(false);
  useEffect(() => {
    void (async () => {
      const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
      const { data } = await supabase.from('attendance').select('member_id, check_in_time').gte('check_in_time', since).order('check_in_time', { ascending: false }).limit(5000);
      const map = new Map<string, string>();
      for (const r of (data ?? []) as { member_id: string; check_in_time: string }[]) if (!map.has(r.member_id)) map.set(r.member_id, r.check_in_time);
      setLastVisit(map);
    })();
  }, []);

  /** `quiet` when the gym changed elsewhere (0314): the table stays while the new rows load. */
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const [rows, memberships, planList] = await Promise.all([
        showArchived ? listArchivedMembers() : listMembers(),
        listMemberships(),
        listPlans(),
      ]);
      setPlans(planList);

      // Newest membership per member — a member can renew, so there may be several.
      const currentByMember = new Map<string, (typeof memberships)[number]>();
      for (const m of memberships) {
        const existing = currentByMember.get(m.member_id);
        if (!existing || new Date(m.created_at) > new Date(existing.created_at)) {
          currentByMember.set(m.member_id, m);
        }
      }

      setMembers(
        rows.map(({ profile, member }) => {
          const ms = currentByMember.get(profile.id);
          return {
            id: profile.id,
            firstName: profile.first_name,
            lastName: profile.last_name,
            fullName: `${profile.first_name} ${profile.last_name}`.trim(),
            photoUrl: profile.photo_url ?? null,
            email: profile.email,
            phone: profile.phone ?? '',
            address: member.address ?? '',
            qrCode: member.qr_code ?? '',
            experienceLevel: member.experience_level ?? '',
            dateOfBirth: member.date_of_birth ?? '',
            gender: member.gender ?? '',
            accountStatus: profile.status,
            emergencyContactName: member.emergency_contact_name ?? '',
            emergencyContactPhone: member.emergency_contact_phone ?? '',
            emergencyContactRelationship: member.emergency_contact_relationship ?? '',
            joinedOn: member.created_at ?? profile.created_at,
            planName: ms?.membership_plans?.name ?? '—',
            membershipStatus: ms?.status ?? null,
            expiryDate: ms?.expiry_date ?? null,
            membership: ms ?? null,
          };
        })
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load members', 'error');
    } finally {
      setLoading(false);
    }
  }, [showArchived]);

  const loadMsRequests = useCallback(async () => {
    const [ms, tr] = await Promise.all([listOpenMembershipRequests(), openTransfers()]);
    setMsRequests(ms); setTransferCount(tr?.length ?? 0);
  }, []);
  useEffect(() => { void (async () => { await loadMsRequests(); })(); }, [loadMsRequests]);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  // A sign-up, a payment, a freeze or cancel request from the member app (0314).
  useLive(['profile', 'member', 'membership', 'membership_request', 'payment'], () => {
    void load(true); void loadMsRequests();
    listPendingRegistrations().then((list) => setPendingCount(list.length)).catch(() => {});
  });

  useEffect(() => {
    listPendingRegistrations()
      .then((list) => setPendingCount(list.length))
      .catch(() => {});
  }, [showPendingPanel]);

  const q = searchTerm.trim().toLowerCase();
  // Only the digits typed, and only when there are some: a name has none, and
  // every phone number "includes" the empty string — which made every member
  // match a name search (2026-10-09).
  const qDigits = q.replace(/\D/g, '');
  const qCode = q.replace(/[\s-]/g, '');
  // Word by word, so "Lea R. Lorenzana" finds "Lea Lorenzana": a middle initial
  // (one letter) and the word order never stop a match.
  const qWords = q.split(/[\s,.]+/).filter((w) => w.length > 1);
  const filtered = members.filter((m) => {
    const hay = `${m.fullName} ${m.email}`.toLowerCase();
    // Phone and check-in code included: at a front desk the member is standing
    // there, and what they can give you is a number, not a spelling.
    const matchesSearch =
      !q ||
      hay.includes(q) ||
      (qWords.length > 0 && qWords.every((w) => hay.includes(w))) ||
      (qDigits.length >= 3 && m.phone.replace(/\D/g, '').includes(qDigits)) ||
      (qCode.length >= 3 && formatCheckInCode(m.id).toLowerCase().replace(/\s/g, '').includes(qCode));
    const matchesAccount =
      filters.accountStatus === 'all' || m.accountStatus === filters.accountStatus;
    const matchesMembership =
      filters.membershipStatus === 'all' || m.membershipStatus === filters.membershipStatus;
    const matchesPlan = planFilter === 'all' || m.planName === planFilter;
    const d = daysUntilExpiry(m);
    const matchesChip =
      chip === 'all' ? true
      : chip === 'active' ? m.membershipStatus === 'active'
      : chip === 'expiring' ? m.membershipStatus === 'active' && d != null && d >= 0 && d <= EXPIRING_SOON_DAYS
      : chip === 'pending' ? m.membershipStatus === 'pending'
      : chip === 'approval' ? m.accountStatus === 'pending_approval'
      : chip === 'expired' ? m.membershipStatus === 'expired'
      : m.accountStatus === 'suspended';
    return matchesSearch && matchesAccount && matchesMembership && matchesPlan && matchesChip;
  });

  const sorted = [...filtered].sort((a, b) => {
    const dir = sort.dir === 'asc' ? 1 : -1;
    switch (sort.key) {
      case 'plan':
        return dir * a.planName.localeCompare(b.planName);
      case 'membership':
        return dir * (a.membershipStatus ?? 'zzz').localeCompare(b.membershipStatus ?? 'zzz');
      case 'expiry': {
        // A member with no expiry date sorts last either way, rather than
        // pretending to be the oldest or the furthest out.
        const av = a.expiryDate ?? '';
        const bv = b.expiryDate ?? '';
        if (!av && !bv) return 0;
        if (!av) return 1;
        if (!bv) return -1;
        return dir * av.localeCompare(bv);
      }
      case 'joined':
        return dir * a.joinedOn.localeCompare(b.joinedOn);
      default:
        return dir * a.fullName.localeCompare(b.fullName);
    }
  });

  // Clamped here, not corrected in an effect: a taller window means fewer
  // pages, and the one that was open may no longer exist.
  const per = view === 'tiles' ? TILE_PAGE : perPage;
  const page = Math.min(currentPage, Math.max(1, Math.ceil(sorted.length / per)));
  const paginated = sorted.slice((page - 1) * per, page * per);
  const pages = Math.max(1, Math.ceil(sorted.length / per));

  const planNames = [...new Set(members.map((m) => m.planName))].filter((p) => p !== '—').sort();

  const toggleSort = (key: SortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
    setCurrentPage(1);
  };

  const expiringSoon = members.filter((m) => {
    const d = daysUntilExpiry(m);
    return m.membershipStatus === 'active' && d != null && d >= 0 && d <= EXPIRING_SOON_DAYS;
  }).length;

  /**
   * Freeze, unfreeze, cancel — the three membership actions the front desk owns.
   *
   * All three are recorded, reversible transactions on the membership row, which
   * is the line drawn for what staff may do. None of them delete anything.
   */
  // The dialog owns the error now: the database's refusal ("already frozen
  // twice this month") has to be readable *in* the form, not as a toast that
  // vanishes while the desk is still looking at half-filled fields.
  const handleFreeze = async (detail: Omit<MembershipActionDetail, 'memberId'>) => {
    if (!toFreeze?.membership) return;
    await freezeMembership(toFreeze.membership.id, { ...detail, memberId: toFreeze.id });
    showToast(`${toFreeze.fullName}'s membership is frozen`, 'success');
    setToFreeze(null);
    await load();
  };

  /**
   * Let a member who is already on the roster sign in.
   *
   * Distinct from `approveMemberRegistration`, which the Pending panel uses:
   * that one works off the `pending_registrations` queue and also copies the
   * intake details the member typed at sign-up onto their row. This is for a
   * member whose row already exists — added at the desk, or approved through
   * the queue before and later suspended — where the only thing standing
   * between them and the app is `profiles.status`.
   *
   * They are told. An account that quietly starts working is one the member
   * finds out about by trying again days later.
   */
  const handleApprove = async (m: MemberRow) => {
    try {
      // Audited like every other status change (0069). Approving needs no
      // reason, but it still belongs on the account's history — 'when did they
      // get in' is a question the desk asks about a member who is now suspended.
      await setAccountStatus(m.id, 'active');
      // And give them something to be a member *of*. Flipping the status alone
      // let them sign in with no membership at all — every screen that asks
      // what their plan allows got nothing back, so they were admitted and
      // still could not check in. Idempotent, so a member who already has a
      // plan keeps it.
      await startFreeMembership(m.id);
      showToast(`${m.fullName} can now sign in: started on the free plan`, 'success');
      notifyUser({
        userId: m.id,
        type: 'membership',
        title: 'Your account is approved',
        message: 'You can sign in to the app now.',
        actionUrl: '/member/home',
      }).catch(() => undefined);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not approve that account', 'error');
    }
  };

  /** One renewal reminder to each member expiring this week, in their app (2026-10-20). */
  const remindAll = async () => {
    const due = members.filter((m) => { const d = daysUntilExpiry(m); return m.membershipStatus === 'active' && d != null && d >= 0 && d <= EXPIRING_SOON_DAYS; });
    let sent = 0;
    for (const m of due) {
      const d = daysUntilExpiry(m);
      try {
        await notifyUser({ userId: m.id, type: 'membership', title: 'Your membership is ending soon',
          message: `Your ${m.planName} membership ends ${d === 0 ? 'today' : `in ${d} day${d === 1 ? '' : 's'}`}. Renew at the desk or in the app to keep training.`,
          actionUrl: '/member/renew' });
        sent += 1;
      } catch { /* counted */ }
    }
    setRemindOpen(false);
    showToast(`Reminder sent to ${sent} of ${due.length}`, sent === due.length ? 'success' : 'error');
  };

  /** Ending a freeze early undoes one — it asks why (owner, 2026-10-28; 0219's record_reason). */
  const [toResume, setToResume] = useState<MemberRow | null>(null);
  const handleUnfreeze = async (reason: string) => {
    const m = toResume;
    if (!m?.membership) return;
    await unfreezeMembership(m.membership);
    await recordReason({ action: 'membership.resumed', subjectType: 'membership', subjectId: m.membership.id, memberId: m.id,
      summary: `Resumed ${m.fullName}'s frozen membership`, reason });
    showToast(`${m.fullName}'s membership resumed: frozen days added back`, 'success');
    setToResume(null);
    await load();
  };

  const handleCancel = async (detail: Omit<MembershipActionDetail, 'memberId'>) => {
    if (!toCancel?.membership) return;
    await cancelMembership(toCancel.membership.id, { ...detail, memberId: toCancel.id });
    showToast(`${toCancel.fullName}'s membership cancelled: access runs to expiry`, 'success');
    setToCancel(null);
    await load();
  };

  /**
   * Suspend / reactivate straight from the roster.
   *
   * This was reachable only through the Edit modal's Account Status dropdown,
   * which meant locking someone out was three clicks and a Save behind a form
   * full of unrelated fields.
   */
  const handleSuspendToggle = async (reason?: string) => {
    if (!toSuspend) return;
    const next: ProfileStatus = toSuspend.accountStatus === 'suspended' ? 'active' : 'suspended';
    try {
      // Through the RPC (0069), so the status and the reason land in one
      // transaction and cannot come apart. A bare update could not carry the
      // reason at all, and reported success when RLS declined it.
      await setAccountStatus(toSuspend.id, next, reason);
      showToast(
        next === 'suspended'
          ? `${toSuspend.fullName} suspended: they can no longer log in`
          : `${toSuspend.fullName} reactivated`,
        'success'
      );
      setToSuspend(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not change that account', 'error');
    }
  };

  const handleArchive = async (reason?: string) => {
    if (!toArchive) return;
    try {
      await setAccountStatus(toArchive.id, showArchived ? 'active' : 'archived', reason);
      showToast(
        showArchived
          ? `${toArchive.fullName} restored to the active roster.`
          : `${toArchive.fullName} archived. Their payment and attendance history is kept.`,
        'success'
      );
      setToArchive(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update member', 'error');
    }
  };

  const activeCount = members.filter((m) => m.membershipStatus === 'active').length;
  const pendingPayment = members.filter((m) => m.membershipStatus === 'pending').length;
  const awaitingApproval = members.filter((m) => m.accountStatus === 'pending_approval').length;
  const share = members.length ? activeCount / members.length : null;
  const CHIPS: { key: ChipKey; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: members.length },
    { key: 'active', label: 'Active', count: activeCount },
    { key: 'expiring', label: 'Expiring', count: expiringSoon },
    { key: 'pending', label: 'Payment due', count: pendingPayment },
    { key: 'approval', label: 'Awaiting approval', count: awaitingApproval },
    { key: 'expired', label: 'Expired', count: members.filter((m) => m.membershipStatus === 'expired').length },
    { key: 'suspended', label: 'Suspended', count: members.filter((m) => m.accountStatus === 'suspended').length },
  ];
  const pickChip = (k: ChipKey) => { setChip(k); setCurrentPage(1); };
  const exportCsv = () => exportMembersToCSV(
    sorted.map((m) => ({
      fullName: m.fullName, email: m.email, phone: m.phone, address: m.address, dateOfBirth: m.dateOfBirth,
      gender: m.gender, experienceLevel: m.experienceLevel, accountStatus: m.accountStatus, planName: m.planName,
      membershipStatus: m.membershipStatus, expiryDate: m.expiryDate, neverExpires: m.membership?.never_expires ?? false,
      joinedOn: m.joinedOn, emergencyContactName: m.emergencyContactName, emergencyContactPhone: m.emergencyContactPhone,
      emergencyContactRelationship: m.emergencyContactRelationship, checkInCode: formatCheckInCode(m.id),
    })),
  );
  const sortHead = (label: string, key: SortKey) => (
    <button type="button" onClick={() => toggleSort(key)} className="inline-flex items-center gap-1 uppercase" style={{ color: sort.key === key ? 'var(--a-p300)' : 'inherit', letterSpacing: 'inherit' }}>
      {label}{sort.key === key && (sort.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
    </button>
  );

  // The cards' numbers — every one from the roster on screen, nothing stored.
  const expiringRows = members.filter((m) => { const d = daysUntilExpiry(m); return m.membershipStatus === 'active' && d != null && d >= 0 && d <= EXPIRING_SOON_DAYS; });
  const toRenew = expiringRows.reduce((a, m) => a + Number((m.membership as (MembershipRow & { membership_plans?: { price?: number } }) | null)?.membership_plans?.price ?? 0), 0);
  const monthKey = todayKey().slice(0, 7);
  const prevMonth = (() => { const [y, mo] = monthKey.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; })();
  const newThis = members.filter((m) => (m.joinedOn ?? '').slice(0, 7) === monthKey).length;
  const newPrev = members.filter((m) => (m.joinedOn ?? '').slice(0, 7) === prevMonth).length;
  const monthName = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-PH', { month: 'long' });
  // New members in each of the last six months, oldest first (the "New this month" card's bars).
  const lastSix = Array.from({ length: 6 }, (_, i) => {
    const [y, mo] = monthKey.split('-').map(Number);
    const d = new Date(Date.UTC(y, mo - 1 - (5 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const joinsBy = lastSix.map((k) => members.filter((m) => (m.joinedOn ?? '').slice(0, 7) === k).length);
  const firstName = (n: string) => { const [f, l] = n.split(' '); return l ? `${f} ${l[0]}.` : f; };
  const ago = (iso: string | undefined) => {
    if (!iso) return 'Never';
    const d = Math.round((new Date(`${todayKey()}T00:00:00`).getTime() - new Date(`${iso.slice(0, 10)}T00:00:00`).getTime()) / 86_400_000);
    if (d <= 0) return `Today ${new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }).toLowerCase()}`;
    if (d === 1) return 'Yesterday';
    if (d < 14) return `${d} days ago`;
    if (d < 60) return `${Math.round(d / 7)} weeks ago`;
    return formatDate(iso.slice(0, 10));
  };

  /** A member's request to pause or cancel — the first sits above the table, all of them in a floating window. */
  const requestOf = (r: OpenMembershipRequest, more = 0) => (
            <div key={r.id} className="a-card" style={{ flexDirection: 'column', gap: 8, padding: '11px 14px', borderColor: 'color-mix(in srgb, var(--a-amber) 32%, transparent)', background: 'var(--a-alight)' }}>
              <div className="flex items-center gap-3">
                <Pause size={18} style={{ color: 'var(--a-a300)' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ fontSize: 13 }}>{r.memberName} asks to {r.kind === 'freeze' ? `pause for ${r.requestedDays} days` : 'cancel'}{r.planName ? ` (${r.planName})` : ''}</b>
                  <div className="a-sub truncate">&ldquo;{r.reason}&rdquo;{r.expiryDate ? ` · term ends ${r.expiryDate}` : ''} · {r.kind === 'freeze' ? 'freezing' : 'cancelling'} them closes the request</div>
                </div>
                {more > 0 && <button type="button" className="a-btn ghost sm" style={{ color: 'var(--a-a300)' }} onClick={() => setRequestsOpen(true)} data-see-all-requests>See all {more + 1}</button>}
                <button type="button" className="a-btn soft sm" onClick={() => { setRequestsOpen(false); setReqFocus({ id: r.memberId, kind: r.kind === 'freeze' ? 'freeze' : 'cancel' }); setViewingId(r.memberId); }} data-tip={`Open ${r.memberName} to ${r.kind === 'freeze' ? 'freeze' : 'cancel'} their plan`}>Open</button>
                <button type="button" className="a-btn ghost sm" onClick={() => { setDecliningId(r.id); setDeclineWhy(''); }}>Turn down</button>
              </div>
              {decliningId === r.id && (
                <form className="flex items-center gap-2" onSubmit={(e) => {
                  e.preventDefault();
                  void (async () => {
                    try {
                      await declineMembershipRequest(r.id, declineWhy.trim());
                      setDecliningId(null);
                      await loadMsRequests();
                      showToast('The member has been told.', 'success');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'That did not work', 'error');
                    }
                  })();
                }}>
                  <label className="a-input sm" style={{ flex: 1 }}><input value={declineWhy} autoFocus maxLength={280} placeholder="Why? The member reads this." onChange={(e) => setDeclineWhy(e.target.value)} /></label>
                  <button type="submit" className="a-btn violet sm" disabled={declineWhy.trim().length === 0}>Send</button>
                  <button type="button" className="a-btn ghost sm" onClick={() => setDecliningId(null)}>Cancel</button>
                </form>
              )}
            </div>
  );

  return (
    <div className="att" data-members>
      {showInvite && <InviteMembersPanel onClose={() => setShowInvite(false)} onAddWalkIn={() => setIsAddOpen(true)} />}

      <div className="a-head">
        <div className="min-w-0">
          <h1>{showArchived ? 'Archived members' : 'Members'}</h1>
          <p>{showArchived ? 'History kept: restore anyone from the row menu.'
            : `${members.length} members · ${activeCount} active${expiringSoon ? ` · ${expiringSoon} expiring this week` : ''}`}</p>
        </div>
        <nav className="a-tabs" data-rd-tabs aria-label="Members views">
          <a href="#" className={!showArchived ? 'on' : ''} onClick={(e) => { e.preventDefault(); setShowArchived(false); setCurrentPage(1); setChip('all'); }}><Users size={14} />Members{!showArchived && <em>{members.length}</em>}</a>
          <a href="#" onClick={(e) => { e.preventDefault(); setShowPendingPanel(true); }} data-open-signups><Clock size={14} />Sign-ups{pendingCount > 0 && <em>{pendingCount}</em>}</a>
          {/* Members asking to pause, cancel or transfer (owner, 2026-12-07): a tab, not banners that pushed the roster down. */}
          <a href="#" onClick={(e) => { e.preventDefault(); setRequestsOpen(true); }} data-open-requests className={requestTotal > 0 ? 'a-tab-ask' : undefined}><Inbox size={14} />Requests{requestTotal > 0 && <em>{requestTotal}</em>}</a>
          <a href="#" onClick={(e) => { e.preventDefault(); setSwitchesOpen(true); }} data-open-switches><ArrowLeftRight size={14} />Switching{switchMarks.in > 0 && <em>{switchMarks.in}</em>}</a>
          <a href="#" className={showArchived ? 'on' : ''} onClick={(e) => { e.preventDefault(); setShowArchived(true); setCurrentPage(1); setChip('all'); }}><Archive size={14} />Archived</a>
        </nav>
        <button type="button" className="a-btn" onClick={() => setShowInvite(true)}><Link2 size={15} />Invite link</button>
        <button type="button" className="a-btn amber" onClick={() => setIsAddOpen(true)}><UserPlus size={15} />Add member</button>
      </div>

      {/* The Schedule's layout (owner, 2026-11-28): the figures in a column on the left, the roster takes the width. */}
      {/* With a member's pane docked open the figures step aside, so the table and the pane keep their room. */}
      <div className={`mb-split ${showArchived || pane ? 'one' : ''}`}>
      {!showArchived && !pane && (
        <div className="a-figstrip mb-figs" data-members-hero>
          <button type="button" className="a-card press text-left" onClick={() => pickChip('active')}>
            <div className="a-lbl">Active</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><div className="a-num"><CountUp value={activeCount} /></div><span className="a-sub">of {members.length}{share !== null ? ` · ${Math.round(share * 100)}%` : ''}</span></div>
            {share !== null && <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10 }}><div className="a-bar"><i style={{ width: `${share * 100}%` }} /></div></div>}
          </button>
          <div className="a-card" style={expiringSoon ? { borderColor: 'var(--a-warn-line, #3e310f)' } : undefined} data-expiring-card>
            <div className="a-lbl" style={expiringSoon ? { color: 'var(--a-a300)' } : undefined}>Expiring in {EXPIRING_SOON_DAYS} days</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><div className="a-num"><CountUp value={expiringSoon} /></div>{toRenew > 0 && <span className="a-sub">₱{toRenew.toLocaleString('en-PH')} to renew</span>}</div>
            <div className="a-sub" style={{ marginTop: 8 }}>
              {expiringSoon === 0 ? 'Nobody this week.' : <>
                {expiringRows.slice(0, 2).map((m) => firstName(m.fullName)).join(' · ')}{expiringSoon > 2 ? ` · +${expiringSoon - 2}` : ''} ·{' '}
                <button type="button" className="a-link" style={{ color: 'var(--a-a300)', fontSize: 11 }} onClick={() => pickChip('expiring')}>show</button>{' · '}
                <button type="button" className="a-link" style={{ color: 'var(--a-a300)', fontSize: 11 }} onClick={() => setRemindOpen(true)} data-remind-all>remind all</button>
              </>}
            </div>
          </div>
          <button type="button" className="a-card press text-left" onClick={() => pickChip('pending')}>
            <div className="a-lbl">Payment due</div>
            <div className="a-num"><CountUp value={pendingPayment} /></div>
            <div className="a-sub" style={{ marginTop: 6 }}>{pendingPayment === 1 ? 'a plan waiting for its first cash' : 'plans waiting for their first cash'}</div>
          </button>
          <div className="a-card">
            <div className="a-lbl">New this month</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><div className="a-num"><CountUp value={newThis} /></div>
              <span className="a-sub"><span className={newThis >= newPrev ? 'a-up' : 'a-dn'}>{newThis >= newPrev ? '▲' : '▼'} {Math.abs(newThis - newPrev)}</span> vs {monthName(prevMonth)}</span>
              <div style={{ marginLeft: 'auto', width: 88, alignSelf: 'flex-end' }} data-joins-bars>
                <MiniBars values={joinsBy} labels={lastSix.map((k) => `${monthName(k)}, new members`)} />
              </div></div>
            <div className="a-sub" style={{ marginTop: 6 }}>
              {pendingCount > 0 ? <button type="button" className="a-link" style={{ fontSize: 11, color: 'var(--a-p300)' }} onClick={() => setShowPendingPanel(true)}>{pendingCount} sign-up{pendingCount === 1 ? '' : 's'} waiting for you</button> : 'no sign-ups waiting'}
            </div>
          </div>
          <FigBreakdown title="Active members by plan" empty="Nobody is on an active plan yet."
            rows={[...members.filter((m) => m.membershipStatus === 'active').reduce((acc, m) => acc.set(m.planName || 'No plan', (acc.get(m.planName || 'No plan') ?? 0) + 1), new Map<string, number>())]
              .sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ key: k, label: k, value: v, sub: activeCount ? `${Math.round((v / activeCount) * 100)}% of active` : undefined }))} />
        </div>
      )}

      <div className="mb-main">
      {/* 0237: members moving between gyms — who is switching in, who switched out, what to do. */}
      {switchesOpen && (
        <SideWindow label="Switching gyms" data-switches-window onClose={() => setSwitchesOpen(false)}
          title="Switching gyms" blurb="Members moving here from another gym, and those who left for one."
          figure={{ n: switchMarks.in, word: switchMarks.in === 1 ? 'asking to switch in' : 'asking to switch in' }}
          facts={[
            { icon: <UserPlus size={14} />, text: 'A member belongs to one gym at a time. Approving a switch-in is the same as any sign-up: your joining rules and plans apply.' },
            { icon: <Archive size={14} />, text: 'When someone leaves, nothing of theirs is deleted here.' },
            { icon: <ArrowLeftRight size={14} />, text: 'The other gym is never named: that is the member’s business.' },
          ]}
          say={switchMarks.in ? `${switchMarks.in === 1 ? 'One member is' : `${switchMarks.in} members are`} waiting to switch in.` : 'Nobody is waiting to switch in.'}
          art="/images/admin-art/mascot-map.webp">
          <SwitchesList
            onOpenSignups={() => { setSwitchesOpen(false); setShowPendingPanel(true); }}
            onOpenRequests={() => { setSwitchesOpen(false); setRequestsOpen(true); }}
            onOpenMember={(id) => { setSwitchesOpen(false); setViewingId(id); }} />
        </SideWindow>
      )}
      {/* ── Members asking to pause or stop (0118) — granting is not a button: freezing or cancelling the member the way the
          desk always has closes the request — and asking to transfer their days to someone else (0291). ── */}
      <FloatingWindow open={requestsOpen} onClose={() => setRequestsOpen(false)} title="Member requests" icon={Inbox} count={requestTotal} data-requests-window>
        <div className="att flex flex-col gap-2" style={{ height: 'auto', overflow: 'visible', padding: '12px 18px' }}>
          {requestTotal === 0 && <p className="a-sub">No member is asking to pause, cancel or transfer right now.</p>}
          {msRequests && msRequests.length > 0 && <div className="flex flex-col gap-2" data-ms-requests>{msRequests.map((r) => requestOf(r))}</div>}
          <TransferRequests list people={members.map((m) => ({ id: m.id, name: m.fullName }))} onOpenMember={(id) => { setRequestsOpen(false); setViewingId(id); }}
            onChanged={() => { void load(); void loadMsRequests(); }} />
        </div>
      </FloatingWindow>

      {/* ── The roster ── */}
      <div className="a-roster" data-view={view} data-pane={pane ? '' : undefined}>
      <div className="a-card" style={{ flex: 1, minWidth: 0 }} data-members-table>
        <div className="a-ct" data-members-toolbar>
          <div className="flex gap-1.5 min-w-0 overflow-hidden" data-rd-chips>
            {CHIPS.map((c) => (
              <button key={c.key} type="button" className={`a-chip ${chip === c.key ? 'v' : ''}`} onClick={() => pickChip(c.key)} data-chip={c.key} aria-pressed={chip === c.key}>{c.label} <em>{c.count}</em></button>
            ))}
          </div>
          <div className="flex gap-1.5 items-center flex-none">
            <label className="a-input sm" style={{ width: 170 }}><Search size={14} />
              <input value={searchTerm} onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }} placeholder="Name, phone, code…" aria-label="Search members" /></label>
            <select className="a-chip" value={planFilter} onChange={(e) => { setPlanFilter(e.target.value); setCurrentPage(1); }} aria-label="Filter by plan" style={{ maxWidth: 120 }}>
              <option value="all">All plans</option>{planNames.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <select className="a-chip" value={`${sort.key}:${sort.dir}`} onChange={(e) => { const [key, dir] = e.target.value.split(':'); setSort({ key: key as SortKey, dir: dir as 'asc' | 'desc' }); setCurrentPage(1); }} aria-label="Sort by" style={{ maxWidth: 120 }}>
              <option value="name:asc">Name A–Z</option><option value="name:desc">Name Z–A</option>
              <option value="joined:desc">Newest</option><option value="joined:asc">Oldest</option>
              <option value="expiry:asc">Ending soonest</option><option value="expiry:desc">Ending latest</option>
              <option value="plan:asc">Plan</option><option value="membership:asc">Status</option>
            </select>
            <button type="button" className={`a-chip ${filters.accountStatus !== 'all' || filters.membershipStatus !== 'all' ? 'on' : ''}`} onClick={(e) => setFilterAnchor(filterAnchor ? null : e.currentTarget)} aria-expanded={!!filterAnchor} data-tip="Account and membership status">
              <Filter size={12} />Filter
            </button>
            <ViewMenu views={VIEWS} view={view} pane={pane} onChange={setLook} />
            <button type="button" className="a-btn sm" onClick={exportCsv} data-tip="Export what the table shows"><Download size={13} />Export</button>
          </div>
          <Popover anchor={filterAnchor} open={!!filterAnchor} onClose={() => setFilterAnchor(null)} width={280}>
            <div className="p-4 flex flex-col gap-3">
              <label className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>Account status
                <RdSelect value={filters.accountStatus} onChange={(v) => { setFilters({ ...filters, accountStatus: v as typeof filters.accountStatus }); setCurrentPage(1); }} label="Account status" className="w-full mt-1">
                  <option value="all">All</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="pending_approval">Pending approval</option>
                </RdSelect>
              </label>
              <label className="text-[13px]" style={{ color: 'var(--color-text-secondary)' }}>Membership
                <RdSelect value={filters.membershipStatus} onChange={(v) => { setFilters({ ...filters, membershipStatus: v as typeof filters.membershipStatus }); setCurrentPage(1); }} label="Filter by membership" className="w-full mt-1">
                  <option value="all">All statuses</option><option value="active">Active</option><option value="pending">Awaiting payment</option>
                  <option value="expired">Expired</option><option value="frozen">Frozen</option><option value="cancelled">Cancelled</option>
                </RdSelect>
              </label>
              <div className="flex gap-2">
                <RdButton size="sm" variant="ghost" className="flex-1" onClick={() => {
                  setFilters({ accountStatus: 'all', membershipStatus: 'all' }); setPlanFilter('all'); setChip('all'); setSearchTerm(''); setFilterAnchor(null); setCurrentPage(1);
                }}>Clear all</RdButton>
                <RdButton size="sm" variant="primary" className="flex-1" onClick={() => setFilterAnchor(null)}>Done</RdButton>
              </div>
            </div>
          </Popover>
        </div>

        {view === 'tiles' && !loading && (
          <div className="a-scroll a-tiles" style={{ flex: 1 }} data-member-tiles>
            {paginated.map((m) => {
              const daysLeft = daysUntilExpiry(m);
              return (
                <button key={m.id} type="button" className={`a-tile${pane && viewingId === m.id ? ' on' : ''}`} onClick={() => setViewingId(m.id)} data-member-row>
                  <Av name={m.fullName} photo={m.photoUrl} />
                  <b className="block truncate">{m.fullName}</b>
                  <span className="a-sub truncate">{m.planName || 'No plan'}</span>
                  <span className="a-sub">{m.accountStatus === 'pending_approval' ? 'Awaiting approval' : m.accountStatus === 'suspended' ? 'Suspended'
                    : !m.membershipStatus ? 'No plan' : m.membershipStatus === 'pending' ? 'Payment due'
                    : daysLeft == null ? MEMBERSHIP_LABEL[m.membershipStatus] : daysLeft < 0 ? `Ended ${-daysLeft} days ago` : `${MEMBERSHIP_LABEL[m.membershipStatus]}, ${daysLeft} days left`}</span>
                </button>
              );
            })}
          </div>
        )}
        {/* key: a new view is a new box, so useFitRows measures its rows again (List's rows are shorter). */}
        <div key={view} ref={fitRef} className="a-scroll" style={{ flex: 1, display: view === 'tiles' && !loading ? 'none' : undefined }} data-rd-table>
          <table className={`a-table${view === 'list' ? ' a-compact' : ''}`}>
            <thead><tr>
              <th>{sortHead('Member', 'name')}</th><th>Phone</th><th>{sortHead('Plan', 'plan')}</th><th>{sortHead('Status', 'membership')}</th>
              <th>{sortHead('Ends', 'expiry')}</th><th>Last visit</th><th />
            </tr></thead>
            <tbody>
              {!loading && paginated.map((m) => {
                const daysLeft = daysUntilExpiry(m);
                const lapsingSoon = m.membershipStatus === 'active' && daysLeft != null && daysLeft >= 0 && daysLeft <= EXPIRING_SOON_DAYS;
                const frozenOnce = (m.membership?.freeze_count ?? 0) >= 1;
                const pill = m.accountStatus === 'pending_approval' ? <span className="a-pill b">Awaiting approval</span>
                  : m.accountStatus === 'suspended' ? <span className="a-pill a">Suspended</span>
                  : !m.membershipStatus ? <span className="a-sub">No plan</span>
                  : lapsingSoon ? <span className="a-pill a">Expiring</span>
                  : m.membershipStatus === 'pending' ? <span className="a-pill a">Payment due</span>
                  : <span className={`a-pill ${m.membershipStatus === 'active' ? 'v' : m.membershipStatus === 'frozen' ? 'a' : ''}`}>{MEMBERSHIP_LABEL[m.membershipStatus]}</span>;
                const ends = m.membershipStatus === 'pending' ? 'payment due'
                  : daysLeft == null ? '' : daysLeft < 0 ? `ended ${-daysLeft} day${daysLeft === -1 ? '' : 's'} ago` : daysLeft === 0 ? 'today' : `${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
                const joined = m.joinedOn ? new Date(m.joinedOn).toLocaleDateString('en-PH', { month: 'short', year: 'numeric' }) : null;
                return (
                  <tr key={m.id} data-member-row onClick={() => setViewingId(m.id)} className={pane && viewingId === m.id ? 'on' : undefined} style={{ cursor: 'pointer', height: filtered.length > perPage ? fitRowHeight : undefined }}>
                    <td><div className="a-who"><Av name={m.fullName} photo={m.photoUrl} />
                      <div className="min-w-0"><b className="block truncate">{m.fullName}</b>
                        {byPlatform.has(m.id) && <span className="a-sub" data-platform-suspended-mark style={{ color: 'var(--a-a300)' }}>Suspended by Core Fitness</span>}
                        {switches.switchingIn.has(m.id) && <span className="a-sub" data-switching-in style={{ color: 'var(--a-p300)' }}>Switching in from another gym</span>}
                        {switches.switchedOut.has(m.id) && <span className="a-sub" data-switched-out>Switched to another gym</span>}
                        <div className="a-sub truncate">{m.experienceLevel ? m.experienceLevel[0].toUpperCase() + m.experienceLevel.slice(1) : 'No level set'}{joined ? ` · joined ${joined}` : ''}</div></div></div></td>
                    <td>{m.phone ? formatPhoneNumber(m.phone) : <span className="a-sub">—</span>}</td>
                    <td>{m.planName}</td>
                    <td>{pill}</td>
                    {/* No expiry has two meanings (0024): a lifetime plan, or one never activated. */}
                    <td className="whitespace-nowrap"><b>{m.expiryDate ? new Date(`${m.expiryDate}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : m.membership?.never_expires ? 'Never' : '—'}</b> <span className={`a-sub ${lapsingSoon ? 'a-dn' : ''}`}>{ends}</span></td>
                    <td className="a-sub whitespace-nowrap">{ago(lastVisit.get(m.id))}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                      <span className="inline-flex items-center gap-1.5">
                        {/* The one thing each row needs next, not hidden in the menu. */}
                        {!showArchived && m.accountStatus === 'pending_approval' && (
                          <button type="button" className="a-btn amber sm" onClick={() => void handleApprove(m)} data-tip={`Let ${m.firstName} sign in`}><UserCheck size={12} />Approve</button>
                        )}
                        {!showArchived && m.accountStatus !== 'pending_approval' && m.membershipStatus === 'pending' && (
                          <button type="button" className="a-btn soft sm" onClick={() => setViewingId(m.id)} data-tip="Open them to take the payment">Record payment</button>
                        )}
                        {!showArchived && m.accountStatus !== 'pending_approval' && (lapsingSoon || m.membershipStatus === 'expired') && (
                          <button type="button" className="a-btn soft sm" onClick={() => setViewingId(m.id)} data-tip="Open them to renew">Renew</button>
                        )}
                        <DotMenu label={`Actions for ${m.fullName}`} items={[
                          { label: 'View details', icon: Eye, onClick: () => setViewingId(m.id) },
                          { label: 'Resume membership', icon: Play, onClick: () => setToResume(m), hidden: showArchived || !m.membership || m.membershipStatus !== 'frozen' },
                          { label: frozenOnce ? 'Freeze (used this period)' : 'Freeze membership', icon: Pause, onClick: () => setToFreeze(m),
                            hidden: showArchived || !m.membership || m.membershipStatus !== 'active', disabled: frozenOnce },
                          { label: 'Cancel membership', icon: Ban, onClick: () => setToCancel(m), tone: 'warn', hidden: showArchived || !m.membership || m.membershipStatus !== 'active' },
                          { label: 'Edit member', icon: Edit2, onClick: () => setEditing(m), hidden: showArchived },
                          { label: m.accountStatus === 'suspended' ? 'Reactivate account' : 'Suspend account', icon: m.accountStatus === 'suspended' ? UserCheck : UserX,
                            onClick: () => setToSuspend(m), tone: m.accountStatus === 'suspended' ? undefined : 'warn', hidden: showArchived },
                          { label: showArchived ? 'Restore member' : 'Archive member', icon: Archive, onClick: () => setToArchive(m), tone: showArchived ? undefined : 'danger' },
                        ]} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {loading ? <SkelRows label="Loading members…" />
            : filtered.length === 0 && (
              <div className="a-sub text-center" style={{ padding: 30 }}>
                <b className="block text-white" style={{ fontSize: 14 }}>{members.length === 0 ? (showArchived ? 'No archived members' : 'No members yet') : 'No members match these filters'}</b>
                {members.length === 0 ? (showArchived ? '' : 'Approve a pending sign-up, or use Add member for a walk-in.')
                  : <button type="button" className="a-link" style={{ color: 'var(--a-p300)' }} onClick={() => { setChip('all'); setPlanFilter('all'); setSearchTerm(''); setFilters({ accountStatus: 'all', membershipStatus: 'all' }); }}>Clear filters</button>}
              </div>
            )}
        </div>
        {filtered.length > 0 && (
          <div className="a-sub" style={{ paddingTop: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} data-rd-footer>
            <span>Showing {(page - 1) * per + 1}–{Math.min(filtered.length, page * per)} of {filtered.length} {showArchived ? 'archived members' : 'members'} · click a member to open them</span>
            <Pager page={page} pages={pages} onPage={setCurrentPage} />
          </div>
        )}
      </div>

      {pane && <MemberDetailDrawer docked memberId={viewingId} onClose={closeDrawer} onChanged={load} focus={reqFocus?.id === viewingId ? reqFocus.kind : null} />}
      </div>
      </div>
      </div>

      <ReasonDialog isOpen={!!toResume} onClose={() => setToResume(null)} title="Resume the membership"
        message={<>Resume <b className="text-white">{toResume?.fullName}</b>&rsquo;s frozen membership now? The frozen days are added back to its end date.</>}
        confirmText="Resume" quick={['Back early from the injury', 'Back from travel', 'Frozen by mistake']} onConfirm={handleUnfreeze} />

      {/* "remind all" (2026-10-20): one message to each member expiring this week — the record is the notification,
          never sent without the admin seeing who gets it. */}
      <ConfirmDialog
        isOpen={remindOpen}
        onClose={() => setRemindOpen(false)}
        onConfirm={() => void remindAll()}
        title="Remind members to renew"
        message={`Send a renewal reminder to ${expiringRows.length} member${expiringRows.length === 1 ? '' : 's'} whose membership ends within ${EXPIRING_SOON_DAYS} days? ${expiringRows.slice(0, 6).map((m) => m.fullName).join(', ')}${expiringRows.length > 6 ? `, and ${expiringRows.length - 6} more` : ''}. Each gets it in their app.`}
        confirmText="Send reminders"
        type="info"
      />

      {/* The whole member record, opened by clicking a row. Reloads the roster
          behind it after any write, so a payment taken in the drawer moves the
          membership badge in the table without a manual refresh. */}
      {!pane && <MemberDetailDrawer memberId={viewingId} onClose={closeDrawer} onChanged={load} focus={reqFocus?.id === viewingId ? reqFocus.kind : null} />}

      {isAddOpen && (
        <AddMemberWizard plans={plans} onClose={() => setIsAddOpen(false)} onCreated={load} />
      )}
      {editing && (
        <EditMemberForm member={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />
      )}

      {/* Mounted only while open, with a key, so each decision starts from a
          blank form without a reset effect. */}
      {toFreeze && <MembershipActionDialog
        key={`freeze-${toFreeze.id}`}
        kind="freeze"
        memberName={toFreeze?.fullName ?? 'this member'}
        memberId={toFreeze?.id ?? ''}
        membershipId={toFreeze?.membership?.id ?? ''}
        neverExpires={toFreeze?.membership?.never_expires ?? false}
        expiryLabel={toFreeze?.expiryDate ? formatDate(toFreeze.expiryDate) : null}
        onClose={() => setToFreeze(null)}
        onConfirm={handleFreeze}
      />}

      {toCancel && <MembershipActionDialog
        key={`cancel-${toCancel.id}`}
        kind="cancel"
        memberName={toCancel?.fullName ?? 'this member'}
        memberId={toCancel?.id ?? ''}
        membershipId={toCancel?.membership?.id ?? ''}
        neverExpires={toCancel?.membership?.never_expires ?? false}
        expiryLabel={toCancel?.expiryDate ? formatDate(toCancel.expiryDate) : null}
        onClose={() => setToCancel(null)}
        onConfirm={handleCancel}
      />}

      <ConfirmDialog
        isOpen={!!toSuspend}
        onClose={() => setToSuspend(null)}
        onConfirm={handleSuspendToggle}
        title={toSuspend?.accountStatus === 'suspended' ? 'Reactivate Account' : 'Suspend Account'}
        message={
          toSuspend?.accountStatus === 'suspended'
            ? `Let ${toSuspend?.fullName ?? 'this member'} log in again? Their membership and history are untouched: this only restores access.`
            : `Suspend ${toSuspend?.fullName ?? 'this member'}? They will not be able to log in to the phone app. Their membership keeps running and nothing is deleted, so this is reversible at any time.`
        }
        confirmText={toSuspend?.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
        type={toSuspend?.accountStatus === 'suspended' ? 'info' : 'warning'}
        /* Required to suspend, optional to reinstate — nobody has ever needed to
           justify giving somebody their account back. The database enforces the
           same asymmetry (0069); this only means the admin finds out before the
           click rather than after it. */
        reason={
          toSuspend?.accountStatus === 'suspended'
            ? { label: 'Note (optional)', placeholder: 'Dues settled on 12 September.',
                hint: 'Kept on the account history.' }
            : { label: 'Reason for suspension', required: true,
                placeholder: 'Unpaid dues since August. Spoke to them on the 3rd.',
                hint: 'The member sees this when they try to sign in, and it stays on their account history.' }
        }
      />

      <ConfirmDialog
        isOpen={!!toArchive}
        onClose={() => setToArchive(null)}
        onConfirm={handleArchive}
        reason={
          showArchived
            ? { label: 'Note (optional)', placeholder: 'Rejoined on 1 October.' }
            : { label: 'Reason for archiving', required: true,
                placeholder: 'Moved away: asked to be taken off the roster.',
                hint: 'Kept with their payment and attendance history.' }
        }
        title={showArchived ? 'Restore Member' : 'Archive Member'}
        message={
          showArchived
            ? `Restore ${toArchive?.fullName} to the active roster? They will be able to log in again.`
            : `Archive ${toArchive?.fullName}? They'll be removed from the active roster and can no longer log in, but all payment and attendance history is kept. You can restore them later.`
        }
        confirmText={showArchived ? 'Restore' : 'Archive'}
        cancelText="Cancel"
        type={showArchived ? 'info' : 'danger'}
      />

      {/* Pending registrations (owner, 2026-11-28): the floating page shell, like Add member and Book for a member. */}
      {showPendingPanel && (
        <SideWindow label="Pending registrations" data-pending-dialog onClose={closePendingPanel}
          title="Sign-ups waiting" blurb="People who signed up in the app and are waiting for you."
          figure={{ n: pendingCount, word: 'waiting' }}
          facts={[
            { icon: <CheckCircle size={14} />, text: 'Approving lets them in on the free plan.' },
            { icon: <Clock size={14} />, text: 'What they asked about shows on each, so you can sell it at the desk.' },
            { icon: <XCircle size={14} />, text: 'Rejecting asks for a reason and keeps it on record.' },
          ]}
          say={pendingCount === 0 ? 'All caught up. Nobody is waiting.' : pendingCount === 1 ? 'One person is waiting to get in.' : `${pendingCount} people are waiting to get in.`}
          art={pendingCount ? '/images/admin-art/mascot-kettlebell.webp' : '/images/admin-art/mascot-clipboard.webp'}>
                <PendingRegistrationsList
                  onApprove={async (reg) => {
                    try {
                      // The approval and the "you're in" notice: services/deskActions, shared with Notifications.
                      const { notified } = await approveRegistration(reg, branding.name);
                      setPendingCount((c) => Math.max(0, c - 1));
                      if (reg.auth_user_id && !notified) showToast('Approved, but the member could not be notified', 'error');

                      showToast(`${reg.first_name} ${reg.last_name} approved and activated!`, 'success');
                      await load();
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Failed to approve registration', 'error');
                      throw err;
                    }
                  }}
                  onReject={async (reg, reason) => {
                    try {
                      await rejectPendingRegistration(reg);
                      await recordReason({ action: 'registration.rejected', subjectType: 'member', subjectId: reg.id, memberId: reg.id,
                        summary: `Rejected ${reg.first_name} ${reg.last_name}'s sign-up`, reason });
                      setPendingCount((c) => Math.max(0, c - 1));
                      showToast(`${reg.first_name} ${reg.last_name} registration rejected.`, 'success');
                    } catch (err) {
                      showToast(err instanceof Error ? err.message : 'Failed to reject registration', 'error');
                      throw err;
                    }
                  }}
                />
        </SideWindow>
      )}
    </div>
  );
}


/* ─── Edit Member ─── */
function EditMemberForm({
  member,
  onClose,
  onSaved,
}: {
  member: MemberRow;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const [form, setForm] = useState({
    firstName: member.firstName, lastName: member.lastName, phone: member.phone,
    address: member.address, experienceLevel: member.experienceLevel,
    dateOfBirth: member.dateOfBirth, gender: member.gender,
    emergencyContactName: member.emergencyContactName,
    emergencyContactPhone: member.emergencyContactPhone,
    emergencyContactRelationship: member.emergencyContactRelationship,
  });
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async () => {
    const next: Record<string, string> = {};
    if (!form.firstName.trim()) next.firstName = 'Required.';
    if (!form.lastName.trim()) next.lastName = 'Required.';
    setErrors(next);
    if (Object.keys(next).length > 0) {
      showToast('First and last name are required', 'error');
      return;
    }

    setSaving(true);
    try {
      await updateProfile(member.id, {
        first_name: form.firstName.trim(),
        last_name: form.lastName.trim(),
        phone: form.phone || null,
      });
      await updateMemberProfile(member.id, {
        address: form.address || null,
        experience_level: form.experienceLevel || null,
        // '' would violate the date column; null is what "not on file" means.
        date_of_birth: form.dateOfBirth || null,
        gender: form.gender || null,
        emergency_contact_name: form.emergencyContactName || null,
        emergency_contact_phone: form.emergencyContactPhone || null,
        emergency_contact_relationship: form.emergencyContactRelationship || null,
      });
      showToast(`${form.firstName} ${form.lastName} updated.`, 'success');
      await onSaved();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update member', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Edit Member" subtitle={realEmail(member.email) ?? 'No email'} onClose={onClose}>
      <SectionLabel>Personal Information</SectionLabel>
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" required error={errors.firstName}
          value={form.firstName} onChange={(v) => setForm({ ...form, firstName: v })} />
        <Field label="Last name" required error={errors.lastName}
          value={form.lastName} onChange={(v) => setForm({ ...form, lastName: v })} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Phone" value={form.phone} onChange={(v) => setForm({ ...form, phone: v })} />
        <SelectField label="Experience level" value={form.experienceLevel}
          onChange={(v) => setForm({ ...form, experienceLevel: v })}
          hint="What they say about themselves."
          options={[{ value: '', label: 'Not set' }, ...EXPERIENCE_LEVELS.map((l) => ({ value: l, label: l }))]} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <BirthField label="Date of birth" value={form.dateOfBirth}
          onChange={(v) => setForm({ ...form, dateOfBirth: v })} max={todayKey()} />
        <SelectField label="Gender" value={form.gender} onChange={(v) => setForm({ ...form, gender: v })} options={GENDERS} />
      </div>
      <div>
        <p className="text-sm font-medium mb-2" style={{ color: 'var(--color-text-secondary)' }}>Address</p>
        <PlacePicker value={form.address} onChange={(v) => setForm({ ...form, address: v })} />
      </div>

      {/* The Account Status dropdown that used to sit here is gone.
          Suspending now requires a written reason (0069) and this form has
          nowhere to type one — so the dropdown could only ever have produced
          'A reason is required', from a screen with no way to supply it.

          The roster's own Suspend action asks for the reason and is one click,
          which is what it was added for. Losing a duplicate route to the same
          action is not a loss. */}
      <FieldDivider />
      <SectionLabel>Emergency contact</SectionLabel>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Name" value={form.emergencyContactName} onChange={(v) => setForm({ ...form, emergencyContactName: v })} />
        <Field label="Phone" value={form.emergencyContactPhone} onChange={(v) => setForm({ ...form, emergencyContactPhone: v })} />
      </div>
      <Field label="Relationship" value={form.emergencyContactRelationship}
        onChange={(v) => setForm({ ...form, emergencyContactRelationship: v })} placeholder="e.g. Parent, Spouse" />

      <ModalFooter onClose={onClose} onSubmit={submit} saving={saving} submitLabel="Save Changes" />
    </ModalShell>
  );
}

/* ─── Shared modal pieces ─── */
function ModalShell({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <>
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50" onClick={onClose} />
      <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
        <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
          className="w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden"
          style={{ background: 'var(--surface-solid, #161622)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.12)' }}
          onClick={(e) => e.stopPropagation()}>
          <div className="p-5 flex items-center justify-between" style={{ borderBottom: '1px solid var(--color-border)' }}>
            <div>
              <h2 className="text-lg font-bold text-white">{title}</h2>
              {subtitle && <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>{subtitle}</p>}
            </div>
            <button aria-label="Close" onClick={onClose} className="p-1.5 rounded-lg" style={{ color: 'var(--color-text-muted)' }}><X size={18} /></button>
          </div>
          <div className="p-5 space-y-3 max-h-[60vh] overflow-y-auto scrollbar-thin scrollbar-thumb-dark-border">{children}</div>
        </motion.div>
      </div>
    </>
  );
}

function ModalFooter({ onClose, onSubmit, saving, submitLabel }: { onClose: () => void; onSubmit: () => void; saving: boolean; submitLabel: string }) {
  return (
    <div className="flex items-center gap-3 pt-3" style={{ borderTop: '1px solid var(--color-border)' }}>
      <RdButton className="flex-1" onClick={onClose}>Cancel</RdButton>
      <RdButton className="flex-1" variant="primary" onClick={onSubmit} disabled={saving}>{saving ? 'Saving…' : submitLabel}</RdButton>
    </div>
  );
}

/* These three wrap the shared <FormField>, so a required marker, a hint and an
   inline error read identically here, on Trainers and on Events. The `*` used to
   be typed into the label string ("First Name *"), which meant it could be — and
   was — left off fields that were in fact required. */

const FIELD_CLASS = 'w-full px-3 py-2 rounded-xl text-white text-xs';
const FIELD_STYLE = { background: 'var(--color-bg)', border: '1px solid var(--color-border)' };

function Field({ label, value, onChange, placeholder, required, hint, error, type }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string;
  required?: boolean; hint?: string; error?: string; type?: string;
}) {
  return (
    <FormField label={label} required={required} hint={hint} error={error}>
      <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
        className={FIELD_CLASS} style={FIELD_STYLE} />
    </FormField>
  );
}

/**
 * `max` defaults to today — the DB check constraint rejects a future birth date
 * anyway, and a picker that lets you choose one is a form that fails on submit.
 *
 * `startView="year"` because this is a birth date: paging back from this month
 * to 1998 is 300-odd clicks, so it opens on the year grid instead.
 */
function BirthField({ label, value, onChange, max, hint }: {
  label: string; value: string; onChange: (v: string) => void; max?: string; hint?: string;
}) {
  return (
    <FormField label={label} hint={hint}>
      <DatePicker mode="birth" value={value} max={max} onChange={onChange} startView="year"
        placeholder="Not on file" />
    </FormField>
  );
}

function SelectField({ label, value, onChange, options, hint }: {
  label: string; value: string; onChange: (v: string) => void;
  options: { value: string; label: string }[]; hint?: string;
}) {
  return (
    <FormField label={label} hint={hint}>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className={FIELD_CLASS} style={FIELD_STYLE}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </FormField>
  );
}

/* ─── Pending Registrations List ─── */
function PendingRegistrationsList({
  onApprove,
  onReject,
}: {
  onApprove: (reg: PendingRegistrationRow) => Promise<void>;
  onReject: (reg: PendingRegistrationRow, reason: string) => Promise<void>;
}) {
  const [toReject, setToReject] = useState<PendingRegistrationRow | null>(null);
  const [pendingList, setPendingList] = useState<PendingRegistrationRow[]>([]);
  /** id -> name, so the row can say which plan they asked about. */
  const [planNames, setPlanNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    Promise.all([listPendingRegistrations(), listPlans()])
      .then(([list, plans]) => {
        setPendingList(list);
        setPlanNames(Object.fromEntries(plans.map((p) => [p.id, p.name])));
      })
      .catch(() => showToast('Failed to load pending registrations', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const handleApprove = async (reg: PendingRegistrationRow) => {
    try {
      await onApprove(reg);
      setPendingList((prev) => prev.filter((p) => p.id !== reg.id));
    } catch {
      // onApprove already surfaced the error toast
    }
  };

  const handleReject = async (reason: string) => {
    const reg = toReject;
    if (!reg) return;
    await onReject(reg, reason);
    setPendingList((prev) => prev.filter((p) => p.id !== reg.id));
    setToReject(null);
  };

  const q = search.trim().toLowerCase();
  const shown = q ? pendingList.filter((r) => `${r.first_name} ${r.last_name} ${r.email}`.toLowerCase().includes(q)) : pendingList;

  if (loading) {
    return <SkelRows label="Loading…" />;
  }

  if (pendingList.length === 0) {
    return <EmptyBlock icon={CheckCircle} title="All caught up!" body="No pending registrations to review." />;
  }

  return (
    <>
      {pendingList.length > 4 && (
        <div className="pr-find"><SearchField value={search} onChange={setSearch} placeholder="Find a sign-up by name or email" label="Find a sign-up" /></div>
      )}
      <div className="pr-list" data-pending-list>
        {shown.length === 0 && <p className="text-center py-6 text-[14px]" style={{ color: 'var(--color-text-muted)' }}>Nobody matches “{search}”.</p>}
        {shown.map((reg, i) => {
          const asked = reg.requested_plan_id ? planNames[reg.requested_plan_id] : null;
          const name = `${reg.first_name} ${reg.last_name}`;
          return (
            <motion.div key={reg.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.04 }}
              className="pr-row" data-pending-row>
              <Initials name={name} size={44} />
              <div className="flex-1 min-w-0">
                <p className="pr-name">{name}</p>
                <p className="text-[13.5px] truncate" style={{ color: 'var(--color-text-secondary)' }}>{realEmail(reg.email) ?? 'No email'}</p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <span className="text-[12.5px] inline-flex items-center gap-1" style={{ color: 'var(--color-text-muted)' }}>
                    <Clock size={13} /> Registered {new Date(reg.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                  {/* What approving grants, and what they came in wanting: approving never sells a paid plan. */}
                  <span className="pr-tag">Starts on the free plan</span>
                  {asked && <span className="pr-tag ask">Asked about {asked}</span>}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-none">
                <button type="button" className="am-btn" onClick={() => setToReject(reg)}><XCircle size={14} />Reject</button>
                <button type="button" className="am-btn go" onClick={() => void handleApprove(reg)}><CheckCircle size={14} />Approve</button>
              </div>
            </motion.div>
          );
        })}
      </div>
      <ReasonDialog isOpen={!!toReject} onClose={() => setToReject(null)} title="Reject the sign-up"
        message={<>Reject <b className="text-white">{toReject ? `${toReject.first_name} ${toReject.last_name}` : ''}</b>? They cannot sign in to this gym until they sign up again.</>}
        confirmText="Reject" quick={['Not a member of this gym', 'A duplicate sign-up', 'A test account']} onConfirm={handleReject} />
    </>
  );
}
