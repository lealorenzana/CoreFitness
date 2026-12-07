import { TodayDateLine } from '../components/home/TodayExtrasCards';
import { useCallback, useEffect, useRef, useState } from 'react';
import DailyArrival from '../components/moments/DailyArrival';
import WhatsNew from '../components/WhatsNew';
import PushPrompt from '../components/PushPrompt';
import { useNavigate } from 'react-router-dom';
import { Barbell, CalendarBlank, CaretRight, ChatCircleText, CheckCircle, ClipboardText, Confetti, IdentificationCard, List, Lock, QrCode, Snowflake, Rows, WarningCircle, type Icon } from '@phosphor-icons/react';
import { getRelativeTime, notificationService, type Notification } from '../services/notificationService';
import { SkeletonList } from '../components/ui/Skeleton';
import { Page } from '../components/ui/page';
import { NocButton, ProgressBar, StatusPill } from '../components/ui/noc';
import CheckInSheet from '../components/ui/CheckInSheet';
import TodayCalendar from '../components/home/TodayCalendar';
import { useCheckedInToday } from '../hooks/useCheckedInToday';
import ProgramNext from '../components/workout/ProgramNext';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { useLiveData } from '../hooks/useLiveData';
import { useFeatures } from '../hooks/useFeatures';
import { isEnabled } from '../lib/api/planFeatures';
import { getCurrentMemberId } from '../services/bookingService';
import {
  getMemberHome, getTodayExtras, type MemberHome, type TodayExtras,
} from '../services/memberHomeService';
import { startPlannedRoutine } from '../lib/startPlannedRoutine';
import { readCache, writeCache } from '../lib/pageCache';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';
import GymUpdatesPanel from '../components/home/GymUpdatesPanel';
import TodayTargetCard from '../components/home/TodayTargetCard';
import { useCoachToday } from '../components/home/coachToday';
import { dueLabel } from '../lib/api/rooms';
import { todayKey } from '../utils/dates';
import TermsUpdateStrip from '../components/legal/TermsUpdateStrip';
import FinishPlanCard from '../components/home/FinishPlanCard';
import { useTour } from '../components/tour/Tour';
import { tourFor } from '../lib/tours';
import { useT } from '../lib/i18n';
import { useBookingModes } from '../hooks/useBookingModes';

import BookTimeRow from '../components/home/BookTimeRow';
import SwipeRow from '../components/home/SwipeRow';
import TodayQuickActions from '../components/home/TodayQuickActions';
import TodayStory, { TodayHero } from '../components/home/TodayStory';
import PinnedAnnouncementCard from '../components/home/PinnedAnnouncementCard';
import MemberHoursCard from '../components/home/MemberHoursCard';
import { FlippingPass } from '../components/membership/MembershipPass';
import { useTabSwipe } from '../hooks/useTabSwipe';

/** The rest of Today's panel, by kind: never a routine, a program and a coach's assignment mixed in one list. */
const GROUPS = [['now', ''], ['needs', 'Needs you'], ['train', 'Train'], ['coach', 'From your coach'], ['later', 'Coming up']] as const;
const groupOf = (key: string): (typeof GROUPS)[number][0] =>
  key === 'now' ? 'now' : key.startsWith('note-') ? 'needs' : key === 'plan' || key === 'workout' ? 'train'
    : key.startsWith('work-') || key.startsWith('coach') ? 'coach' : 'later';

/**
 * The notifications Today puts in Needs you (owner, 2026-12-05): the kinds a member has to act on or would hate to miss.
 * Payments, gym info and the rest stay in the bell. Unread only, so reading one takes it off Today.
 */
const NEEDS_YOU: Partial<Record<string, Icon>> = { booking: CalendarBlank, trainer_feedback: ChatCircleText, membership: IdentificationCard };

/** Cache slots for this screen — see lib/pageCache.ts. */
const CACHE_KEY = 'member:home';
const EXTRAS_KEY = 'member:home:extras';


/**
 * Is this timestamp on today's local calendar day?
 *
 * Compared component by component in local time, never by slicing an ISO
 * string. Manila is UTC+8, so `toISOString()` reports yesterday's date for the
 * first eight hours of every local day — the shift that once hid every pre-8am
 * check-in from the admin Attendance page.
 */
