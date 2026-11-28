import { supabase } from '../lib/supabaseClient';
import { listClasses } from '../lib/api/classes';
import {
  listMemberBookings, createBooking,
  listMemberCommitments, clashesWith, type Commitment,
} from '../lib/api/bookings';
import { listMemberPtSessions, requestPtSession } from '../lib/api/ptSessions';
import { listTrainerAvailability, computeOpenSlots, type OpenSlot } from '../lib/api/trainerAvailability';
import {
  listPublicTrainers,
  listClassAvailability,
  listTrainerBusySlots,
  trainerName,
  type PublicTrainer,
} from '../lib/api/directory';
import { getMemberProfile, updateMemberProfile, NO_MEMBER_ROW } from '../lib/api/members';
import { readParkedAnswers, parkAnswers, clearParkedAnswers } from '../lib/api/parkedAnswers';
import { getCurrentMembership, membershipIsUsable } from '../lib/api/memberships';
import type { BookingStatus, ClassLevel } from '../types/db';
import { waitlistStatus } from '../lib/api/waitlist';
import { matchesInterests } from '../data/activities';

/**
 * Everything the member's booking screens need, assembled in one place.
 *
 * The member app used to fabricate all of this: five hardcoded class types, a
 * trainer list from `data/trainers.ts`, and — the one that mattered — "spots
 * left" read off a literal `[3, 5, 2, 8, 1, 6, 4]` array indexed by position.
 * Every number on the screen was decoration.
 *
 * Same honesty rule as trainerService and dashboardService: if there is no
 * source for a number, it does not appear.
 */

export type ExperienceLevel = 'beginner' | 'intermediate' | 'advanced';

export interface BookableClass {
  id: string;
  name: string;
  level: ClassLevel;
  classType: string | null;
  location: string | null;
  scheduledAt: string;
  durationMinutes: number;
  trainerId: string | null;
  trainerName: string;
  capacity: number;
  booked: number;
  spotsLeft: number;
  /** 0295: nothing to book, just come (the database refuses a booking). */
  dropIn: boolean;
  /** Matches the member's stated experience level. Never used to block a booking. */
  recommended: boolean;
  /** Names one of the activities the member picked in onboarding (0036). */
  matchesInterest: boolean;
  /** The member's own booking on this class, if any — drives "Booked" vs "Book". */
  myStatus: BookingStatus | null;
  /**
   * Something else the member already holds at this time, if any.
   *
   * Courtesy only. Migration 0068's triggers are the boundary — they refuse the
   * insert whatever this says, because the member may have booked on another
   * device since this list loaded. Showing it here just means the refusal is
   * rarely a surprise.
   *
   * NULL means no clash *that we could see*, never "definitely free".
   */
  conflict: string | null;
  /** How many are waiting for a seat (0096). 0 when nobody, or before 0096. */
  waiting: number;
  /** Your place in line, or null when you are not on the list. */
  myWaitPosition: number | null;
  /** False before 0096 is pasted — a full class then just says "Full". */
  waitlistOpen: boolean;
}

/** An open PT slot, with the same courtesy check applied. */
export interface BookableSlot extends OpenSlot {
  conflict: string | null;
}

/**
 * Wording for a clash, for a button label or a line under a slot.
 *
 * Says what the member is already doing, not "unavailable" — a slot that
 * reads as unavailable looks like the gym's problem, and the member goes
 * looking for another trainer rather than cancelling the thing they forgot.
 */
export function conflictLabel(c: Commitment): string {
  const at = new Date(c.starts_at).toLocaleTimeString('en-PH', {
    hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila',
  });
  return `You are already booked for ${c.label} at ${at}`;
}

