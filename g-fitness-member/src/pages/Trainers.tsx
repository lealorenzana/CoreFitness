import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarBlank, CaretUp, ClockCounterClockwise, MagnifyingGlass, Star, Target, X } from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { TextInput, Select } from '../components/ui/Field';
import { errorMessage } from '../utils/errorMessage';
import { RatingLine } from '../components/ui/StarRating';
import { getCurrentMemberId } from '../services/bookingService';
import {
  loadCoachDirectory, goalMatches, goalScore, slotLabel, GOALS, type CoachCard,
} from '../services/coachDirectoryService';
import { Page, PageTitle } from '../components/ui/page';
import { Chip, StatusPill } from '../components/ui/noc';
import './package-coaches.css';
import CenteredDialog from '../components/ui/CenteredDialog';
import { CoachTarotDeck } from '../components/booking/CoachTarot';
import { CoachProfileBody } from './TrainerProfile';
import CoachCardDeck, { CoachCardSolo } from '../components/booking/CoachCardDeck';
import { flushSync } from 'react-dom';
import './coaches-warp.css';

/**
 * The gym's coaching team, as a member sees it (a card deck since 2026-12-05; warp carousel 2026-12-04; a list before).
 *
 *   The carousel     one card per coach, filling the screen under the header; the goal chips over its top
 *                    edge rank and filter it by each coach's own words
 *   The details      under it, the coach in front: name, your coach, rating, next free 1-on-1 (computed
 *                    exactly as the booking screen computes it), then their whole profile (CoachProfileBody)
 *
 * The owner removed the Your coaches and All coaches lists, with their search and sort: the carousel and the
 * profile under it replace them. Ratings are real (0042) and withheld until three exist.
 */

type Sort = 'recommended' | 'soonest' | 'rated' | 'name';

