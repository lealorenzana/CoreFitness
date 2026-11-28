import { supabase } from '../supabaseClient';

/**
 * Membership transfer (0291), the member's side: the gym's rules, whether their
 * membership can move (and the reason when not, in the database's own words),
 * and their latest ask. Asking is a request; the desk (or the owner) decides.
 */

export interface TransferRules {
  mode: 'off' | 'days' | 'days_package';
  receiver: 'members' | 'anyone';
  has_plan: 'refuse' | 'add_days';
  min_days: number; max_times: number;
  fee: number; fee_reason: string | null;
  approver: 'desk' | 'owner';
  coach: 'ask' | 'direct';
  /** 0292: the receiver accepts first ('ask'), or is told after ('none'). Absent before 0292. */
  consent?: 'ask' | 'none';
}

export interface TransferState {
  rules: TransferRules | null;
  days_left: number | null;
  block: string | null;
  package: { coach: string; ends_on: string } | null;
  request: {
    id: string; status: 'open' | 'granted' | 'declined' | 'withdrawn'; reason: string; receiver: string;
    with_package: boolean; created_at: string; closed_at: string | null; close_note: string | null; days_moved: number | null;
    /** 0292: the receiver said yes (or the gym does not ask them). */
    receiver_ok?: boolean;
  } | null;
  /** 0292: someone wants to give the caller their days. */
  incoming?: { id: string; from: string; days_left: number; plan: string | null; with_package: boolean; coach: string | null; created_at: string }[];
}

/** Null before 0291 is live, or when it cannot be read: the screen then offers nothing. */
export async function myTransferState(): Promise<TransferState | null> {
  const { data, error } = await supabase.rpc('my_transfer_state');
  if (error || !data) return null;
  return data as TransferState;
}

/** The receiver is a username or a phone number. Answers with their name, to confirm. */
export async function requestTransfer(receiver: string, reason: string, withPackage: boolean): Promise<{ receiver: string; found: boolean }> {
  const { data, error } = await supabase.rpc('request_membership_transfer', { p_receiver: receiver, p_reason: reason, p_with_package: withPackage });
  if (error) throw new Error(error.message);
  return data as { receiver: string; found: boolean };
}

/** 0292: the receiver's yes or no. */
export async function answerTransfer(id: string, accept: boolean): Promise<void> {
  const { error } = await supabase.rpc('answer_membership_transfer', { p_id: id, p_accept: accept });
  if (error) throw new Error(error.message);
}

export async function withdrawTransfer(): Promise<void> {
  const { error } = await supabase.rpc('withdraw_membership_transfer');
  if (error) throw new Error(error.message);
}