/** A class booking and a PT session, flattened into the one thing the member sees. */
export interface MyBooking {
  kind: 'class' | 'pt';
  id: string;
  title: string;
  subtitle: string;
  startsAt: string | null;
  durationMinutes: number;
  location: string | null;
  status: BookingStatus;
  /** Whether this member is allowed to withdraw it right now. */
  cancellable: boolean;
  /**
   * Whether the member owes anything for this session, and can therefore stop
   * wondering (0070's `pt_sessions.payment_id`).
   *
   * Three states, and they must not be collapsed into two:
   *
   *   'paid'      a completed payment is linked to it
   *   'included'  their plan covers PT, so there is nothing to pay
   *   'unknown'   we cannot tell — either the column is not there yet, or the
   *               read failed. **Renders nothing**, never "unpaid".
   *
   * There is deliberately no 'unpaid'. The gym is cash-only and settles at the
   * desk; telling a member they owe money on a screen that cannot see the till
   * is how an argument starts. Absence of a linked payment is not evidence of
   * a debt.
   */
  payment: 'paid' | 'included' | 'unknown';
  /** The coach, for the avatar and a rebook. Null for a class with no coach set. */
  trainerId: string | null;
  /** The coach's name, for "with Ben" and the chat (simplify, 2026-10-28); null when not known. */
  trainerName: string | null;
  trainerPhoto: string | null;
  /** 0081: who cancelled and why, when it was cancelled. */
  cancelledByRole: 'member' | 'trainer' | 'staff' | 'admin' | 'system' | null;
  cancellationReason: string | null;
  cancellationNote: string | null;
  /** 0260: came / no-show as the gym marked it (null = not marked), a late cancel, and part of a weekly repeat. */
  attended: 'came' | 'no_show' | null;
  lateCancel: boolean;
  repeating: boolean;
}

/**
 * What the member's plan lets them do right now (migration 0017).
 *
 * This exists to *explain* a disabled button, not to enforce anything — the
 * triggers on `bookings` and `pt_sessions` are the boundary, and they run
 * whether the request came from this app or straight from PostgREST. Keeping
 * the two in step matters: if this says yes and the trigger says no, the member
 * gets a raw Postgres error instead of a sentence.
 */
export interface Entitlement {
  usable: boolean;
  planName: string | null;
  canBookClasses: boolean;
  canBookPt: boolean;
  classesPerWeek: number | null;
  ptPerMonth: number | null;
  classesUsedThisWeek: number;
  /** Why booking is unavailable, in words a member can act on. Null when it isn't. */
  blockedReason: string | null;
}

/** Monday-start week key for a date, in local time. Mirrors date_trunc('week') in 0017. */
function weekKey(iso: string): string {
  const d = new Date(iso);
  const day = (d.getDay() + 6) % 7; // Monday = 0
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
}

export async function getEntitlement(memberId: string): Promise<Entitlement> {
  const [membership, bookings] = await Promise.all([
    getCurrentMembership(memberId).catch(() => null),
    listMemberBookings(memberId).catch(() => []),
  ]);

  const plan = membership?.membership_plans ?? null;
  const usable =
    membership != null &&
    membershipIsUsable(membership.status, membership.expiry_date, membership.never_expires);

  const thisWeek = weekKey(new Date().toISOString());
  const classesUsedThisWeek = bookings.filter(
    (b) =>
      (b.status === 'pending' || b.status === 'approved') &&
      b.classes?.scheduled_at != null &&
      weekKey(b.classes.scheduled_at) === thisWeek
  ).length;

  let blockedReason: string | null = null;
  if (membership == null) {
    blockedReason = 'You need a membership before you can book. Sign up at the front desk.';
  } else if (membership.status === 'frozen') {
    blockedReason = 'Your membership is frozen. Ask the front desk to unfreeze it.';
  } else if (!usable) {
    blockedReason = 'Your membership has expired. Renew at the front desk to book again.';
  }

  return {
    usable,
    planName: plan?.name ?? null,
    canBookClasses: plan?.can_book_classes ?? false,
    canBookPt: plan?.can_book_pt ?? false,
    classesPerWeek: plan?.class_bookings_per_week ?? null,
    ptPerMonth: plan?.pt_sessions_per_month ?? null,
    classesUsedThisWeek,
    blockedReason,
  };
}

export async function getCurrentMemberId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

// Onboarding answers wait in `parkedAnswers` (server-side, per user) whenever
// the member row does not exist yet. Migration 0036 makes that row exist from
// sign-up, so the parking lot should now be permanently empty — it is kept as a
// guard, not as the mechanism.