export default function Trainers({ packageMode = false }: { packageMode?: boolean }) {
  const navigate = useNavigate();
  const [cards, setCards] = useState<CoachCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [goalId, setGoalId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sort, setSort] = useState<Sort>('recommended');
  const [front, setFront] = useState({ key: '', i: 0 });
  // ?coach=<id> (2026-12-04): every "view coach" link opens this page on that coach, held still, instead of a page of its own.
  const wanted = useSearchParams()[0].get('coach');
  const [touched, setTouched] = useState(!!wanted);
  const sheetRef = useRef<HTMLDivElement>(null);
  // The carousel runs from under the header down to just above the details: its top is where it first sits,
  // its height what is left of <main> below that.
  const fitFold = useCallback((el: HTMLDivElement | null) => {
    const main = el?.closest('main');
    const page = el?.parentElement;
    if (!el || !main || !page) return;
    const top = Math.round(el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop);
    page.style.setProperty('--cw-top', `${top}px`);
    // shortcut: the sheet's peek (grip and title) is a fixed 76px; change it here and in coaches-warp.css together.
    const fit = () => page.style.setProperty('--cw-fold', `${Math.max(420, main.clientHeight - top - 76)}px`);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(main);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await getCurrentMemberId().catch(() => null);
        const list = await loadCoachDirectory(id);
        if (!cancelled) setCards(list);
      } catch (err) {
        if (!cancelled) { setFailed(true); toast.error(errorMessage(err, 'Could not load the coaches')); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const goal = GOALS.find((g) => g.id === goalId) ?? null;
  const q = query.trim().toLowerCase();

  const ranked = useMemo(() => {
    const byRating = (a: CoachCard, b: CoachCard) => (b.rating?.average_stars ?? -1) - (a.rating?.average_stars ?? -1);
    const bySoonest = (a: CoachCard, b: CoachCard) => (a.nextFree ?? '9999').localeCompare(b.nextFree ?? '9999');
    let list = cards.filter((c) => !q || [c.name, c.trainer.specialization ?? '', ...(c.trainer.focus_areas ?? [])]
      .some((f) => f.toLowerCase().includes(q)));
    if (goal) list = list.filter((c) => goalScore(c.trainer, goal) > 0);
    return [...list].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'rated') return byRating(a, b) || a.name.localeCompare(b.name);
      if (sort === 'soonest') return bySoonest(a, b) || a.name.localeCompare(b.name);
      // Recommended: the goal first, then coaches you know, then who is free soonest.
      return (goal ? goalScore(b.trainer, goal) - goalScore(a.trainer, goal) : 0)
        || Number(b.yours) - Number(a.yours)
        || bySoonest(a, b) || byRating(a, b);
    });
  }, [cards, goal, q, sort]);

  // The deck and the details scroll apart (owner, 2026-12-05): the details are a panel that rises over the deck and
  // scrolls on its own; See their profile glides the front card into the panel's head (a view transition).
  // A link to one coach (chat, a notification, /member/trainer/:id) opens their details, not the deck.
  const [open, setOpen] = useState(!!wanted);
  const openDetails = () => { setOpen(true); if (sheetRef.current) sheetRef.current.scrollTop = 0; };
  // The panel's head drags (owner, 2026-12-05): pull it down to go back to the deck, push it up to open. The sheet
  // follows the finger through its style, not React state, so the profile under it does not re-render per frame.
  const placeSheet = (dy: number | null) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transition = dy == null ? '' : 'none';
    el.style.transform = dy == null ? '' : open ? `translateY(${Math.max(0, dy)}px)` : `translateY(calc(var(--cw-fold, 560px) + ${Math.min(0, dy)}px))`;
  };
  // Followed on the window: a quick pull leaves the short head on its first move. A drag that moved swallows the
  // click that follows it, so a plain tap still reaches the title and grip buttons.
  const headDown = (e: import('react').PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    const y0 = e.clientY, id = e.pointerId;
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      const dy = ev.clientY - y0;
      if (!moved && Math.abs(dy) > 6) moved = true;
      if (moved) { ev.preventDefault(); placeSheet(dy); }
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!moved) return;
      const dy = ev.clientY - y0;
      placeSheet(null);
      const swallow = (c: MouseEvent) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0);
      if (ev.type === 'pointercancel') return;
      if (open && dy > 70) setOpen(false);
      else if (!open && dy < -50) openDetails();
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };
  // See their profile in three steps (owner, 2026-12-05): the card lifts forward, the details rise, then the card
  // shrinks into the head of the details. A copy of the card flies over both; the real ones hide until it lands.
  const showDetails = () => {
    const card = document.querySelector<HTMLElement>('.cw-fold .ccd-card.is-front');
    const sheet = sheetRef.current;
    if (!card || !sheet || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { openDetails(); return; }
    const from = card.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.className = 'ccd cw-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
    const copy = card.cloneNode(true) as HTMLElement;
    copy.className = 'ccd-card is-front';
    copy.removeAttribute('inert');
    ghost.append(copy);
    document.body.append(ghost);
    card.style.visibility = 'hidden';
    let target: HTMLElement | null = null;
    const done = () => { ghost.remove(); card.style.visibility = ''; if (target) target.style.opacity = ''; };
    const ease = 'cubic-bezier(.2, .8, .2, 1)';
    // Scaled about the centre, written about the top left corner so the next step can start from it.
    const lifted = `translate(${-from.width * 0.03}px, ${-from.height * 0.03 - 10}px) scale(1.06)`;
    ghost.animate([{ transform: 'none' }, { transform: lifted }], { duration: 280, easing: ease, fill: 'forwards' }).finished.then(() => {
      flushSync(openDetails);
      target = sheet.querySelector<HTMLElement>('.ccd-solo .ccd-face');
      if (!target) { done(); return; }
      target.style.opacity = '0';
      // The sheet has only begun to rise: where the card will sit is where it is now, less the sheet's offset.
      const rise = new DOMMatrix(getComputedStyle(sheet).transform).m42;
      const to = target.getBoundingClientRect();
      const s = to.width / from.width;
      const land = `translate(${to.left - from.left}px, ${to.top - rise - from.top}px) scale(${s})`;
      const cut = Math.max(0, from.height - to.height / s);
      const timing = { duration: 560, delay: 200, easing: ease, fill: 'forwards' as const };
      ghost.animate([{ transform: lifted, clipPath: 'inset(0 0 0 0 round 24px)' }, { transform: land, clipPath: `inset(0 0 ${cut}px 0 round 24px)` }], timing);
      copy.querySelector<HTMLElement>('.ccd-face')?.animate([{}, { transform: 'none', boxShadow: 'none' }], timing);
      const fade = { duration: 160, delay: 640, fill: 'forwards' as const };
      target.animate([{ opacity: 0 }, { opacity: 1 }], fade);
      ghost.animate([{ opacity: 1 }, { opacity: 0 }], fade).finished.then(done, done);
    }, done);
  };
  const rankKey = ranked.map((c) => c.trainer.id).join(',');
  const startIndex = wanted ? Math.max(0, ranked.findIndex((c) => c.trainer.id === wanted)) : 0;
  const fi = front.key === rankKey ? front.i : startIndex;
  const fc = ranked[fi] ?? null;
  // The profile follows the coach in front once the ring settles, not every card that whips past.
  const [shownId, setShownId] = useState<string | null>(null);
  const fcId = fc?.trainer.id ?? null;
  useEffect(() => {
    const t = window.setTimeout(() => setShownId(fcId), 450);
    return () => window.clearTimeout(t);
  }, [fcId]);
  const profileId = shownId && ranked.some((c) => c.trainer.id === shownId) ? shownId : fcId;

  if (packageMode) return <Page className="member-compact-page pt-tarot-page package-tarot-page" dockClear={false}>
    <PageTitle back hub={false} fallback="/member/book-class?tab=coach" title="Your package coach" />
    <div className="pt-package-focus"><label><span><Target size={14} />Your focus</span><Select aria-label="Your focus" value={goalId ?? ''} onChange={event => setGoalId(event.target.value || null)}><option value="">All focuses</option>{GOALS.map(g => <option key={g.id} value={g.id}>{g.label}</option>)}</Select></label><button type="button" aria-label="Search or sort package coaches" onClick={() => setFiltersOpen(true)}><MagnifyingGlass size={18} /></button></div>
    {loading ? <SkeletonList count={3} /> : failed ? <div role="alert" className="package-directory-empty"><p>The coaching team could not be loaded.</p><button type="button" onClick={() => window.location.reload()}>Try again</button></div> : ranked.length ? <CoachTarotDeck key={`${goalId}:${query}:${sort}`} variant="package" ratings={new Map(cards.map(c => [c.trainer.id, c.rating]))} trainers={ranked.map(c => c.trainer)} memberId={null} workDays={null} onPick={trainer => navigate(`/member/coaching-packages/${trainer.id}`)} /> : <div className="pt-tarot-empty"><h2>{cards.length ? 'No matching coaches' : 'No coaches yet'}</h2><p>{cards.length ? 'Try another focus or adjust your search.' : 'Your gym has not published its coaching team yet.'}</p>{cards.length > 0 && <button type="button" onClick={() => { setGoalId(null); setQuery(''); }}>Show all coaches</button>}</div>}
    <CenteredDialog open={filtersOpen} onClose={() => setFiltersOpen(false)} title="Find your package coach" subtitle="Matched to their own specialties and focus areas" footer={<button type="button" className="pt-filter-apply" onClick={() => setFiltersOpen(false)}>Show {ranked.length} {ranked.length === 1 ? 'coach' : 'coaches'}</button>}>
      <label className="pt-filter-field"><span>Search coaches</span><TextInput aria-label="Search coaches" placeholder="Name, specialty or focus" value={query} onChange={event => setQuery(event.target.value)} /></label><label className="pt-filter-field"><span>Sort coaches</span><Select aria-label="Sort coaches" value={sort} onChange={event => setSort(event.target.value as Sort)}><option value="recommended">{goal ? 'Best match' : 'Recommended'}</option><option value="rated">Top rated</option><option value="name">A–Z</option></Select></label>
    </CenteredDialog>
  </Page>;

  return (
    <Page className="cw-page" dockClear={false}>
      {/* Just the title (owner, 2026-12-04): no count line and no artwork over the carousel. */}
      <PageTitle back fallback="/member/book-class?tab=coach" title="Coaches" />

      {loading ? (
        <SkeletonList />
      ) : cards.length === 0 ? (
        <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-muted)' }}>
          The gym has not added its coaching team to the app yet.
        </p>
      ) : (
        <>
          {/* ── The team, as a card deck, and the coach in front ── */}
          <div className="cw-body">
          <div className="cw-fold" ref={fitFold} onPointerDownCapture={() => setTouched(true)} onKeyDownCapture={() => setTouched(true)}>
            {/* Find your coach: the goals ride the strip under the header, over the carousel (the owner, 2026-12-04). */}
            <div className="cw-goals" role="group" aria-label="What do you want to work on?">
              <span className="cw-goals-label"><Target size={14} weight="bold" aria-hidden /> Find your coach</span>
              {GOALS.map((g) => (
                <Chip key={g.id} label={g.label} on={goalId === g.id} onClick={() => setGoalId(goalId === g.id ? null : g.id)} />
              ))}
              {goal && (
                <button type="button" className="cw-goals-clear" onClick={() => setGoalId(null)}><X size={12} aria-hidden /> Clear</button>
              )}
            </div>
            {fc ? (
              <CoachCardDeck key={rankKey} coaches={ranked} index={fi} autoplay={!touched && !open} interval={4.5}
                onIndexChange={(i) => setFront({ key: rankKey, i })} onAction={showDetails} actionLabel="See their profile"
                ariaLabel="Coaches. Swipe, or use the arrow keys; Enter shows the profile of the coach in front" className="cw-stage"
                style={{ height: 'var(--cw-fold, 560px)', minHeight: 0 }} />
            ) : (
              <div className="cw-stage cw-stage-empty">
                <p>{goal && !q ? `No coach mentions ${goal.label.toLowerCase()} in their profile yet. Ask at the desk, they know the team.`
                  : 'No coach matches that search.'}</p>
                <button type="button" onClick={() => { setGoalId(null); setQuery(''); }}>Show all coaches</button>
              </div>
            )}
          </div>

          {/* ── Everything else floats on one sheet that slides up over the carousel ── */}
          <div className="cw-sheet" ref={sheetRef} data-open={open || undefined}
            style={{ '--cw-tone': fi % 2 ? 'var(--color-secondary)' : 'var(--color-primary)' } as import('react').CSSProperties}>
            <div className="cw-sheet-head" onPointerDown={headDown}>
              <button type="button" aria-label={open ? 'Close the details' : 'Open the details'} className="cw-grip" onClick={() => (open ? setOpen(false) : openDetails())}><span /></button>
              {fc && (
                <button type="button" className="cw-sheet-title" aria-expanded={open} onClick={() => (open ? setOpen(false) : openDetails())}>
                  {fc.name.split(' ')[0]}'s details <CaretUp size={14} weight="bold" aria-hidden />
                </button>
              )}
            </div>
            <div className="cw-sheet-body" inert={!open}>
            {goal && (
              <p className="cw-goal-note">
                Matched on what each coach says about themselves: their specialization, focus and certificates.
                A starting point, not a verdict. Open a profile or ask at the desk.
              </p>
            )}
            {fc && (
            <div className="cw-front">
              {/* The coach's card from the deck heads the profile (owner, 2026-12-05); See their profile glides it here. */}
              <CoachCardSolo coach={fc} ordinal={fi} count={ranked.length} />
              <div className="cw-facts">
                {/* Away or on leave (0178): said here, before anyone asks them for a session. */}
                {fc.trainer.presence && fc.trainer.presence !== 'available' && (
                  <p className="cw-away">
                    <StatusPill label={fc.trainer.presence === 'on_leave' ? 'On leave' : 'Away'} tone="action" />
                    {fc.trainer.first_name} is {fc.trainer.presence === 'on_leave' ? 'on leave' : 'away'} right now.
                  </p>
                )}
                {/* The profile page's wording: "Not rated yet · 1 so far" read as a bug to anyone who had just rated. */}
                {fc.rating?.average_stars != null ? (
                  <div className="cw-fact"><Star size={16} aria-hidden /><RatingLine average={fc.rating.average_stars} count={fc.rating.rating_count} size={13} /></div>
                ) : (
                  <p className="cw-fact"><Star size={16} aria-hidden />{!fc.rating?.rating_count ? 'No evaluations yet'
                    : `Score shows once 3 members have evaluated · ${fc.rating.rating_count} of 3`}</p>
                )}
                <p className="cw-fact cw-next" data-free={fc.nextFree ? '' : undefined}>
                  <CalendarBlank size={16} aria-hidden />
                  {!fc.hoursKnown ? 'Open times could not be read'
                    : fc.nextFree ? `Next free 1-on-1 · ${slotLabel(fc.nextFree)}` : 'No open 1-on-1 in the next 2 weeks'}
                </p>
                {goal && goalMatches(fc.trainer, goal).length > 0 && (
                  <p className="cw-fact cw-match"><Target size={16} aria-hidden />Matches: {goalMatches(fc.trainer, goal).join(', ')}</p>
                )}
                {fc.lastWithYou && (
                  <p className="cw-fact"><ClockCounterClockwise size={16} aria-hidden />Last session with you {new Date(fc.lastWithYou).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</p>
                )}
              </div>
            </div>
            )}
            {/* The coach in front's whole profile (the owner, 2026-12-04: it replaces the lists and the trip to their page). */}
            {profileId && <CoachProfileBody key={profileId} trainerId={profileId} embedded />}
            </div>
          </div>
          </div>
        </>
      )}
    </Page>
  );
}
