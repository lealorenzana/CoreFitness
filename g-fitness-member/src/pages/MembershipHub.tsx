import Avatar from '../components/ui/Avatar';
import TrophyRoom from '../components/you/TrophyRoom';
import ProgressTab from '../components/you/ProgressTab';
import { CountNumber } from '../components/ui/lively';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';
import MemberScene from '../components/ui/MemberScene';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight, CaretRight, Check, ClockCounterClockwise, Gear, IdentificationCard,
  ListChecks, Minus, PaperPlaneTilt, SignOut, UserCircle, Warning, Receipt, CalendarDots, FileText, PauseCircle,
} from '@phosphor-icons/react';
import { Page } from '../components/ui/page';
import '../components/ui/page-hero.css';
import { Eyebrow, InlineStat, LineRow, NocButton, Panel, ProgressBar, SectionHead, TextTabs } from '../components/ui/noc';
import Disclosure from '../components/ui/Disclosure';
import LogoutChoice from '../components/account/LogoutChoice';
import { SkeletonList } from '../components/ui/Skeleton';
import { getCurrentMemberId } from '../services/bookingService';
import { getMembershipHub, type MembershipHub as Hub } from '../services/membershipHubService';
import { toLines } from '../utils/activityLines';
import { visibleDestinations, type Destination } from '../components/layout/memberNav';
import { membershipTerm } from '../utils/membershipTerm';
import { errorMessage } from '../utils/errorMessage';
import { useLiveData } from '../hooks/useLiveData';
import { useSetTabHeader } from '../components/layout/tabHeaderStore';
import { readCache, writeCache } from '../lib/pageCache';
import { myWaiverStatus, type WaiverStatus } from '../lib/api/waiver';
import { useTour } from '../components/tour/Tour';
import { tourFor } from '../lib/tours';
import { useT } from '../lib/i18n';
import './membership-hub.css';

const CACHE_KEY = 'member:membership';

