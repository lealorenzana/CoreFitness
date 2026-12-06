import { currentMemberCoaching, myCoachings, packageSingleSessions } from '../lib/api/coaching';
import PauseNotice from '../components/booking/PauseNotice';
import './classes.css';
import '../components/layout/more-bento.css';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useUrlState } from '../hooks/useUrlState';
import { useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CalendarCheck, CalendarStar, Check, Moon, SlidersHorizontal, Sun, SunHorizon, Target, User, UsersThree } from '@phosphor-icons/react';
import CenteredDialog from '../components/ui/CenteredDialog';
import { SkeletonList } from '../components/ui/Skeleton';
import Modal from '../components/ui/Modal';
import Avatar from '../components/ui/Avatar';
import { useLiveData } from '../hooks/useLiveData';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import {
  getCurrentMemberId,
  getExperienceLevel,
  setExperienceLevel,
  listBookableClasses,
  bookClass,
  listOpenPtSlots,
  requestPt,
  getEntitlement,
  type BookableClass,
  type BookableSlot,
  type ExperienceLevel,
  type Entitlement,
} from '../services/bookingService';
import { getBookingModes, type BookingModes } from '../lib/api/bookings';
import { listPublicTrainers, trainerName, type PublicTrainer } from '../lib/api/directory';
import { listAllAvailability } from '../lib/api/trainerAvailability';
import { listEvents, eventStatus, type EventRow } from '../lib/api/events';
import { readCache, writeCache } from '../lib/pageCache';
import { joinWaitlist, leaveWaitlist } from '../lib/api/waitlist';
import { weekRangeLabel } from '../utils/dates';
import { useSetTabHeader } from '../components/layout/tabHeaderStore';
import type { ClassLevel } from '../types/db';
import { Page, PageTitle } from '../components/ui/page';
import { CoachTarotDeck, CoachTimesTarot, TarotFrame } from '../components/booking/CoachTarot';
import ArtCalendar from '../components/ui/ArtCalendar';
import NotebookClassCalendar from './train/NotebookClassCalendar';
import NotebookClassCard from './train/NotebookClassCard';
import WidgetDrawer from './train/WidgetDrawer';
import { useCycle } from '../components/layout/useCycle';
import ClassTicketDetail from './train/ClassTicketDetail';
import { useHistorySheet } from '../hooks/useHistorySheet';
import { myViewPref, setViewPref } from '../lib/api/viewPrefs';
import { getBookingRules, repeatBooking, type BookingRules } from '../lib/api/bookingRules';
import { requestPtSession } from '../lib/api/ptSessions';
import '../components/coaching/ask-sheet.css';
import { Chip, LineRow, NocButton, Panel, ProgressBar, SectionHead, TextTabs } from '../components/ui/noc';

/**
 * Everything the first paint of this screen needs, cached as one object.
 *
 * Four queries fan out on mount and all four have to land before the page is
 * worth looking at, so they are remembered together — a half-restored screen
 * showing classes but no entitlement would render the booking actions in the
 * wrong state. Only `load()` writes it.
 */
interface BookClassSnapshot {
  memberId: string | null;
  classes: BookableClass[];
  level: ExperienceLevel | null;
  trainers: PublicTrainer[];
  entitlement: Entitlement | null;
}

const CACHE_KEY = 'member:book-class';

const LEVELS: { id: ExperienceLevel; label: string; desc: string }[] = [
  { id: 'beginner', label: 'Beginner', desc: 'New to fitness, or back after a break' },
  { id: 'intermediate', label: 'Intermediate', desc: '6+ months training consistently' },
  { id: 'advanced', label: 'Advanced', desc: '2+ years of dedicated training' },
];

const LEVEL_LABEL: Record<ClassLevel, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
  all_levels: 'All levels',
};

type Filter = 'classes' | 'pt' | 'events';
type Band = 'am' | 'mid' | 'pm';

const BANDS: { id: Band; label: string }[] = [
  { id: 'am', label: 'AM' },
  { id: 'mid', label: 'Mid' },
  { id: 'pm', label: 'PM' },
];

/**
 * The matrix's three rows. Before 11:00 is a morning session, 11:00–15:59 the
 * lunch and early-afternoon block, 16:00 on the after-work block — the three
 * times a member in Mamburao actually chooses between.
 */
function bandOf(iso: string): Band {
  const h = new Date(iso).getHours();
  return h < 11 ? 'am' : h < 16 ? 'mid' : 'pm';
}

/** Local calendar day key — never toISOString(), which shifts a Manila evening into tomorrow. */
function dayKeyOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function dayTitle(d: Date): string {
  const today = new Date();
  const key = dayKeyOf(d);
  if (key === dayKeyOf(today)) return `Today, ${d.getDate()}`;
  return `${d.toLocaleDateString('en-US', { weekday: 'long' })} ${d.getDate()}`;
}

interface Cell { count: number; mine: boolean }

/**
 * Seven days from `start`, each with its three bands counted.
 *
 * Built over fixed calendar days rather than only the days with something on
 * them — the empty cells are the point: they are how a member sees Thursday is
 * free without tapping anything.
 */
function buildWeek<T>(start: Date, rows: T[], iso: (r: T) => string, mine: (r: T) => boolean) {
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  const keys = days.map(dayKeyOf);
  const grid: Record<Band, Cell[]> = {
    am: days.map(() => ({ count: 0, mine: false })),
    mid: days.map(() => ({ count: 0, mine: false })),
    pm: days.map(() => ({ count: 0, mine: false })),
  };
  for (const r of rows) {
    const idx = keys.indexOf(dayKeyOf(new Date(iso(r))));
    if (idx < 0) continue;
    const cell = grid[bandOf(iso(r))][idx];
    cell.count += 1;
    if (mine(r)) cell.mine = true;
  }
  return { days, keys, grid };
}

/**
 * The week matrix: weekday initials over AM / Mid / PM, a count per cell.
 *
 * Replaces the day rail and the bento timetable. The bento existed to stop a
 * day of classes reading as a spreadsheet; the matrix does that better by
 * showing the *shape* of the week before any single class. Selection is
 * structure, so the selected day is violet; a cell holding the member's own
 * booking carries a violet dot.
 */
function WeekMatrix({
  week,
  selected,
  onSelect,
}: {
  week: ReturnType<typeof buildWeek>;
  selected: number;
  onSelect: (i: number) => void;
}) {
  const initials = week.days.map((d) => d.toLocaleDateString('en-US', { weekday: 'narrow' }));
  return (
    <div role="grid" aria-label="Sessions this week"
      className="grid items-center" style={{ gridTemplateColumns: '38px repeat(7, minmax(0, 1fr))', gap: 5 }}>
      <span />
      {week.days.map((d, i) => (
        <button key={week.keys[i]} onClick={() => onSelect(i)}
          aria-label={d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}
          aria-pressed={i === selected}
          className="text-center" style={{ fontSize: 12, height: 20, fontWeight: i === selected ? 700 : 400,
            color: i === selected ? 'var(--color-primary-300)' : 'var(--color-text-muted)' }}>
          {initials[i]}
        </button>
      ))}
      {BANDS.map((b) => (
        <FragmentRow key={b.id} label={b.label} cells={week.grid[b.id]} selected={selected} onSelect={onSelect} />
      ))}
    </div>
  );
}