function isToday(iso: string): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  const now = new Date();

  return d.getFullYear() === now.getFullYear()
    && d.getMonth() === now.getMonth()
    && d.getDate() === now.getDate();
}

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

/** '21:00:00' → '9 PM', '21:30' → '9:30 PM'. */
function hourLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')} ${suffix}` : `${h12} ${suffix}`;
}

interface Entry {
  key: string;
  gutter: string;
  /** The row happening now gets the lit dot. */
  live?: boolean;
  title: string;
  titleMuted?: boolean;
  meta?: string;
  pill?: { label: string; tone: 'structure' | 'action' | 'muted' };
  action?: string;
  onClick?: () => void;
  /** Today's workout: drawn as a card with the one filled button (redesign, 2026-10-26). */
  card?: { label: string; locked: boolean };
  /** A real fraction only — `ProgressBar` draws nothing without one. */
  progress?: number;
  /** The round icon on its row, or on Next up. */
  icon?: Icon;
  /** What kind of thing it is, on the right of its row (Routine, Program); the day when it has none. */
  tag?: string;
  /** Takes it off Today without opening it (a notification already read in passing). */
  onDismiss?: () => void;
}

/**
 * Today — the member's day as an agenda (Nocturne redesign, 2026-09-16).
 *
 * Replaces the violet membership card, which spent ~280px restating a date. The
 * plan and its term are one line in the month panel now; the day is the page.
 *
 * **Nothing here is invented, and that took undoing the prototype.** Its month
 * panel read "7 of 12 sessions" — a visit count over a challenge target that
 * may count workouts, not visits. Here the numeral is visits this month, and a
 * joined challenge draws its *own* server-computed progress beneath it, so no
 * figure is divided by something it was not counted against. "Twenty points
 * added" became the `checkin` rule's real value, shown only when the plan earns
 * points at all. "Open until 9 PM" is `gym_settings`, or it is not said.
 *
 * Every state the old Home handled is still here: frozen (the countdown is
 * untrue while frozen, 0057), cancelled-but-usable, expired, expiring soon, a
 * plan that holds features back, an unread coach note, and the training plan.
 */