function asLevel(raw: unknown): ExperienceLevel | null {
  const v = typeof raw === 'string' ? raw.toLowerCase() : null;
  return v === 'beginner' || v === 'intermediate' || v === 'advanced' ? v : null;
}

export async function getExperienceLevel(memberId: string): Promise<ExperienceLevel | null> {
  const member = await getMemberProfile(memberId).catch(() => null);
  const stored = asLevel(member?.member.experience_level);

  if (stored) {
    // The database is the answer; drop anything still parked so a stale
    // onboarding choice can never overwrite a later, deliberate one.
    clearParkedAnswers(['experience_level']).catch(() => undefined);
    return stored;
  }

  // Nothing stored — if onboarding left an answer behind, this is the first
  // moment it can actually be saved.
  const parked = asLevel((await readParkedAnswers()).experience_level);
  if (parked && member) {
    try {
      await updateMemberProfile(memberId, { experience_level: parked });
      clearParkedAnswers(['experience_level']).catch(() => undefined);
      return parked;
    } catch {
      // Still no row. Keep it for next time.
    }
  }
  return parked;
}

/**
 * Members set their own level (migration 0016 relaxed the tamper trigger for
 * this column). It only reorders a list and adds a badge, so there is nothing
 * to gain by lying about it — and the member is the one who knows the answer.
 *
 * If the row does not exist yet the choice is parked on the **user**, not the
 * browser — see [parkedAnswers.ts](../lib/api/parkedAnswers.ts) for why that
 * distinction is the entire bug.
 */
export async function setExperienceLevel(memberId: string, level: ExperienceLevel): Promise<void> {
  try {
    await updateMemberProfile(memberId, { experience_level: level });
    clearParkedAnswers(['experience_level']).catch(() => undefined);
  } catch (err) {
    if (err instanceof Error && err.message === NO_MEMBER_ROW) {
      await parkAnswers({ experience_level: level });
      return;
    }
    throw err;
  }
}

// ─── Interests (0036) ────────────────────────────────────────────────────────
//
// The onboarding interests step wrote to `localStorage['fitness_preferences']`
// and was read by nothing whatsoever — five screens of questions producing a
// blob no code ever opened. Stored on the member's row they survive the device
// and feed `recommendedClasses` below.

export async function getInterests(memberId: string): Promise<string[]> {
  const member = await getMemberProfile(memberId).catch(() => null);
  const stored = member?.member.interests;
  if (stored && stored.length > 0) {
    clearParkedAnswers(['interests']).catch(() => undefined);
    return stored;
  }

  const parked = (await readParkedAnswers()).interests ?? [];
  if (parked.length > 0 && member) {
    try {
      await updateMemberProfile(memberId, { interests: parked });
      clearParkedAnswers(['interests']).catch(() => undefined);
      return parked;
    } catch {
      // No row yet.
    }
  }
  return parked;
}

export async function setInterests(memberId: string, interests: string[]): Promise<void> {
  try {
    await updateMemberProfile(memberId, { interests });
    clearParkedAnswers(['interests']).catch(() => undefined);
  } catch (err) {
    if (err instanceof Error && err.message === NO_MEMBER_ROW) {
      await parkAnswers({ interests });
      return;
    }
    throw err;
  }
}

// ─── Onboarding completion (0033) ────────────────────────────────────────────
//
// This used to be `localStorage['onboarding_complete']`, which meant the flag
// lived on one browser profile: a second phone, a desktop, a private window or
// a reinstalled PWA all replayed the entire flow for someone who had finished
// it days earlier. It is a fact about the member, so it belongs on their row.

/**
 * Records that onboarding is done.
 *
 * Parked on the **user** when the member has no profile row yet — onboarding
 * runs while they are still `pending_approval`, which before 0036 meant there
 * was no row to write to. The old code parked this in `localStorage`, so the
 * completion only ever existed on the device they registered on and the flow
 * replayed on every other one, permanently.
 */
export async function markOnboardingComplete(memberId: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await updateMemberProfile(memberId, { onboarding_completed_at: now });
    clearParkedAnswers(['onboarding_completed_at']).catch(() => undefined);
  } catch (err) {
    if (err instanceof Error && err.message === NO_MEMBER_ROW) {
      await parkAnswers({ onboarding_completed_at: now });
      return;
    }
    throw err;
  }
}

