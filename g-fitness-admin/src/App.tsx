import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import MaintenanceGate from './components/MaintenanceGate';
import Layout from './components/layout/Layout';
import SelectEnhancer from './components/ui/SelectEnhancer';
import ProtectedRoute from './components/ProtectedRoute';
import AdminLogin from './pages/AdminLogin';
import { Toaster } from './components/ui/sonner';
import { PhotoViewerHost } from './components/ui/PhotoViewer';
import { PhotoCropperHost } from './components/ui/PhotoCropper';
import { CameraHost } from './components/ui/CameraCapture';
import { TourHost } from './components/tour/Tour';
import { lazyPage } from './lib/lazyPage';
import { Suspense } from 'react';

// Every page but the sign-in loads when it is first opened (audit 2026-11-30: admin was one 3.2 MB script).
const ChooseGym = lazyPage(() => import('./pages/ChooseGym'));
const MyApplication = lazyPage(() => import('./pages/MyApplication'));
const Setup = lazyPage(() => import('./pages/Setup'));
const Dashboard = lazyPage(() => import('./pages/Dashboard'));
const Members = lazyPage(() => import('./pages/Members'));
const MemberDetail = lazyPage(() => import('./pages/MemberDetail'));
const Attendance = lazyPage(() => import('./pages/Attendance'));
const Analytics = lazyPage(() => import('./pages/Analytics'));
const Retention = lazyPage(() => import('./pages/Retention'));
const Revenue = lazyPage(() => import('./pages/Revenue'));
const Payments = lazyPage(() => import('./pages/Payments'));
const MembershipPlans = lazyPage(() => import('./pages/MembershipPlans'));
const Resources = lazyPage(() => import('./pages/Resources'));
const Reels = lazyPage(() => import('./pages/Reels'));
const GymChat = lazyPage(() => import('./pages/GymChat'));
const Trainers = lazyPage(() => import('./pages/Trainers'));
const Settings = lazyPage(() => import('./pages/Settings'));
const GymLists = lazyPage(() => import('./pages/GymLists'));
const GymApp = lazyPage(() => import('./pages/GymApp'));
const Invitations = lazyPage(() => import('./pages/Invitations'));
const Schedule = lazyPage(() => import('./pages/Schedule'));
const Bookings = lazyPage(() => import('./pages/Bookings'));
const PersonalTraining = lazyPage(() => import('./pages/PersonalTraining'));
const EquipmentPage = lazyPage(() => import('./pages/Equipment'));
const WalkIns = lazyPage(() => import('./pages/WalkIns'));
const Events = lazyPage(() => import('./pages/Events'));
const Notifications = lazyPage(() => import('./pages/Notifications'));
const Activity = lazyPage(() => import('./pages/Activity'));
const Achievements = lazyPage(() => import('./pages/Achievements'));
const Exercises = lazyPage(() => import('./pages/Exercises'));
const Programs = lazyPage(() => import('./pages/Programs'));
const Rooms = lazyPage(() => import('./pages/Rooms'));
const Shop = lazyPage(() => import('./pages/Shop'));
const Help = lazyPage(() => import('./pages/Help'));
const Inbox = lazyPage(() => import('./pages/Inbox'));
const Subscription = lazyPage(() => import('./pages/Subscription'));
const Rewards = lazyPage(() => import('./pages/Rewards'));
const Referrals = lazyPage(() => import('./pages/Referrals'));
const Challenges = lazyPage(() => import('./pages/Challenges'));
const AttendanceHistory = lazyPage(() => import('./pages/AttendanceHistory'));
const Kiosk = lazyPage(() => import('./pages/Kiosk'));
const FinishInvite = lazyPage(() => import('./pages/FinishInvite'));
const SetUpLogin = lazyPage(() => import('./pages/SetUpLogin'));
const ForgotPassword = lazyPage(() => import('./pages/ForgotPassword'));
const ResetPassword = lazyPage(() => import('./pages/ResetPassword'));
const LobbyTv = lazyPage(() => import('./pages/LobbyTv'));

