import { supabase } from './supabaseClient';
import { isOffline, storedSession } from './offlineReads';
import { getGymContext } from './gymContext';
import { getMemberHome, getTodayExtras } from '../services/memberHomeService';
import { getMembershipHub } from '../services/membershipHubService';
import { progressService } from '../services/progressService';
import { getMemberDetailForTrainer } from '../services/trainerService';
import { getOpenRoutineSession, getRoutine, lastSetsFor, listRoutines } from './api/routines';
import { listWorkoutResources } from './api/workoutResources';
import { listMessages, myConversations } from './api/chat';
import { listMeasurements } from './api/progress';
import { myPhotos } from './api/photos';
import { myStreak } from './api/streak';
import { getProgression } from './api/achievements';
import { myRooms, reviewQueue } from './api/rooms';
import { getCoachingSettings, myCoachings } from './api/coaching';
import { listMyTrainerMembers } from './api/trainerRoster';

/**
 * Background saving (owner, 2026-12-07): while there is signal, read the main
 * screens once so they are already on the phone the first time the person is
 * offline, not only after they happened to open each one.
 *
 * It only *reads*, through the same functions the screens call with the same
 * arguments, so `offlineReads.ts` files each reply under the same key a screen
 * will ask for. No write, no RPC outside READ_RPCS, nothing shown on screen.
 * Runs a few seconds after sign-in or launch, and again when the app returns to
 * the foreground, at most every 15 minutes per account. If a screen changes
 * what it reads, change it here too, or that screen is simply not pre-saved.
 */

const EVERY_MS = 15 * 60 * 1000;
const DELAY_MS = 5000;
const CAP = 15;

let lastRun = 0;
let lastUser = '';
let running = false;

async function settle(jobs: Promise<unknown>[]): Promise<void> {
  await Promise.allSettled(jobs);
}

async function member(id: string): Promise<void> {
  const [routines, convs] = await Promise.all([
    listRoutines(id).catch(() => [] as Awaited<ReturnType<typeof listRoutines>>),
    myConversations().catch(() => undefined),
    getMemberHome(id).catch(() => null),
    getTodayExtras(id).catch(() => null),
    getMembershipHub(id).catch(() => null),
    getOpenRoutineSession(id).catch(() => null),
    listWorkoutResources().catch(() => null),
    listMeasurements(id).catch(() => null),
    myPhotos().catch(() => null),
    progressService.getWorkoutLogs(id).catch(() => null),
    progressService.getAttendance(id).catch(() => null),
    getProgression().catch(() => null),
    myStreak().catch(() => null),
    // The exact query Routines.tsx makes for "last done".
    supabase.from('workout_logs').select('routine_id, completed_at').eq('member_id', id)
      .not('routine_id', 'is', null).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(200),
  ]);
  // What a routine run needs (GuidedWorkout): the routine and its last sets, same argument order.
  await settle(routines.slice(0, CAP).flatMap((r) => [
    getRoutine(r.id),
    lastSetsFor(r.exercises.map((e) => e.exerciseId).filter(Boolean) as string[]),
  ]));
  await settle((convs ?? []).slice(0, CAP).map((c) => listMessages(c.id)));
}

async function trainer(): Promise<void> {
  const [roster, convs] = await Promise.all([
    listMyTrainerMembers().catch(() => null),
    myConversations().catch(() => undefined),
    myRooms().catch(() => null),
    myCoachings().catch(() => null),
    getCoachingSettings().catch(() => null),
    reviewQueue().catch(() => null),
  ]);
  await settle((roster ?? []).slice(0, CAP).map((r) => getMemberDetailForTrainer(r.member_id)));
  await settle((convs ?? []).slice(0, CAP).map((c) => listMessages(c.id)));
}

async function run(force = false): Promise<void> {
  const who = storedSession()?.user.id;
  if (!who || running || isOffline()) return;
  if (!force && who === lastUser && Date.now() - lastRun < EVERY_MS) return;
  running = true;
  try {
    const ctx = await getGymContext();
    if (!ctx || ctx.status !== 'active' || storedSession()?.user.id !== who) return;
    if (ctx.role === 'member') await member(who);
    else if (ctx.role === 'trainer') await trainer();
    lastUser = who;
    lastRun = Date.now();
  } catch { /* best effort: a screen still saves itself when opened */ } finally {
    running = false;
  }
}

/** Called once at start (main.tsx). */
export function saveScreensInBackground(): void {
  if (typeof window === 'undefined' || typeof caches === 'undefined') return;
  const later = (force = false) => window.setTimeout(() => { void run(force); }, DELAY_MS);
  supabase.auth.onAuthStateChange((event, session) => {
    if (!session) return;
    if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') later(session.user.id !== lastUser);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') later(); });
  window.addEventListener('online', () => later());
}
