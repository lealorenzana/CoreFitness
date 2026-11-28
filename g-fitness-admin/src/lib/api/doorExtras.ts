import { supabase } from '../supabaseClient';

/** Drop-in classes and members-only hours (0295): the owner's rules, the windows and the groups. */
export interface DoorExtras {
  class_dropin: 'per_class' | 'all'; dropin_full: 'count' | 'refuse';
  member_hours_door: 'refuse' | 'firm' | 'warn'; member_hours_desk_override: boolean; member_hours_show: 'mine' | 'all';
}
export interface HourWindow {
  id: string; label: string; days: number[]; starts: string; ends: string; who: 'plans' | 'group' | 'gender';
  plan_ids: string[]; group_id: string | null; gender: 'female' | 'male' | null; active: boolean; group_name: string | null;
}
export interface MemberGroup { id: string; name: string; member_ids: string[] }

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message, { cause: e }); };

/** Null before 0295 (or for anyone but the owner and the desk): the screens hide. */
export async function doorExtras(): Promise<DoorExtras | null> {
  const { data, error } = await supabase.rpc('door_extras_settings');
  return error ? null : (data as DoorExtras | null);
}
export async function saveDoorExtras(p: Partial<DoorExtras>): Promise<void> {
  const { error } = await supabase.rpc('set_door_extras', { p }); fail(error);
}
export async function memberHours(): Promise<{ windows: HourWindow[]; groups: MemberGroup[] }> {
  const { data, error } = await supabase.rpc('member_hours_list'); fail(error);
  return (data as { windows: HourWindow[]; groups: MemberGroup[] } | null) ?? { windows: [], groups: [] };
}
export async function saveWindow(w: Partial<HourWindow>): Promise<string> {
  const { data, error } = await supabase.rpc('save_member_hour_window', { p: w }); fail(error); return data as string;
}
export async function deleteWindow(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_member_hour_window', { p_id: id }); fail(error);
}
export async function saveGroup(id: string | null, name: string): Promise<string> {
  const { data, error } = await supabase.rpc('save_member_group', { p_id: id, p_name: name }); fail(error); return data as string;
}
export async function deleteGroup(id: string): Promise<void> {
  const { error } = await supabase.rpc('delete_member_group', { p_id: id }); fail(error);
}
export async function setGroupPeople(id: string, members: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('set_group_people', { p_group: id, p_members: members }); fail(error); return data as number;
}
