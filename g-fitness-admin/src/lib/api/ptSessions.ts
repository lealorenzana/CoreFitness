import { assertWrote } from './mutate';
import { supabase } from '../supabaseClient';
import type { BookingStatus } from '../../types/db';

/**
 * 1-on-1 personal training (migration 0015).
 *
 * Separate from `classes`/`bookings` on purpose: a class has a roster and a
 * capacity, a PT session has exactly one member. Routing PT through classes
 * would mean capacity-1 classes, and every "how full is this class" query would
 * quietly count PT sessions too.
 */
export interface PtSessionRow {
  id: string;
  trainer_id: string;
  member_id: string;
  starts_at: string;
  duration_minutes: number;
  status: BookingStatus;
  notes: string | null;
  requested_at: string;
  approved_at: string | null;
  approved_by: string | null;
  /** Who decided and in what capacity (0071). NULL before a decision, and on
   *  rows decided before that column existed — which are different from "the
   *  desk decided" and must not be rendered as it. 'system' is an automatic
   *  expiry: nobody decided, the start time passed. */
  decided_by: string | null;
  decided_by_role: 'admin' | 'staff' | 'trainer' | 'system' | null;
  decided_at: string | null;
  /** Under "coach, then desk" (0180): the coach who accepted, and when. */
  coach_ok_by?: string | null;
  coach_ok_at?: string | null;
  /** The payment covering this session (0070). Optional in the type as well as
   *  nullable in the column: `select('*')` omits the key entirely until that
   *  migration is pasted, and `undefined` there means "cannot tell", which the
   *  screens must not render as "unpaid". */
  payment_id?: string | null;
  created_at: string;
  /** 0260: came / no-show (null = not marked), a member's late cancel, and the weekly repeat it belongs to. */
  attended?: 'came' | 'no_show' | null;
  attended_by?: string | null;
  attended_by_role?: string | null;
  late_cancel?: boolean;
  repeat_id?: string | null;
}

export async function listPtSessions(): Promise<PtSessionRow[]> {
  const { data, error } = await supabase
    .from('pt_sessions')
    .select('*')
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function listTrainerPtSessions(trainerId: string): Promise<PtSessionRow[]> {
  const { data, error } = await supabase
    .from('pt_sessions')
    .select('*')
    .eq('trainer_id', trainerId)
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function listMemberPtSessions(memberId: string): Promise<PtSessionRow[]> {
  const { data, error } = await supabase
    .from('pt_sessions')
    .select('*')
    .eq('member_id', memberId)
    .order('starts_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * Requests a session. Starts 'pending' — approval is a front-desk action, per
 * the decision that trainers see requests but don't confirm them.
 *
 * A partial unique index on (trainer_id, starts_at) enforces no double-booking
 * server-side, so a race between two members picking the same slot fails at the
 * database rather than quietly overbooking the trainer. That surfaces here as a
 * duplicate-key error (23505), rewritten into something a receptionist can read.
 */
export async function requestPtSession(input: {
  trainerId: string;
  memberId: string;
  startsAt: string;
  durationMinutes?: number;
  notes?: string;
}): Promise<PtSessionRow> {
  const { data, error } = await supabase
    .from('pt_sessions')
    .insert({
      trainer_id: input.trainerId,
      member_id: input.memberId,
      starts_at: input.startsAt,
      duration_minutes: input.durationMinutes ?? 60,
      notes: input.notes ?? null,
      status: 'pending',
    })
    .select()
    .single();
  if (error) {
    if (error.code === '23505') {
      throw new Error('That slot has just been taken. Please pick another time.');
    }
    throw error;
  }
  return data;
}

/** Front desk only per RLS (pt_sessions_update_frontdesk). */
export async function setPtSessionStatus(
  id: string,
  status: Extract<BookingStatus, 'approved' | 'rejected' | 'cancelled'>
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  const updates: Partial<PtSessionRow> = { status };
  if (status === 'approved') {
    updates.approved_at = new Date().toISOString();
    updates.approved_by = user?.id ?? null;
  }
  const { data: rows, error: error } = await supabase
    .from('pt_sessions').update(updates).eq('id', id)
    .select('id');
  if (error) throw error;
  assertWrote(rows, 'That request could not be updated — it may already have been decided.');
}

/** A member may withdraw their own request while it's still pending. */
export async function cancelPtSession(id: string): Promise<void> {
  const { data: data, error: error } = await supabase
    .from('pt_sessions').delete().eq('id', id)
    .select('id');
  if (error) throw error;
  assertWrote(data, 'That request could not be withdrawn — it may already have been approved.');
}

/**
 * The desk books a 1-on-1 for a member (pt_sessions_insert_frontdesk): confirmed
 * at once — the desk deciding is the decision. Clashes with the coach's other
 * sessions or the member's other bookings are refused by the database (0068).
 */
export async function deskBookPt(input: { trainerId: string; memberId: string; startsAt: string; durationMinutes: number }): Promise<PtSessionRow> {
  const { data, error } = await supabase
    .from('pt_sessions')
    .insert({
      trainer_id: input.trainerId, member_id: input.memberId, starts_at: input.startsAt,
      duration_minutes: input.durationMinutes, status: 'approved', notes: 'Booked at the desk',
    })
    .select()
    .single();
  if (error) {
    if (error.code === '23505') throw new Error('That slot has just been taken. Pick another time.');
    throw new Error(error.message);
  }
  return data;
}
