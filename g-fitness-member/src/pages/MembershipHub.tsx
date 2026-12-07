import Avatar from '../components/ui/Avatar';
import TrophyRoom from '../components/you/TrophyRoom';
import ProgressTab from '../components/you/ProgressTab';
import { CountNumber } from '../components/ui/lively';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CaretRight, Check, Minus, Receipt, CalendarDots, FileText, Info, Pause, X, IdentificationCard, ChartLineUp, Trophy, ArrowUpRight, ArrowRight,
} from '@phosphor-icons/react';
import { Page } from '../components/ui/page';
import { useTabSwipe } from '../hooks/useTabSwipe';
import '../components/ui/page-hero.css';
import { Eyebrow, NocButton, Panel, TextTabs } from '../components/ui/noc';
import { RecordSection } from '../components/account/record';
import { SkeletonList } from '../components/ui/Skeleton';
import { getCurrentMemberId } from '../services/bookingService';
import { getMembershipHub, type MembershipHub as Hub } from '../services/membershipHubService';
import { visibleDestinations, type Destination } from '../components/layout/memberNav';
import { errorMessage } from '../utils/errorMessage';
import { useLiveData } from '../hooks/useLiveData';
import { useSetTabHeader } from '../components/layout/tabHeaderStore';
import { readCache, writeCache } from '../lib/pageCache';
import { myWaiverStatus, type WaiverStatus } from '../lib/api/waiver';
import { useTour } from '../components/tour/Tour';
import { tourFor } from '../lib/tours';
import { useT } from '../lib/i18n';
import './membership-hub.css';
import GlassSheet from '../components/ui/GlassSheet';
import MembershipPass from '../components/membership/MembershipPass';

const CACHE_KEY = 'member:membership';

type YouTab = 'progress' | 'badges' | 'membership';

/**
 * You (simplify, 2026-10-28): your earned level first, then three tabs —
 * **Progress** (body, targets, photos and how training is going: the old
 * Progress section), **Badges & records** (the trophy shelf, each with See all)
 * and **Membership** (below, as it was: the plan, renew, this term, payments,
 * attendance, pause or cancel, the waiver, the account). Points moved to
 * Rewards, in More. The tab is in the address (`?tab=`).
 *
 * The Membership tab — the account, as one statement (Nocturne redesign 2026-09-16; reworked
 * 2026-09-19).
 *
 *   Membership     plan, status, the term bar, Renew — amber in the last week
 *   This term      visit days, classes, 1-on-1s and workouts since it started,
 *                  and how often you came — the same four figures the admin
 *                  drawer's Membership tab shows
 *   Points         balance, and how far to the next reward
 *   Activity       one statement, same-day repeats folded, filterable
 *   Folded         what the plan includes, membership history, account
 *
 * Every figure is a row: the term bar is `start_date → expiry_date` (never the
 * plan's nominal length, which a freeze credit makes wrong), the balance is the
 * SQL function that already nets out pending requests, and a source that fails
 * is named rather than thinning the list silently. Frozen replaces the term bar,
 * because the countdown is untrue while frozen (0057).
 */
