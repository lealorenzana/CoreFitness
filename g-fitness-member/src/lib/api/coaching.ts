import { supabase } from '../supabaseClient';
import type { MealDay } from './mealPlans';

/**
 * A coaching term (0181): a member and a coach, for a length the member chose.
 * Every write goes through a definer function — the tables have no write
 * policy — so these are thin calls, and the database's words come back as the
 * error a screen shows.
 */
export type CoachingMode = 'classes' | 'pick_pt' | 'pick_group' | 'desk_assigns' | 'coach_invites';
export type FeeMode = 'included' | 'gym_priced' | 'trainer_direct';
export type CoachingStatus = 'invited' | 'requested' | 'awaiting_payment' | 'payment_sent' | 'active' | 'ended' | 'declined' | 'cancelled';

export interface CoachingSettings { modes: CoachingMode[]; lengths: number[]; feeMode: FeeMode }

export interface Coaching {
  id: string;
  memberId: string; memberName: string; memberPhoto: string | null;
  trainerId: string; trainerName: string; trainerPhoto: string | null;
  kind: 'pt' | 'group';
  roomId: string | null;
  months: number;
  status: CoachingStatus;
  feeMode: FeeMode;
  price: number | null;
  payReference: string | null;
  paySentAt: string | null;
  startsOn: string | null;
  endsOn: string | null;
  startedBy: 'member' | 'desk' | 'coach';
  createdAt: string;
  standin: { id: string; trainerId: string; name: string; from: string; to: string } | null;
  groupCode: string | null;
  /** Who is reading: the member, their coach, or a stand-in. */
  iAm: 'member' | 'coach' | 'standin';
  /** 0258: when the coach said yes under 'coach, then desk' — the desk confirms next. Null before 0258. */
  coachOkAt: string | null;
}

export interface TrainerPaymentMethod {
  id: string; trainerId: string; kind: 'gcash' | 'maya' | 'bank' | 'other'; label: string;
  accountName: string | null; accountNumber: string | null; qrUrl: string | null; active: boolean;
}

export const OPEN_STATUSES: CoachingStatus[] = ['invited', 'requested', 'awaiting_payment', 'payment_sent', 'active'];

/** Prefer a running package over a newer request; closed terms are history. */
export function currentMemberCoaching(list: Coaching[]): Coaching | null {
  return list.filter(c => c.iAm === 'member' && OPEN_STATUSES.includes(c.status))
    .sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
}

/** NULL before 0181 — the screens then offer nothing new. */
export async function getCoachingSettings(): Promise<CoachingSettings | null> {
  const { data, error } = await supabase.rpc('coaching_settings');
  if (error) return null;
  const r = (Array.isArray(data) ? data[0] : data) as { modes: CoachingMode[]; lengths: number[]; fee_mode: FeeMode } | undefined;
  if (!r) return null;
  return { modes: r.modes ?? [], lengths: r.lengths ?? [1, 3, 6], feeMode: r.fee_mode ?? 'included' };
}

/** NULL on a failed read, so a screen can say so instead of "no coach". */
/** Packages waiting on this coach (simplify, 2026-10-28): asked for, or paid to the coach and to check. */
/** Who approves a member's pick of a coach (0258); 'coach' before it is live — the old behaviour. */
export type CoachingApproval = 'coach' | 'desk' | 'coach_desk';
export async function coachingApproval(): Promise<CoachingApproval> {
  const { data, error } = await supabase.rpc('my_coaching_approval');
  return !error && (data === 'desk' || data === 'coach_desk') ? data : 'coach';
}
/** A package ask the coach answers (0258): not when the desk decides, and not again after their own yes. */
export const coachAnswers = (c: Coaching, approval: CoachingApproval) =>
  c.iAm === 'coach' && c.status === 'requested' && approval !== 'desk' && !c.coachOkAt;

export async function loadPackageAsks(): Promise<Coaching[]> {
  const [list, approval] = await Promise.all([myCoachings(), coachingApproval()]);
  return (list ?? []).filter((c) => coachAnswers(c, approval)
    || (c.iAm === 'coach' && c.status === 'payment_sent' && c.feeMode === 'trainer_direct'));
}