/**
 * Has this member finished onboarding, on any device?
 *
 * Fails **closed on the safe side**: if the lookup errors we say "yes", because
 * wrongly re-running onboarding for an existing member is far more annoying
 * than wrongly skipping it for a new one — and Profile → "Redo onboarding"
 * gets them back to it.
 */
export async function isOnboardingComplete(memberId: string): Promise<boolean> {
  try {
    const member = await getMemberProfile(memberId);
    if (member?.member.onboarding_completed_at) return true;

    // Finished before the row existed. Server-side, so this is true on a phone
    // the member has never opened the app on before.
    const parkedAt = (await readParkedAnswers()).onboarding_completed_at;
    if (!parkedAt) return false;

    // First moment it can reach its real column.
    if (member) await markOnboardingComplete(memberId).catch(() => undefined);
    return true;
  } catch {
    return true;
  }
}

/**
 * A class is recommended when it is pitched at the member's level, or is open
 * to everyone. Deliberately advisory — the decision was "recommend, don't
 * restrict", so an advanced member can still take a beginner class and a
 * beginner can still try an advanced one.
 *
 * With no level set, nothing is recommended. That is the honest answer; the
 * screen prompts the member to set one instead of guessing on their behalf.
 */
function isRecommended(classLevel: ClassLevel, memberLevel: ExperienceLevel | null): boolean {
  if (!memberLevel) return false;
  return classLevel === 'all_levels' || classLevel === memberLevel;
}

/** Upcoming classes only — a timetable of sessions that already ran is history, not a booking screen. */
export async function listBookableClasses(memberId: string): Promise<BookableClass[]> {
  const [classes, availability, trainers, myBookings, level, interests, held] = await Promise.all([
    listClasses().catch(() => []),
    listClassAvailability().catch(() => []),
    listPublicTrainers().catch(() => [] as PublicTrainer[]),
    listMemberBookings(memberId).catch(() => []),
    getExperienceLevel(memberId).catch(() => null),
    getInterests(memberId).catch(() => [] as string[]),
    // Falls back to "no clashes visible" rather than failing the whole screen.
    // The trigger still refuses a real clash, so the cost of this read failing
    // is a surprising error message, not a double booking.
    listMemberCommitments(memberId).catch(() => [] as Commitment[]),
  ]);
  const everyDropIn = await supabase.rpc('gym_class_dropin').then(({ data }) => data === 'all', () => false);

  const capacityById = new Map(availability.map((a) => [a.class_id, a]));
  const nameById = new Map(trainers.map((t) => [t.id, trainerName(t)]));

  // Only bookings that still hold a seat count as "mine" — a cancelled or
  // rejected one should put the Book button back.
  const mineByClass = new Map<string, BookingStatus>();
  for (const b of myBookings) {
    if (b.status === 'pending' || b.status === 'approved') mineByClass.set(b.class_id, b.status);
  }

  const now = Date.now();

  const list = classes
    .filter((c) => c.scheduled_at != null && new Date(c.scheduled_at).getTime() > now)
    .map((c): BookableClass => {
      const cap = capacityById.get(c.id);
      const capacity = cap?.capacity ?? c.capacity;
      const booked = cap?.booked_count ?? 0;
      return {
        id: c.id,
        name: c.name,
        level: c.level,
        classType: c.class_type,
        location: c.location,
        scheduledAt: c.scheduled_at as string,
        durationMinutes: c.duration_minutes,
        trainerId: c.trainer_id,
        trainerName: c.trainer_id ? nameById.get(c.trainer_id) ?? 'Coach TBA' : 'Coach TBA',
        capacity,
        booked,
        spotsLeft: Math.max(0, capacity - booked),
        dropIn: everyDropIn || !!c.drop_in,
        recommended: isRecommended(c.level, level),
        matchesInterest: matchesInterests(`${c.name} ${c.class_type ?? ''}`, interests),
        myStatus: mineByClass.get(c.id) ?? null,
        // A class the member has already booked is not in conflict with itself.
        conflict: mineByClass.has(c.id)
          ? null
          : (() => {
              const clash = clashesWith(held, c.scheduled_at as string, c.duration_minutes);
              return clash ? conflictLabel(clash) : null;
            })(),
        waiting: 0,
        myWaitPosition: null,
        waitlistOpen: false,
      };
    })
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

  // Waitlists (0096) matter only on full classes. A failed or missing read
  // leaves them closed, and the row says "Full" exactly as before.
  const full = list.filter((c) => c.spotsLeft === 0 && c.myStatus == null).map((c) => c.id);
  const status = await waitlistStatus(full).catch(() => null);
  if (!status) return list;
  return list.map((c) => {
    if (!full.includes(c.id)) return c;
    const w = status.get(c.id);
    return { ...c, waitlistOpen: true, waiting: w?.waiting ?? 0, myWaitPosition: w?.myPosition ?? null };
  });
}

