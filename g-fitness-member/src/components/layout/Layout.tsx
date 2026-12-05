import PushBanner from '../PushBanner';
import './member-header.css';
import { useLayoutEffect } from 'react';
import { useSyncExternalStore } from 'react';
import { subscribeSaved, syncTick } from '../../lib/offlineReads';
import { Suspense } from 'react';
import { SkeletonList } from '../ui/Skeleton';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { recordLocation } from '../../lib/navTrail';
import { useRef } from 'react';
import TabBar from './TabBar';
import TabHeader from './TabHeader';
import { tabRootFor } from './memberNav';
import AchievementWatcher from '../ui/AchievementWatcher';
import MomentHost from '../moments/MomentHost';
import MomentWatcher from '../moments/MomentWatcher';
import FloatingChathead from '../ui/FloatingChathead';
import { useAssistantAllowed } from '../../hooks/useAssistantAllowed';
import { useAssistantPlacement } from '../../lib/assistantPlacement';
import { Toaster } from '../ui/Toast';
import PhoneChassis from './PhoneChassis';
import { useScrollMemory } from '../../hooks/useScrollMemory';
import { loadLanguagePreference } from '../../lib/i18n';
import { useGymBrand } from '../../hooks/useGymBrand';
import GymLockBanner from '../ui/GymLockBanner';
import GymPaused from '../ui/GymPaused';
import ModuleGate from '../ModuleGate';
import { getCurrentMemberId } from '../../services/bookingService';
import { useEffect } from 'react';
import ColorModeAsk from '../colormode/ColorModeAsk';
import { useLanguage } from '../../lib/i18n';
import { sendDueAnnouncements } from '../../lib/api/announcements';

/**
 * The member shell (Nocturne redesign, 2026-09-16), top to bottom:
 *
 *   header   — only on the three tab roots: title, eyebrow, bell, rail
 *   <main>   — the one scroller
 *   bar      — Today · Train · You · More, and the check-in block
 *
 * All three are in flow. Nothing floats over the scroller: the old dock did,
 * and so did the assistant's draggable chat head, and between them they covered
 * the last row of most long screens (measured on Home: the chat head sat 40×48px
 * over the Next session button).
 *
 * **The chat head is back** (2026-09-17), because without it nobody found the
 * assistant. It floats over the scroller but stops at the bar, and it is gated by
 * plan exactly as before (see `ChatheadGate`).
 */
/**
 * The floating assistant bubble — only when the member chose it (0213; the
 * default is the header button, `AssistantButton`), only where the assistant is
 * allowed (`useAssistantAllowed`), and not on the screens that have their own
 * control in that corner: the assistant itself, a chat with a coach (0131).
 */
function ChatheadGate({ pathname }: { pathname: string }) {
  const allowed = useAssistantAllowed();
  const placement = useAssistantPlacement();
  if (!allowed || placement !== 'floating') return null;
  if (pathname.startsWith('/member/chatbot')) return null;
  if (pathname.startsWith('/member/messages/')) return null;
  // The coach chats moved here; the bubble sat on their send button (2026-11-24).
  if (/^\/member\/(rooms|chat)\/[^/]+/.test(pathname)) return null;
  return <FloatingChathead />;
}

/** Screens that draw their own full-screen chrome. */
const IMMERSIVE = /^\/member\/(track\/session\/|track\/log\/?$|reels\/?$|gym-chat\/?$)/;
/**
 * Screens that fill the page area exactly and scroll inside themselves — the
 * assistant, whose transcript scrolls and whose composer sits on the bar
 * (2026-10-04). With `min-h-full` the page grew with every reply, so <main>
 * scrolled the whole thing and pushed the composer off the bottom.
 */
// …and the chat screens (2026-11-14): a package room and a single-sessions chat, Messenger style.
const FILLS = /^\/member\/(chatbot\/?$|rooms\/[^/]+\/?$|chat\/[^/]+\/?$)/;

