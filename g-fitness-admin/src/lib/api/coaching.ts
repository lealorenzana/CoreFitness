import { supabase } from '../supabaseClient';

/**
 * Coaching terms (0181), the gym's side: the owner's choices, the desk's view
 * of every coaching, assigning a coach, and confirming a payment to the gym.
 * Writes are definer functions only; the database's words are the errors.
 */
export type CoachingMode = 'classes' | 'pick_pt' | 'desk_assigns' | 'coach_invites';
export type FeeMode = 'included' | 'gym_priced' | 'trainer_direct';

export interface CoachingSettings { modes: CoachingMode[]; lengths: number[]; feeMode: FeeMode }

export interface CoachingRow {
  id: string; member_id: string; trainer_id: string; kind: 'pt' | 'group'; months: number;
  status: 'invited' | 'requested' | 'awaiting_payment' | 'payment_sent' | 'active' | 'ended' | 'declined' | 'cancelled';
  fee_mode: FeeMode; price: number | null; pay_reference: string | null; starts_on: string | null; ends_on: string | null;
  started_by: 'member' | 'desk' | 'coach'; created_at: string;
  /** 0258: when the coach said yes under 'coach, then desk'; absent before 0258. */
  coach_ok_at?: string | null;
}

/** NULL before 0181: the screens offer nothing. */
export async function getCoachingSettings(): Promise<CoachingSettings | null> {
  const { data, error } = await supabase.rpc('coaching_settings');
  if (error) return null;
  const r = (Array.isArray(data) ? data[0] : data) as { modes: CoachingMode[]; lengths: number[]; fee_mode: FeeMode } | undefined;
  return r ? { modes: r.modes ?? [], lengths: r.lengths ?? [1, 3, 6], feeMode: r.fee_mode ?? 'included' } : null;
}

const rpc = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};

export const saveCoachingSettings = (s: CoachingSettings) =>
  rpc('set_coaching_settings', { p_modes: s.modes, p_lengths: s.lengths, p_fee_mode: s.feeMode });
export const setCoachingPrice = (kind: 'pt' | 'group', months: number, price: number | null) =>
  rpc('set_coaching_price', { p_kind: kind, p_months: months, p_price: price });
export const assignCoaching = (memberId: string, trainerId: string, months: number) =>
  rpc('assign_coaching', { p_member: memberId, p_trainer: trainerId, p_months: months, p_price: null }) as Promise<string>;
export const confirmCoachingPayment = (id: string, received: boolean, method: string | null) =>
  rpc('confirm_coaching_payment', { p_id: id, p_received: received, p_method: method });
export const endCoaching = (id: string, reason: string | null) => rpc('end_coaching', { p_id: id, p_reason: reason });
/** The desk's answer to a member's pick of a coach (0258). A price only under 'paid to the coach' when the coach set none. */
export const deskDecideCoaching = (id: string, accept: boolean, price: number | null = null) =>
  rpc('desk_decide_coaching', { p_id: id, p_accept: accept, p_price: price });
export type CoachingApproval = 'coach' | 'desk' | 'coach_desk';
/** Who approves a member's pick (0258); 'coach' before it is live — today's behaviour. */
export async function coachingApproval(): Promise<CoachingApproval> {
  const { data, error } = await supabase.rpc('my_coaching_approval');
  return !error && (data === 'desk' || data === 'coach_desk') ? data : 'coach';
}
export const coachingSweep = () => supabase.rpc('coaching_sweep').then(() => undefined, () => undefined);

/** 0308: a package counts as paid once it had a price and was confirmed, or the member says they sent it. */
export const coachingIsPaid = (r: Pick<CoachingRow, 'status' | 'price'>) =>
  r.status === 'payment_sent' || (r.status === 'active' && Number(r.price ?? 0) > 0);