function App() {
  return (
      <BrowserRouter>
        {/* Every dropdown opens a designed panel, not the browser's plain list (2026-11-07). */}
        <SelectEnhancer />
        <Toaster />
        {/* Maintenance mode (0263): the platform's message over everything while it is on. */}
        <MaintenanceGate />
        {/* Click a photo to see it big; frame a photo before it uploads (guides G1). */}
        <PhotoViewerHost />
        <PhotoCropperHost />
      <CameraHost />
        {/* The first-visit tours (guides G4). */}
        <TourHost />
        <Suspense fallback={null}>
        <Routes>
          <Route path="/admin/login" element={<AdminLogin />} />
          {/* 0202: an invited front-desk login's first sign-in. Outside the shell: no gym yet. */}
          <Route path="/admin/invite/:token" element={<FinishInvite />} />
          <Route path="/admin/set-up-login" element={<SetUpLogin />} />
          <Route path="/admin/forgot-password" element={<ForgotPassword />} />
          <Route path="/admin/reset-password" element={<ResetPassword />} />
          {/* Which gym this desk is. Outside the shell: the shell belongs to a gym. */}
          <Route path="/admin/choose-gym" element={<ChooseGym />} />
          {/* 0187: an applicant signed in before their gym exists. */}
          <Route path="/admin/application" element={<MyApplication />} />
          {/* A gym's first day (0107). Outside the shell for the same reason:
              the shell shows a gym's name, hours and colour, and this is where
              they are typed in. It sends itself away once the gym is set up. */}
          <Route path="/admin/setup" element={<ProtectedRoute adminOnly>{<Setup />}</ProtectedRoute>} />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="members" element={<Members />} />
            <Route path="members/:memberId" element={<MemberDetail />} />
            {/* Bringing in the members a gym already has (0111). Staff too:
                inviting a member is front-desk work, and the database refuses
                them a coach or another desk account either way. */}
            <Route path="invitations" element={<Invitations />} />
            <Route path="referrals" element={<ProtectedRoute><Referrals /></ProtectedRoute>} />
            <Route path="attendance" element={<Attendance />} />
            <Route path="attendance/walk-ins" element={<WalkIns />} />
            {/* Staff see it too: "did this member come in last week" is a
                front-desk question, and the data is already theirs to read. */}
            <Route path="attendance-history" element={<AttendanceHistory />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="retention" element={<Retention />} />
            <Route path="retention/messages" element={<Retention />} />
            <Route path="revenue" element={<Revenue />} />
            <Route path="payments" element={<Payments />} />
            {/* Admin-only: plan pricing, trainer management and settings change
                the business or who has access. Front-desk staff get everything
                else. RLS enforces the same split server-side — these guards only
                stop staff walking into a page whose writes would be rejected. */}
            <Route path="membership-plans" element={<ProtectedRoute adminOnly><MembershipPlans /></ProtectedRoute>} />
            {/* Staff may curate the library — it is a reversible content change,
                not a change to pricing, accounts, or who has access. */}
            <Route path="resources" element={<Resources />} />
            {/* Reels (0245): owner, front desk and coaches post; the database decides who changes which. */}
            <Route path="reels" element={<ProtectedRoute><Reels /></ProtectedRoute>} />
            {/* The gym chat (0246): the owner and the desk are in it; SQL decides what each may do. */}
            <Route path="gym-chat" element={<ProtectedRoute><GymChat /></ProtectedRoute>} />
            <Route path="trainers" element={<ProtectedRoute adminOnly><Trainers /></ProtectedRoute>} />
            {/* What this gym's own app says, runs and how members join it
                (0110). Admin-only: it is the gym's identity and its shape,
                not the front desk's to change. */}
            <Route path="gym-app" element={<ProtectedRoute adminOnly><GymApp /></ProtectedRoute>} />
            <Route path="schedule" element={<Schedule />} />
            {/* One Personal training page (simplify, 2026-10-28): sessions and packages; class bookings stay under Classes. */}
            <Route path="personal-training" element={<PersonalTraining />} />
            <Route path="bookings" element={<Navigate to="/personal-training?tab=sessions" replace />} />
            <Route path="bookings/classes" element={<Bookings scope="class" />} />
            <Route path="coaching" element={<Navigate to="/personal-training?tab=packages" replace />} />
            <Route path="equipment" element={<EquipmentPage />} />
            <Route path="events" element={<Events />} />
            <Route path="notifications" element={<Notifications />} />
            {/* Admin-only, and not merely for tidiness: the point of an audit
                trail is that the owner can review a shift, so RLS gives `staff`
                no read access to `activity_log` at all. This guard only stops
                them landing on a page that would render empty. */}
            <Route path="activity" element={<ProtectedRoute adminOnly><Activity /></ProtectedRoute>} />
            {/* Admin-only: inventing a badge changes what the gym rewards, the
                same class of decision as plan pricing. RLS agrees — `staff` may
                read the catalogue but not write it. */}
            <Route path="achievements" element={<ProtectedRoute adminOnly><Achievements /></ProtectedRoute>} />
            {/* Admin-only: the catalogue defines what every member's training
                history is measured in, the same class of decision as a badge. */}
            <Route path="exercises" element={<ProtectedRoute adminOnly><Exercises /></ProtectedRoute>} />
            <Route path="programs" element={<ProtectedRoute adminOnly><Programs /></ProtectedRoute>} />
            <Route path="rooms" element={<ProtectedRoute><Rooms /></ProtectedRoute>} />
            <Route path="shop" element={<ProtectedRoute><Shop /></ProtectedRoute>} />
            <Route path="help" element={<ProtectedRoute><Help /></ProtectedRoute>} />
            {/* Support and Feedback became Help (2026-10-25); old links and notification action_urls still land. */}
            <Route path="support" element={<Navigate to="/help" replace />} />
            {/* 0188: ratings, ideas, bug reports and a testimonial, for Core Fitness. */}
            <Route path="feedback" element={<Navigate to="/help?tab=ideas" replace />} />
            <Route path="inbox" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />
            {/* The gym's own Core Fitness bill (0138): owner only — my_gym_subscription() returns no row to the desk. */}
            <Route path="subscription" element={<ProtectedRoute adminOnly><Subscription /></ProtectedRoute>} />
            {/* Staff can SEE the queue (RLS lets them), but approving commits the
                gym to giving something away, so the page is admin-only. */}
            <Route path="rewards" element={<ProtectedRoute adminOnly><Rewards /></ProtectedRoute>} />
            <Route path="challenges" element={<ProtectedRoute adminOnly><Challenges /></ProtectedRoute>} />
            {/* Not staff: RLS refuses them these rows outright, and the route
                matches so the two cannot disagree. */}
            {/* Credentials live with the trainers now (2026-10-10); old links land on that view. */}
            <Route path="credentials" element={<Navigate to="/trainers?view=credentials" replace />} />
            <Route path="settings" element={<ProtectedRoute adminOnly><Settings /></ProtectedRoute>} />
            <Route path="lists" element={<ProtectedRoute adminOnly><GymLists /></ProtectedRoute>} />
            {/* System moved to the platform app (2026-10-04): migrations, demo data and backups are
                Core Fitness's to look after, not a gym owner's. An old bookmark lands on Help. */}
            <Route path="system" element={<Navigate to="/help" replace />} />
          </Route>

          {/* Self-service check-in by the door (2026-09-19): full screen, outside
              the sidebar layout, but behind the same sign-in — check-ins are
              written under the signed-in staff account. */}
          <Route path="/kiosk" element={<ProtectedRoute><Kiosk /></ProtectedRoute>} />
          {/* The lobby TV (0126): full screen, outside the shell, like the kiosk. */}
          <Route path="/tv" element={<ProtectedRoute><LobbyTv /></ProtectedRoute>} />
          <Route path="/admin" element={<Navigate to="/admin/login" replace />} />
          <Route path="/admin/dashboard" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<Navigate to="/admin/login" replace />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
  );
}

export default App;
