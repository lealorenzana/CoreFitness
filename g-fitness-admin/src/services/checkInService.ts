import { supabase } from '../lib/supabaseClient';
import { getBalance } from '../lib/api/points';
import { getMembersByCheckInCode, getMemberByQrCode, type MemberWithProfile } from '../lib/api/members';
import { recordCheckIn } from '../lib/api/attendance';
import { getCurrentMembership, membershipIsUsable } from '../lib/api/memberships';
import { notifyUser } from '../lib/api/notify';
import { matchesCheckInCode, normaliseCheckInCode } from '../utils/checkInCode';
import { recordCoachCheckin, type DoorCoach } from '../lib/api/door';

/**
 * Checking a member in from a scanned or typed code — shared by the Attendance
 * desk and the self-service Kiosk (2026-09-19), so the two can never disagree
 * about which codes are valid or who may come in.
 *
 * The parsing below moved verbatim from pages/Attendance.tsx, reasoning intact.
 */

const QR_TTL_SECONDS = 60;

interface ParsedQr {
  memberId: string;
  timestamp: number;
  /** A coach's code (0200): `CFC1.` in the trainer app, never a member visit. */
  coach?: boolean;
}

/** Current member-app format: `CF1.<timestamp base36>.<member id>`; a coach's is `CFC1.` (0200). */
const parseCompactQr = (qrCode: string): ParsedQr | null => {
  const parts = qrCode.trim().split('.');
  const prefix = parts[0]?.toUpperCase();
  if (parts.length !== 3 || (prefix !== 'CF1' && prefix !== 'CFC1')) return null;
  const timestamp = parseInt(parts[1], 36);
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !parts[2]) return null;
  return { memberId: parts[2].toLowerCase(), timestamp, coach: prefix === 'CFC1' };
};

/**
 * Legacy base64(JSON) payload. Still accepted because an installed phone app
 * keeps serving its cached bundle until the next deploy reaches it — dropping
 * this would lock those members out of check-in in the meantime.
 */
const parseLegacyQr = (qrCode: string): ParsedQr | null => {
  try {
    const data = JSON.parse(atob(qrCode));
    if (!data?.memberId || typeof data.timestamp !== 'number') return null;
    return { memberId: String(data.memberId).toLowerCase(), timestamp: data.timestamp };
  } catch {
    return null;
  }
};

/**
 * Tolerance, in each direction, for the member's phone and this PC disagreeing
 * about what time it is.
 *
 * The timestamp exists to stop a screenshot being reused, and nothing else. It
 * was compared against a bare 60-second window, which quietly assumed two
 * unsynchronised devices agree on the current time to within a minute. They
 * often do not: `Date.now()` is UTC epoch so time zones are irrelevant, but a
 * desk PC that has been off for a while, or whose clock service has not run,
 * drifts by minutes.
 *
 * The failure that produces is the nastiest kind. If this PC's clock is more
 * than 60 seconds AHEAD of the phone, every code the member generates is
 * already expired by the time it is scanned — so the desk tells them to refresh,
 * they refresh, it fails again, forever. Nothing about that loop points at the
 * clock.
 *
 * Three minutes of grace keeps a stolen screenshot useless while absorbing the
 * drift that actually occurs. When a code falls outside even that, the desk is
 * told the measured offset instead of "expired", because at that point the clock
 * is the thing to fix and no amount of refreshing will help.
 */
const CLOCK_SKEW_GRACE_SECONDS = 180;

type QrVerdict =
  | { kind: 'ok'; data: ParsedQr }
  /** Not one of our payloads at all — a short code or a UUID may still follow. */
  | { kind: 'not-ours' }
  | { kind: 'stale'; ageSeconds: number }
  | { kind: 'future'; aheadSeconds: number };

export const validateQR = (qrCode: string): QrVerdict => {
  const data = parseCompactQr(qrCode) ?? parseLegacyQr(qrCode);
  if (!data) return { kind: 'not-ours' };

  const ageMs = Date.now() - data.timestamp;
  if (ageMs < -CLOCK_SKEW_GRACE_SECONDS * 1000) {
    return { kind: 'future', aheadSeconds: Math.round(-ageMs / 1000) };
  }
  if (ageMs > (QR_TTL_SECONDS + CLOCK_SKEW_GRACE_SECONDS) * 1000) {
    return { kind: 'stale', ageSeconds: Math.round(ageMs / 1000) };
  }
  return { kind: 'ok', data };
};

/** "4 minutes" / "40 seconds" — for a message the desk can act on. */
export const describeGap = (seconds: number): string => {
  const s = Math.abs(seconds);
  if (s < 90) return `${s} seconds`;
  return `${Math.round(s / 60)} minutes`;
};


