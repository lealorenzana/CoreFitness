import { assertWrote } from './mutate';
import { supabase } from '../supabaseClient';
import type { MembershipRow, MembershipStatus, MembershipPlanRow } from '../../types/db';

export interface MembershipWithPlan extends MembershipRow {
  membership_plans: MembershipPlanRow;
}

/** Most recent membership row for a member (a member may have a history of past memberships). */
export async function getCurrentMembership(memberId: string): Promise<MembershipWithPlan | null> {
  const { data, error } = await supabase
    .from('memberships')
    .select('*, membership_plans(*)')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as MembershipWithPlan | null;
}

/**
 * Newest first. Callers reduce this to "the member's current membership", and
 * without an explicit order Postgres is free to return renewals in any order —
 * which would let a payment activate an old expired row instead of the live one.
 */
export async function listMemberships(): Promise<MembershipWithPlan[]> {
  const { data, error } = await supabase
    .from('memberships')
    .select('*, membership_plans(*)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as MembershipWithPlan[];
}

/**
 * One member's memberships, newest first — the renewal history behind the single
 * "current membership" the roster shows. A member who has renewed four times has
 * four rows, and which plan they were on last year is a question the front desk
 * gets asked.
 */
export async function listMemberMemberships(memberId: string): Promise<MembershipWithPlan[]> {
  const { data, error } = await supabase
    .from('memberships')
    .select('*, membership_plans(*)')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as MembershipWithPlan[];
}

/**
 * Currently unused — activation goes through `recordPayment`, which is also the
 * only thing that sets `never_expires` from the plan. If you ever activate a
 * membership through here instead, set that flag too, or a lifetime plan gets
 * an expiry of null meaning "not activated" rather than "never runs out".
 */
export async function updateMembershipStatus(
  id: string,
  status: MembershipStatus,
  expiryDate?: string
): Promise<void> {
  const updates: Partial<MembershipRow> = { status };
  if (expiryDate) updates.expiry_date = expiryDate;
  const { data, error } = await supabase
    .from('memberships').update(updates).eq('id', id)
    .select('id');
  if (error) throw error;
  assertWrote(data, 'That membership could not be updated. Someone may have changed it first.');
}

/** Local calendar date as YYYY-MM-DD. Never toISOString() — that shifts to UTC. */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Suspends a membership without burning the days already paid for (0017).
 *
 * Front-desk action, not self-serve: a member who could freeze themselves would
 * freeze on the day they were about to expire and hold the membership
 * indefinitely. Freezing on request — injury, travel, working away — is a
 * conversation, and like every other staff power it is recorded and reversible.
 */
export interface MembershipActionDetail {
  memberId: string;
  /** Required by the database for a freeze or a cancel — see 0057's trigger. */
  reason: string;
  /** Recorded even when false: "we never discussed it" and "they said no" are
   *  different facts, and the second one is the useful one three weeks later. */
  refundRequested?: boolean;
  refundNote?: string;
  /** What the policy quoted at the time (0073). Copied onto the event rather
   *  than joined to `refund_rules`, so editing the rules next year cannot
   *  rewrite what a member was told this year. */
  refundPercent?: number | null;
  refundAmount?: number | null;
  refundRule?: string | null;
}

/**
 * How many freezes this member has had in the current calendar month.
 *
 * A calendar month, not a rolling 30 days: "twice a month" is what the gym
 * says to members, and a rolling window would refuse a freeze on the 1st
 * because of one on the 3rd of the month before.
 *
 * Returns 0 on failure rather than throwing — this only drives the counter and
 * a disabled button. The limit itself is a trigger, so a wrong number here
 * cannot let anyone past it.
 */
export async function freezesThisMonth(memberId: string): Promise<number> {
  const { data, error } = await supabase.rpc('freezes_this_month', { p_member: memberId });
  if (error) return 0;
  return Number(data ?? 0);
}

/**
 * Days already spent frozen in the rolling year, and the gym's ceiling.
 *
 * 0070 added `max_freeze_days_per_year` (60 by default) and
 * `frozen_days_last_year()`, and for a while **nothing read either of them** —
 * a limit that exists only in the schema is a limit nobody is subject to and
 * nobody can appeal. This is the reader.
 *
 * It is deliberately *shown, not enforced*. The monthly count has a trigger
 * behind it; this one does not, because a two-week freeze that tips a member
 * over 60 days is a conversation at the desk rather than a refusal a member
 * cannot argue with. The dialog says as much, so nobody mistakes the number
 * for a boundary.
 *
 * Both halves return `null` on failure rather than 0. `freezesThisMonth` can
 * afford to guess 0 because a trigger catches a wrong guess; here a 0 would be
 * the screen telling the desk "no days used this year" on no evidence at all.
 */
export interface FreezeAllowance {
  /** Days frozen in the last rolling year, or null if the read failed. */
  usedDays: number | null;
  /** The gym's yearly ceiling, or null if the setting could not be read. */
  ceilingDays: number | null;
}

export async function freezeAllowance(memberId: string): Promise<FreezeAllowance> {
  const [used, settings] = await Promise.all([
    supabase.rpc('frozen_days_last_year', { p_member: memberId }),
    supabase
      .from('gym_settings')
      .select('max_freeze_days_per_year')
      .eq('id', true)
      .maybeSingle(),
  ]);

  return {
    usedDays: used.error || used.data == null ? null : Number(used.data),
    ceilingDays: settings.error ? null : numberOrNull(settings.data?.max_freeze_days_per_year),
  };
}

/** NULL stays NULL — a missing setting is not the number zero. */
function numberOrNull(value: unknown): number | null {
  return value == null ? null : Number(value);
}

/** The freeze/cancel history the drawer shows, newest first. */
export interface MembershipEventRow {
  id: string;
  kind: 'freeze' | 'unfreeze' | 'cancel' | 'transfer';
  reason: string | null;
  refund_requested: boolean;
  refund_note: string | null;
  created_at: string;
}

export async function listMembershipEvents(memberId: string): Promise<MembershipEventRow[]> {
  const { data, error } = await supabase
    .from('membership_events')
    .select('id, kind, reason, refund_requested, refund_note, created_at')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as MembershipEventRow[];
}

/**
 * Suspends a membership without burning the days already paid for (0017).
 *
 * Front-desk action, not self-serve: a member who could freeze themselves would
 * freeze on the day they were about to expire and hold the membership
 * indefinitely. Freezing on request — injury, travel, working away — is a
 * conversation, and like every other staff power it is recorded and reversible.
 *
 * ## The record is written first, on purpose
 *
 * 0057's trigger enforces both the reason and the twice-a-month limit, and it
 * can only do that on the `membership_events` insert. Writing the status first
 * would freeze the membership and *then* discover the limit was reached,
 * leaving a member frozen with no record of why — the exact state this feature
 * exists to prevent. If the insert is refused, nothing has changed yet.
 */
export async function freezeMembership(id: string, detail: MembershipActionDetail): Promise<void> {
  const { error: logError } = await supabase.from('membership_events').insert({
    membership_id: id,
    member_id: detail.memberId,
    kind: 'freeze',
    reason: detail.reason.trim(),
    refund_requested: detail.refundRequested ?? false,
    refund_note: detail.refundNote?.trim() || null,
  });
  // Surfaced as-is: the database's messages here are written to be read out
  // loud at a desk ("already been frozen twice this month").
  if (logError) throw logError;

  const { data, error } = await supabase
    .from('memberships')
    .update({ status: 'frozen', frozen_at: today() })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  assertWrote(data, 'The freeze was recorded but the membership did not change. Please refresh and check.');
}

/**
 * Resumes a frozen membership, pushing expiry out by the length of the freeze.
 *
 * The credit is computed from `frozen_at` rather than trusted from the caller,
 * so it cannot be inflated. A row somehow frozen without a date gets no credit
 * rather than an arbitrary one.
 */
export async function unfreezeMembership(membership: MembershipRow): Promise<void> {
  const frozenDays =
    membership.frozen_at == null
      ? 0
      : Math.max(
          0,
          Math.round(
            (new Date(`${today()}T00:00:00`).getTime() - new Date(`${membership.frozen_at}T00:00:00`).getTime()) /
              86_400_000
          )
        );

  const updates: Partial<MembershipRow> = { status: 'active', frozen_at: null };
  if (membership.expiry_date) updates.expiry_date = addDays(membership.expiry_date, frozenDays);

  const { data, error } = await supabase
    .from('memberships').update(updates).eq('id', membership.id)
    .select('id');
  if (error) throw error;
  assertWrote(data, 'That membership could not be resumed. Please refresh and try again.');

  // Logged after the fact, and never allowed to fail the resume: a member whose
  // membership is already active again must not be told the action failed
  // because a history row did not write. An unfreeze needs no reason (0057).
  await supabase.from('membership_events').insert({
    membership_id: membership.id,
    member_id: membership.member_id,
    kind: 'unfreeze',
    reason: frozenDays > 0 ? `Resumed after ${frozenDays} day${frozenDays === 1 ? '' : 's'}` : 'Resumed',
  });
}

/**
 * Stops the membership renewing, but leaves `expiry_date` alone.
 *
 * The member paid cash up front and there is no refund mechanism, so taking
 * away days they've already bought would simply be keeping their money. They
 * keep access until expiry; `membership_is_usable()` in 0017 encodes the same
 * rule server-side.
 */
export async function cancelMembership(id: string, detail: MembershipActionDetail): Promise<void> {
  // Same order as the freeze, for the same reason: the reason requirement is a
  // trigger on this insert, so it has to run before the membership changes.
  const { error: logError } = await supabase.from('membership_events').insert({
    membership_id: id,
    member_id: detail.memberId,
    kind: 'cancel',
    reason: detail.reason.trim(),
    refund_requested: detail.refundRequested ?? false,
    refund_note: detail.refundNote?.trim() || null,
    refund_percent: detail.refundPercent ?? null,
    refund_amount: detail.refundAmount ?? null,
    refund_rule: detail.refundRule ?? null,
  });
  if (logError) throw logError;

  const { data, error } = await supabase
    .from('memberships')
    .update({ status: 'cancelled', frozen_at: null })
    .eq('id', id)
    .select('id');
  if (error) throw error;
  assertWrote(data, 'That membership could not be cancelled. Please refresh and try again.');
}

/**
 * Mirrors membership_is_usable() in 0024 — keep the two in step.
 *
 * Two things are easy to get wrong here:
 *
 *  - `neverExpires` is not the same as a null expiry date. A pending
 *    registration also has no expiry date and must stay unusable; only the flag
 *    grants access without one.
 *  - `cancelled` gets no lifetime exemption. Cancelling honours days already
 *    paid for, and a non-expiring plan has none, so cancelling one ends access
 *    immediately — otherwise Cancel would be a button that does nothing.
 */
export function membershipIsUsable(
  status: MembershipStatus,
  expiryDate: string | null,
  neverExpires: boolean
): boolean {
  const withinTerm = expiryDate != null && expiryDate >= today();
  if (status === 'active') return neverExpires || withinTerm;
  if (status === 'cancelled') return withinTerm;
  return false;
}

/**
 * Moves a member onto a different plan.
 *
 * Until this existed there was no way to change a plan at all: `plan_id` was
 * written once when the member was created and never again, so a Free Access
 * member could never actually become Premium no matter what either app showed
 * them. The member app has always listed the plans; the upgrade simply had
 * nowhere to land.
 *
 * `.select()` is not decoration. A zero-row UPDATE — wrong id, or a row RLS
 * hides — reports success and writes nothing, which is how "Recalled" and
 * "Removed" both used to lie on other screens. `RETURNING` plus a row count is
 * the only way to tell the two apart.
 *
 * This does **not** set status or expiry. Recording the payment is what
 * activates a membership and computes its term from the new plan's
 * `duration_days`, and keeping that in one place is what stops a plan change
 * quietly granting access nobody paid for.
 */
export async function changeMembershipPlan(membershipId: string, planId: string): Promise<void> {
  const { data, error } = await supabase
    .from('memberships')
    .update({ plan_id: planId })
    .eq('id', membershipId)
    .select('id');
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error('That membership could not be updated. Refresh and try again.');
  }
}