export default function MembershipHub() {
  // The gym's own word for its points (0110). Null reads as "Points".
  const gymApp = useGymApp();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const offered: YouTab[] = [
    ...(moduleOn(gymApp, 'progress') ? ['progress' as const] : []),
    ...(moduleOn(gymApp, 'engagement') ? ['badges' as const] : []),
    'membership',
  ];
  const asked = params.get('tab') as YouTab | null;
  const tab: YouTab = asked && offered.includes(asked) ? asked : 'membership';
  const goTab = (next: YouTab) => setParams((old) => { const q = new URLSearchParams(old); q.set('tab', next); return q; }, { replace: true });
  // A sideways swipe moves between Membership, Progress and Achievements (owner, 2026-12-06).
  const swipe = useTabSwipe((['membership', 'progress', 'badges'] as const).filter((x) => offered.includes(x)), tab, goTab, { prev: '/member/book-class?tab=last' });
  // The Progress tab has its own tour of the lab; the other tabs keep You's.
  useTour(tourFor('member', tab === 'progress' ? 'progress' : 'you'), useT());
  const cached = readCache<Hub>(CACHE_KEY);
  const [hub, setHub] = useState<Hub | null>(cached ?? null);
  const [loading, setLoading] = useState(cached === undefined);
  const [error, setError] = useState<string | null>(null);
  /** The gym's waiver (0119), read on its own so a database without it leaves
      the rest of this screen untouched. Null = nothing published. */
  const [waiver, setWaiver] = useState<WaiverStatus | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const w = await myWaiverStatus();
      if (alive) setWaiver(w);
    })();
    return () => { alive = false; };
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const id = await getCurrentMemberId();
      if (!id) throw new Error('Your session could not be verified. Please sign in again.');
      setHub(writeCache(CACHE_KEY, await getMembershipHub(id)));
      setError(null);
    } catch (err) {
      // Named, never degraded to zeros: "you have no membership" and "this did
      // not load" are different sentences and only one of them is true.
      if (!quiet) setError(errorMessage(err, 'Could not load your membership.'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const revisit = useRef(cached !== undefined);
  useEffect(() => { void load(revisit.current); }, [load]);
  useLiveData(() => load(true));

  const home = hub?.home ?? null;
  useSetTabHeader('you', undefined, home ? (home.planName ?? 'No membership') : undefined);

  if (loading && !hub) return <Page><SkeletonList /></Page>;

  if (!hub || !home) {
    return (
      <Page>
        <p style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--color-secondary)' }}>
          {error ?? 'Could not load your membership.'}
        </p>
        <NocButton variant="ghost" onClick={() => void load()}>Try again</NocButton>
      </Page>
    );
  }

  // ── Activity ──
  // A preview: six lines, then the statement's own page (never an in-place
  // "show more" — the user's rule, 2026-09-19).
  // Newest first, everything; the Activity page has the filters.

  const t = hub.term;
  const rate = t && t.elapsedDays > 0 ? t.visitDays / t.elapsedDays : null;

  // The rows under the cards. Gated as More gates them (0110): a part the gym does
  // not run is not offered here either.
  type YouRow = Destination & { icon: NonNullable<Destination['icon']>; meta: string };
  const youRows = visibleDestinations([
    { label: 'Records', path: '/member/activity', icon: Receipt, meta: 'Payments, receipts and membership changes' },
    { label: 'Attendance', path: '/member/attendance-history', icon: CalendarDots, meta: 'Every visit, month by month' },
    { label: 'Waiver', path: '/member/waiver', icon: FileText, meta: waiver?.acceptedAt ? 'Signed' : waiver ? 'Not signed yet' : "The gym's waiver" },
  ] as YouRow[], gymApp) as YouRow[];

  // Monday to Sunday of this week, for the visits strip.
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { key, letter: 'MTWTFSS'[i], today: d.toDateString() === new Date().toDateString() };
  });
  // The figure on each tile, from rows this page already read; a tile with none says so in words.
  const tileValue: Record<string, string> = {
    '/member/activity': 'View records',
    '/member/attendance-history': t ? `${t.visitDays} ${t.visitDays === 1 ? 'visit' : 'visits'}` : 'Every visit',
    '/member/waiver': waiver?.acceptedAt ? 'Signed' : waiver ? 'Not signed' : 'None yet',
  };
  const tileNote: Record<string, string> = {
    '/member/activity': 'Payments & membership',
    '/member/attendance-history': t ? 'This membership' : 'Month by month', '/member/waiver': 'Status',
  };



  return (
    <div className="contents" {...swipe}><Page className={tab === 'membership' ? 'membership-dashboard' : undefined}>
      {error && <p style={{ fontSize: 12.5, color: 'var(--color-secondary)' }}>{error}</p>}

      {/* ── Identity ── */}
      <button type="button" onClick={() => navigate('/member/profile/edit')} className="flex items-center text-left noc-press-soft membership-identity" style={{ gap: 13 }}>
        <Avatar name={home.fullName} photoUrl={home.photoUrl} size={48} />
        <span className="min-w-0 flex-1">
          <span className="block truncate" style={{ fontSize: 16, fontWeight: 600, color: 'var(--color-text-primary)' }}>{home.fullName}</span>
          <span className="block" style={{ fontSize: 12, marginTop: 2, color: 'var(--color-text-muted)' }}>
            {home.memberSince
              ? `Member since ${new Date(home.memberSince).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`
              : 'Edit your profile'}
          </span>
        </span>
        <CaretRight size={15} style={{ color: 'var(--color-text-muted)' }} aria-hidden />
      </button>

      {offered.length > 1 && (
        <div className="membership-tabs"><TextTabs<YouTab> label="Account"
          tabs={[
            { id: 'membership' as const, label: 'Membership', icon: <IdentificationCard size={15} /> },
            { id: 'progress' as const, label: 'Progress', icon: <ChartLineUp size={15} /> },
            { id: 'badges' as const, label: 'Achievements', icon: <Trophy size={15} /> },
          ].filter((x) => offered.includes(x.id))}
          active={tab}
          onChange={goTab} /></div>
      )}

      {tab === 'progress' && <ProgressTab />}
      {tab === 'badges' && <><TrophyRoom part="shelf" /><TrophyRoom part="level" /></>}

      {tab === 'membership' && (<>

      {/* ── Membership ── */}
      <MembershipPass home={home} renewalRequest={hub.renewalRequest} />

      <section aria-label="Membership shortcuts" data-you-rows>
        <div className="membership-shortcuts">
          {youRows.map(({ path, icon: Icon, label, meta }) => (
            <Link key={path} to={path} title={meta} className={`membership-shortcut${path === '/member/activity' ? ' membership-payment-widget' : path === '/member/attendance-history' ? ' membership-calendar-widget' : path === '/member/waiver' ? ' membership-waiver-widget' : ''}`}>
              {path === '/member/activity' ? <>
                <span className="membership-payment-top"><span className="membership-shortcut-icon"><Icon size={20} weight="fill" aria-hidden /></span><ArrowUpRight size={18} aria-hidden /></span>
                <span className="membership-payment-caption">{hub.paymentsFailed ? 'Payments unavailable' : hub.lastPayment ? 'Last payment' : 'No payments yet'}</span>
                {hub.lastPayment && !hub.paymentsFailed && <>
                  <strong className="membership-payment-amount">{new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 }).format(hub.lastPayment.amount)}</strong>
                  <small className="membership-payment-meta">{new Date(`${hub.lastPayment.paidOn}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} &middot; {({ cash: 'Cash', gcash: 'GCash', maya: 'Maya', card: 'Card', bank_transfer: 'Bank transfer', bank: 'Bank transfer', paymongo: 'PayMongo', qrph: 'QR Ph' } as Record<string,string>)[hub.lastPayment.method.toLowerCase()] ?? hub.lastPayment.method}</small>
                </>}
                <span className="membership-payment-link">View records <ArrowRight size={14} aria-hidden /></span>
              </> : path === '/member/attendance-history' ? <>
                <span className="membership-calendar-heading"><span>Attendance</span><ArrowUpRight size={17} aria-hidden /></span>
                <span className="membership-calendar-month">{new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}<small>This week</small></span>
                <span className="membership-mini-calendar" aria-label="This week's visit days">
                  {weekDays.map(({ key, letter, today }) => <span key={key} data-today={today || undefined} data-visit={hub.weekVisits?.includes(key) || undefined} aria-label={`${key}${hub.weekVisits?.includes(key) ? ', visited' : ''}${today ? ', today' : ''}`}><small>{letter}</small><i>{Number(key.slice(-2))}</i></span>)}
                </span>
                <span className="membership-calendar-total"><strong>{t ? `${t.visitDays} ${t.visitDays === 1 ? 'visit' : 'visits'}` : 'View visits'}</strong><small>{t ? 'This membership' : 'Attendance history'}</small></span>
                {hub.weekVisits === null && <small>Weekly visits unavailable</small>}
              </> : path === '/member/waiver' ? <>
                <span className="membership-payment-top"><span className="membership-shortcut-icon"><FileText size={20} weight="fill" aria-hidden /></span><ArrowUpRight size={18} aria-hidden /></span>
                <span className="membership-payment-caption">Your waiver</span>
                <strong className="membership-waiver-status">{waiver?.acceptedAt ? <><Check size={19} weight="bold" aria-hidden /> Signed</> : waiver ? 'Ready to sign' : 'None published'}</strong>
                <small className="membership-waiver-note">{waiver?.acceptedAt ? new Date(waiver.acceptedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : waiver ? (waiver.required ? 'Required before booking' : 'Review and sign your waiver') : 'Your gym has no waiver to sign'}</small>
                <span className="membership-payment-link">{waiver && !waiver.acceptedAt ? 'Review waiver' : 'View waiver'} <ArrowRight size={14} aria-hidden /></span>
              </> : <>
                <span className="membership-shortcut-icon"><Icon size={22} weight="fill" aria-hidden="true" /></span>
                <span className="membership-shortcut-label">{label}</span>
                <small>{tileNote[path]}</small>
                <b>{tileValue[path]}</b>
              </>}
            </Link>
          ))}
          <div className="membership-circle-actions" aria-label="Manage membership">
            <button type="button" onClick={() => setDetailsOpen(true)}><span><Info size={22} /></span>Details</button>
            {moduleOn(gymApp, 'requests') && <>
              <Link to="/member/pause-or-cancel?kind=freeze"><span><Pause size={22} /></span>Pause</Link>
              <Link to="/member/pause-or-cancel?kind=cancel"><span><X size={22} /></span>Cancel</Link>
            </>}
          </div>
        </div>
        {hub.activityGaps.length > 0 && (
          <p className="membership-gap">Could not load {hub.activityGaps.join(' or ')}. Your activity may be missing entries.</p>
        )}
      </section>

      {/* The gym's waiver, when there is one to sign (0119). A booking refused
          for want of it tells the member to look here, so this row is what
          makes that sentence true. */}
      {waiver && !waiver.acceptedAt && (
        <Panel glow="action" onClick={() => navigate('/member/waiver')} ariaLabel="Sign the gym's waiver">
          <Eyebrow tone="action">Waiver</Eyebrow>
          <p style={{ fontSize: 14, fontWeight: 600, marginTop: 6, color: 'var(--color-text-primary)' }}>
            {waiver.required ? 'Sign before you book' : 'Please read and sign'}
          </p>
          <p style={{ fontSize: 12, marginTop: 3, color: 'var(--color-text-secondary)' }}>
            {waiver.title} · seven short health questions
          </p>
        </Panel>
      )}

      {/* ── This term so far ── */}
      {t && !home.frozen && (
        <section className="membership-stats" aria-label="Your activity this membership">
          {/* The reference's chart (owner, 2026-12-04): the four counts the desk also reads, as bars to scale. */}
          <div className="membership-stats-band">
            <h2>Your activity</h2>
            <span>This membership &middot; {t.elapsedDays} {t.elapsedDays === 1 ? 'day' : 'days'}</span>
          </div>
          {hub.weekVisits && (
            <div className="membership-week" aria-label={`This week: ${hub.weekVisits.length} ${hub.weekVisits.length === 1 ? 'visit' : 'visits'}`}>
              <span className="membership-week-head">This week<b>{hub.weekVisits.length} {hub.weekVisits.length === 1 ? 'visit' : 'visits'}</b></span>
              <div>
                {weekDays.map(({ key, letter, today }) => (
                  <span key={key} data-visit={hub.weekVisits!.includes(key) ? '' : undefined} data-today={today ? '' : undefined}>
                    <i>{hub.weekVisits!.includes(key) ? <Check size={13} weight="bold" aria-hidden /> : null}</i>{letter}
                  </span>
                ))}
              </div>
            </div>
          )}
          <dl className="membership-activity-figures">
            {([
              [t.visitDays, t.visitDays === 1 ? 'Visit day' : 'Visit days'],
              [t.classes, t.classes === 1 ? 'Class' : 'Classes'],
              [t.sessions, '1-on-1'],
              [t.workouts, t.workouts === 1 ? 'Workout' : 'Workouts'],
            ] as const).map(([value, label]) => (
              <div key={label}><dt>{label}</dt><dd><CountNumber value={value} /></dd></div>
            ))}
          </dl>
          {rate != null && (
            <p className="membership-rate">
              You came in on {Math.round(rate * 100)}% of the days so far
              {t.visitDays > 0 ? `, about ${Math.round((t.visitDays / t.elapsedDays) * 7 * 10) / 10} a week` : ''}.
            </p>
          )}
        </section>
      )}

      <GlassSheet open={detailsOpen} onClose={() => setDetailsOpen(false)} title="Membership details">
      <article className="pr-document membership-options-record">
        {home.access && (
          <RecordSection id="membership-plan" number="01" title={`What ${home.planName ?? 'your plan'} includes`}>
            <p className="pr-section-note">{home.access.excluded.length ? `${home.access.excluded.length} not included` : 'Everything on your plan is included.'}</p>
            {home.access.included.map((item) => (
              <p key={item} className="flex items-start" style={{
                gap: 10, padding: '10px 0', borderBottom: '1px solid var(--color-separator)', fontSize: 14, color: 'var(--color-text-primary)',
              }}>
                <Check size={15} className="flex-none" style={{ marginTop: 2, color: 'var(--color-primary-400)' }} />
                {item}
              </p>
            ))}
            {home.access.excluded.map((item) => (
              <p key={item} className="flex items-start" style={{
                gap: 10, padding: '10px 0', borderBottom: '1px solid var(--color-separator)', fontSize: 14, color: 'var(--color-text-muted)',
              }}>
                <Minus size={15} className="flex-none" style={{ marginTop: 2 }} />
                {item} — not on this plan
              </p>
            ))}
            {!home.access.isFullAccess && (
              <NocButton variant="action" className="w-full" style={{ marginTop: 12 }} onClick={() => navigate('/member/renew-membership')}>
                Compare plans
              </NocButton>
            )}
          </RecordSection>
        )}




      </article>
      </GlassSheet>
      </>)}

    </Page></div>
  );
}