function FragmentRow({
  label, cells, selected, onSelect,
}: {
  label: string;
  cells: Cell[];
  selected: number;
  onSelect: (i: number) => void;
}) {
  return (
    <>
      {/* Morning, midday, evening at a glance — the band's icon above its name. */}
      <span className="flex flex-col items-center" style={{ gap: 2, fontSize: 12, color: 'var(--color-text-muted)' }}>
        <span aria-hidden className="inline-flex" style={{ color: 'var(--color-primary-300)' }}>
          {label === 'AM' ? <SunHorizon size={15} weight="duotone" /> : label === 'Mid' ? <Sun size={15} weight="duotone" /> : <Moon size={14} weight="duotone" />}
        </span>
        {label}
      </span>
      {cells.map((c, i) => {
        const on = i === selected;
        return (
          <button
            key={i}
            onClick={() => onSelect(i)}
            aria-label={`${label}: ${c.count} ${c.count === 1 ? 'session' : 'sessions'}${c.mine ? ', one is yours' : ''}`}
            // The AI bubble's orb language. "Something on" must still read at a
            // glance against "nothing on" — that contrast IS the matrix — so
            // sessions are lavender glass and empty slots faint glass; the
            // chosen day is the orb (core + ring) where it has sessions and the
            // ring alone where it has none.
            className={`relative grid place-items-center orb-cell ${
              on ? (c.count ? 'orb-cell--on' : 'orb-cell--ring') : c.count ? 'orb-cell--busy' : ''}`}
            style={{
              height: 40, fontSize: 13, fontWeight: 600,
              color: on && c.count ? '#fff' : c.count ? 'var(--color-primary-300)' : 'var(--color-text-muted)',
            }}
          >
            {c.count || ''}
            {c.mine && (
              <span aria-hidden className="absolute orb-dot" style={{ top: 5, right: 5, width: 6, height: 6 }} />
            )}
          </button>
        );
      })}
    </>
  );
}

function Legend() {
  // Swatches are the same orb surfaces the matrix draws, so the key cannot drift.
  const swatch = (cls: string) => (
    <span aria-hidden className={`orb-cell ${cls}`} style={{ width: 14, height: 14, borderRadius: 4 }} />
  );
  return (
    <div className="flex items-center flex-wrap" style={{ gap: 14, fontSize: 12, color: 'var(--color-text-secondary)' }}>
      <span className="flex items-center" style={{ gap: 6 }}>{swatch('orb-cell--busy')}Sessions on</span>
      <span className="flex items-center" style={{ gap: 6 }}>{swatch('')}Nothing on</span>
      <span className="flex items-center" style={{ gap: 6 }}>
        <span aria-hidden className="orb-dot" style={{ width: 6, height: 6 }} />
        Yours
      </span>
    </div>
  );
}

/**
 * What a class row's trailing word says, and whether tapping the row books it.
 *
 * A clash is not the same refusal as "full" or "your plan does not allow it",
 * so it keeps its own word — the member can act on this one, by cancelling the
 * other thing, which is why the row goes on to name it.
 *
 * A full class offers the waitlist (0096) — "Waitlist", or your place in
 * line once you are on it. Before 0096 is pasted it says "Full", because a word
 * that implies a waitlist that does not exist is a control that does nothing.
 */
function classAction(c: BookableClass, blocked: boolean) {
  // 0295: nothing to book. A booking made before the class became drop-in still shows as theirs.
  if (c.dropIn && c.myStatus == null) return { word: 'Drop in', tone: 'structure' as const, bookable: false, mine: false };
  if (c.myStatus != null) {
    return { word: c.myStatus === 'approved' ? 'Confirmed' : 'Pending', tone: 'structure' as const, bookable: false, mine: true };
  }
  if (c.spotsLeft === 0) {
    if (c.waitlistOpen && c.myWaitPosition != null) {
      return { word: `#${c.myWaitPosition} in line`, tone: 'structure' as const, bookable: false, mine: false };
    }
    if (c.waitlistOpen) return { word: 'Waitlist', tone: 'action' as const, bookable: false, mine: false };
    return { word: 'Full', tone: 'muted' as const, bookable: false, mine: false };
  }
  if (blocked) return { word: 'Locked', tone: 'muted' as const, bookable: false, mine: false };
  if (c.conflict !== null) return { word: 'Busy', tone: 'muted' as const, bookable: false, mine: false };
  return { word: 'Join', tone: 'action' as const, bookable: true, mine: false };
}

function classMeta(c: BookableClass) {
  const seats = c.dropIn ? 'Drop in, no booking needed'
    : c.spotsLeft === 0
    ? `Full · ${c.booked}/${c.capacity}${c.waiting > 0 ? ` · ${c.waiting} waiting` : ''}`
    : `${c.spotsLeft} of ${c.capacity} left`;
  const facts = [LEVEL_LABEL[c.level], c.trainerName, c.location, seats].filter(Boolean).join(' · ');
  return (
    <>
      {(c.recommended || c.matchesInterest) && (
        <span style={{ color: 'var(--color-primary-300)' }}>
          {c.recommended ? 'For your level' : 'You picked this'}{' · '}
        </span>
      )}
      {c.conflict !== null && c.myStatus == null ? `Clashes with ${c.conflict}` : facts}
    </>
  );
}

/**
 * Train — the week at a glance, then the chosen day (Nocturne redesign).
 *
 * Both halves of booking live here because they are one question for the
 * member — "when am I training next" — even though they are two tables: a group
 * class has a roster and a capacity, a PT session is one member and one coach in
 * one slot. Who confirms is the gym's choice per kind (0180): at once, the
 * coach, the desk, or the coach then the desk — or that kind is not booked in
 * the app at all, and its tab is not shown.
 *
 * **Kept from the old screen, though the prototype drops them:** matching to
 * the member's experience level and the "For my level" filter; the weekly class
 * allowance and the plain-words reason a plan refuses a booking; clash
 * detection naming the other commitment; the coach → slot flow for 1-on-1 (the
 * prototype books PT in one tap, which is not how PT works here); a trainer
 * profile deep-linking straight into that coach's hours; and the second week,
 * which the old fourteen-day rail covered and a seven-column matrix alone
 * would have silently dropped.
 */
const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Strength · Mon, Tue, Thu", or says plainly that the coach has no hours yet. */
function coachMeta(t: PublicTrainer, workDays: Map<string, number[]> | null): string {
  const spec = t.specialization ?? 'General training';
  if (!workDays) return spec;
  const days = workDays.get(t.id);
  if (!days || days.length === 0) return `${spec} · no open hours yet`;
  // Monday first — a working week does not start on Sunday.
  const order = [1, 2, 3, 4, 5, 6, 0];
  return `${spec} · ${order.filter((d) => days.includes(d)).map((d) => WEEKDAY_SHORT[d]).join(', ')}`;
}

/**
 * `mode` (redesign, 2026-10-26): Train's own tabs choose what this page books —
 * `classes` (group classes, with the gym's events under them) or `pt` (1-on-1)
 * — and this page's own tab row is not drawn, so Train has one row of tabs.
 * Without a mode it is the page it always was.
 */
