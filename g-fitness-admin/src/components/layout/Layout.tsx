import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Suspense, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Sidebar, { RAIL_W } from './Sidebar';
import Header from './Header';
import TooltipLayer from '../ui/TooltipLayer';
import SkelRows from '../ui/SkelRows';
import ExportHost from '../ui/ExportWindow';
import GymLook from '../GymLook';
import SubscriptionBanner from '../SubscriptionBanner';
import MemberLimitBanner from '../MemberLimitBanner';
import AnnouncementBanner from '../AnnouncementBanner';
import WhatsNew from '../WhatsNew';
import GymTermsBanner from '../GymTermsBanner';
import TrialEnded from '../TrialEnded';
import { getGymContext, type GymContext } from '../../lib/gymContext';
import ColorModeAsk from '../colormode/ColorModeAsk';
import Spotlight from '../Spotlight';
import { sendDueAnnouncements } from '../../lib/api/announcements';

export default function Layout() {
  const location = useLocation();
  const mainRef = useRef<HTMLDivElement>(null);
  // 0198: a gym whose free trial has ended gets its plan page and nothing else.
  const [ctx, setCtx] = useState<GymContext | null>(null);
  useEffect(() => {
    let alive = true;
    void getGymContext().then((c) => { if (alive) setCtx(c); });
    // 0294: opening the app sends what is due (the timer, when the database has none).
    sendDueAnnouncements();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.scrollTo(0, 0);
    }
  }, [location.pathname]);

  if (ctx?.lockReason === 'trial_ended') return <TrialEnded ctx={ctx} />;
  // 0297: unpaid past the grace days, the owner sees only the bill; once the members' extra days end, everyone is paused.
  if (ctx?.lockReason === 'overdue') return <TrialEnded ctx={ctx} kind="paused" />;
  if (ctx?.gymState === 'unpaid' && ctx.role === 'admin') return <TrialEnded ctx={ctx} kind="unpaid" />;
  // …and the front desk keeps only the Desk, so members can still be checked in.
  const deskOnly = ctx?.gymState === 'unpaid' && ctx.role === 'staff';
  if (deskOnly && location.pathname !== '/attendance') return <Navigate to="/attendance" replace />;

  return (
    <div className="flex h-screen overflow-hidden relative" style={{ background: 'var(--color-bg)', isolation: 'isolate' }}>
      <Sidebar />
      <div
        className="flex-1 flex flex-col overflow-hidden transition-all duration-200"
        style={{ marginLeft: RAIL_W }}
      >
        <Header />
        {/* Above <main>, not inside it: it must not scroll away, and it must
            not be re-mounted by the route transition below. Renders nothing at
            all unless this gym's owner needs to know something. */}
        <SubscriptionBanner />
        {deskOnly && (
          <div role="status" data-desk-only className="px-6 py-2.5 text-[13px]" style={{ background: 'var(--color-secondary-light)', color: 'var(--color-text-primary)', borderBottom: '1px solid var(--color-secondary)' }}>
            The gym&rsquo;s Core Fitness bill is unpaid, so only checking people in is open. The owner opens everything again by paying it.
          </div>
        )}
        {/* The plan's member limit, from 90% (0230). */}
        <MemberLimitBanner />
        {/* Core Fitness's announcements to gyms (0137). */}
        <AnnouncementBanner />
        {/* What changed in the app (0212): once, on the dashboard — the home screen. */}
        {location.pathname === '/dashboard' && <WhatsNew />}
        {/* The gym documents, until an owner agrees to the version in effect (0156). */}
        <GymTermsBanner />
        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto p-6 scrollbar-thin scrollbar-thumb-dark-border scrollbar-track-dark"
          style={{ background: 'transparent' }}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{    opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              /* `h-full` so a page can ask for the height it has been given.
                 Without it this wrapper is auto-height, a child's `height:100%`
                 resolves to auto, and the only way to fill the screen is to
                 hard-code `calc(100vh - <a guess>)` — which was wrong by 8px on
                 the dashboard and put back the scrollbar it was built to avoid.
                 Pages taller than the viewport still overflow this box visibly,
                 so <main> keeps scrolling them exactly as before. */
              className="h-full"
            >
              {/* A page loading for the first time keeps the shell and shows rows waiting. */}
              <Suspense fallback={<div className="p-6"><SkelRows /></div>}>
                <Outlet />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      {/* One listener for every `data-tip` in the app. Mounted here so it
          covers the sidebar and header too, not just the routed page. */}
      <TooltipLayer />
      <ExportHost />
      {/* `?focus=` links land on the setting they name and outline it (2026-11-24). */}
      <Spotlight />
      {/* The gym's colours and premium theme on the owner's app too (2026-11-02). */}
      <GymLook />
      {/* The first sign-in question: light, dark or match my device (0254). */}
      <ColorModeAsk app="admin" />
    </div>
  );
}