export default function Home() {
  // Today is the first stop of the bar's swipe strip: left opens Train (owner, 2026-12-06).
  const swipe = useTabSwipe(['today'] as const, 'today', () => {}, { next: '/member/book-class?tab=workout' });
  const navigate = useNavigate();
  const ptOff = useBookingModes()?.ptMode === 'off';
  useTour(tourFor('member', 'today'), useT());
  // A button to a feature this plan lacks still shows — gates lock and explain,
  // never hide — but carries a lock, so it is a door marked locked rather than
  // bait (the objection 0059 raised against the old chat head). Unknown while
  // loading, and unknown is drawn as open rather than flashing a lock.
  const { features } = useFeatures();
  const lockedOut = (key: 'workout_tracker') => features != null && !isEnabled(features, key);
  // This gym's own words and its welcome line (0110/0114). Cached for the whole
  // launch, so a hook on ten screens is one request.
  const gymApp = useGymApp();
  const coachToday = useCoachToday(!!gymApp && moduleOn(gymApp, 'rooms'));

  const cached = readCache<MemberHome>(CACHE_KEY);
  const [home, setHome] = useState<MemberHome | null>(cached ?? null);
  const [extras, setExtras] = useState<TodayExtras | null>(() => readCache<TodayExtras>(EXTRAS_KEY) ?? null);
  const [loading, setLoading] = useState(cached === undefined);
  const [checkInOpen, setCheckInOpen] = useState(false);
  const dayHeadingRef = useRef<HTMLDivElement>(null);
  const [urgent, setUrgent] = useState<Notification[]>([]);
  // List (titles only) or Full (every detail and button) for the rest of the day (owner, 2026-12-05). Kept for this
  // visit only: remembering it would need a column, never localStorage.
  const [listView, setListView] = useState(true);
  // In List a tap opens the row in place first (its words and buttons); the page is one more tap.
  const [openRow, setOpenRow] = useState<string | null>(null);
  const t = useT();
  // The same answer the bar's check-in block shows — one source, so the two can
  // never disagree (they did, 2026-10-26).
  const [liveCheckedIn, refreshCheckedIn] = useCheckedInToday();

  /** `quiet` = a background refresh: no skeleton flash, no toast on a blip. */
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const id = await getCurrentMemberId();
      if (!id) {
        if (!quiet) toast.error('Your session could not be verified. Please sign in again.');
        return;
      }
      // The card data first, so the page paints; the agenda's extras follow.
      setHome(writeCache(CACHE_KEY, await getMemberHome(id)));
      setExtras(writeCache(EXTRAS_KEY, await getTodayExtras(id)));
      // Needs you: a failed read leaves the bell to say it, Today just shows none.
      void notificationService.getBellNotifications(id)
        .then((list) => setUrgent(list.filter((n) => !n.read && NEEDS_YOU[n.type]).slice(0, 3)), () => setUrgent([]));
    } catch (err) {
      if (!quiet) toast.error(errorMessage(err, 'Could not load your day'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  /** Today's planned routine: resume the open workout if there is one, else start it. */
  const startPlanned = async (routineId: string) => {
    if (lockedOut('workout_tracker')) { navigate('/member/track'); return; }
    try {
      const id = await getCurrentMemberId();
      if (!id) return;
      navigate(await startPlannedRoutine(id, routineId));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not start that workout'));
      // A routine deleted since it was planned: the plan is where to pick another.
      if (err instanceof Error && /routine is gone/.test(err.message)) navigate('/member/gym-plan');
    }
  };

  const revisit = useRef(cached !== undefined);
  useEffect(() => { void load(revisit.current); }, [load]);
  useLiveData(() => load(true));

  if (loading || !home) {
    return <Page><SkeletonList /></Page>;
  }


  const checkedIn = liveCheckedIn ?? home.checkedInToday;
  const primaryAction = home.frozen ? 'none' : home.expired ? 'renew'
    : !checkedIn && moduleOn(gymApp, 'checkin') ? 'checkin' : 'workout';

  // ── Week marks ──
  const planned = extras?.plannedDays ?? null;
  const today = home.todayIndex;
  // ── The agenda ──
  const entries: Entry[] = [];

  if (home.frozen) {
    entries.push({
      key: 'now', gutter: 'Now', live: true, icon: Snowflake,
      title: 'Membership frozen',
      meta: 'You cannot check in or book while it is frozen, and the days you have left are kept. Ask the front desk to start it again.',
    });
  } else if (home.expired) {
    entries.push({
      key: 'now', gutter: 'Now', live: true, icon: WarningCircle,
      title: home.expiryDate ? 'Membership expired' : 'No active membership',
      meta: 'Renew at the front desk to check in and book again.',
    });
  } else if (checkedIn) {
    const at = home.checkedInToday && home.checkInAtToday ? ` at ${clock(home.checkInAtToday)}` : '';
    const points = extras?.checkinPoints != null && moduleOn(gymApp, 'points') ? `${extras.checkinPoints} points added. ` : '';
    entries.push({
      key: 'now', gutter: 'Now', live: true, icon: CheckCircle,
      title: `Checked in${at}`,
      meta: `${points}Have a good session.`,
      // Not "show my code again": the sheet refuses a live code to someone
      // already checked in, so that label would promise what the tap won't do.
      action: 'See your check-in', onClick: () => setCheckInOpen(true),
    });
  } else {
    const bookedToday = home.nextBooking?.startsAt && isToday(home.nextBooking.startsAt);
    const open = extras?.closingTime ? `The floor is open until ${hourLabel(extras.closingTime)}.` : '';
    const booked = bookedToday ? '' : ' Nothing booked today.';
    entries.push({
      key: 'now', gutter: 'Now', live: true, icon: QrCode,
      title: 'Check in to your gym',
      meta: `${open}${booked}`.trim() || undefined,
      action: 'Show check-in code', onClick: () => setCheckInOpen(true),
    });
  }

  const todayRoutine = extras?.todayRoutine ?? null;
  if (planned?.includes(today) && !home.frozen && !home.expired && (todayRoutine || !home.checkedInToday)) {
    // A routine planned for today stays offered after the check-in — standing
    // in the gym is exactly when you would start it (0089).
    entries.push({
      key: 'plan', gutter: 'Today', icon: Barbell, tag: todayRoutine ? 'Routine' : 'Planned',
      title: todayRoutine ? todayRoutine.name : 'Training day',
      meta: todayRoutine
        ? (home.checkedInToday ? 'Planned for today' : extras?.remindAt ? `Planned for ${hourLabel(extras.remindAt)}` : 'Planned for today')
        : extras?.remindAt ? `You planned to train at ${hourLabel(extras.remindAt)}` : 'You planned to train today',
      ...(todayRoutine
        ? { card: { label: lockedOut('workout_tracker') ? 'See plan' : 'Start workout', locked: lockedOut('workout_tracker') },
            onClick: () => void startPlanned(todayRoutine.id) }
        : { onClick: () => navigate('/member/gym-plan') }),
    });
  } else if (!home.frozen && !home.expired) {
    // No routine planned for today: the way to train is still here — it was the
    // "Start a workout" button under the agenda, which repeated a planned day's Start.
    entries.push({
      key: 'workout', gutter: 'Today', icon: Barbell, tag: 'Workout',
      title: 'Start a workout',
      meta: 'Pick one of your routines, or start an empty workout.',
      card: { label: lockedOut('workout_tracker') ? 'See routines' : 'Start a workout', locked: lockedOut('workout_tracker') },
      onClick: () => navigate('/member/track'),
    });
  }

  // The coach's classwork, the most urgent two (owner, 2026-12-04): it was a separate "Due this week" list.
  if (!home.frozen && !home.expired) {
    const now = todayKey();
    for (const w of coachToday.work.slice(0, 2)) {
      entries.push({
        key: `work-${w.id}`, icon: w.kind === 'workout' ? Barbell : ClipboardText,
        gutter: w.overdue || w.dueOn === now ? 'Today' : new Date(`${w.dueOn}T12:00:00+08:00`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Manila' }),
        title: w.title,
        meta: `${w.kind === 'workout' ? 'Workout' : 'Check in'} from your coach · ${w.overdue ? 'was due' : 'due'} ${dueLabel(w.dueOn)}`,
        pill: w.overdue ? { label: 'Overdue', tone: 'action' } : undefined,
        action: 'Open', onClick: () => navigate(`/member/rooms/${w.roomId}?tab=classwork`),
      });
    }
  }

  // What the coach wrote (were the switcher's From coach tab): the newest, and the way to all of them.
  const coach = coachToday.coach;
  const plan = coach?.plans[0];
  if (coach && plan && !home.frozen && !home.expired) {
    const isRoutine = plan.kind === 'routine';
    entries.push({
      key: 'coach-plan', gutter: 'Coach', icon: isRoutine ? Barbell : CalendarBlank, tag: isRoutine ? 'Routine' : 'Program',
      title: plan.body.split('\n')[0] || (isRoutine ? 'Your routine' : 'Your program'),
      meta: `${isRoutine ? 'A routine' : 'A program'} from ${coach.first} · ${new Date(plan.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}`,
      action: isRoutine ? 'Open routine' : 'Open program',
      onClick: () => navigate(isRoutine ? `/member/track/routine/${plan.refId}` : `/member/program/${plan.refId}`),
    });
    if (coach.plans.length > 1) entries.push({
      key: 'coach-plans', gutter: 'Coach', icon: ClipboardText, tag: '',
      title: `Everything from ${coach.first}`, meta: `${coach.plans.length} routines and programs`,
      action: 'See all', onClick: () => navigate(`/member/rooms/${coach.roomId}?tab=classwork`),
    });
  }

  for (const n of urgent) {
    entries.push({
      key: `note-${n.id}`, gutter: 'Needs you', icon: NEEDS_YOU[n.type], tag: getRelativeTime(n.timestamp),
      title: n.title, meta: n.message, action: n.actionUrl ? 'Open' : 'See it',
      onClick: () => {
        void notificationService.setRead([n.id], true).catch(() => undefined);
        setUrgent((list) => list.filter((x) => x.id !== n.id));
        navigate(n.actionUrl ?? '/member/notifications');
      },
      // Read without opening, so "Session confirmed" and the like never stack up (owner, 2026-12-05). The bell keeps it.
      onDismiss: () => {
        void notificationService.setRead([n.id], true).catch(() => undefined);
        setUrgent((list) => list.filter((x) => x.id !== n.id));
      },
    });
  }

  if (home.unreadCoachNote) {
    const n = home.unreadCoachNote;
    entries.push({
      key: 'coach', gutter: 'New', icon: ChatCircleText,
      title: n.count === 1 ? `A note from ${n.from ?? 'your coach'}` : `${n.count} new coach notes`,
      meta: n.title,
      action: 'Read', onClick: () => navigate('/member/coach-notes'),
    });
  }

  const b = home.nextBooking;
  if (b?.startsAt) {
    const more = home.upcomingCount > 1 ? ` · ${home.upcomingCount - 1} more booked` : '';
    entries.push({
      key: 'booking', icon: CalendarBlank,
      gutter: isToday(b.startsAt) ? 'Today' : new Date(b.startsAt).toLocaleDateString('en-US', { weekday: 'short' }),
      title: `${b.title} · ${clock(b.startsAt)}`,
      meta: `${b.subtitle ?? ''}${more}`.replace(/^ · /, '') || undefined,
      pill: b.status === 'pending' ? { label: 'Awaiting approval', tone: 'structure' } : undefined,
      onClick: () => navigate('/member/sessions'),
    });
  }

  // Gym events are a switch of their own (0220), off unless the gym turns it on.
  if (home.nextEvent && moduleOn(gymApp, 'events')) {
    const e = home.nextEvent;
    entries.push({
      key: 'event', icon: Confetti,
      gutter: new Date(e.startsAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      title: e.title,
      meta: [clock(e.startsAt), e.location].filter(Boolean).join(' · '),
      action: 'See event', onClick: () => navigate('/member/events'),
    });
  }

  // Today's challenge moved to Rewards (simplify, 2026-10-28).
  if (!b) {
    entries.push({
      key: 'end', gutter: 'Later',
      title: 'Nothing coming up',
      meta: ptOff ? 'Your gym sets sessions at the front desk.' : 'Ask a coach for a session on Train → Coach.',
      action: home.frozen || home.expired || ptOff ? undefined : 'Ask',
      onClick: home.frozen || home.expired || ptOff ? undefined : () => navigate('/member/book-session'),
    });
  } else {
    entries.push({
      key: 'end', gutter: 'Later', titleMuted: true,
      title: 'Nothing after this',
    });
  }


  return (
    <div className="contents" {...swipe}><Page className="member-calm-home today-story-page">
      <TodayStory primaryAction={primaryAction}>
      <TodayDateLine showPoints={!!gymApp && moduleOn(gymApp, 'points')} />

      <MemberHoursCard today />
      <TodayHero checkedIn={checkedIn} unavailable={home.frozen || home.expired}
        onContinue={() => {
          // Scrolls <main> only: scrollIntoView also moved the page itself, lifting the app off the screen and
          // showing the hero's floor under the tab bar. It stops below the greeting bar, which floats over <main>.
          const el = dayHeadingRef.current;
          const main = el?.closest('main');
          if (!el || !main) return;
          const top = Math.max(main.getBoundingClientRect().top, document.querySelector('.member-tab-header')?.getBoundingClientRect().bottom ?? 0);
          // Less the chapter's reveal offset: it sits 22px low until it rises into place.
          const chapter = el.closest<HTMLElement>('.today-chapter');
          const rising = chapter ? new DOMMatrix(getComputedStyle(chapter).transform).m42 : 0;
          main.scrollTo({ top: main.scrollTop + el.getBoundingClientRect().top - rising - top - 12,
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
          el.focus({ preventScroll: true });
        }} />
      {/* ── The strip: membership, this month, this week, the streak ── */}
      <div className="flex flex-col" style={{ gap: 10 }}>
        {/* Your membership, one tap from home (owner, 2026-11-11: "I have a hard time finding it"). It was only a grey
            line inside the strip — readable, never tappable, never called "membership". */}
        {/* Your membership, as a card (owner, 2026-11-11: "enhance the UI"): the plan, the days left large, how much of the
            term is left as a bar, and the whole card opens the Membership tab. The gym's colours, amber when it needs you. */}
        <FlippingPass home={home} data-today-membership="" />
        {/* What the plan holds back — one line, and the screen that lists it. */}
        {home.access && !home.access.isFullAccess && !home.frozen && (
          <button onClick={() => navigate('/member/membership?tab=membership')}
            className="w-full flex items-center justify-between text-left" style={{ gap: 12, fontSize: 12.5 }}>
            <span style={{ color: 'var(--color-text-secondary)' }}>
              {home.access.excluded.length === 1
                ? `${home.access.excluded[0]} is not on this plan`
                : `${home.access.excluded.length} things are not on this plan`}
            </span>
            <span className="flex-none" style={{ color: 'var(--color-secondary)' }}>See what is included</span>
          </button>
        )}

        {!home.expired && !home.expiringSoon && !home.frozen && home.access && !home.access.isFullAccess && (
          <NocButton variant="ghost" onClick={() => navigate('/member/renew-membership')}>
            Compare membership plans
          </NocButton>
        )}
      </div>

      {/* What changed in the app (0212), once. */}
      <WhatsNew app="member" />

      {/* The first open of the day (wave 1): streak and earned level, then it folds away. */}

      <div ref={dayHeadingRef} tabIndex={-1} className="today-chapter" data-today-reveal>
        <div><h2>{t('Your next steps')}</h2><p>{t('A little movement starts here.')}</p></div>
      </div>
      {/* ── The day (owner, 2026-12-05): one Next up card with the one amber button, then what else is coming as
          tiles. It was a timeline in a box, with the workout in a box of tabs inside it. ── */}
      {(() => {
        const heroKey = primaryAction === 'workout' ? entries.find((e) => e.card)?.key ?? 'now' : 'now';
        const hero = entries.find((e) => e.key === heroKey) ?? entries[0];
        const rest = entries.filter((e) => e.key !== hero.key && e.key !== 'end');
        const HeroIcon = hero.icon;
        // The button never repeats the title above it (Start a workout over Start a workout).
        const heroLabel = hero.card?.label ?? hero.action;
        const heroAction = heroLabel === hero.title ? t("Let's train") : heroLabel;
        const programs = moduleOn(gymApp, 'programs');
        return (
          <div className="today-day-wrap" data-today-reveal>
          <div className="today-day" data-view={listView ? 'list' : 'full'}>
            <section className="today-next today-day-row" aria-labelledby="today-next-title" data-timeline-group={hero.gutter}
              data-today-workout={hero.card ? '' : undefined}>
              <span className="today-day-icon" data-live aria-hidden="true">{HeroIcon && <HeroIcon size={20} weight="bold" />}</span>
              <div className="today-next-copy">
                <span className="today-next-eyebrow">{t('Next up')}</span>
                <h3 id="today-next-title">{hero.title}</h3>
                {hero.meta && <p>{hero.meta}</p>}
                {hero.pill && <span className="block" style={{ marginTop: 4 }}><StatusPill {...hero.pill} /></span>}
                {heroAction && hero.onClick && (
                  <button type="button" className="today-next-cta" onClick={hero.onClick}>
                    {hero.card?.locked ? <Lock size={16} aria-label="Not on your plan" /> : hero.card ? <Barbell size={16} weight="bold" /> : null}
                    {heroAction}
                  </button>
                )}
              </div>
            </section>
            {/* The rest in three kinds, never mixed (owner, 2026-12-05): how you train (your workout or routine, your
                program), what your coach set you (assignments, and the routines and programs they wrote), then what is
                booked. A group with nothing in it is hidden (CSS), so a program row that draws nothing leaves no label. */}
            <section className="today-tiles" aria-label="The rest of your day" data-today-timeline>
              {GROUPS.map(([group, label]) => {
                const rows = rest.filter((e) => groupOf(e.key) === group);
                return (
                  <div key={group} className="today-day-group" data-group={group}>
                    {label && <h4>{t(label)}</h4>}
                    {group === 'needs' && <PinnedAnnouncementCard appearance="row" list={listView} />}
                    {rows.map((e, i) => {
                      const Glyph = e.card?.locked ? Lock : e.icon;
                      const action = e.card?.label ?? e.action;
                      const tag = e.tag ?? (e.gutter === 'Now' ? '' : e.gutter);
                      const head = i === 0 || rows[i - 1].gutter !== e.gutter;
                      const label = action && action !== e.title ? action : t('Open');
                      // One shape for every row: a hit area under the buttons. In Full it opens the page; in List it opens
                      // the row in place (words and buttons), so the member reads it before going anywhere.
                      return (
                        <SwipeRow key={e.key} onDismiss={e.onDismiss} className="today-tile today-day-row" data-timeline-group={head ? e.gutter : undefined}
                          data-today-workout={e.card ? '' : undefined} data-open={listView && openRow === e.key ? '' : undefined}>
                          {listView
                            ? <button type="button" className="today-row-hit" aria-expanded={openRow === e.key} aria-label={e.title}
                                onClick={() => setOpenRow((o) => (o === e.key ? null : e.key))} />
                            : e.onClick && <button type="button" className="today-row-hit" onClick={e.onClick} tabIndex={-1} aria-hidden="true" />}
                          <span className="today-day-icon" aria-hidden="true">{Glyph && <Glyph size={20} weight="bold" />}</span>
                          <span className="today-tile-copy">
                            <strong>{e.title}</strong>
                            {e.meta && <span>{e.meta}</span>}
                            {e.progress != null && <span className="block" style={{ marginTop: 6 }}><ProgressBar fraction={e.progress} /></span>}
                            {e.pill && <span className="block" style={{ marginTop: 6 }}><StatusPill {...e.pill} /></span>}
                            {/* The way in looks like a button (owner, 2026-12-05: never a word that might be one). */}
                            {(e.onClick || e.onDismiss) && <span className="today-row-actions">
                              {e.onClick && <button type="button" className="today-row-btn" data-tone={group === 'later' ? undefined : 'action'} data-timeline-action
                                onClick={e.onClick}>{label}<CaretRight size={13} weight="bold" aria-hidden="true" /></button>}
                              {e.onDismiss && <button type="button" className="today-row-btn" onClick={e.onDismiss}>{t('Dismiss')}</button>}
                            </span>}
                          </span>
                          <span className="today-tile-end">
                            {tag && <small>{tag}</small>}
                          </span>
                        </SwipeRow>
                      );
                    })}
                    {group === 'train' && programs && <ProgramNext list={listView} />}
                  </div>
                );
              })}
            </section>
          </div>
          {/* the switch sits in the card's notch (owner, 2026-12-07) */}
          <div className="today-view-toggle" role="group" aria-label={t('How to show your day')}>
            <button type="button" aria-pressed={listView} onClick={() => setListView(true)}><List size={15} weight="bold" aria-hidden="true" />{t('List')}</button>
            <button type="button" aria-pressed={!listView} onClick={() => setListView(false)}><Rows size={15} weight="bold" aria-hidden="true" />{t('Full')}</button>
          </div>
          </div>
        );
      })()}

      <BookTimeRow />
      <TodayQuickActions gymApp={gymApp} />
      <section className="today-story-section" aria-labelledby="today-week-title">
      <div className="today-chapter" data-today-reveal><div><h2 id="today-week-title">{t('Your calendar')}</h2><p>{t('Every visit is a step forward.')}</p></div></div>
      <div className="member-home-fold-body" data-today-reveal>
      <DailyArrival />
      <TodayCalendar planned={planned} remindAt={extras?.remindAt} showStreak={moduleOn(gymApp, 'streaks')} slots={moduleOn(gymApp, 'slots')} />
      </div></section>
      <TodayTargetCard />
      <GymUpdatesPanel />

      {/* Things to read or finish, below the day: each renders nothing when it has nothing to say. */}
      <div className="today-story-notices" data-today-reveal>
            <TermsUpdateStrip />
      <FinishPlanCard />
      <PushPrompt quiet />
      </div>
      <p className="today-story-ending" data-today-reveal>{t('One day. Your own pace.')}</p>
      </TodayStory>

      <CheckInSheet open={checkInOpen} onClose={() => { setCheckInOpen(false); refreshCheckedIn(); void load(true); }} />
    </Page></div>
  );
}
