import { useEffect, useState } from 'react';
import MaintenanceGate from './components/MaintenanceGate';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { supabase } from './lib/supabaseClient';
import { syncUserCache } from './utils/auth';
import { getGymContext, homeFor, myGyms, usableGyms } from './lib/gymContext';
import { PhotoViewerHost } from './components/ui/PhotoViewer';
import SelectEnhancer from './components/ui/SelectEnhancer';
import ConfirmHost from './components/ui/ConfirmHost';
import { PhotoCropperHost } from './components/ui/PhotoCropper';
import { CameraHost } from './components/ui/CameraCapture';
import { lazyPage } from './lib/lazyPage';
import { Suspense } from 'react';
import Layout from './components/layout/Layout';
import TrainerLayout from './components/layout/TrainerLayout';
import Login from './pages/Login';
const Register = lazyPage(() => import('./pages/Register'));
const AuthCallback = lazyPage(() => import('./pages/AuthCallback'));
const GetApp = lazyPage(() => import('./pages/GetApp'));
const ForgotPassword = lazyPage(() => import('./pages/ForgotPassword'));
const ResetPassword = lazyPage(() => import('./pages/ResetPassword'));
import StandalonePage from './components/layout/StandalonePage';
const Onboarding = lazyPage(() => import('./pages/Onboarding'));
const Terms = lazyPage(() => import('./pages/Terms'));
const Privacy = lazyPage(() => import('./pages/Privacy'));
import Home from './pages/Home';
const Workouts = lazyPage(() => import('./pages/Workouts'));
const WorkoutsToday = lazyPage(() => import('./pages/WorkoutsToday'));
const Program = lazyPage(() => import('./pages/Program'));
const Programs = lazyPage(() => import('./pages/Programs'));
const Records = lazyPage(() => import('./pages/Records'));
const Refer = lazyPage(() => import('./pages/Refer'));
const ReferInvited = lazyPage(() => import('./pages/ReferInvited'));
const RecordsAll = lazyPage(() => import('./pages/RecordsAll'));
const BodyReadings = lazyPage(() => import('./pages/progress/BodyReadings'));
const Room = lazyPage(() => import('./pages/rooms/Room'));
const AssignmentDetail = lazyPage(() => import('./pages/rooms/AssignmentDetail'));
const TrainerHub = lazyPage(() => import('./pages/trainer/TrainerHub'));
const TrainerSetup = lazyPage(() => import('./pages/trainer/TrainerSetup'));
const ProgressPhotos = lazyPage(() => import('./pages/ProgressPhotos'));
const CoachPlaceRedirect = lazyPage(() => import('./pages/CoachPlaceRedirect'));
const ShopMenu = lazyPage(() => import('./pages/ShopReferencePage'));
const ShopOrderHistory = lazyPage(() => import('./pages/ShopOrderHistory'));
const PlanBuilder = lazyPage(() => import('./pages/PlanBuilder'));
const WorkoutTracker = lazyPage(() => import('./pages/WorkoutTracker'));
const Routines = lazyPage(() => import('./pages/Routines'));
const RoutineEditor = lazyPage(() => import('./pages/RoutineEditor'));
const RoutineView = lazyPage(() => import('./pages/RoutineView'));
const GuidedWorkout = lazyPage(() => import('./pages/GuidedWorkout'));
const Rewards = lazyPage(() => import('./pages/Rewards'));
const Challenges = lazyPage(() => import('./pages/Challenges'));
const AccountActivity = lazyPage(() => import('./pages/AccountActivity'));
const MyEvaluations = lazyPage(() => import('./pages/MyEvaluations'));
const WorkoutHistory = lazyPage(() => import('./pages/WorkoutHistory'));
const VisitHistory = lazyPage(() => import('./pages/VisitHistory'));
const RewardRequests = lazyPage(() => import('./pages/RewardRequests'));
const ProgressHub = lazyPage(() => import('./pages/progress/ProgressHub'));
const BodyPage = lazyPage(() => import('./pages/progress/BodyPage'));
const Profile = lazyPage(() => import('./pages/Profile'));
const Settings = lazyPage(() => import('./pages/Settings'));
const MorePage = lazyPage(() => import('./components/layout/MorePage'));
const ChangePassword = lazyPage(() => import('./pages/ChangePassword'));
const ChangeEmail = lazyPage(() => import('./pages/ChangeEmail'));
const ChatbotPage = lazyPage(() => import('./pages/ChatbotPage'));
const Events = lazyPage(() => import('./pages/Events'));
const PaymentHistory = lazyPage(() => import('./pages/PaymentHistory'));
const RenewMembership = lazyPage(() => import('./pages/RenewMembership'));
const PauseOrCancel = lazyPage(() => import('./pages/PauseOrCancel'));
const TransferMembership = lazyPage(() => import('./pages/TransferMembership'));
const Waiver = lazyPage(() => import('./pages/Waiver'));
const EditProfile = lazyPage(() => import('./pages/EditProfile'));
const AttendanceHistory = lazyPage(() => import('./pages/AttendanceHistory'));
const TrainPage = lazyPage(() => import('./pages/train/TrainPage'));
const ToCoachTab = lazyPage(() => import('./pages/train/ToCoachTab'));
const CoachChat = lazyPage(() => import('./pages/CoachChat'));
const BookSession = lazyPage(() => import('./pages/BookSession'));
const ThisWeek = lazyPage(() => import('./pages/ThisWeek'));
const MealPlan = lazyPage(() => import('./pages/MealPlan'));
const BookTime = lazyPage(() => import('./pages/BookTime'));
const Help = lazyPage(() => import('./pages/Help'));
const GymMap = lazyPage(() => import('./pages/GymMap'));
const Equipment = lazyPage(() => import('./pages/Equipment'));
const MemberEquipment = lazyPage(() => import('./pages/EquipmentReferencePage'));
const BookingHistory = lazyPage(() => import('./pages/BookingHistory'));
const CoachingHistory = lazyPage(() => import('./pages/CoachingHistory'));
const PastPackage = lazyPage(() => import('./pages/PastPackage'));
const CoachingPackage = lazyPage(() => import('./pages/CoachingPackage'));
const CoachInbox = lazyPage(() => import('./pages/CoachInbox'));
const Trainers = lazyPage(() => import('./pages/Trainers'));
import { TourHost } from './components/tour/Tour';
import { DeletionPending } from './components/account/DeleteAccount';
import Suspended from './components/account/Suspended';
import type { Appeal } from './components/account/SuspensionAppeal';
const TraineePlace = lazyPage(() => import('./pages/trainer/TraineePlace'));
const TrainerOldLink = lazyPage(() => import('./pages/trainer/TrainerOldLink'));
const TrainerSchedule = lazyPage(() => import('./pages/trainer/TrainerSchedule'));
const TrainerSettings = lazyPage(() => import('./pages/trainer/TrainerSettings'));
const TrainerExercises = lazyPage(() => import('./pages/trainer/TrainerExercises'));
const TrainerPackages = lazyPage(() => import('./pages/trainer/TrainerPackages'));
const TrainerProfile = lazyPage(() => import('./pages/trainer/TrainerProfile'));
const TrainerEditProfile = lazyPage(() => import('./pages/trainer/TrainerEditProfile'));
const Reels = lazyPage(() => import('./pages/Reels'));
const FromYourGym = lazyPage(() => import('./pages/FromYourGym'));
const GymChat = lazyPage(() => import('./pages/GymChat'));
const TrainerReels = lazyPage(() => import('./pages/trainer/TrainerReels'));
const Achievements = lazyPage(() => import('./pages/Achievements'));
const NotificationsAll = lazyPage(() => import('./pages/NotificationsAll'));
const GymPlan = lazyPage(() => import('./pages/GymPlan'));
const MembershipHub = lazyPage(() => import('./pages/MembershipHub'));
const ChooseGym = lazyPage(() => import('./pages/ChooseGym'));
const JoinGym = lazyPage(() => import('./pages/JoinGym'));
const SwitchGym = lazyPage(() => import('./pages/SwitchGym'));
const AcceptInvite = lazyPage(() => import('./pages/AcceptInvite'));
const SetUpLogin = lazyPage(() => import('./pages/SetUpLogin'));
const ChangeUsername = lazyPage(() => import('./pages/ChangeUsername'));