export type Resolved =
  | { member: MemberWithProfile; method: 'qr' | 'manual' }
  /** A coach (0200) — checked in through record_coach_checkin, never as a member visit. */
  | { coach: DoorCoach; method: 'qr' | 'manual' }
  | { error: string };

/**
 * Turns whatever reached the desk into a member, or a sentence saying why not.
 * Three shapes: the member app's rotating QR payload (carries a timestamp), the
 * six-character check-in code the member reads out when the camera won't focus,
 * and a full member UUID pasted from the Members page.
 *
 * Not `.catch(() => null)` on the lookups: that reported a permission error, a
 * dropped connection and an unknown member as the same sentence, which is how a
 * broken lookup can look like a member who does not exist.
 */
export async function resolveCheckInCode(raw: string, members: MemberWithProfile[], coaches: DoorCoach[] = []): Promise<Resolved> {
  const qr = raw.trim();
  const verdict = validateQR(qr);
  if (verdict.kind === 'stale') {
    // Distinguished from a genuine expiry on purpose. Past the grace window the
    // member refreshing again cannot help, so "ask them to refresh" would send
    // the desk round a loop that never terminates.
    return {
      error: verdict.ageSeconds > (QR_TTL_SECONDS + CLOCK_SKEW_GRACE_SECONDS) * 2
        ? `That code was made ${describeGap(verdict.ageSeconds)} ago. If the member just refreshed it, this PC's clock is wrong.`
        : 'That QR code has expired. Ask the member to refresh it.',
    };
  }
  if (verdict.kind === 'future') {
    return { error: `That code is stamped ${describeGap(verdict.aheadSeconds)} in the future — this PC's clock is behind the member's phone.` };
  }
  const lookup = async (id: string): Promise<MemberWithProfile | null | { error: string }> => {
    try {
      return await getMemberByQrCode(id);
    } catch (err) {
      return { error: `Could not look that member up: ${err instanceof Error ? err.message : 'unknown error'}` };
    }
  };
  if (verdict.kind === 'ok' && verdict.data.coach) {
    // `coaches` is empty when the owner has coach check-in off — said so, not "unknown".
    const c = coaches.find((x) => x.id === verdict.data.memberId);
    if (c) return { coach: c, method: 'qr' };
    return { error: coaches.length ? 'That coach code is not for this gym.' : 'That is a coach’s code, and coach check-in is off at this gym.' };
  }
  if (verdict.kind === 'ok') {
    const m = await lookup(verdict.data.memberId);
    if (m && 'error' in m) return m;
    if (!m) return { error: 'That code is valid but no member matches it.' };
    return { member: m, method: 'qr' };
  }
  // Short code — resolved against the roster already in memory rather than with
  // a prefix query, so an ambiguous code is refused outright instead of silently
  // checking in whichever row the database happened to return.
  const typed = normaliseCheckInCode(qr);
  if (typed.length === 6 && /^[0-9a-f]{6}$/.test(typed)) {
    const matches = members.filter((m) => matchesCheckInCode(m.profile.id, typed));
    const coachMatches = coaches.filter((c) => matchesCheckInCode(c.id, typed));
    if (matches.length + coachMatches.length > 1) return { error: 'More than one person has that code — use the search instead.' };
    if (matches.length === 1) return { member: matches[0], method: 'manual' };
    if (coachMatches.length === 1) return { coach: coachMatches[0], method: 'manual' };
    // Not in the roster this page loaded when it opened: a member approved since,
    // or a roster that failed to load. Ask the database before saying no.
    let fresh: MemberWithProfile[];
    try {
      fresh = await getMembersByCheckInCode(typed);
    } catch (err) {
      return { error: `Could not look that code up: ${err instanceof Error ? err.message : 'unknown error'}` };
    }
    if (fresh.length === 1) return { member: fresh[0], method: 'manual' };
    if (fresh.length > 1) return { error: 'More than one member has that code — use the search instead.' };
    return { error: `No member has the code ${typed.toUpperCase()}.` };
  }
  const m = await lookup(qr);
  if (m && 'error' in m) return m;
  if (!m) {
    return {
      error: typed.length > 6
        ? 'No member matches that. Six-character codes go in as-is; anything longer must be a full member ID.'
        : 'No member matches that code.',
    };
  }
  return { member: m, method: 'manual' };
}

export type CheckInResult =
  | { ok: true; points: number | null }
  | { ok: false; message: string; reason: 'duplicate' | 'membership' | 'session' | 'failed' | 'slot' };

