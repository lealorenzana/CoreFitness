import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck, ChatCircleText, HourglassMedium, ForkKnife } from '@phosphor-icons/react';
import { myMealPlan, type MyMealPlan } from '../../lib/api/mealPlans';
import './coach.css';
import './coach-glass.css';
import CoachDeck from './CoachDeck';
import GlassSheet from '../../components/ui/GlassSheet';
import { LineRow, SeeAll, SectionHead } from '../../components/ui/noc';
import SuggestedTimes from '../../components/coaching/SuggestedTimes';
import { SkeletonList } from '../../components/ui/Skeleton';
import MyPackage from '../../components/coaching/MyPackage';
import { currentMemberCoaching, myCoachings, type Coaching } from '../../lib/api/coaching';
import { getCurrentMemberId, isUpcoming, listMyBookings, type MyBooking } from '../../services/bookingService';
import { useT } from '../../lib/i18n';
import { useBookingModes } from '../../hooks/useBookingModes';

const when = (iso: string | null) => (iso
  ? new Date(iso).toLocaleString('en-PH', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  : 'Not scheduled yet');

// A session is asked for, then confirmed: "booking" is not a member's word (owner, 2026-11-24).
const STATE: Record<MyBooking['status'], string> = {
  pending: 'Asked', approved: 'Confirmed', rejected: 'Declined', cancelled: 'Cancelled',
};

/**
 * Train → Coach (simplify, 2026-10-28): personal training, in one place —
 * **your package** (its chat, how far through, paying, a stand-in, ending it:
 * what the Your coach page did), **your upcoming sessions** opening their booking
 * details, separate past-session history and one shared conversation per coach, and
 * **Book a session** / **Find a coach**. My bookings and Rooms folded in here;
 * every session, with cancel, rebook and evaluate, is See all.
 */
export default function CoachHome() {
  /** 0298: the member's meal plan from their coach, when there is one (and meal plans are on). */
  const [meal, setMeal] = useState<MyMealPlan | null>(null);
  useEffect(() => { void myMealPlan().then(setMeal, () => undefined); }, []);
  const ptOff = useBookingModes()?.ptMode === 'off';
  const navigate = useNavigate();
  const t = useT();
  const [rows, setRows] = useState<MyBooking[] | null | undefined>(undefined);
  /** The package running now (2026-11-14): one coach, so one card — no session list, no Find a coach. */
  const [pkg, setPkg] = useState<Coaching | null | undefined>(undefined);
  const [packageOpen, setPackageOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const choicesRef = useRef<HTMLDivElement>(null);
  const receivePackage = useCallback((value: Coaching | null) => { setPkg(value); if (!value) setPackageOpen(false); }, []);

  const reload = useCallback(async () => {
    try {
      const id = await getCurrentMemberId();
      const [list, packages] = await Promise.all([id ? listMyBookings(id) : Promise.resolve([]), myCoachings()]);
      if (packages !== null) setPkg(currentMemberCoaching(packages));
      setRows(list.filter((r) => r.kind === 'pt'));
    } catch {
      setRows(null);
    }
  }, []);
  useEffect(() => { void (async () => { await reload(); })(); }, [reload]);

  const [now] = useState(() => Date.now()); // the moment the screen opened
  const coming = (rows ?? []).filter((r) => isUpcoming(r, now)).sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''));
  const past = (rows ?? []).filter((r) => !isUpcoming(r, now) && r.status === 'approved');
  const preview = coming.slice(0, 3);
  const activePackage = pkg?.status === 'active' ? pkg : null;
  const conversations = [...new Map([...(rows ?? [])].sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''))
    .filter(r => r.trainerId && r.trainerId !== activePackage?.trainerId && (r.status === 'approved' || r.status === 'pending'))
    .map(r => [r.trainerId, r])).values()];

  const chat = (r: MyBooking) => r.trainerId && navigate(`/member/chat/${r.trainerId}`);
  // With a package: the next session with this coach (or their stand-in), worded for the card.
  const mineCoaches = activePackage ? [activePackage.trainerId, ...(activePackage.standin ? [activePackage.standin.trainerId] : [])] : [];
  const nextWithCoach = activePackage && rows ? coming.find((r) => r.trainerId && mineCoaches.includes(r.trainerId)) ?? null : undefined;
  const nextWords = nextWithCoach === undefined ? undefined
    : nextWithCoach ? `${when(nextWithCoach.startsAt)} · ${t(STATE[nextWithCoach.status])}` : null;

  return (
    <div className="flex flex-col member-coach" style={{ gap: 22 }}>
      <CoachDeck pkg={pkg} next={coming[0]} count={coming.length} loading={rows === undefined || pkg === undefined}
        onPackage={() => setPackageOpen(true)} onSessions={() => navigate(coming[0] && !pkg ? `/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(coming[0].id)}` : '/member/sessions?kind=pt')}
        onChoose={() => choicesRef.current?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })}
        onMessages={() => setMessagesOpen(true)} conversationCount={conversations.length + (activePackage ? 1 : 0)} />
      <div className="coach-library">
      <div className="coach-library-tabs" role="group" aria-label="Training library">
        <button type="button" onClick={() => navigate('/member/sessions?kind=pt')}>Upcoming <span>{coming.length}</span></button>
        <button type="button" onClick={() => navigate('/member/sessions?show=past&kind=pt')}>Past <span>{past.length}</span></button>
        {pkg && <button type="button" onClick={() => setPackageOpen(true)}>{activePackage ? 'My package' : 'My request'}</button>}
      </div>
      {!pkg && <div className="coach-package-section" ref={choicesRef}>
        <SectionHead title={pkg === undefined ? 'Coaching' : t('Choose how to train')} />
        <MyPackage onCurrent={receivePackage} />
      </div>}
      <GlassSheet open={packageOpen && !!pkg} onClose={() => setPackageOpen(false)} title={activePackage ? 'Your coaching package' : 'Your package request'} className="coach-package-details-sheet">
        <MyPackage next={nextWords} onCurrent={receivePackage} />
      </GlassSheet>
      {meal && (
        <div className="noc-rows" data-meal-row>
          <LineRow icon={ForkKnife} tone="mine" title={t('Your meal plan')} last
            meta={`${t('From')} ${meal.coach ?? t('your coach')} · ${t('your coach’s guidance, not medical advice')}`}
            action={t('Open')} onClick={() => navigate('/member/meal-plan')} />
        </div>
      )}

      {activePackage && !ptOff && rows !== undefined && (
        <section className="coach-next-panel">
          <button type="button" className="coach-library-feature" onClick={() => nextWithCoach ? navigate(`/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(nextWithCoach.id)}`) : navigate('/member/book-session', { state: { trainerId: activePackage.standin ? undefined : activePackage.trainerId, onlyTrainers: mineCoaches } })}>
            <img src="/images/planner-photos/reminder.webp" alt="" />
            <span><small>With {activePackage.trainerName}</small><strong>{nextWithCoach ? 'Your next session' : 'Make time to train'}</strong><span>{nextWithCoach ? when(nextWithCoach.startsAt) : 'Find a time for your next session together.'}</span><b>{nextWithCoach ? 'View session' : 'Ask for a session'} <span aria-hidden="true">↗</span></b></span>
          </button>
          <SuggestedTimes coaching={activePackage} onAsked={() => void reload()} />
        </section>
      )}

      {activePackage ? (
        rows && rows.length > 0 && <div className="coach-session-link"><SeeAll label={t('All your sessions')} count={rows.length} onClick={() => navigate('/member/sessions?kind=pt')} /></div>
      ) : (
      <section aria-label="Upcoming sessions" data-coach-sessions>
        <SectionHead title="Upcoming sessions" />
        {rows === undefined ? <SkeletonList count={2} />
          : rows === null ? <p style={{ fontSize: 13, color: 'var(--color-secondary)' }}>{t('Your sessions could not be loaded. Pull to try again.')}</p>
          : preview.length === 0 ? <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }} data-sessions-empty>No upcoming sessions.</p>
          : preview.map((r, i) => {
            const ahead = isUpcoming(r, now);
            return (
              <LineRow key={r.id} last={i === preview.length - 1}
                icon={ahead ? (r.status === 'pending' ? HourglassMedium : CalendarCheck) : ChatCircleText}
                tone={ahead && r.status === 'approved' ? 'mine' : 'info'}
                title={when(r.startsAt)}
                meta={`${r.trainerName ? `${t('With')} ${r.trainerName}` : t('Your coach')} · ${ahead ? t(STATE[r.status]) : t('Done')}`}
                action="Details" actionTone="structure"
                onClick={() => navigate(`/member/sessions?show=upcoming&kind=pt&session=${encodeURIComponent(r.id)}`)} />
            );
          })}
        {coming.length > 3 && <SeeAll label="All upcoming sessions" count={coming.length} onClick={() => navigate('/member/sessions?kind=pt')} />}
        {past.length > 0 && <SeeAll label="Past sessions" count={past.length} onClick={() => navigate('/member/sessions?show=past&kind=pt')} />}
      </section>
      )}
      </div>
      <GlassSheet open={messagesOpen} onClose={() => setMessagesOpen(false)} title="Coach conversations" subtitle="One conversation per coach, shared across your sessions." className="coach-conversations-sheet">
        {activePackage && <LineRow icon={ChatCircleText} title={activePackage.trainerName} meta="Your coaching package" action="Open chat" onClick={() => navigate(activePackage.roomId ? `/member/rooms/${activePackage.roomId}` : `/member/chat/${activePackage.trainerId}`)} />}
        {conversations.map((r, i) => <LineRow key={r.trainerId} icon={ChatCircleText} title={r.trainerName ?? 'Coach'} action="Open chat" last={i === conversations.length - 1} onClick={() => chat(r)} />)}
        {!activePackage && conversations.length === 0 && <p className="coach-messages-empty">No coach conversations yet. They appear here when you have a session or an active package.</p>}
      </GlassSheet>

      {/* The package card asks for a session; without one, MyPackage shows the gym's two ways in. A second
          "Book with" button here read as buying something new (owner, 2026-11-24). */}
    </div>
  );
}