type RoleCheck = 'checking' | 'authorized' | 'unauthorized' | 'invite' | 'set-up' | 'deleting' | 'suspended';

/** An invited account that has not finished its first-sign-in form (0202). */
function pendingInvite(meta: Record<string, unknown> | undefined): string | null {
  return meta?.invite_pending && typeof meta.invite_token === 'string' ? meta.invite_token : null;
}

/** Sends an invited account to its form, reading the token from the session. */
function InviteRedirect() {
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      setTo(`/invite/${pendingInvite(session?.user.user_metadata) ?? ''}`);
    })();
  }, []);
  return to ? <Navigate to={to} replace /> : null;
}

/** Gates a route to authenticated users whose real DB role+status match. */
function RoleProtectedRoute({
  role,
  redirectTo,
  children,
}: {
  role: 'member' | 'trainer';
  redirectTo: string;
  children: React.ReactNode;
}) {
  const [status, setStatus] = useState<RoleCheck>('checking');
  /** 0225: the account asked to be deleted — when it is erased; keeping it re-runs the check. */
  const [eraseAfter, setEraseAfter] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [suspension, setSuspension] = useState<{ reason: string; suspended_at: string; appeal?: Appeal } | null>(null);

  useEffect(() => {
    let active = true;

    async function checkAccess() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        if (active) setStatus('unauthorized');
        return;
      }
      const invite = pendingInvite(session.user.user_metadata);
      if (invite) {
        if (active) setStatus('invite');
        return;
      }
      // 0236: a login the desk made or reset — the slip's one-time password worked once.
      if (session.user.user_metadata?.must_change_password === true) {
        if (active) setStatus('set-up');
        return;
      }
      // Suspended by Core Fitness (0226): nothing opens; they are shown why.
      const { data: sus } = await supabase.rpc('my_platform_suspension');
      // Only a real answer counts: a reason, as text. Anything else (null, an empty reply) is not a suspension.
      if (sus && typeof (sus as { reason?: unknown }).reason === 'string') {
        if (active) { setSuspension(sus as { reason: string; suspended_at: string; appeal?: Appeal }); setStatus('suspended'); }
        return;
      }
      // Asked to delete the account (0225): nothing opens until they keep it or leave.
      const { data: del } = await supabase.rpc('my_account_deletion');
      const pending = (del as { pending: { erase_after: string } | null } | null)?.pending ?? null;
      if (pending) {
        if (active) { setEraseAfter(pending.erase_after); setStatus('deleting'); }
        return;
      }
      // The role is the one in *this gym* (lib/gymContext, 0104) — the same
      // person can be a member at one gym and a coach at another.
      const ctx = await getGymContext();
      if (active) {
        setStatus(ctx?.role === role && ctx.status === 'active' ? 'authorized' : 'unauthorized');
      }
      // The session survives app restarts, so `login()` — the only writer of the
      // legacy `localStorage['user']` cache — may not have run this launch.
      // Repair it before the pages that still read it synchronously mount.
      void syncUserCache();
    }

    checkAccess();
    const {
      data: { subscription },
      // Outside the callback: supabase-js awaits it while holding its auth lock, and checkAccess's
      // getSession() waits for that lock, so a token renewal mid sign in hung on Loading (2026-12-08).
      // A renewal changes nobody's access, and re-checking on it fed a renew/check loop until Auth
      // answered 429 and signed the owner out; INITIAL_SESSION is the check already run above.
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return;
      setTimeout(() => void checkAccess(), 0);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [role, tick]);

  if (status === 'checking') return null;
  if (status === 'invite') return <InviteRedirect />;
  if (status === 'set-up') return <Navigate to="/set-up-login" replace />;
  if (status === 'suspended' && suspension) return <Suspended reason={suspension.reason} since={suspension.suspended_at} appeal={suspension.appeal} />;
  if (status === 'deleting' && eraseAfter) return <DeletionPending eraseAfter={eraseAfter} onKept={() => setTick((n) => n + 1)} />;
  if (status === 'unauthorized') return <Navigate to={redirectTo} replace />;
  return <>{children}</>;
}