/** Returns what the booking became: 'approved' at a gym that confirms at once (0180), else 'pending'. */
export async function bookClass(memberId: string, classId: string): Promise<string> {
  const row = await createBooking(memberId, classId);
  return String(row.status);
}

/**
 * Open personal-training slots for one trainer.
 *
 * `busy` must carry both halves of the trainer's commitments — their PT
 * sessions (from the trainer_busy_slots view) *and* the group classes they
 * teach. Passing only one is how a coach ends up double-booked against their
 * own class.
 */
export async function listOpenPtSlots(
  trainerId: string,
  daysAhead = 14,
  memberId?: string,
): Promise<BookableSlot[]> {
  const [availability, ptBusy, classes, held] = await Promise.all([
    listTrainerAvailability(trainerId).catch(() => []),
    listTrainerBusySlots(trainerId).catch(() => []),
    listClasses().catch(() => []),
    memberId
      ? listMemberCommitments(memberId).catch(() => [] as Commitment[])
      : Promise.resolve([] as Commitment[]),
  ]);

  const busy = [
    ...ptBusy.map((b) => ({ startsAt: b.starts_at, durationMinutes: b.duration_minutes })),
    ...classes
      .filter((c) => c.trainer_id === trainerId && c.scheduled_at != null)
      .map((c) => ({ startsAt: c.scheduled_at as string, durationMinutes: c.duration_minutes })),
  ];

  // The member's own clashes MARK a slot, they do not remove it. A slot that
  // silently disappears reads as "this coach has no time"; a slot that says
  // "you are already in Yoga then" tells them what to cancel.
  return computeOpenSlots(availability, busy, daysAhead).map((slot): BookableSlot => {
    const clash = clashesWith(held, slot.startsAt, slot.durationMinutes);
    return { ...slot, conflict: clash ? conflictLabel(clash) : null };
  });
}

export async function requestPt(input: {
  memberId: string;
  trainerId: string;
  startsAt: string;
  durationMinutes: number;
  notes?: string;
}): Promise<string> {
  const row = await requestPtSession({
    trainerId: input.trainerId,
    memberId: input.memberId,
    startsAt: input.startsAt,
    durationMinutes: input.durationMinutes,
    notes: input.notes,
  });
  return String(row.status);
}