export default function Layout() {
  const location = useLocation();
  // Back online after showing saved data: the page reads again (offlineReads.ts).
  const sync = useSyncExternalStore(subscribeSaved, syncTick, () => 0);
  const mainRef = useRef<HTMLDivElement>(null);
  // Every screen this visit steps through, for Back's "up within your tab" rule (lib/navTrail.ts).
  const how = useNavigationType();
  // Development only: the checks walk the app as taps do (scripts/member-navigation-check.js).
  const navigateForChecks = useNavigate();
  // 0294: opening the app sends what is due (the timer, when the database has none).
  useEffect(() => { sendDueAnnouncements(); }, []);
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __cfNavigate?: (to: string) => void }).__cfNavigate = (to: string) => navigateForChecks(to);
  }, [navigateForChecks]);
  useEffect(() => { recordLocation(location.key, location.pathname + location.search, how); }, [location.key, location.pathname, location.search, how]);
  const root = tabRootFor(location.pathname);
  useLayoutEffect(() => {
    const screen = mainRef.current?.closest<HTMLElement>('#phone-screen');
    const header = screen?.querySelector<HTMLElement>(':scope > .member-tab-header');
    if (!screen || !header) return;
    const measure = () => screen.style.setProperty('--member-header-height', `${header.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => { observer.disconnect(); screen.style.removeProperty('--member-header-height'); };
  }, [root?.id, location.pathname]);
  // A routine being run takes the whole screen (2026-09-19): no bar, no chat
  // head, no gutter — the page draws its own chrome, and its way out is its own
  // close button (the session stays open and Today offers to resume it).
  const immersive = IMMERSIVE.test(location.pathname);
  const fills = FILLS.test(location.pathname);
  const floating = useAssistantPlacement() === 'floating';

  // Was `mainRef.current.scrollTo(0, 0)` on every pathname change — a deliberate
  // reset that sent the member back to the top of Home every time they came
  // back to it. A screen visited before now resumes where it was left; a screen
  // seen for the first time still starts at the top.
  // Keyed with the search too, so each tab (`?tab=`, `?show=`) keeps its own place.
  useScrollMemory(mainRef, location.pathname + location.search);

  // The gym's colour and name, and whether it is read-only (0104).
  const gym = useGymBrand();
  const lang = useLanguage();

  // The member's language (0095), once per shell mount. Missing column or a
  // failed read leaves English, which is what every screen falls back to.
  useEffect(() => {
    void (async () => {
      const id = await getCurrentMemberId().catch(() => null);
      if (id) await loadLanguagePreference(id).catch(() => undefined);
    })();
  }, []);

  // The gym's free trial has ended (0198): the app stops, said once, calmly.
  // 0297: an unpaid gym past the members' extra days is paused for members and coaches too.
  if (gym?.lockReason === 'trial_ended' || gym?.lockReason === 'overdue') {
    return <PhoneChassis className="member-clean-shell"><GymPaused ctx={gym} role="member" /></PhoneChassis>;
  }

  return (
    <PhoneChassis className={`member-clean-shell${root ? ' member-tabbed' : ''}${location.pathname === '/member/home' ? ' member-today-shell' : ''}`}>
      <Toaster />
      {/* A push while the app is open slides down from the top. */}
      <PushBanner />

      {root && <TabHeader tab={root} />}
      {!immersive && <GymLockBanner ctx={gym} />}

      {/* The gutter lives here and nowhere else, so every screen starts at the
          same left edge.

          No bottom padding on purpose — `<Page>` owns the breathing room at the
          end of a screen, because screens with their own footer (Track, the
          assistant's composer) opt out of it. */}
      <main
        ref={mainRef}
        className={`flex-1 min-h-0 scrollbar-hide relative ${immersive || fills ? 'overflow-hidden' : 'overflow-y-auto'}`}
        style={{
          backgroundColor: location.pathname === '/member/more' ? 'var(--more-page-ground)' : location.pathname === '/member/chatbot' ? 'var(--assistant-page-ground, var(--color-bg))' : 'transparent',
          paddingLeft: immersive ? 0 : 'var(--gutter)',
          paddingRight: immersive ? 0 : 'var(--gutter)',
          // A root's header already ends in the rail's own padding.
          paddingTop: immersive ? 0 : root ? 4 : 0,
          // The floating bubble parks over the bottom-right corner; room under the
          // last row means scrolling to the end always uncovers it (0213).
          paddingBottom: floating && !root && !fills && !immersive && !['/member/sessions', '/member/book-session', '/member/coaching-packages', '/member/coaching-history', '/member/events', '/member/trainers'].includes(location.pathname) ? 72 : undefined,
        }}
      >
        {/* `min-h-full flex flex-col` so a page can ask to fill the screen with
            `flex-1` — the assistant needs its transcript to take the slack and
            its composer to sit on the bar.

            Keyed on the pathname so each screen arrives with `.noc-screen` and
            its sections rise in turn (`.noc-stack` on <Page>). CSS rather than
            the framer fade this replaced: framer's `initial={{ opacity: 0 }}`
            is driven by rAF, and on a page that is not compositing it stays at
            zero — the trap CLAUDE.md names. */}
        <div key={`${location.pathname}#${sync}`} className={`${fills ? 'h-full' : 'min-h-full'} flex flex-col noc-screen`}>
          {/* A screen's code arrives on first open (lib/lazyPage.ts); the shell
              stays and the page area shows the usual skeleton meanwhile. */}
          <Suspense fallback={<SkeletonList count={4} />}>
            <ModuleGate home="/member/home"><Outlet /></ModuleGate>
          </Suspense>
        </div>
      </main>

      {!immersive && <TabBar />}

      {!immersive && <ChatheadGate pathname={location.pathname} />}

      {/* Sits at shell level so an unlock earned on any screen can surface
          there, rather than only on the page that happened to load it. */}
      <AchievementWatcher />
      {/* The big moments (wave 1): one queue, played over any screen. */}
      <MomentWatcher />
      <MomentHost />
      {/* The first sign-in question: light, dark or match my phone (0254). */}
      <ColorModeAsk app="member" lang={lang} />
    </PhoneChassis>
  );
}
