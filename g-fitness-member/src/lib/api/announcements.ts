import { supabase } from '../supabaseClient';

/** The gym's pinned announcement on Today (0294). Null before 0294, with no pin, or when not for you. */
export interface PinnedAnnouncement {
  id: string; title: string; message: string; image_url: string | null; action_url: string | null;
  pin_until: string | null; pinned_at: string; hideable: boolean;
}

export async function myPinnedAnnouncement(): Promise<PinnedAnnouncement | null> {
  const { data, error } = await supabase.rpc('my_pinned_announcement');
  if (error) return null;
  return (data as PinnedAnnouncement | null) ?? null;
}

/** Hidden on this account only (the owner decides whether members may). */
export async function hidePinnedAnnouncement(id: string): Promise<void> {
  const { error } = await supabase.rpc('hide_pinned_announcement', { p_id: id });
  if (error) throw new Error(error.message, { cause: error });
}

/** Sends whatever is due at this gym. Fire and forget: opening the app is the timer when pg_cron is not. */
export function sendDueAnnouncements(): void {
  void supabase.rpc('send_due_announcements').then(() => undefined, () => undefined);
}
