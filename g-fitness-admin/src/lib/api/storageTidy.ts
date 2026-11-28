import { supabase } from '../supabaseClient';

/**
 * Storage kept small (0288): the bar's parts, the owner's list of pictures
 * nothing uses any more, freeing them, and the gym's photo library to pick from.
 * Every function returns null (or []) before 0288 is pasted, so the screens hide.
 */
const BUCKET = 'media';

export interface StorageParts { photos: number; reels: number; chat: number }
export async function storageParts(): Promise<StorageParts | null> {
  const { data, error } = await supabase.rpc('my_gym_storage_parts');
  const r = (data as { photos_bytes: number; reels_bytes: number; chat_bytes: number }[] | null)?.[0];
  if (error || !r) return null;
  return { photos: Number(r.photos_bytes), reels: Number(r.reels_bytes), chat: Number(r.chat_bytes) };
}

export interface UnusedFile { path: string; bytes: number; is_content: boolean }
/** Owner only; the desk and older databases get []. */
export async function unusedFiles(): Promise<UnusedFile[]> {
  const { data, error } = await supabase.rpc('gym_unused_files');
  if (error) return [];
  return ((data ?? []) as UnusedFile[]).map((f) => ({ ...f, bytes: Number(f.bytes) }));
}

/** Remove the files, then hand back the slots of content photos. Returns how many went. */
export async function freeUp(files: UnusedFile[]): Promise<number> {
  let gone = 0;
  for (let i = 0; i < files.length; i += 100) {
    const batch = files.slice(i, i + 100);
    const { data, error } = await supabase.storage.from(BUCKET).remove(batch.map((f) => f.path));
    if (error) throw new Error(error.message);
    const removed = new Set((data ?? []).map((o) => o.name));
    gone += removed.size;
    for (const f of batch) if (f.is_content && removed.has(f.path)) await supabase.rpc('release_gym_photo', { p_path: f.path });
  }
  return gone;
}

export interface LibraryPhoto { path: string; url: string }
export async function photoLibrary(): Promise<LibraryPhoto[] | null> {
  const { data, error } = await supabase.rpc('gym_photo_library', { p_limit: 120 });
  if (error) return null;
  return ((data ?? []) as { path: string }[]).map((r) => ({ path: r.path, url: supabase.storage.from(BUCKET).getPublicUrl(r.path).data.publicUrl }));
}