/** Both kinds of booking, newest commitment first, for the member's own list. */
export async function listMyBookings(memberId: string): Promise<MyBooking[]> {
  const [classBookings, ptSessions, trainers, membership, reasonRows] = await Promise.all([
    listMemberBookings(memberId).catch(() => []),
    listMemberPtSessions(memberId).catch(() => []),
    listPublicTrainers().catch(() => [] as PublicTrainer[]),
    getCurrentMembership(memberId).catch(() => null),
    // Every reason's words, retired ones included — a booking cancelled for a
    // reason the gym later retired still says what it was.
    supabase.from('cancellation_reasons').select('key, label')
      .then(({ data }) => (data ?? []) as { key: string; label: string }[], () => []),
  ]);
  const reasonLabel = new Map(reasonRows.map((r) => [r.key, r.label]));
  const photoById = new Map(trainers.map((t) => [t.id, t.photo_url ?? null]));
  // 0081's columns, read loosely: before that migration they are simply absent.
  const cancelInfo = (r: Record<string, unknown>) => ({
    cancelledByRole: (r.cancelled_by_role as MyBooking['cancelledByRole']) ?? null,
    cancellationReason: r.cancellation_reason
      ? reasonLabel.get(r.cancellation_reason as string) ?? String(r.cancellation_reason).replace(/_/g, ' ')
      : null,
    cancellationNote: (r.cancellation_note as string | null) ?? null,
    // 0260's columns, read loosely the same way.
    attended: (r.attended as MyBooking['attended']) ?? null,
    lateCancel: r.late_cancel === true,
    repeating: !!r.repeat_id,
  });

  // A plan with a personal-training allowance means the session is covered, so
  // there is nothing to settle. Unknown when the membership will not load —
  // guessing 'included' would tell a member they owe nothing on no evidence.
  const ptIncluded = membership?.membership_plans?.can_book_pt === true;

  const nameById = new Map(trainers.map((t) => [t.id, trainerName(t)]));

  const rows: MyBooking[] = [
    ...classBookings.map((b): MyBooking => ({
      kind: 'class',
      // Classes are covered by the plan or they are not bookable at all, so
      // there is never a per-class bill to report.
      payment: 'included' as const,
      id: b.id,
      title: b.classes?.name ?? 'Class',
      subtitle: b.classes?.trainer_id
        ? `with ${nameById.get(b.classes.trainer_id) ?? 'your coach'}`
        : 'Group class',
      startsAt: b.classes?.scheduled_at ?? null,
      durationMinutes: b.classes?.duration_minutes ?? 60,
      location: b.classes?.location ?? null,
      status: b.status,
      cancellable: b.status === 'pending' || b.status === 'approved',
      trainerId: b.classes?.trainer_id ?? null,
      trainerName: b.classes?.trainer_id ? nameById.get(b.classes.trainer_id) ?? null : null,
      trainerPhoto: b.classes?.trainer_id ? photoById.get(b.classes.trainer_id) ?? null : null,
      ...cancelInfo(b as unknown as Record<string, unknown>),
    })),
    ...ptSessions.map((s): MyBooking => ({
      kind: 'pt',
      id: s.id,
      title: 'Personal Training',
      subtitle: `with ${nameById.get(s.trainer_id) ?? 'your coach'}`,
      startsAt: s.starts_at,
      durationMinutes: s.duration_minutes,
      location: null,
      status: s.status,
      // `payment_id` arrives only once 0070 is live; `select('*')` simply omits
      // the key until then, which is why `undefined` maps to 'unknown' rather
      // than to 'not paid'. A missing column and an unpaid session are
      // different facts and this screen must not merge them.
      payment: s.payment_id
        ? 'paid'
        : ptIncluded
          ? 'included'
          : 'unknown',
      // Pending or confirmed, like a class. This used to allow pending only
      // ("once approved, cancelling is a conversation"), but 0081's
      // `cancel_booking()` lets a member cancel a confirmed session before it
      // starts, with a reason — the button was hiding a right they had.
      cancellable: s.status === 'pending' || s.status === 'approved',
      trainerId: s.trainer_id,
      trainerName: nameById.get(s.trainer_id) ?? null,
      trainerPhoto: photoById.get(s.trainer_id) ?? null,
      ...cancelInfo(s as unknown as Record<string, unknown>),
    })),
  ];

  return rows.sort((a, b) => (b.startsAt ?? '').localeCompare(a.startsAt ?? ''));
}

/**
 * Cancelling lives in `cancelBooking()` (lib/api/cancellations.ts) now.
 *
 * What was here did two different wrong things: a class booking was PATCHed to
 * `status='cancelled'` with no reason, no actor and no time — the gap 0037
 * recorded and could not reconstruct — and a PT session was **deleted
 * outright**, so a withdrawn request left no trace for either side to look back
 * on. 0081 refuses both at the database now, so this could not have kept
 * working; removing it is what stops it being reintroduced by habit.
 */

/** Upcoming vs past, by the session's own time rather than its status. */
export function isUpcoming(row: MyBooking, now = Date.now()): boolean {
  if (row.status === 'rejected' || row.status === 'cancelled') return false;
  if (!row.startsAt) return true; // not scheduled yet — still ahead of the member
  return new Date(row.startsAt).getTime() + row.durationMinutes * 60_000 > now;
}