/** 'YYYY-MM-DD' parsed as local parts — `new Date('YYYY-MM-DD')` is read as UTC. */
function localDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const shortDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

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
  const offered: YouTab[] = [
    ...(moduleOn(gymApp, 'progress') ? ['progress' as const] : []),
    ...(moduleOn(gymApp, 'engagement') ? ['badges' as const] : []),
    'membership',
  ];
  const asked = params.get('tab') as YouTab | null;
  const tab: YouTab = asked && offered.includes(asked) ? asked : 'membership';
  useTour(tourFor('member', 'you'), useT());
  const cached = readCache<Hub>(CACHE_KEY);
  const [hub, setHub] = useState<Hub | null>(cached ?? null);
  const [loading, setLoading] = useState(cached === undefined);
  const [error, setError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);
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

  const term = membershipTerm(home.daysLeft, home.neverExpires);
  const termTotal = home.startDate && home.expiryDate
    ? Math.round((localDate(home.expiryDate).getTime() - localDate(home.startDate).getTime()) / 86_400_000)
    : null;

  const status: { label: string; tone: 'structure' | 'action' | 'muted' } =
    !home.planName ? { label: 'None', tone: 'muted' }
    : home.frozen ? { label: 'Frozen', tone: 'muted' }
    : home.expired ? { label: 'Expired', tone: 'action' }
    : home.cancelled ? { label: 'Cancelled', tone: 'action' }
    : home.expiringSoon ? { label: 'Ending soon', tone: 'action' }
    : { label: 'Active', tone: 'structure' };

  // ── Activity ──
  // A preview: six lines, then the statement's own page (never an in-place
  // "show more" — the user's rule, 2026-09-19).
  // Newest first, everything; the Activity page has the filters.
  const lines = toLines(hub.activity);

  const t = hub.term;
  const rate = t && t.elapsedDays > 0 ? t.visitDays / t.elapsedDays : null;

  // The rows under the cards. Gated as More gates them (0110): a part the gym does
  // not run is not offered here either.
  type YouRow = Destination & { icon: NonNullable<Destination['icon']>; meta: string };
  const latest = lines[0];
  const youRows = visibleDestinations([
    { label: 'Activity', path: '/member/activity', icon: ClockCounterClockwise,
      meta: latest ? `Latest: ${latest.title} · ${latest.amount}` : 'Points earned and payments, newest first' },
    { label: 'Payments', path: '/member/payments', icon: Receipt, meta: 'Every payment, with its receipt' },
    { label: 'Attendance', path: '/member/attendance-history', icon: CalendarDots, meta: 'Every visit, month by month' },
    { label: 'Waiver', path: '/member/waiver', icon: FileText, meta: waiver?.acceptedAt ? 'Signed' : waiver ? 'Not signed yet' : "The gym's waiver" },
  ] as YouRow[], gymApp) as YouRow[];

  const account: { label: string; icon: typeof Gear; to: string }[] = [
    { label: 'Profile', icon: UserCircle, to: '/member/profile' },
    // Password and email are inside Settings → Account & app.
    { label: 'Settings', icon: Gear, to: '/member/settings' },
  ];

  return (
    <Page className={tab === 'membership' ? 'membership-dashboard' : undefined}>
      {error && <p style={{ fontSize: 12.5, color: 'var(--color-secondary)' }}>{error}</p>}

      {/* ── Identity ── */}
      <button type="button" onClick={() => navigate('/member/profile/edit')} className={`flex items-center text-left noc-press-soft ${tab === 'membership' ? 'membership-identity' : 'mh-profile'}`} style={{ gap: 13 }}>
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
        <TextTabs<YouTab> label="Account"
          tabs={[
            { id: 'membership' as const, label: 'Membership' },
            { id: 'progress' as const, label: 'Progress' },
            { id: 'badges' as const, label: 'Achievements' },
          ].filter((x) => offered.includes(x.id))}
          active={tab}
          onChange={(next) => setParams((old) => { const q = new URLSearchParams(old); q.set('tab', next); return q; }, { replace: true })} />
      )}

      {tab === 'progress' && <><MemberScene kind="progress" title="See how far you’ve come" description="Your workouts, visits, and personal goals." /><ProgressTab /></>}
      {tab === 'badges' && <><TrophyRoom part="shelf" /><TrophyRoom part="level" /></>}

      {tab === 'membership' && (<>

      {/* ── Membership ── */}
      <section className="membership-pass" aria-label="Membership pass" data-status-tone={status.tone}>
        <div className="membership-pass-top">
          <span><IdentificationCard size={19} aria-hidden="true" /> Membership pass</span>
          <span className="membership-pass-status">{status.label}</span>
        </div>
        <h2 className="membership-plan-name">
          {home.planName ?? 'No membership'}
        </h2>

        {home.frozen ? (
          <p className="membership-pass-copy">
            You cannot check in or book while it is frozen, and the days you have left are kept for you.
            Ask the front desk to start it again.
          </p>
        ) : term.kind === 'countdown' && termTotal != null && termTotal > 0 && home.daysLeft != null ? (
          <>
            <div className="membership-pass-term">
              <span>
                <strong>{home.daysLeft}</strong>
                {' '}of {termTotal} days left{home.cancelled ? ' · cancelled' : ''}
              </span>
              {home.expiryDate && (
                <span>
                  {home.cancelled ? 'access until' : 'ends'} {shortDate(localDate(home.expiryDate))}
                </span>
              )}
            </div>
            <ProgressBar fraction={home.daysLeft / termTotal} label="Membership term remaining" style={{ marginTop: 8 }} />
          </>
        ) : term.kind === 'unlimited' ? (
          <p className="membership-pass-copy">Does not expire</p>
        ) : home.expired && home.expiryDate ? (
          <p className="membership-pass-copy">
            Ended {shortDate(localDate(home.expiryDate))} — you cannot check in or book until you renew.
          </p>
        ) : null}

        {(home.expiringSoon || home.expired) && !home.frozen && (
          <p className="membership-pass-copy flex items-start" style={{ gap: 8 }}>
            <Warning size={15} weight="fill" className="flex-none" style={{ marginTop: 1 }} aria-hidden />
            {home.expired ? 'Renew at the front desk — payment is in cash.'
              : `Only ${home.daysLeft} ${home.daysLeft === 1 ? 'day' : 'days'} left. Renew at the front desk before it ends — payment is in cash.`}
          </p>
        )}

        {hub.renewalRequest && (
          <Link to="/member/renew-membership" className="membership-renewal-status">
            <PaperPlaneTilt size={15} weight="fill" className="flex-none" aria-hidden />
            <span className="flex-1">Renewal requested · {hub.renewalRequest.planName} — the desk knows you are coming</span>
            <CaretRight size={13} aria-hidden />
          </Link>
        )}

        {!home.frozen && home.planName && (
          <Link to="/member/renew-membership" className="membership-renew">
            <img src="/images/membership-pass-action.webp" width="46" height="46" alt="" />
            <span>{home.expired ? 'Renew membership' : 'Renew or change plan'}</span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        )}
      </section>

      <section aria-label="Membership shortcuts" data-you-rows>
        <div className="membership-shortcuts">
          {youRows.map(({ path, icon: Icon, label, meta }) => (
            <Link key={path} to={path} title={meta} className="membership-shortcut">
              <span className="membership-shortcut-icon"><Icon size={24} weight="duotone" aria-hidden="true" /></span>
              <span>{label}</span>
            </Link>
          ))}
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
        <details className="membership-term-details">
          <summary>
            <span><small>This membership</small><strong>Your activity</strong><span>{t.visitDays} {t.visitDays === 1 ? 'visit day' : 'visit days'} so far</span></span>
            <CaretRight size={19} aria-hidden="true" />
          </summary>
          <div className="member-fold-content">
          <SectionHead title="Your activity" meta={`${t.elapsedDays} ${t.elapsedDays === 1 ? 'day' : 'days'} in`} />
          <div className="grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginTop: 12 }}>
            <InlineStat value={<CountNumber value={t.visitDays} />} label={t.visitDays === 1 ? 'visit day' : 'visit days'} />
            <InlineStat value={<CountNumber value={t.classes} />} label={t.classes === 1 ? 'class' : 'classes'} />
            <InlineStat value={<CountNumber value={t.sessions} />} label="1-on-1" />
            <InlineStat value={<CountNumber value={t.workouts} />} label={t.workouts === 1 ? 'workout' : 'workouts'} />
          </div>
          {rate != null && (
            <>
              <ProgressBar style={{ marginTop: 14 }} fraction={rate} />
              <p style={{ fontSize: 12, marginTop: 7, color: 'var(--color-text-secondary)' }}>
                You came in on {Math.round(rate * 100)}% of the days so far
                {t.visitDays > 0 ? ` — about ${Math.round((t.visitDays / t.elapsedDays) * 7 * 10) / 10} a week` : ''}.
              </p>
            </>
          )}
          </div>
        </details>
      )}

      {/* ── Folded: the plan, its history, the account ── one panel of rows, like Browse by kind. */}
      <div className="flex flex-col page-hero-list is-rows">
        {moduleOn(gymApp, 'requests') && (
          <LineRow icon={PauseCircle} tone="info" title="Pause or cancel" meta="Ask the desk to freeze or end it"
            onClick={() => navigate('/member/pause-or-cancel')} />
        )}
        {home.access && (
          <Disclosure title={`What ${home.planName ?? 'your plan'} includes`} icon={<ListChecks size={17} />}
            meta={home.access.excluded.length ? `${home.access.excluded.length} not included` : 'Everything'}>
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
          </Disclosure>
        )}

        {hub.events.length > 0 && (
          <Disclosure title="Membership history" icon={<ClockCounterClockwise size={17} />} meta={String(hub.events.length)}>
            {hub.events.map((e, i) => (
              <div key={e.id} style={{ padding: '10px 0', borderBottom: i === hub.events.length - 1 ? 'none' : '1px solid var(--color-separator)' }}>
                <p style={{ fontSize: 14, color: 'var(--color-text-primary)' }}>
                  {e.kind === 'freeze' ? 'Membership frozen' : e.kind === 'unfreeze' ? 'Membership restarted' : e.kind === 'transfer' ? 'Membership transferred' : 'Membership cancelled'}
                </p>
                <p style={{ fontSize: 12, marginTop: 2, color: 'var(--color-text-muted)' }}>
                  {new Date(e.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                  {e.reason ? ` · ${e.reason}` : ''}
                </p>
              </div>
            ))}
          </Disclosure>
        )}

        <Disclosure title="Account" icon={<UserCircle size={17} />}>
          {account.map(({ label, icon: Icon, to }) => (
            <button key={to} onClick={() => navigate(to)} className="w-full flex items-center text-left noc-press-soft"
              style={{ gap: 12, padding: '12px 0', borderBottom: '1px solid var(--color-separator)', fontSize: 14, color: 'var(--color-text-primary)' }}>
              <Icon size={17} style={{ color: 'var(--color-primary-300)' }} aria-hidden />
              <span className="flex-1">{label}</span>
              <CaretRight size={14} style={{ color: 'var(--color-text-muted)' }} aria-hidden />
            </button>
          ))}
          <button onClick={() => setConfirmLogout(true)} className="w-full flex items-center text-left noc-press-soft"
            style={{ gap: 12, padding: '12px 0', fontSize: 14, color: 'var(--color-text-secondary)' }}>
            <SignOut size={17} aria-hidden /> Log out
          </button>
        </Disclosure>
      </div>
      </>)}

      <LogoutChoice open={confirmLogout} onClose={() => setConfirmLogout(false)} onDone={() => navigate('/')} />
    </Page>
  );
}