function LoginRoute() {
  const [dest, setDest] = useState<'member' | 'trainer' | 'choose' | null>(null);
  const [invite, setInvite] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function checkSession() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;
      const token = pendingInvite(session.user.user_metadata);
      if (token) {
        if (active) setInvite(token);
        return;
      }
      const ctx = await getGymContext();
      if (!active) return;
      if (ctx?.status === 'active' && homeFor(ctx.role)) {
        setDest(ctx.role === 'trainer' ? 'trainer' : 'member');
        return;
      }
      // Signed in, but not into a gym they can use: if another gym is open to
      // them, that is a choice to make, not a sign-in to repeat.
      if (usableGyms(await myGyms()).length > 0 && active) setDest('choose');
    }

    checkSession();
    return () => {
      active = false;
    };
  }, []);

  if (invite) return <Navigate to={`/invite/${invite}`} replace />;
  if (dest === 'trainer') return <Navigate to="/trainer/home" replace />;
  if (dest === 'member') return <Navigate to="/member/home" replace />;
  if (dest === 'choose') return <Navigate to="/choose-gym" replace />;

  return <Login />;
}

/** A coach's old profile link (notifications, bookmarks) opens the Coaches page on that coach (2026-12-04). */
function CoachLink() {
  const { trainerId } = useParams();
  return <Navigate to={`/member/trainers?coach=${encodeURIComponent(trainerId ?? '')}`} replace />;
}