export async function myCoachings(): Promise<Coaching[] | null> {
  const { data, error } = await supabase.rpc('my_coachings');
  if (error) return null;
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string,
    memberId: r.member_id as string, memberName: (r.member_name as string) ?? 'Member', memberPhoto: (r.member_photo as string | null) ?? null,
    trainerId: r.trainer_id as string, trainerName: (r.trainer_name as string) ?? 'Coach', trainerPhoto: (r.trainer_photo as string | null) ?? null,
    kind: r.kind as 'pt' | 'group',
    roomId: (r.room_id as string | null) ?? null,
    months: Number(r.months),
    status: r.status as CoachingStatus,
    feeMode: r.fee_mode as FeeMode,
    price: r.price == null ? null : Number(r.price),
    payReference: (r.pay_reference as string | null) ?? null,
    paySentAt: (r.pay_sent_at as string | null) ?? null,
    startsOn: (r.starts_on as string | null) ?? null,
    endsOn: (r.ends_on as string | null) ?? null,
    startedBy: r.started_by as 'member' | 'desk' | 'coach',
    createdAt: r.created_at as string,
    standin: r.standin_id ? { id: r.standin_id as string, trainerId: r.standin_trainer_id as string, name: r.standin_name as string,
      from: r.standin_from as string, to: r.standin_to as string } : null,
    groupCode: (r.group_code as string | null) ?? null,
    iAm: r.i_am as 'member' | 'coach' | 'standin',
    coachOkAt: (r.coach_ok_at as string | null) ?? null,
  }));
}

const call = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};

export const requestCoaching = (trainerId: string, kind: 'pt' | 'group', months: number, code?: string | null) =>
  call('request_coaching', { p_trainer: trainerId, p_kind: kind, p_months: months, p_code: code ?? null }) as Promise<string>;
export const respondCoaching = (id: string, accept: boolean, price?: number | null) =>
  call('respond_coaching', { p_id: id, p_accept: accept, p_price: price ?? null }) as Promise<string>;
export const inviteCoaching = (memberId: string, months: number, price?: number | null) =>
  call('invite_coaching', { p_member: memberId, p_months: months, p_price: price ?? null }) as Promise<string>;
export const submitCoachingPayment = (id: string, reference: string, proof?: string | null) =>
  proof === undefined ? call('submit_coaching_payment', { p_id: id, p_reference: reference })
    : call('submit_coaching_payment_with_receipt', { p_id: id, p_reference: reference, p_proof: proof });
export const confirmCoachingPayment = (id: string, received: boolean) =>
  call('confirm_coaching_payment', { p_id: id, p_received: received, p_method: null });
export const endCoaching = (id: string, reason?: string | null) =>
  call('end_coaching', { p_id: id, p_reason: reason ?? null });

/** 0308: a package counts as paid once it had a price and was confirmed; before that the member cancels at once. */
export const coachingIsPaid = (c: Coaching) => c.status === 'payment_sent' || (c.status === 'active' && (c.price ?? 0) > 0);
/** Unpaid (or free) and still open: cancelled at once, with one of the gym's reasons. */
export const memberCancelCoaching = (id: string, reason: string, note?: string | null) =>
  call('member_cancel_coaching', { p_id: id, p_reason: reason, p_note: note?.trim() || null }) as Promise<string>;
/** Paid: the member asks, the owner or desk reviews the refund. */
export const requestCoachingCancel = (id: string, reason: string, note?: string | null) =>
  call('request_coaching_cancel', { p_id: id, p_reason: reason, p_note: note?.trim() || null }) as Promise<string>;
export const withdrawCoachingCancel = (requestId: string) => call('withdraw_coaching_cancel', { p_request: requestId });
export const coachRefundReturned = (requestId: string) => call('coach_refund_returned', { p_request: requestId });

export interface CancelRequest {
  id: string; coachingId: string; memberId: string; memberName: string; trainerId: string; trainerName: string;
  months: number; price: number | null; feeMode: FeeMode; coachingStatus: CoachingStatus; askedBy: 'member' | 'desk';
  reason: string; note: string | null; status: 'pending' | 'approved' | 'declined' | 'withdrawn';
  quote: number | null; refundAmount: number | null; refundBy: 'gym' | 'coach' | null; refundReturnedAt: string | null;
  decidedAt: string | null; decisionNote: string | null; createdAt: string;
}
/** The requests this person may see (0308): the member their own, a coach their trainees'. Empty before 0308. */
export async function cancelRequests(coachingId?: string): Promise<CancelRequest[]> {
  const { data, error } = await supabase.rpc('coaching_cancel_requests_list', { p_coaching: coachingId ?? null });
  if (error) return [];
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, coachingId: r.coaching_id as string, memberId: r.member_id as string, memberName: (r.member_name as string) ?? 'Member',
    trainerId: r.trainer_id as string, trainerName: (r.trainer_name as string) ?? 'Coach', months: Number(r.months),
    price: r.price == null ? null : Number(r.price), feeMode: r.fee_mode as FeeMode, coachingStatus: r.coaching_status as CoachingStatus,
    askedBy: r.asked_by as 'member' | 'desk', reason: r.reason_label as string, note: (r.note as string | null) ?? null,
    status: r.status as CancelRequest['status'], quote: r.quote == null ? null : Number(r.quote),
    refundAmount: r.refund_amount == null ? null : Number(r.refund_amount), refundBy: (r.refund_by as 'gym' | 'coach' | null) ?? null,
    refundReturnedAt: (r.refund_returned_at as string | null) ?? null, decidedAt: (r.decided_at as string | null) ?? null,
    decisionNote: (r.decision_note as string | null) ?? null, createdAt: r.created_at as string,
  }));
}
/** The owner's switch (0308): may a member on a package also book single sessions with other coaches? */
export async function packageSingleSessions(): Promise<boolean> {
  const { data, error } = await supabase.rpc('package_single_sessions');
  return !error && data === true;
}

