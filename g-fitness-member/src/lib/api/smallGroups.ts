import { supabase } from '../supabaseClient';

/** Small groups (0296): 2 to 4 people in one coaching session. Every read and write is a database function. */
export interface GroupRules { on: boolean; max: number; pay: 'split' | 'each_full' | 'one_payer'; join: 'staff' | 'members'; price: number | null }
export interface GroupPerson { member_id: string; name: string; host: boolean; owed: number | null; paid_at: string | null }
export interface SessionGroup { session_id: string; size: number; price: number | null; pay: GroupRules['pay']; people: GroupPerson[] }
export interface MyGroupSession { id: string; starts_at: string; duration_minutes: number; status: string; coach: string; size: number; people: number; owed: number | null; paid_at: string | null }
export interface OpenGroup { id: string; starts_at: string; duration_minutes: number; coach: string; size: number; people: number; price: number | null; pay: GroupRules['pay'] }

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message, { cause: e }); };

/** Null before 0296: every small-group control hides. */
export async function groupRules(): Promise<GroupRules | null> {
  const { data, error } = await supabase.rpc('small_group_settings');
  return error ? null : (data as GroupRules | null);
}
export async function sessionGroup(id: string): Promise<SessionGroup | null> {
  const { data, error } = await supabase.rpc('session_group', { p_session: id }); fail(error);
  return data as SessionGroup | null;
}
export async function setSessionGroup(id: string, size: number, price: number | null): Promise<void> {
  const { error } = await supabase.rpc('set_session_group', { p_session: id, p_size: size, p_price: price }); fail(error);
}
export async function addToGroup(id: string, member: string): Promise<void> {
  const { error } = await supabase.rpc('add_to_group', { p_session: id, p_member: member }); fail(error);
}
export async function removeFromGroup(id: string, member: string): Promise<void> {
  const { error } = await supabase.rpc('remove_from_group', { p_session: id, p_member: member }); fail(error);
}
export async function markGroupPaid(id: string, member: string, paid: boolean): Promise<void> {
  const { error } = await supabase.rpc('mark_group_paid', { p_session: id, p_member: member, p_paid: paid }); fail(error);
}
export async function groupCandidates(id: string, q: string): Promise<{ member_id: string; name: string }[]> {
  const { data, error } = await supabase.rpc('group_candidates', { p_session: id, p_q: q }); fail(error);
  return (data ?? []) as { member_id: string; name: string }[];
}
export async function myGroupSessions(): Promise<MyGroupSession[]> {
  const { data, error } = await supabase.rpc('my_group_sessions');
  return error ? [] : ((data ?? []) as MyGroupSession[]);
}
export async function openSmallGroups(): Promise<OpenGroup[]> {
  const { data, error } = await supabase.rpc('open_small_groups');
  return error ? [] : ((data ?? []) as OpenGroup[]);
}

export const PAY_WORDS: Record<GroupRules['pay'], string> = {
  split: 'The price is split between everyone',
  each_full: 'Each person pays the full price',
  one_payer: 'The person who booked pays for everyone',
};
export const peso = (n: number | null) => n == null ? 'No price set' : `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