export default function BookClass({ mode }: { mode?: 'classes' | 'pt' } = {}) {
  const navigate = useNavigate();
  const linkState = useLocation().state as { trainerId?: string; onlyTrainers?: string[]; classId?: string } | null;
  const deepLinkTrainerId = linkState?.trainerId ?? null;
  /** On a package (2026-11-14): book with your own coach (and a stand-in) only — never the whole gym's list. */
  /** 0308: with the gym's "single sessions while on a package" off, every way into booking (Book on Your sessions
   *  included, which carries no state) offers only the package coach and the stand-in, as the database requires. */
  const [packageOnly, setPackageOnly] = useState<string[] | null>(null);
  useEffect(() => {
    let alive = true;
    void Promise.all([myCoachings(), packageSingleSessions()]).then(([list, singles]) => {
      const c = singles ? null : currentMemberCoaching(list ?? []);
      if (alive && c?.status === 'active' && c.kind === 'pt') setPackageOnly([c.trainerId, ...(c.standin ? [c.standin.trainerId] : [])]);
    }, () => undefined);
    return () => { alive = false; };
  }, []);
  const onlyTrainers = linkState?.onlyTrainers ?? packageOnly;
  const [urlFilter, setFilter] = useUrlState<Filter>('show', deepLinkTrainerId ? 'pt' : 'classes', ['classes', 'pt', 'events']);
  const chosenFilter: Filter = mode ?? urlFilter;
  /** The gym's booking choices (0180); 'coach' for both until read. */
  const [modes, setModes] = useState<BookingModes>({ classMode: 'coach', ptMode: 'coach' });
  useEffect(() => { void getBookingModes().then(setModes); }, []);
  /** A kind the gym switched off is not a tab, and an old link to it lands on the next one. */
  const offered: Filter[] = (['classes', 'pt', 'events'] as Filter[])
    .filter((f) => !(f === 'classes' && modes.classMode === 'off') && !(f === 'pt' && modes.ptMode === 'off'));
  const filter: Filter = offered.includes(chosenFilter) ? chosenFilter
    : mode === 'classes' ? 'events' : offered[0];
  /** Events sit under the classes on Train's Classes tab, rather than behind a tab of their own. */
  const showEvents = filter === 'events' || (mode === 'classes' && filter === 'classes');
  const classInstant = modes.classMode === 'instant';
  const ptInstant = modes.ptMode === 'instant';
  const [weekOffset, setWeekOffset] = useState<0 | 7>(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [classDay, setClassDay] = useState<Date | null>(null);

  const cached = readCache<BookClassSnapshot>(CACHE_KEY);
  const [memberId, setMemberId] = useState<string | null>(cached?.memberId ?? null);
  const [loading, setLoading] = useState(cached === undefined);
  const [busy, setBusy] = useState(false);
  const [entitlement, setEntitlement] = useState<Entitlement | null>(cached?.entitlement ?? null);

  const [classes, setClasses] = useState<BookableClass[]>(cached?.classes ?? []);
  const [level, setLevel] = useState<ExperienceLevel | null>(cached?.level ?? null);
  const [levelPickerOpen, setLevelPickerOpen] = useState(false);
  const [levelDismissed, setLevelDismissed] = useState(false);
  const [recommendedOnly, setRecommendedOnly] = useState(false);
  const [confirmClass, setConfirmClass] = useState<BookableClass | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  // The 3 boxes at the top of Train's Classes tab fold away; the choice stays on the account (0285).
  const [widgetsOpen, setWidgetsOpen] = useState(true);
  useEffect(() => { void myViewPref<{ open?: boolean }>('member.classes-widgets').then(p => { if (p?.open === false) setWidgetsOpen(false); }); }, []);
  const setWidgets = (open: boolean) => { if (open === widgetsOpen) return; setWidgetsOpen(open); void setViewPref('member.classes-widgets', { open }).catch(() => undefined); };
  const classTicket = useHistorySheet('class-ticket');
  /** A full class whose waitlist sheet is open (0096). */
  const [waitClass, setWaitClass] = useState<BookableClass | null>(null);

  /** trainerId → the weekdays they keep bookable hours, for the coach list. Null until read. */
  const [workDays, setWorkDays] = useState<Map<string, number[]> | null>(null);
  const [trainers, setTrainers] = useState<PublicTrainer[]>(cached?.trainers ?? []);
  const [selectedTrainer, setSelectedTrainer] = useState<PublicTrainer | null>(null);
  const [slots, setSlots] = useState<BookableSlot[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const slotRequest = useRef(0);
  const [lastPickedTrainer, setLastPickedTrainer] = useState<string | null>(deepLinkTrainerId);
  const [confirmSlot, setConfirmSlot] = useState<BookableSlot | null>(null);
  const [notes, setNotes] = useState('');
  // Once or every week (owner, 2026-12-06), as Coach's suggested times ask: only where the gym lets members repeat.
  const [weekly, setWeekly] = useState(false);
  const [repeatRules, setRepeatRules] = useState<BookingRules | null>(null);
  useEffect(() => { if (mode !== 'pt') return; let alive = true; void getBookingRules().then((r) => { if (alive) setRepeatRules(r); }, () => undefined); return () => { alive = false; }; }, [mode]);
  const canRepeat = !!repeatRules?.repeatsOn && repeatRules.repeatWho.includes('member');
  const repeatWeeks = repeatRules?.repeatKind === 'until_stopped' ? null : Math.max(2, repeatRules?.repeatMaxWeeks ?? 4);

  const [events, setEvents] = useState<EventRow[] | null>(null);

  /** `quiet` = a background refresh: no skeleton flash, no toast on a blip. */
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const id = await getCurrentMemberId();
      setMemberId(id);
      if (!id) {
        if (!quiet) toast.error('Your session could not be verified. Please sign in again.');
        return;
      }
      const [bookable, lvl, coaches, ent, evs] = await Promise.all([
        listBookableClasses(id),
        getExperienceLevel(id),
        listPublicTrainers().catch(() => [] as PublicTrainer[]),
        getEntitlement(id),
        listEvents().catch(() => null),
      ]);
      // Which days each coach works, so the list says it before a tap — a coach
      // with no hours used to look identical to one with a full week.
      void listAllAvailability().then((rows) => {
        const m = new Map<string, number[]>();
        for (const r of rows) {
          const days = m.get(r.trainer_id) ?? [];
          if (!days.includes(r.day_of_week)) days.push(r.day_of_week);
          m.set(r.trainer_id, days);
        }
        setWorkDays(m);
      }).catch(() => { /* the list still works without the days */ });
      setClasses(bookable);
      setLevel(lvl);
      setTrainers(coaches);
      setEntitlement(ent);
      setEvents(evs);
      writeCache<BookClassSnapshot>(CACHE_KEY, {
        memberId: id, classes: bookable, level: lvl, trainers: coaches, entitlement: ent,
      });
    } catch (err) {
      if (!quiet) toast.error(errorMessage(err, 'Could not load the schedule'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const revisit = useRef(cached !== undefined);
  useEffect(() => { void load(revisit.current); }, [load]);

  // Approval happens on the coach's screen, not this one — without a refresh
  // the member would sit looking at a stale "Pending".
  useLiveData(() => load(true), { enabled: !confirmClass && !confirmSlot && !classTicket.open });

  const chooseLevel = async (chosen: ExperienceLevel) => {
    if (!memberId) return;
    setBusy(true);
    try {
      await setExperienceLevel(memberId, chosen);
      setLevel(chosen);
      setLevelPickerOpen(false);
      setLevelDismissed(true);
      setClasses(await listBookableClasses(memberId));
      toast.success(`Matched to ${chosen} classes`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save your level'));
    } finally {
      setBusy(false);
    }
  };

  const openTrainer = useCallback(async (trainer: PublicTrainer) => {
    const request = ++slotRequest.current;
    setLastPickedTrainer(trainer.id);
    setSelectedTrainer(trainer);
    // Each coach has their own hours, so a day picked against the last one
    // would filter this one's list against a day they may not even work.
    setSelected(null);
    setSlots([]);
    setSlotsLoading(true);
    try {
      const open = await listOpenPtSlots(trainer.id, 14, memberId ?? undefined);
      if (request === slotRequest.current) setSlots(open);
    } catch (err) {
      if (request === slotRequest.current) toast.error(errorMessage(err, 'Could not load open times'));
    } finally {
      if (request === slotRequest.current) setSlotsLoading(false);
    }
  }, [memberId]);

  // Deep link from a trainer profile: open their hours as soon as the roster
  // arrives — once. The ref, not `selectedTrainer`, is the guard: guarding on
  // the selection re-opened the coach the moment the member backed out of them.
  // The IIFE is what the set-state-in-effect rule needs: it follows a directly
  // called function into its setState, and this one is asynchronous work.
  const deepLinkDone = useRef(false);
  useEffect(() => {
    if (deepLinkDone.current || !deepLinkTrainerId || trainers.length === 0) return;
    const match = trainers.find((t) => t.id === deepLinkTrainerId && (!onlyTrainers || onlyTrainers.includes(t.id)));
    if (!match) return;
    deepLinkDone.current = true;
    void (async () => { await openTrainer(match); })();
  }, [deepLinkTrainerId, trainers, openTrainer, onlyTrainers]);

  /** Books the class in the dialog, or `target` when a ticket's stub was peeled (Train's Classes tab). True when sent. */
  const submitClassBooking = async (target: BookableClass | null = confirmClass): Promise<boolean> => {
    if (!memberId || !target) return false;
    setBusy(true);
    try {
      const became = await bookClass(memberId, target.id);
      setConfirmClass(null);
      toast.success(became === 'approved' ? 'Joined. Your place is kept.' : 'Asked. You will be told when it is confirmed.');
      // Refresh the allowance alongside the list — "0 of 1 booked" still
      // showing after booking is worse than showing no allowance.
      const [refreshed, ent] = await Promise.all([listBookableClasses(memberId), getEntitlement(memberId)]);
      setClasses(refreshed);
      setEntitlement(ent);
      return true;
    } catch (err) {
      toast.error(errorMessage(err, 'Could not join that class'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Join or leave a full class's waitlist, then reload the list so the row says where you stand. */
  const toggleWaitlist = async () => {
    if (!memberId || !waitClass) return;
    setBusy(true);
    try {
      if (waitClass.myWaitPosition != null) {
        await leaveWaitlist(waitClass.id);
        toast.success('You left the waitlist');
      } else {
        const pos = await joinWaitlist(waitClass.id);
        toast.success(`You are #${pos} in line — we will tell you the moment a spot opens`);
      }
      setWaitClass(null);
      setClasses(await listBookableClasses(memberId));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update the waitlist'));
    } finally {
      setBusy(false);
    }
  };

  const submitPtRequest = async () => {
    if (!memberId || !confirmSlot || !selectedTrainer) return;
    setBusy(true);
    try {
      let became: string;
      if (weekly && canRepeat) {
        const row = await requestPtSession({ trainerId: selectedTrainer.id, memberId, startsAt: confirmSlot.startsAt, durationMinutes: confirmSlot.durationMinutes, notes: notes.trim() || undefined });
        became = String(row.status);
        const res = await repeatBooking('pt', row.id, repeatWeeks);
        if (!res.ok) toast.error(`The first one is asked. ${res.message}`);
      } else {
        became = await requestPt({
          memberId,
          trainerId: selectedTrainer.id,
          startsAt: confirmSlot.startsAt,
          durationMinutes: confirmSlot.durationMinutes,
          notes: notes.trim() || undefined,
        });
      }
      setConfirmSlot(null);
      setNotes('');
      const wasWeekly = weekly && canRepeat; setWeekly(false);
      toast.success(wasWeekly ? `Asked for every ${new Date(confirmSlot.startsAt).toLocaleDateString('en-US', { weekday: 'long' })}. Your coach confirms each one.` : became === 'approved' ? 'Confirmed. It is in your sessions.' : 'Asked. You will be told when it is confirmed.');
      // The slot just taken must disappear for everyone, including us.
      setSlots(await listOpenPtSlots(selectedTrainer.id, 14, memberId ?? undefined));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not request that session'));
    } finally {
      setBusy(false);
    }
  };

  // ── The week on screen ──
  const start = useMemo(() => {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate() + weekOffset);
  }, [weekOffset]);

  const visibleClasses = useMemo(
    () => (recommendedOnly ? classes.filter((c) => c.recommended) : classes),
    [classes, recommendedOnly],
  );

  const week = useMemo(
    () => (filter === 'pt'
      ? buildWeek(start, slots, (s) => s.startsAt, () => false)
      : buildWeek(start, visibleClasses, (c) => c.scheduledAt, (c) => c.myStatus != null)),
    [filter, start, slots, visibleClasses],
  );

  // Default to the first day that has something, so the list under the matrix
  // is never an empty "Nothing on today" when Friday is full.
  const firstBusy = (['am', 'mid', 'pm'] as Band[])
    .map((b) => week.grid[b].findIndex((c) => c.count > 0))
    .filter((i) => i >= 0)
    .sort((a, b) => a - b)[0] ?? 0;
  const day = selected ?? firstBusy;
  const chosenDay = filter === 'classes' && classDay ? classDay : week.days[day];
  const dayKey = dayKeyOf(chosenDay);

  const dayClasses = visibleClasses
    .filter((c) => dayKeyOf(new Date(c.scheduledAt)) === dayKey)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const daySlots = slots
    .filter((s) => dayKeyOf(new Date(s.startsAt)) === dayKey)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  // What next week holds, so the member knows it is worth looking.
  const nextWeekCount = useMemo(() => {
    const n = new Date();
    const from = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 7).getTime();
    const to = from + 7 * 86_400_000;
    const src = filter === 'pt' ? slots.map((s) => s.startsAt) : visibleClasses.map((c) => c.scheduledAt);
    return src.filter((iso) => { const t = new Date(iso).getTime(); return t >= from && t < to; }).length;
  }, [filter, slots, visibleClasses]);

  useSetTabHeader('train', mode === 'classes' ? 'Book a class' : undefined, weekOffset === 7 ? `Next week · ${weekRangeLabel(start)}` : undefined);

  // ── Why the member can't book, in the order they'd hit it (0017) ──
  const quotaReached =
    entitlement?.classesPerWeek != null && entitlement.classesUsedThisWeek >= entitlement.classesPerWeek;
  const classBlock: string | null =
    entitlement == null ? null
      : entitlement.blockedReason ? entitlement.blockedReason
      : !entitlement.canBookClasses
        ? `${entitlement.planName ?? 'Your plan'} doesn't include group classes. Ask the front desk about upgrading.`
      : quotaReached
        ? `${entitlement.planName} includes ${entitlement.classesPerWeek} class${entitlement.classesPerWeek === 1 ? '' : 'es'} a week, and you have joined this week's. You can join more next week.`
        : null;
  const ptBlock: string | null =
    entitlement == null ? null
      : entitlement.blockedReason ? entitlement.blockedReason
      : !entitlement.canBookPt
        ? `${entitlement.planName ?? 'Your plan'} doesn't include personal training. Ask the front desk about upgrading.`
        : null;
  const activeBlock = filter === 'pt' ? ptBlock : filter === 'classes' ? classBlock : null;

  // A class picked elsewhere (the coach's Upcoming classes ticket, 2026-12-04): open on its day, and open what its
  // own row would open, Join this class or the waitlist; anything else (yours, full, locked) just shows the row.
  const classLinkDone = useRef(false);
  const linkClassId = linkState?.classId ?? null;
  useEffect(() => {
    if (classLinkDone.current || !linkClassId || loading) return;
    const c = classes.find((x) => x.id === linkClassId);
    classLinkDone.current = true;
    if (!c) return;
    const a = classAction(c, classBlock !== null);
    void (async () => {
      setClassDay(new Date(c.scheduledAt));
      if (a.bookable) setConfirmClass(c);
      else if (!a.mine && c.spotsLeft === 0 && c.waitlistOpen) setWaitClass(c);
    })();
  }, [linkClassId, loading, classes, classBlock]);

  const upcomingEvents = (events ?? [])
    .filter((e) => eventStatus(e) === 'Upcoming')
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  // The drawer's widgets show real items in turn, like More's Shop (owner, 2026-12-06).
  const [bookingSnapshotTime] = useState(() => Date.now());
  const myNext = classes
    .filter((c) => (c.myStatus === 'approved' || c.myStatus === 'pending') && new Date(c.scheduledAt).getTime() > bookingSnapshotTime)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
  const bookingAt = useCycle(myNext.length);
  const eventAt = useCycle(upcomingEvents.length);
  const nextBooking = myNext[bookingAt] ?? null;
  const nextEvent = upcomingEvents[eventAt] ?? null;
  const shortDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  const changeFilter = (f: Filter) => {
    setFilter(f);
    setSelected(null);
    setWeekOffset(0);
  };

  const shownTrainers = onlyTrainers ? trainers.filter((t) => onlyTrainers.includes(t.id)) : trainers;
  const showMatrix = filter === 'classes' || (filter === 'pt' && selectedTrainer !== null && !slotsLoading);
  const showTrainHero = mode === 'classes' || filter === 'classes';
  const ClassCalendar = mode === 'classes' ? NotebookClassCalendar : ArtCalendar;
  const weekClasses = filter === 'classes' ? week.grid.am.concat(week.grid.mid, week.grid.pm)
    .reduce((total, cell) => total + cell.count, 0) : 0;
  // The notebook stamp counts the Monday to Sunday week its diary shows, so the number matches the dots under it.
  const diaryMonday = new Date(chosenDay.getFullYear(), chosenDay.getMonth(), chosenDay.getDate() - (chosenDay.getDay() + 6) % 7);
  const diaryNextMonday = new Date(diaryMonday.getFullYear(), diaryMonday.getMonth(), diaryMonday.getDate() + 7);
  const diaryClasses = visibleClasses.filter((c) => { const d = new Date(c.scheduledAt); return d >= diaryMonday && d < diaryNextMonday; }).length;
  const todayKey = dayKeyOf(week.days[0]);
  const diaryIsThisWeek = weekOffset === 0 && todayKey >= dayKeyOf(diaryMonday) && todayKey < dayKeyOf(diaryNextMonday);

  const legacyPtConfirmation = (
      <Modal
        isOpen={confirmSlot !== null}
        onClose={() => !busy && setConfirmSlot(null)}
        title="Ask for this session"
        subtitle={ptInstant ? 'Confirmed the moment you ask' : 'Asked now; the coach confirms it'}
        confirmLabel={busy ? 'Sending…' : 'Ask for it'}
        cancelLabel="Cancel"
        confirmDisabled={busy}
        onConfirm={submitPtRequest}>
        {confirmSlot && selectedTrainer && (
          <div>
            {[
              { label: 'Coach', value: trainerName(selectedTrainer) },
              { label: 'When', value: `${dayTitle(new Date(confirmSlot.startsAt))}, ${timeLabel(confirmSlot.startsAt)}` },
              { label: 'Length', value: `${confirmSlot.durationMinutes} min` },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between"
                style={{ padding: '10px 0', borderBottom: '1px solid var(--color-separator)', fontSize: 14 }}>
                <span style={{ color: 'var(--color-text-muted)' }}>{row.label}</span>
                <span className="text-right" style={{ color: 'var(--color-text-primary)' }}>{row.value}</span>
              </div>
            ))}
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              placeholder="Anything your coach should know? (optional)"
              className="field-input w-full resize-none"
              style={{ marginTop: 12 }}
            />
          </div>
        )}
      </Modal>
  );
  const coachIndex = selectedTrainer ? shownTrainers.findIndex(coach => coach.id === selectedTrainer.id) : -1;
  const secondaryCoach = coachIndex % 2 === 1;
  const ptConfirmation = mode !== 'pt' ? legacyPtConfirmation : <CenteredDialog open={confirmSlot !== null} onClose={() => { if (!busy) setConfirmSlot(null); }} title={ptInstant ? 'Book your session' : 'Ask for this session'} subtitle={ptInstant ? 'Confirmed when you book' : 'Your coach confirms the request'} className={`pt-tarot-confirm${secondaryCoach ? ' is-secondary' : ''}`} footer={<><NocButton variant="ghost" disabled={busy} onClick={() => setConfirmSlot(null)}>Cancel</NocButton><NocButton variant="ghost" className="pt-confirm-send" style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary-300)', borderColor: 'var(--color-primary-300)' }} disabled={busy} onClick={() => { void submitPtRequest(); }}>{busy ? 'Sending…' : weekly && canRepeat ? `Ask for every ${confirmSlot ? new Date(confirmSlot.startsAt).toLocaleDateString('en-US', { weekday: 'long' }) : 'week'}` : ptInstant ? 'Book session' : 'Send request'}</NocButton></>}>
    {confirmSlot && selectedTrainer && <>
      <div className="pt-confirm-ticket"><TarotFrame /><div className="pt-confirm-person"><Avatar name={trainerName(selectedTrainer)} photoUrl={selectedTrainer.photo_url} size={43} zoom={false} /><div><span>Your coach</span><strong>{trainerName(selectedTrainer)}</strong></div></div><div className="pt-confirm-date"><span><CalendarStar size={15} />{new Date(confirmSlot.startsAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}</span><small>{confirmSlot.durationMinutes} min</small></div><strong className="pt-confirm-time">{timeLabel(confirmSlot.startsAt)}</strong></div>
      {canRepeat && <div className="ask-choices pt-confirm-repeat" role="radiogroup" aria-label="How often" data-repeat-choice>
        <button type="button" role="radio" aria-checked={!weekly} onClick={() => setWeekly(false)}><strong>Just this once</strong><small>Only this session</small><i aria-hidden /></button>
        <button type="button" role="radio" aria-checked={weekly} onClick={() => setWeekly(true)}><strong>Every {new Date(confirmSlot.startsAt).toLocaleDateString('en-US', { weekday: 'long' })}</strong><small>{timeLabel(confirmSlot.startsAt)} · {repeatWeeks ? `the next ${repeatWeeks} weeks` : 'until you stop it'}<br />Your coach confirms each week</small><i aria-hidden /></button>
      </div>}
      <label className="pt-confirm-notes"><span>A note for your coach · optional</span><textarea value={notes} onChange={event => setNotes(event.target.value)} rows={2} placeholder="Anything they should know?" className="field-input" /></label>
    </>}
  </CenteredDialog>;
  if (mode === 'pt') return <Page className="pt-tarot-page member-compact-page" dockClear={false}>
    <PageTitle back hub={false} fallback="/member/book-class?tab=coach" title={selectedTrainer ? 'Choose a time' : 'Choose your coach'} />
    <PauseNotice />
    {loading ? <SkeletonList count={3} /> : selectedTrainer ? <CoachTimesTarot key={selectedTrainer.id} trainer={selectedTrainer} slots={slots} loading={slotsLoading} block={ptBlock} instant={ptInstant} coachIndex={coachIndex} onProfile={() => navigate(`/member/trainers?coach=${selectedTrainer.id}`)} onPick={setConfirmSlot}
      onBack={() => { slotRequest.current++; setSelectedTrainer(null); setSelected(null); setWeekOffset(0); }} onPlans={() => navigate('/member/renew-membership')} />
      : <CoachTarotDeck initialTrainerId={lastPickedTrainer} trainers={shownTrainers} memberId={memberId} workDays={workDays} onPick={trainer => { void openTrainer(trainer); }} />}
    {ptConfirmation}
  </Page>;

  return (
    <Page className={filter === 'classes' ? 'member-classes' : undefined}>
      <PauseNotice />
      {showTrainHero && mode !== 'classes' && (<section className="classes-welcome train-hero" aria-label={filter === 'classes' ? 'Group classes' : 'Gym events'}>
        <div className="train-hero-copy">
          <div className="train-hero-label">{filter === 'classes' ? 'Group training' : 'From your gym'}</div>
          <h2>{filter === 'classes' ? 'Find your next class' : 'Gym events'}</h2>
          {!loading && (filter === 'classes' || events != null) ? (
            <>
              <div className="train-hero-stat"><strong>{filter === 'classes' ? weekClasses : upcomingEvents.length}</strong></div>
              <p>{filter === 'classes'
                ? `${weekClasses === 1 ? 'Class' : 'Classes'} ${weekOffset === 7 ? 'next week' : 'this week'}`
                : upcomingEvents.length === 1 ? 'Upcoming event' : 'Upcoming events'}</p>
            </>
          ) : <p>{filter === 'classes' ? 'Pick a date to see what’s on.' : 'See what’s coming up at your gym.'}</p>}
        </div>
        <div className="classes-welcome-art" aria-hidden="true"><img src="/images/train-programs.png" alt="" /><span /></div>
      </section>)}
      {/* Train's Classes tab: the hero, My bookings and Events in one pull-down drawer (owner, 2026-12-06).
          My bookings carries the allowance; Events counts what is coming up. */}
      {mode === 'classes' && <WidgetDrawer open={widgetsOpen} onChange={setWidgets}>
        <section className="notebook-intro" aria-label="Group classes">
        <div><span className="notebook-eyebrow">Group training</span><h2>A little time.<br />A stronger you.</h2></div>
        <div className="notebook-week-stamp"><strong>{loading ? '—' : diaryClasses}</strong><span>{diaryClasses === 1 ? 'class' : 'classes'}<br />{diaryIsThisWeek ? 'this week' : 'that week'}</span></div>
      </section>
        <div className="mb-grid classes-widgets">
              <button type="button" className="mb-count" data-tone="secondary" onClick={() => navigate('/member/sessions')}
                aria-label={`My bookings${entitlement ? `, ${entitlement.classesUsedThisWeek} joined this week` : ''}`}>
                <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><CalendarCheck size={15} weight="bold" /></span>My bookings</span>
                {loading ? <span className="mb-big-icon" aria-hidden="true"><CalendarCheck size={40} weight="bold" /></span>
                  : nextBooking ? <span key={nextBooking.id} className="cw-item">
                    <b>{nextBooking.name}</b>
                    <span>{shortDay(nextBooking.scheduledAt)} · {timeLabel(nextBooking.scheduledAt)}{nextBooking.myStatus === 'pending' ? ' · Pending' : ''}</span>
                  </span>
                  : <span className="cw-item"><b>No class booked yet</b><span>Pick one below</span></span>}
                <small>{entitlement && !classBlock
                  ? entitlement.classesPerWeek == null
                    ? `${entitlement.classesUsedThisWeek} ${entitlement.classesUsedThisWeek === 1 ? 'class' : 'classes'} joined this week`
                    : `${entitlement.classesUsedThisWeek} of ${entitlement.classesPerWeek} classes this week`
                  : myNext.length > 1 ? `${bookingAt + 1} of ${myNext.length} booked` : 'Your classes and sessions'}</small>
                {entitlement && !classBlock && entitlement.classesPerWeek != null && entitlement.classesPerWeek > 0 && (
                  <i className="classes-widget-bar" aria-hidden="true"
                    style={{ ['--fill' as string]: `${Math.min(100, Math.round((entitlement.classesUsedThisWeek / entitlement.classesPerWeek) * 100))}%` }} />
                )}
              </button>
              <button type="button" className="mb-count" data-tone="soft" onClick={() => navigate('/member/events')}
                aria-label={`Events and announcements${events ? `, ${upcomingEvents.length} coming up` : ''}`}>
                <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><CalendarStar size={15} weight="bold" /></span>Events</span>
                {!events ? <span className="mb-big-icon" aria-hidden="true"><CalendarStar size={40} weight="bold" /></span>
                  : nextEvent ? <span key={nextEvent.id} className="cw-item">
                    <b>{nextEvent.title}</b>
                    <span>{shortDay(nextEvent.starts_at)} · {timeLabel(nextEvent.starts_at)}{nextEvent.location ? ` · ${nextEvent.location}` : ''}</span>
                  </span>
                  : <span className="cw-item"><b>No events yet</b><span>Announcements show here</span></span>}
                <small>{!events ? 'Events and announcements' : upcomingEvents.length > 1 ? `${eventAt + 1} of ${upcomingEvents.length} coming up` : upcomingEvents.length === 1 ? '1 coming up' : 'Events and announcements'}</small>
              </button>
            </div>
      </WidgetDrawer>}
      {!mode && <TextTabs<Filter>
        label="What to show"
        tabs={[
          { id: 'classes' as Filter, label: 'Group classes', icon: <UsersThree size={15} weight="bold" /> },
          { id: 'pt' as Filter, label: '1-on-1', icon: <User size={15} weight="bold" /> },
          { id: 'events' as Filter, label: 'Events', icon: <CalendarStar size={15} weight="bold" /> },
        ].filter((t) => offered.includes(t.id))}
        active={filter}
        onChange={changeFilter}
      />}

      {loading ? <SkeletonList /> : (
        <>
          {/* The allowance, when the plan has one. A bar only with a ceiling —
              on an uncapped plan the count still means something, a full bar
              would not. */}
          {/* Train's Classes tab: My bookings and Events as two widgets at the top (owner, 2026-12-05). My bookings
              carries the allowance the card below used to show; Events counts what is coming up. */}

          {filter === 'classes' && entitlement && !classBlock && mode !== 'classes' && (
            <div className="classes-allowance">
              <div className="flex justify-between" style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>
                <span>
                  {entitlement.classesPerWeek == null
                    ? `${entitlement.classesUsedThisWeek} ${entitlement.classesUsedThisWeek === 1 ? 'class' : 'classes'} joined this week`
                    : `${entitlement.classesUsedThisWeek} of ${entitlement.classesPerWeek} classes this week`}
                </span>
                {entitlement.planName && <span style={{ color: 'var(--color-text-muted)' }}>{entitlement.planName}</span>}
              </div>
              {entitlement.classesPerWeek != null && entitlement.classesPerWeek > 0 && (
                <ProgressBar tone="action" style={{ marginTop: 8 }}
                  fraction={entitlement.classesUsedThisWeek / entitlement.classesPerWeek} />
              )}
            </div>
          )}

          {activeBlock && (
            <Panel glow="action">
              <p style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--color-text-secondary)' }}>{activeBlock}</p>
              <button onClick={() => navigate('/member/renew-membership')}
                style={{ marginTop: 10, fontSize: 13, color: 'var(--color-secondary)' }}>
                See plans
              </button>
            </Panel>
          )}

          {/* ── Experience level: asked, never guessed ── */}
          <CenteredDialog open={filter === 'classes' && (levelPickerOpen || (level === null && !levelDismissed))}
            onClose={() => { if (!busy) { setLevelPickerOpen(false); setLevelDismissed(true); } }}
            className={mode === 'classes' ? 'notebook-level-dialog' : ''}
            title="How much do you train?"
            subtitle="Classes pitched at your level are marked. You can still book any class you like.">
              <div className="flex flex-col" style={{ gap: 8, marginTop: 14 }}>
                {LEVELS.map((l) => (
                  <button key={l.id} disabled={busy} aria-pressed={level === l.id} onClick={() => chooseLevel(l.id)}
                    className="text-left disabled:opacity-50"
                    style={{ minHeight: 52, padding: '9px 14px', borderRadius: 8, border: '1px solid var(--color-hairline)' }}>
                    <span className="block" style={{ fontSize: 15, color: 'var(--color-text-primary)' }}>{l.label}</span>
                    <span className="block" style={{ fontSize: 12, marginTop: 1, color: 'var(--color-text-muted)' }}>{l.desc}</span>
                  </button>
                ))}
              </div>
          </CenteredDialog>

          {/* ── 1-on-1, step one: pick a coach ── */}
          {filter === 'pt' && !selectedTrainer && (
            <section>
              <SectionHead title="Pick a coach" meta={onlyTrainers ? 'your package' : `${trainers.length} at the gym`} />
              {shownTrainers.length === 0 ? (
                <p style={{ marginTop: 12, fontSize: 13, color: 'var(--color-text-muted)' }}>
                  Personal training opens once the gym adds its coaching team.
                </p>
              ) : (
                // Coaches as tiles (2026-11-24): photo, speciality and the days they really work, from their hours.
                <div className="coach-tiles noc-rows" style={{ marginTop: 6 }}>
                  {shownTrainers.map((t) => {
                    const days = workDays?.get(t.id) ?? null;
                    return (
                      <button key={t.id} type="button" className="coach-tile noc-press-soft" onClick={() => openTrainer(t)}
                        aria-label={`${trainerName(t)}, ${coachMeta(t, workDays)}. See open times`}>
                        <Avatar name={trainerName(t)} photoUrl={t.photo_url} size={64} />
                        <span className="coach-tile-name">{trainerName(t)}</span>
                        <span className="coach-tile-spec">{t.specialization ?? 'General training'}</span>
                        {days && (days.length === 0
                          ? <span className="coach-tile-spec">No open hours yet</span>
                          : <span className="coach-tile-days" aria-hidden>
                              {[1, 2, 3, 4, 5, 6, 0].map((d) => <i key={d} data-on={days.includes(d) || undefined}>{WEEKDAY_SHORT[d].slice(0, 1)}</i>)}
                            </span>)}
                        <span className="coach-tile-go">See times</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ── 1-on-1, step two: the chosen coach ── */}
          {filter === 'pt' && selectedTrainer && (
            <div>
              {shownTrainers.length > 1 && (
                <button onClick={() => { setSelectedTrainer(null); setSelected(null); setWeekOffset(0); }}
                  className="flex items-center" style={{ gap: 7, fontSize: 13, color: 'var(--color-primary-300)' }}>
                  <ArrowLeft size={15} /> {onlyTrainers ? 'Your coaches' : 'All coaches'}
                </button>
              )}
              <div className="coach-chosen">
                <Avatar name={trainerName(selectedTrainer)} photoUrl={selectedTrainer.photo_url} size={52} />
                <div className="min-w-0">
                  <p style={{ fontSize: 17, fontWeight: 750, color: 'var(--color-text-primary)' }}>{trainerName(selectedTrainer)}</p>
                  <p style={{ fontSize: 12.5, marginTop: 2, color: 'var(--color-text-secondary)' }}>
                    {selectedTrainer.specialization ?? 'General training'} · pick an open time
                  </p>
                </div>
              </div>
            </div>
          )}
          {filter === 'pt' && selectedTrainer && slotsLoading && <SkeletonList count={2} />}

          {/* ── The matrix ── */}
          {showMatrix && filter === 'classes' && (
            <section className="classes-calendar-card" aria-label="Choose a class date">
              <ClassCalendar appearance="gym" month={calendarMonth} label="Class calendar" selected={dayKey}
                canPrevious={calendarMonth.getFullYear() > new Date().getFullYear() || (calendarMonth.getFullYear() === new Date().getFullYear() && calendarMonth.getMonth() > new Date().getMonth())}
                onMonthChange={(month) => {
                  setCalendarMonth(month);
                  const firstClass = visibleClasses.find((c) => { const d = new Date(c.scheduledAt); return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth(); });
                  setClassDay(firstClass ? new Date(firstClass.scheduledAt) : month);
                }}
                onSelect={setClassDay} dayState={(date) => {
                  const matching = visibleClasses.filter((c) => dayKeyOf(new Date(c.scheduledAt)) === dayKeyOf(date));
                  const today = new Date(); today.setHours(0, 0, 0, 0);
                  // A day you have a class on carries a check: filled when confirmed, outlined while the coach decides.
                  const going = matching.some((c) => c.myStatus === 'approved') ? 'yes' as const : matching.some((c) => c.myStatus === 'pending') ? 'pending' as const : undefined;
                  return { disabled: date < today, marked: matching.length > 0, count: matching.length, going,
                    description: `${matching.length} ${matching.length === 1 ? 'class' : 'classes'}${going === 'yes' ? ', you are going' : going === 'pending' ? ', your booking is waiting for the coach' : ''}` };
                }} />
              {mode !== 'classes' && <p className="calendar-explainer">Numbers below dates show published classes. Pick a date to see its sessions.</p>}
              {/* Train's Classes tab: the level filter as one row of pills in the diary's own style (owner, 2026-12-05). */}
              {level !== null && mode === 'classes' && <div className="notebook-level-row">
                <button type="button" className="notebook-pill" aria-pressed={recommendedOnly} onClick={() => setRecommendedOnly((v) => !v)}>
                  {recommendedOnly ? <Check size={15} weight="bold" aria-hidden="true" /> : <Target size={15} weight="bold" aria-hidden="true" />}For my level
                </button>
                <button type="button" className="notebook-pill" onClick={() => setLevelPickerOpen(true)} aria-label={`Your level: ${LEVEL_LABEL[level]}. Change`}>
                  <SlidersHorizontal size={15} weight="bold" aria-hidden="true" />{LEVEL_LABEL[level]}<span className="notebook-pill-more">Change</span>
                </button>
              </div>}
              {level !== null && mode !== 'classes' && <div className="flex flex-wrap" style={{ gap: 8 }}>
                <Chip label="For my level" icon={<Target size={14} weight="bold" />} on={recommendedOnly} onClick={() => setRecommendedOnly((v) => !v)} />
                <Chip label={`You chose ${LEVEL_LABEL[level]} · change`} icon={<SlidersHorizontal size={14} weight="bold" />} onClick={() => setLevelPickerOpen(true)} />
              </div>}
              {level === null && <Chip label="Choose your training level" icon={<Target size={14} />} onClick={() => setLevelPickerOpen(true)} />}
            </section>
          )}
          {showMatrix && filter !== 'classes' && (
            <details className="member-secondary-fold"><summary>Choose another day or time</summary><div className="member-fold-content">
              <WeekMatrix week={week} selected={day} onSelect={setSelected} />
              <div className="flex items-center justify-between flex-wrap" style={{ gap: 10 }}>
                <Legend />
                {weekOffset === 0 && nextWeekCount > 0 && (
                  <button onClick={() => { setWeekOffset(7); setSelected(null); }}
                    style={{ fontSize: 12.5, color: 'var(--color-primary-300)' }}>
                    Next week · {nextWeekCount}
                  </button>
                )}
                {weekOffset === 7 && (
                  <button onClick={() => { setWeekOffset(0); setSelected(null); }}
                    style={{ fontSize: 12.5, color: 'var(--color-primary-300)' }}>
                    Back to this week
                  </button>
                )}
              </div>

            </div></details>
          )}

          {/* ── The chosen day ── */}
          {showMatrix && (
            <section className="flex flex-col classes-day-sessions" style={{ gap: 4 }}>
              <div className="rule" style={{ marginBottom: 12 }} />
              <SectionHead
                title={dayTitle(chosenDay)}
                meta={filter === 'pt'
                  ? `${daySlots.length} open ${daySlots.length === 1 ? 'time' : 'times'}`
                  : `${dayClasses.length} ${dayClasses.length === 1 ? 'class' : 'classes'}`}
              />

              {filter === 'classes' && (
                dayClasses.length === 0 ? (
                  <p style={{ padding: '14px 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
                    {classes.length === 0
                      ? 'No classes on the timetable yet — the gym publishes it weekly.'
                      : recommendedOnly
                        ? 'Nothing at your level on this day. Turn off "For my level" to see every class.'
                        : 'No classes on this date. Choose another day on the calendar.'}
                  </p>
                ) : (
                  <div className="noc-rows">
                    {dayClasses.map((c, i) => {
                      const a = classAction(c, classBlock !== null);
                      if (mode === 'classes') return <NotebookClassCard key={c.id} session={c} action={a.word} level={LEVEL_LABEL[c.level]} order={i}
                        onOpen={() => { setTicketId(c.id); classTicket.show(); }} />;
                      return (
                        <LineRow
                          key={c.id}
                          gutter={timeLabel(c.scheduledAt)}
                          title={c.name}
                          dim={c.spotsLeft === 0 && !a.mine && !c.dropIn}
                          meta={classMeta(c)}
                          action={a.word}
                          actionTone={a.tone}
                          onClick={a.mine
                            ? () => navigate('/member/sessions')
                            : a.bookable ? () => setConfirmClass(c)
                              : c.spotsLeft === 0 && c.waitlistOpen ? () => setWaitClass(c) : undefined}
                          last={i === dayClasses.length - 1}
                        />
                      );
                    })}
                  </div>
                )
              )}

              {filter === 'pt' && selectedTrainer && (
                daySlots.length === 0 ? (
                  <p style={{ padding: '14px 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
                    {slots.length === 0
                      ? `${trainerName(selectedTrainer)} has no open hours in the next two weeks. Try another coach.`
                      : 'No open times on this day. Pick another in the week above.'}
                  </p>
                ) : (
                  // Times as a grid of buttons (2026-11-24): a row each read "60 min with Gabby" seven times over.
                  <div className="slot-times noc-rows">
                    {daySlots.map((s) => {
                      // A clashing slot is shown and refused, never hidden — hiding it would say
                      // "this coach has no 10am", which is a different and wrong statement.
                      const off = ptBlock !== null || s.conflict !== null;
                      const why = s.conflict !== null ? `Clashes with ${s.conflict}` : ptBlock ? 'Locked' : null;
                      return (
                        <button key={s.startsAt} type="button" className="slot-time-btn noc-press-soft" data-off={off || undefined}
                          disabled={off} onClick={() => setConfirmSlot(s)}
                          aria-label={`${timeLabel(s.startsAt)}, ${s.durationMinutes} minutes with ${selectedTrainer.first_name}${why ? `. ${why}` : ''}`}>
                          <b>{timeLabel(s.startsAt)}</b>
                          <span>{why ?? `${s.durationMinutes} min`}</span>
                        </button>
                      );
                    })}
                  </div>
                )
              )}
            </section>
          )}

          {/* ── Events ── */}
          {showEvents && (
            <section data-train-events>
              <SectionHead title="Coming up" meta={events == null ? undefined : `${upcomingEvents.length} ${upcomingEvents.length === 1 ? 'event' : 'events'}`} />
              {events == null ? (
                <p style={{ padding: '14px 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
                  Events could not be loaded. They are on the Events screen too.
                </p>
              ) : upcomingEvents.length === 0 ? (
                <p style={{ padding: '14px 0', fontSize: 13, color: 'var(--color-text-muted)' }}>
                  Nothing announced yet.
                </p>
              ) : (
                <div style={{ marginTop: 4 }}>
                  {upcomingEvents.map((e, i) => (
                    <LineRow
                      key={e.id}
                      gutter={new Date(e.starts_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      title={e.title}
                      meta={[timeLabel(e.starts_at), e.location, e.who_is_it_for].filter(Boolean).join(' · ')}
                      action="Open"
                      onClick={() => navigate('/member/events')}
                      last={i === upcomingEvents.length - 1}
                    />
                  ))}
                </div>
              )}
              {/* On Train's Classes tab this link is the Events widget at the top. */}
              {mode !== 'classes' && <NocButton variant="ghost" className="w-full notebook-events-link" style={{ marginTop: 16 }} onClick={() => navigate('/member/events')}>
                <CalendarStar size={23} weight="duotone" aria-hidden="true" />
                <span>Events and announcements</span>
                <ArrowUpRight size={20} aria-hidden="true" />
              </NocButton>}
            </section>
          )}
        </>
      )}

      {/* Confirm — group class */}
      {classTicket.open && ticketId && (() => {
        const session = classes.find(c => c.id === ticketId);
        if (!session) return null;
        const a = classAction(session, classBlock !== null);
        const action = a.mine ? 'View booking' : a.bookable ? classInstant ? 'Join class' : 'Ask to join' : a.word;
        const onAction = a.mine ? () => classTicket.go('/member/sessions') : a.bookable ? () => setConfirmClass(session)
          : session.spotsLeft === 0 && session.waitlistOpen ? () => setWaitClass(session) : undefined;
        return <ClassTicketDetail session={session} level={LEVEL_LABEL[session.level]} action={action} note={classBlock}
          onClose={classTicket.close} onAction={onAction} />;
      })()}
      <Modal
        isOpen={confirmClass !== null}
        onClose={() => !busy && setConfirmClass(null)}
        title="Join this class"
        subtitle={classInstant ? 'Your place is kept the moment you join' : 'Asked now; your place is kept once it is confirmed'}
        confirmLabel={busy ? 'Sending…' : classInstant ? 'Join' : 'Ask to join'}
        cancelLabel="Cancel"
        confirmDisabled={busy}
        onConfirm={() => { void submitClassBooking(); }}>
        {confirmClass && (
          <div>
            {[
              { label: 'Class', value: confirmClass.name },
              { label: 'When', value: `${dayTitle(new Date(confirmClass.scheduledAt))}, ${timeLabel(confirmClass.scheduledAt)}` },
              { label: 'Coach', value: confirmClass.trainerName },
              { label: 'Location', value: confirmClass.location ?? 'At the gym' },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between"
                style={{ padding: '10px 0', borderBottom: '1px solid var(--color-separator)', fontSize: 14 }}>
                <span style={{ color: 'var(--color-text-muted)' }}>{row.label}</span>
                <span className="text-right" style={{ color: 'var(--color-text-primary)' }}>{row.value}</span>
              </div>
            ))}
            <p className="text-center" style={{ fontSize: 12.5, marginTop: 12, color: 'var(--color-text-muted)' }}>
              {classInstant ? 'Your place is kept as soon as you join.' : 'Your place is kept once it is confirmed.'}
            </p>
          </div>
        )}
      </Modal>

      {/* Confirm — personal training */}
      <Modal
        isOpen={waitClass !== null}
        onClose={() => !busy && setWaitClass(null)}
        title={waitClass?.myWaitPosition != null ? 'You are on the waitlist' : 'This class is full'}
        subtitle={waitClass
          ? `${waitClass.name} · ${waitClass.waiting} ${waitClass.waiting === 1 ? 'person' : 'people'} waiting`
          : undefined}
        confirmLabel={busy ? 'Saving…' : waitClass?.myWaitPosition != null ? 'Leave the waitlist' : 'Join the waitlist'}
        cancelLabel="Close"
        confirmDisabled={busy}
        onConfirm={toggleWaitlist}>
        {waitClass && (
          <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--color-text-secondary)' }}>
            {waitClass.myWaitPosition != null
              ? `You are #${waitClass.myWaitPosition} in line. When someone cancels, everyone waiting gets a notification, and the first to book takes the spot.`
              : 'Join and you get a notification the moment someone cancels. Everyone waiting is told at the same time, and the first to book takes the spot — so book quickly when it comes.'}
          </p>
        )}
      </Modal>

      {ptConfirmation}
    </Page>
  );
}
