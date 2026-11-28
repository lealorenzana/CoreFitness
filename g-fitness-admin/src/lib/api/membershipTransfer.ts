import { supabase } from '../supabaseClient';

/**
 * Membership transfer (0291), the gym's side: the owner's rules, the queue, and
 * the answer. Approving IS the transfer (one SQL function that checks every rule
 * again), so there is no separate "mark granted".
 */

export interface TransferRules {
  mode: 'off' | 'days' | 'days_package';
  receiver: 'members' | 'anyone';
  has_plan: 'refuse' | 'add_days';
  plan_ids: string[] | null;
  min_days: number; max_times: number;
  fee: number; fee_reason: string | null;
  approver: 'desk' | 'owner';
  coach: 'ask' | 'direct';
  /** 0292: the receiver accepts first, or is told after. Absent before 0292. */
  consent?: 'ask' | 'none';
}

export interface OpenTransfer {
  id: string; member_id: string; member_name: string;
  receiver_id: string | null; receiver_name: string | null; receiver_label: string | null;
  reason: string; with_package: boolean; created_at: string;
  plan_name: string | null; expiry_date: string | null; days_left: number; block: string | null; coach_name: string | null;
  /** 0292: the receiver has not accepted yet. */
  waiting?: boolean;
}

/** Null before 0291 is live: the settings section and the queue then show nothing. */
export async function transferRules(): Promise<TransferRules | null> {
  const { data, error } = await supabase.rpc('membership_transfer_settings');
  return error || !data ? null : (data as TransferRules);
}

export async function saveTransferRules(patch: Partial<TransferRules>): Promise<void> {
  const { error } = await supabase.rpc('set_membership_transfer_settings', { p: patch });
  if (error) throw new Error(error.message);
}

/** Null before 0291, or when it cannot be read. */
export async function openTransfers(): Promise<OpenTransfer[] | null> {
  const { data, error } = await supabase.rpc('open_membership_transfers');
  return error || !Array.isArray(data) ? null : (data as OpenTransfer[]);
}

/** May this account approve or decline (the owner's "who decides")? */
export async function mayDecideTransfers(): Promise<boolean> {
  const { data, error } = await supabase.rpc('may_decide_transfers');
  return !error && data === true;
}

/** `receiverId` only when the member named someone who had no account here. */
/** Done: `days`. 0292, a new person just picked: `waiting`, they were asked to accept first. */
export async function approveTransfer(id: string, receiverId?: string | null): Promise<{ days?: number; waiting?: boolean }> {
  const { data, error } = await supabase.rpc('approve_membership_transfer', { p_id: id, p_receiver: receiverId ?? null });
  if (error) throw new Error(error.message);
  return data as { days?: number; waiting?: boolean };
}

export async function declineTransfer(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('decline_membership_transfer', { p_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
}
