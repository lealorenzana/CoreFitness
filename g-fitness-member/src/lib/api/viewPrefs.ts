import { supabase } from '../supabaseClient';

// How a member likes a page laid out, kept on their own profile (0285), never the phone.
export async function myViewPref<T>(key: string): Promise<T | null> {
  const { data, error } = await supabase.rpc('my_view_prefs');
  if (error) return null;
  return ((data as Record<string, unknown> | null)?.[key] as T | undefined) ?? null;
}

export async function setViewPref(key: string, value: Record<string, unknown>): Promise<void> {
  await supabase.rpc('set_view_pref', { p_key: key, p_value: value });
}
