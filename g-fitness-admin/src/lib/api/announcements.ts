import { supabase } from '../supabaseClient';

/**
 * Announcements that wait (0294): scheduled, repeating, drafts from the auto switches, and the one
 * pin. The database sends them (send_due_announcements); this module only writes and reads.
 */
export type AnnounceSource = 'owner' | 'hours' | 'classes' | 'coach_hours' | 'time_slots';
export interface WaitingAnnouncement {
  id: string; title: string; message: string; type: string; image_url: string | null; action_url: string | null;
  audience: string; plan_ids: string[]; user_ids: string[]; channel: 'inbox' | 'chat' | 'both';
  status: 'draft' | 'scheduled' | 'done' | 'stopped' | 'skipped'; send_at: string | null; repeat: 'once' | 'weekly' | 'monthly';
  source: AnnounceSource; pin: boolean; pin_until: string | null; pinned_at: string | null; pinned_now: boolean;
  last_sent_at: string | null; sent_count: number; by: string | null;
}
export interface AnnouncementSettings {
  auto_hours: boolean; auto_classes: boolean; auto_coach_hours: boolean; auto_slots: boolean;
  auto_mode: 'send' | 'ask'; auto_audience: 'all_members' | 'everyone'; pin_hideable: boolean; desk_repeat: boolean;
}
export interface SaveAnnouncement {
  id?: string; title: string; message: string; type: string; image_url?: string | null; action_url?: string | null;
  audience: string; plan_ids?: string[]; user_ids?: string[]; channel: 'inbox' | 'chat' | 'both';
  send_at?: string | null; repeat: 'once' | 'weekly' | 'monthly'; pin: boolean; pin_until?: string | null; send_now?: boolean;
}

/** True once 0294 is live; every screen of this module hides before then. */
export async function announcementsReady(): Promise<boolean> {
  const { data } = await supabase.rpc('migration_0294_applied');
  return data === true;
}

export async function listWaiting(): Promise<WaitingAnnouncement[]> {
  const { data, error } = await supabase.rpc('list_announcements');
  if (error) throw new Error(error.message, { cause: error });
  return (data ?? []) as WaitingAnnouncement[];
}

export async function saveAnnouncement(a: SaveAnnouncement): Promise<WaitingAnnouncement> {
  const { data, error } = await supabase.rpc('save_announcement', { p: a });
  if (error) throw new Error(error.message, { cause: error });
  return data as WaitingAnnouncement;
}

export async function announcementAction(id: string, action: 'send_now' | 'stop' | 'skip' | 'unpin'): Promise<void> {
  const { error } = await supabase.rpc('announcement_action', { p_id: id, p_action: action });
  if (error) throw new Error(error.message, { cause: error });
}

export async function announcementSettings(): Promise<AnnouncementSettings | null> {
  const { data, error } = await supabase.rpc('announcement_settings');
  if (error) return null;
  return data as AnnouncementSettings | null;
}

export async function saveAnnouncementSettings(p: Partial<AnnouncementSettings>): Promise<void> {
  const { error } = await supabase.rpc('set_announcement_settings', { p });
  if (error) throw new Error(error.message, { cause: error });
}

/** Sends whatever is due at this gym. Fire and forget: opening the app is the timer when pg_cron is not. */
export function sendDueAnnouncements(): void {
  void supabase.rpc('send_due_announcements').then(() => undefined, () => undefined);
}