export interface CancelRequest {
  id: string; coachingId: string; memberId: string; memberName: string; trainerId: string; trainerName: string;
  months: number; price: number | null; feeMode: FeeMode; coachingStatus: CoachingRow['status']; askedBy: 'member' | 'desk';
  reason: string; note: string | null; status: 'pending' | 'approved' | 'declined' | 'withdrawn';
  quote: number | null; refundAmount: number | null; refundBy: 'gym' | 'coach' | null; refundReturnedAt: string | null;
  decidedAt: string | null; decisionNote: string | null; createdAt: string;
}
/** Every cancel ask at this gym (0308), pending first then newest. Null when it could not be read (or before 0308). */
export async function cancelRequests(coachingId?: string): Promise<CancelRequest[] | null> {
  const { data, error } = await supabase.rpc('coaching_cancel_requests_list', { p_coaching: coachingId ?? null });
  if (error) return null;
  const n = (v: unknown) => (v == null ? null : Number(v));
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: r.id as string, coachingId: r.coaching_id as string, memberId: r.member_id as string, memberName: (r.member_name as string) ?? 'Member',
    trainerId: r.trainer_id as string, trainerName: (r.trainer_name as string) ?? 'Coach', months: Number(r.months), price: n(r.price),
    feeMode: r.fee_mode as FeeMode, coachingStatus: r.coaching_status as CoachingRow['status'], askedBy: r.asked_by as 'member' | 'desk',
    reason: r.reason_label as string, note: (r.note as string | null) ?? null, status: r.status as CancelRequest['status'],
    quote: n(r.quote), refundAmount: n(r.refund_amount), refundBy: (r.refund_by as 'gym' | 'coach' | null) ?? null,
    refundReturnedAt: (r.refund_returned_at as string | null) ?? null, decidedAt: (r.decided_at as string | null) ?? null,
    decisionNote: (r.decision_note as string | null) ?? null, createdAt: r.created_at as string,
  }));
}
/** Approve (with the refund to give back) or decline (a note is required) a member's ask to cancel a paid package. */
export const decideCoachingCancel = (requestId: string, approve: boolean, refund: number | null, note: string | null) =>
  rpc('decide_coaching_cancel', { p_request: requestId, p_approve: approve, p_refund: refund, p_note: note?.trim() || null });
/** The desk ends a paid package itself, recording the refund decision in the same step. */
export const deskEndCoaching = (id: string, refund: number, note: string | null) =>
  rpc('desk_end_coaching', { p_id: id, p_refund: refund, p_note: note?.trim() || null });
/** The owner's switch (0308): may a member on a package also book single sessions with other coaches? Off before 0308. */
export async function packageSingleSessions(): Promise<boolean> {
  const { data, error } = await supabase.rpc('package_single_sessions');
  return !error && data === true;
}
export const setPackageSingleSessions = (on: boolean) => rpc('set_package_single_sessions', { p_on: on });

export async function coachingPrices(): Promise<{ kind: 'pt' | 'group'; months: number; price: number }[]> {
  const { data, error } = await supabase.from('coaching_prices').select('kind, months, price');
  if (error) return [];
  return ((data ?? []) as { kind: 'pt' | 'group'; months: number; price: number | string }[]).map((r) => ({ ...r, price: Number(r.price) }));
}

/** Every coaching at the gym, newest first. NULL on a failed read. */
export async function listCoachings(): Promise<CoachingRow[] | null> {
  const cols = 'id, member_id, trainer_id, kind, months, status, fee_mode, price, pay_reference, starts_on, ends_on, started_by, created_at';
  const read = (sel: string) => supabase.from('coachings').select(sel).order('created_at', { ascending: false }).limit(300);
  let res = await read(`${cols}, coach_ok_at`);
  // Before 0258 there is no coach_ok_at: the same list without it.
  if (res.error) res = await read(cols);
  const { data, error } = res;
  if (error) return null;
  return ((data ?? []) as unknown as CoachingRow[]).map((r) => ({ ...r, price: r.price == null ? null : Number(r.price) }));
}

/** One member's open or latest coaching, for the drawer. */
export async function memberCoaching(memberId: string): Promise<CoachingRow | null> {
  const { data, error } = await supabase.from('coachings')
    .select('id, member_id, trainer_id, kind, months, status, fee_mode, price, pay_reference, starts_on, ends_on, started_by, created_at')
    .eq('member_id', memberId).in('status', ['active', 'awaiting_payment', 'payment_sent', 'requested', 'invited'])
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error || !data) return null;
  return data as CoachingRow;
}

export const MODE_WORDS: Record<CoachingMode, { title: string; blurb: string }> = {
  classes: { title: 'Timetable classes', blurb: 'Members book seats in your classes.' },
  pick_pt: { title: 'Members pick a coach', blurb: 'From a coach’s profile, a package for a length you offer.' },
  desk_assigns: { title: 'The desk assigns a coach', blurb: 'You or the front desk pick the coach for a member.' },
  coach_invites: { title: 'Coaches invite trainees', blurb: 'A coach offers to coach a member, who accepts.' },
};

export const STATUS_WORDS: Record<CoachingRow['status'], string> = {
  invited: 'Offered by the coach', requested: 'Waiting for the coach', awaiting_payment: 'Waiting for payment',
  payment_sent: 'Payment sent', active: 'Active', ended: 'Ended', declined: 'Declined', cancelled: 'Cancelled',
};