export const setCoachingStandin = (id: string, trainerId: string, from: string, to: string) =>
  call('set_coaching_standin', { p_id: id, p_trainer: trainerId, p_from: from, p_to: to });

/** Ends terms whose date has passed (0181). Page load; failure is silent. */
export async function coachingSweep(): Promise<void> {
  await supabase.rpc('coaching_sweep').then(() => undefined, () => undefined);
}

/** The gym's price for each kind × length (gym_priced). */
export async function coachingPrices(): Promise<{ kind: 'pt' | 'group'; months: number; price: number }[]> {
  const { data, error } = await supabase.from('coaching_prices').select('kind, months, price');
  if (error) return [];
  return ((data ?? []) as { kind: 'pt' | 'group'; months: number; price: number | string }[]).map((r) => ({ ...r, price: Number(r.price) }));
}

const toMethod = (r: Record<string, unknown>): TrainerPaymentMethod => ({
  id: r.id as string, trainerId: r.trainer_id as string, kind: r.kind as TrainerPaymentMethod['kind'], label: r.label as string,
  accountName: (r.account_name as string | null) ?? null, accountNumber: (r.account_number as string | null) ?? null,
  qrUrl: (r.qr_url as string | null) ?? null, active: !!r.active,
});

/** How to pay a coach directly (trainer_direct). */
export async function trainerPaymentMethods(trainerId: string): Promise<TrainerPaymentMethod[]> {
  const { data, error } = await supabase.from('trainer_payment_methods').select('*')
    .eq('trainer_id', trainerId).eq('active', true).order('created_at');
  if (error) return [];
  return ((data ?? []) as Record<string, unknown>[]).map(toMethod);
}

export async function addPaymentMethod(m: { kind: TrainerPaymentMethod['kind']; label: string; accountName: string | null; accountNumber: string | null; qrUrl: string | null }): Promise<void> {
  const { error } = await supabase.from('trainer_payment_methods').insert({
    kind: m.kind, label: m.label, account_name: m.accountName, account_number: m.accountNumber, qr_url: m.qrUrl,
  });
  if (error) throw new Error(error.message);
}

export async function removePaymentMethod(id: string): Promise<void> {
  const { data, error } = await supabase.from('trainer_payment_methods').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error('That could not be removed.');
}

export const STATUS_WORDS: Record<CoachingStatus, string> = {
  invited: 'Offered to you', requested: 'Waiting for the coach', awaiting_payment: 'Waiting for payment',
  payment_sent: 'Payment sent', active: 'Active', ended: 'Ended', declined: 'Declined', cancelled: 'Cancelled',
};

export const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const monthsLabel = (m: number) => `${m} month${m === 1 ? '' : 's'}`;

/** A coach may add or replace their own payment QR without deleting the account. */
export async function setPaymentMethodQr(id: string, qrUrl: string | null): Promise<void> {
  const { data, error } = await supabase.from('trainer_payment_methods').update({ qr_url: qrUrl }).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('The payment method could not be updated. Reload and try again.');
}

/** A finished package (0312), read only, for its member or its coach. Null when not theirs, not finished, or before 0312. */
export interface PastPackage {
  id: string; kind: 'pt' | 'group'; status: 'ended' | 'cancelled'; months: number; room_id: string | null;
  member_id: string; member: string; trainer_id: string; trainer: string;
  starts_on: string | null; ends_on: string | null; ended_at: string | null; end_reason: string | null;
  /** The package's window: the room and chat show only what falls between these. */
  from: string; to: string;
  cancel: { asked_by: 'member' | 'desk'; reason: string; note: string | null; status: 'approved' | 'declined';
    refund_amount: number | null; refund_by: 'gym' | 'coach' | null; refund_returned_at: string | null;
    decided_at: string | null; decision_note: string | null } | null;
  sessions: { id: string; starts_at: string; minutes: number; attended: 'came' | 'no_show' | null }[];
  meal_plan: { days: MealDay[]; note: string | null; updated_at: string; coach: string | null; numbers: boolean } | null;
}
export async function pastPackage(id: string): Promise<PastPackage | null> {
  const { data, error } = await supabase.rpc('past_package', { p_coaching: id });
  if (error) throw new Error(error.message);
  return data as PastPackage | null;
}