/**
 * Writes the check-in after the checks a plain status test gets wrong, then
 * tells the member. Never throws: the caller shows `message`.
 */
export async function performCheckIn(
  member: MemberWithProfile,
  method: 'qr' | 'manual',
  opts: { alreadyInToday: boolean; adminId: string | null; activity?: string; where?: 'desk' | 'kiosk'; picked?: string },
): Promise<CheckInResult> {
  const first = member.profile.first_name;
  if (opts.alreadyInToday) return { ok: false, reason: 'duplicate', message: `${first} already checked in today` };
  const membership = await getCurrentMembership(member.profile.id).catch(() => null);
  // A day pass bought in the app (0194) lets someone in for today, membership or not.
  const dayPass = !membership || !membershipIsUsable(membership.status, membership.expiry_date, membership.never_expires)
    ? await supabase.rpc('member_has_day_pass', { p_member: member.profile.id }).then(({ data }) => data === true, () => false)
    : false;
  if (!membership && !dayPass) return { ok: false, reason: 'membership', message: `${first} has no membership on file` };
  // membershipIsUsable covers the cases a plain status check gets wrong: a
  // *cancelled* membership still admits the member until expiry (they paid for
  // those days), and a *frozen* one doesn't, however far off its expiry is.
  if (!dayPass && membership && !membershipIsUsable(membership.status, membership.expiry_date, membership.never_expires)) {
    return {
      ok: false,
      reason: 'membership',
      message: membership.status === 'frozen' ? `${first}'s membership is frozen` : `${first}'s membership has expired`,
    };
  }
  if (!opts.adminId) {
    // Falling back to the member's own id would file a false audit record: it
    // would read as the member having checked themselves in, which RLS forbids.
    return { ok: false, reason: 'session', message: 'Your admin session could not be verified. Please refresh and try again.' };
  }
  try {
    await recordCheckIn({ memberId: member.profile.id, method, recordedBy: opts.adminId, activity: opts.activity, source: opts.where ?? 'desk' });
  } catch (err) {
    // A Supabase error is a plain object with a message, not an Error — reading
    // only `instanceof Error` hid the database's reason behind "Check-in failed".
    const message = err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
      ? (err as { message: string }).message : 'Check-in failed';
    // The gym's time slots (0259), members-only hours or a full drop-in class (0295) said no: the desk may be
    // allowed to let them in anyway (the database decides); the kiosk never is.
    if (/ slot is (full|for members who booked)/.test(message) || / is not in it\.$/.test(message) || / is full \(\d+ of \d+\)\.$/.test(message)) {
      return { ok: false, reason: 'slot', message };
    }
    return { ok: false, reason: 'failed', message };
  }
  // The balance, at the one moment the desk can act on it. Points are awarded
  // by a trigger on the insert (0051), so this reads after the write. Never
  // allowed to fail the check-in; a failure drops the number rather than 0.
  const points = await getBalance(member.profile.id).catch(() => null);
  // Tell the member too — fire-and-forget, after the record is written: the
  // attendance row is the record and the message is only the alert. 'system',
  // because a check-in confirmation is not a category a member can mute.
  notifyUser({
    userId: member.profile.id,
    type: 'system',
    title: 'Checked in',
    message: opts.where === 'kiosk'
      ? `You checked in at the kiosk and your attendance is logged${opts.activity || opts.picked ? ` as ${opts.activity || opts.picked}` : ''}.`
      : opts.activity || opts.picked
        ? `Your QR code was scanned at the front desk and logged as ${opts.activity || opts.picked}.`
        : 'Your QR code was scanned at the front desk and your attendance is logged.',
    actionUrl: '/member/attendance-history',
  }).catch(() => undefined);
  return { ok: true, points };
}

/**
 * A coach's check-in (0200): their own table, never a member visit — no
 * points, streaks or membership checks. Never throws: the caller shows `message`.
 */
export async function performCoachCheckIn(
  coach: DoorCoach,
  method: 'qr' | 'manual',
  where: 'desk' | 'kiosk',
): Promise<{ ok: true } | { ok: false; message: string; duplicate: boolean }> {
  const first = coach.name.split(' ')[0];
  if (coach.checkedInAt) return { ok: false, duplicate: true, message: `${first} already checked in today` };
  try {
    await recordCoachCheckin(coach.id, method, where);
    return { ok: true };
  } catch (err) {
    const message = err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
      ? (err as { message: string }).message : 'Check-in failed';
    return { ok: false, duplicate: /already checked in/.test(message), message };
  }
}