function App() {
  return (
    <BrowserRouter>
      {/* Tap a photo to see it big; frame a photo before it uploads (guides G1). */}
      <PhotoViewerHost />
      {/* Maintenance mode (0263): the platform's message over everything while it is on. */}
      <MaintenanceGate />
      {/* Every dropdown opens a designed sheet, not the phone's plain list (2026-11-07). */}
      <SelectEnhancer />
      <ConfirmHost />
      <PhotoCropperHost />
      <CameraHost />
      {/* The first-visit tours (guides G4). */}
      <TourHost />
      {/* Screens load when opened (lib/lazyPage.ts). The shells have their own
          boundary around <Outlet/>, so the tab bar stays put; this one covers
          the few screens outside a shell (sign-up, terms). */}
      <Suspense fallback={<div style={{ minHeight: '100dvh', background: 'var(--color-bg)' }} />}>
      <Routes>
        {/* `/` is the PWA `start_url`, so this is where the installed app opens
            and where signing out lands. It used to show a full-screen marketing
            splash ("Start your fitness journey" over a stock gym photo) with a
            Get Started button — an extra tap between a member and their app,
            every single launch, selling them something they had already bought.

            LoginRoute redirects an existing session straight to the right home
            screen, so this is: signed in → your app, signed out → sign in. */}
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/gyms" element={<Navigate to="/" replace />} />
        <Route path="/gym/:gymId" element={<Navigate to="/" replace />} />
        <Route path="/login" element={<LoginRoute />} />
        {/* Which gym am I using, and joining another. Outside both shells: a
            person here has not picked a gym yet, so no tab bar applies. */}
        <Route path="/choose-gym" element={<StandalonePage><ChooseGym /></StandalonePage>} />
        <Route path="/join/map" element={<GymMap />} />
        <Route path="/join" element={<StandalonePage><JoinGym /></StandalonePage>} />
        <Route path="/switch-gym" element={<StandalonePage><SwitchGym /></StandalonePage>} />
        <Route path="/join/:slug" element={<StandalonePage><JoinGym /></StandalonePage>} />
        {/* An invitation from a gym (0111). Public on purpose: it is usually
            opened before the person has an account, and `peek_invitation`
            reveals only which gym invited them. Accepting still needs a
            session whose email matches the invitation. */}
        <Route path="/invite/:token" element={<StandalonePage><AcceptInvite /></StandalonePage>} />
        <Route path="/set-up-login" element={<StandalonePage><SetUpLogin /></StandalonePage>} />
        {/* Forgot password: the link is emailed by Supabase Auth and lands on /reset-password. */}
        <Route path="/forgot-password" element={<StandalonePage><ForgotPassword /></StandalonePage>} />
        <Route path="/reset-password" element={<StandalonePage><ResetPassword /></StandalonePage>} />
        <Route path="/register" element={<Register />} />
        {/* Where Google sends an account back (0190). */}
        <Route path="/auth/callback" element={<AuthCallback />} />
        {/* The page a gym sends members to: the Android download and how to join. */}
        <Route path="/get-app" element={<StandalonePage wide><GetApp /></StandalonePage>} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />

        {/* Trainer Role Route */}
        <Route
          path="/trainer"
          element={
            <RoleProtectedRoute role="trainer" redirectTo="/login">
              <TrainerLayout />
            </RoleProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/trainer/home" replace />} />
          {/* The hub, Discord style (2026-10-11): Messages, the rooms rail, the coach at the bottom. */}
          <Route path="home" element={<TrainerHub />} />
          {/* The old home screen (2026-09) gave way to the hub's Today; old links land there. */}
          <Route path="today" element={<Navigate to="/trainer/home" replace />} />
          {/* A coach's first steps (0212): the hub sends them here until they finish. */}
          <Route path="welcome" element={<TrainerSetup />} />
          {/* Personal training (simplify, 2026-10-28): one place per trainee — Chat · Classwork · Progress · About. */}
          <Route path="pt/:memberId" element={<TraineePlace />} />
          <Route path="packages" element={<TrainerPackages />} />
          <Route path="packages/past/:id" element={<PastPackage mode="trainer" />} />
          {/* A coach writes or edits their trainee's routine (0174). */}
          <Route path="members/:memberId/routine/:routineId" element={<RoutineEditor />} />
          <Route path="rooms/:roomId/work/:assignmentId" element={<AssignmentDetail />} />
          <Route path="schedule" element={<TrainerSchedule />} />
          {/* Old links land on the new home, never a blank page (Review Focus 1). */}
          <Route path="members" element={<TrainerOldLink />} />
          <Route path="rooms" element={<Navigate to="/trainer/home?view=pt" replace />} />
          <Route path="rooms/:roomId" element={<TrainerOldLink />} />
          <Route path="messages" element={<Navigate to="/trainer/home?view=pt" replace />} />
          <Route path="messages/:conversationId" element={<TrainerOldLink />} />
          <Route path="coaching" element={<TrainerOldLink />} />
          <Route path="bookings" element={<Navigate to="/trainer/home" replace />} />
          <Route path="availability" element={<Navigate to="/trainer/schedule?tab=hours" replace />} />
          <Route path="equipment" element={<Equipment />} />
          <Route path="profile" element={<TrainerProfile />} />
          <Route path="profile/edit" element={<TrainerEditProfile />} />
          <Route path="settings" element={<TrainerSettings />} />
          <Route path="help" element={<Help />} />
          <Route path="exercises" element={<TrainerExercises />} />
          {/* Reels (0245): the coach posts and manages; watch is the member's player. */}
          <Route path="reels" element={<TrainerReels />} />
          <Route path="reels/watch" element={<Reels fallback="/trainer/reels" />} />
          {/* The gym chat (0246): coaches are in it too. */}
          <Route path="gym-chat" element={<GymChat fallback="/trainer/home" />} />
          {/* Same component as the member route below — it reads the path to
              pick which catalogue to draw and which shell to return to. */}
          <Route path="achievements" element={<Achievements />} />
          <Route path="notifications" element={<NotificationsAll />} />
          {/* Same component as the member route. It reads the path to decide
              which shell to return to — sending a trainer to /member/settings
              drops them into a layout their role can't load. */}
          <Route path="change-password" element={<ChangePassword />} />
          <Route path="change-email" element={<ChangeEmail />} />
          <Route path="username" element={<ChangeUsername />} />
          {/* Anything else under /trainer goes home rather than rendering the
              shell around nothing — see the member block below. */}
          <Route path="*" element={<Navigate to="/trainer/home" replace />} />
        </Route>

        {/* Protected Member Routes */}
        <Route
          path="/member"
          element={
            <RoleProtectedRoute role="member" redirectTo="/login">
              <Layout />
            </RoleProtectedRoute>
          }
        >
          <Route path="home" element={<Home />} />
          <Route path="more" element={<MorePage />} />
          <Route path="chatbot" element={<ChatbotPage />} />
          <Route path="events" element={<Events />} />
          <Route path="trainers" element={<Trainers />} />
          <Route path="coaching-history" element={<CoachingHistory />} />
          <Route path="coaching-history/:id" element={<PastPackage mode="member" />} />
          <Route path="coaching-packages" element={<Trainers packageMode />} />
          <Route path="coaching-packages/:trainerId" element={<CoachingPackage />} />
          {/* Your coach, My bookings and Rooms became Train → Coach (simplify, 2026-10-28). */}
          <Route path="coach" element={<ToCoachTab />} />
          <Route path="equipment" element={<MemberEquipment />} />
          <Route path="book-class" element={<TrainPage />} />
          <Route path="booking-history" element={<ToCoachTab />} />
          <Route path="sessions" element={<BookingHistory />} />
          <Route path="week" element={<ThisWeek />} />
          <Route path="meal-plan" element={<MealPlan />} />
          <Route path="slots" element={<BookTime />} />
          <Route path="book-session" element={<BookSession />} />
          <Route path="chat/:trainerId" element={<CoachChat />} />
          <Route path="trainer/:trainerId" element={<CoachLink />} />
          <Route path="trainer/:trainerId/evaluations" element={<MyEvaluations />} />
          {/* There is one membership screen, not two. `/member/membership` was a
              fully hardcoded page — "Premium · Dec 31 2024 · 15 days" and plans
              at ₱800/₱1,500 that exist nowhere in the database — and it
              contradicted Home, which reads the real membership. Redirected
              rather than deleted so older links and notification action_urls
              still land somewhere sensible. */}
          <Route path="workouts" element={<Workouts />} />
          <Route path="workouts/today" element={<WorkoutsToday />} />
          <Route path="programs" element={<Programs />} />
          <Route path="program/:programId" element={<Program />} />
          <Route path="progress-photos" element={<ProgressPhotos />} />
          <Route path="coach-notes" element={<CoachPlaceRedirect />} />
          <Route path="shop" element={<ShopMenu />} />
          <Route path="shop/orders" element={<ShopOrderHistory />} />
          <Route path="rooms" element={<ToCoachTab />} />
          <Route path="rooms/:roomId" element={<Room />} />
          {/* Messages and Coach notes are the 1-on-1 room's Together tab now (0174). */}
          <Route path="messages" element={<CoachInbox />} />
          <Route path="messages/:conversationId" element={<CoachPlaceRedirect />} />
          <Route path="plan" element={<PlanBuilder />} />
          {/* Routines (0086): the list, the editor, and a routine run set by set.
              The free-form log stays at /track/log for a session with no routine. */}
          <Route path="track" element={<Routines />} />
          <Route path="track/log" element={<WorkoutTracker />} />
          <Route path="track/routine/:routineId" element={<RoutineEditor />} />
          <Route path="track/routine/:routineId/view" element={<RoutineView />} />
          <Route path="track/session/:logId" element={<GuidedWorkout />} />
          <Route path="rewards" element={<Rewards />} />
          <Route path="rewards/requests" element={<RewardRequests />} />
          {/* Challenges are a tab of Rewards (simplify, 2026-10-28). */}
          <Route path="challenges" element={<Navigate to="/member/rewards?tab=challenges" replace />} />
          <Route path="records" element={<Records />} />
          <Route path="records/all" element={<RecordsAll />} />
          {/* The monthly season went with 0275; its records stayed. Old links (and record notifications) land on Records. */}
          <Route path="season" element={<Navigate to="/member/records" replace />} />
          <Route path="season/records" element={<Navigate to="/member/records/all" replace />} />
          {/* Friends (0217) were removed by 0220: an old link lands on Today. */}
          <Route path="friends/*" element={<Navigate to="/member/home" replace />} />
          <Route path="refer" element={<Refer />} />
          {/* Reels (0245): the gym's short videos, full screen. */}
          <Route path="reels" element={<Reels />} />
          <Route path="from-your-gym" element={<FromYourGym />} />
          {/* The gym chat (0246): one group chat for the whole gym, full screen. */}
          <Route path="gym-chat" element={<GymChat fallback="/member/home" />} />
          <Route path="refer/invited" element={<ReferInvited />} />
          <Route path="challenges/completed" element={<Challenges completedOnly />} />
          <Route path="activity" element={<AccountActivity />} />
          <Route path="workout-history" element={<WorkoutHistory />} />
          <Route path="progress" element={<ProgressHub />} />
          <Route path="body" element={<BodyPage />} />
          {/* Targets (personal goals) were removed by 0274: old links land on You → Progress. */}
          <Route path="targets" element={<Navigate to="/member/membership?tab=progress" replace />} />
          <Route path="progress/reached" element={<Navigate to="/member/membership?tab=progress" replace />} />
          <Route path="progress/readings" element={<BodyReadings />} />
          <Route path="achievements" element={<Achievements />} />
          <Route path="notifications" element={<NotificationsAll />} />
          <Route path="gym-plan" element={<GymPlan />} />
          <Route path="profile" element={<Profile />} />
          <Route path="profile/edit" element={<EditProfile />} />
          <Route path="settings" element={<Settings />} />
          <Route path="help" element={<Help />} />
          <Route path="change-password" element={<ChangePassword />} />
          <Route path="change-email" element={<ChangeEmail />} />
          <Route path="username" element={<ChangeUsername />} />
          <Route path="payments" element={<PaymentHistory />} />
          <Route path="renew" element={<RenewMembership />} />
          {/* The Training tab opens Book a Session; this keeps the path alive. */}
          <Route path="training" element={<Navigate to="/member/book-class" replace />} />
          <Route path="membership" element={<MembershipHub />} />
          <Route path="you" element={<Navigate to="/member/membership" replace />} />
          <Route path="account" element={<Navigate to="/member/membership" replace />} />
          {/* Aliases for paths that exist only in notification rows.

              0030/0051-0055/0071 write `action_url` values that were never
              routes here: three notification types point at /member/bookings
              and one at /member/book. Before the catch-all they rendered a
              blank screen; with it they land on Home — so a member tapping
              "your session is confirmed" arrives somewhere that does not
              mention their session. Fixing the SQL would not help the rows
              already sitting in the table; an alias fixes both. */}
          <Route path="bookings" element={<ToCoachTab />} />
          <Route path="book" element={<Navigate to="/member/book-class?tab=classes" replace />} />
          <Route path="renew-membership" element={<RenewMembership />} />
          {/* Asking the desk to pause or stop (0118). The screen asks; the desk
              still makes the change. */}
          <Route path="pause-or-cancel" element={<PauseOrCancel />} />
          <Route path="transfer" element={<TransferMembership />} />
          {/* The gym's waiver and the PAR-Q (0119). */}
          <Route path="waiver" element={<Waiver />} />
          <Route path="attendance-history" element={<AttendanceHistory />} />
          <Route path="visits" element={<VisitHistory />} />
          {/* An unknown path under /member rendered the shell with an empty
              page in it — no error, no way to tell it apart from a screen that
              failed to load. A notification written before a route was renamed
              lands here, and so does every stale bookmark. Home instead. */}
          <Route path="*" element={<Navigate to="/member/home" replace />} />
        </Route>

        {/* Anything else at all. Login decides where to send them from there,
            because it is the one screen that knows whether anybody is signed
            in — a blank page was the old answer and it looked like a crash. */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
