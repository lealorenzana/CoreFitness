import { useEffect, useRef } from 'react';
import { supabase } from './supabaseClient';

/**
 * The admin app updates itself (0314, 2026-12-07): one pulse for every page.
 *
 * While any page listens and the tab is visible, `admin_live_pulse` is asked every
 * five seconds what changed in this gym (the kind of each activity log row, never
 * its contents) and when this person's newest notification came. A page names the
 * kinds it shows and reloads, quietly, when one of them changes. Polling, not
 * Realtime: ROADMAP and the migration say why.
 *
 * Before 0314 is pasted the pulse reads the activity log itself, which only an admin
 * may read: the owner's screens update, the front desk's wait for the migration.
 */

const POLL_MS = 5000;
/** Several changes in a burst (a payment writes a payment and a membership row) reload a page once. */
const SETTLE_MS = 400;

/** An activity log `subject_type`, or `inbox` for this person's notifications. */
export type LiveKind = string;
type Listener = { kinds: LiveKind[] | '*'; fire: () => void };

const listeners = new Set<Listener>();
let since: string | null = null;
let seen: Set<string> | null = null;
let inboxAt: string | null | undefined;
let timer: number | undefined;
let busy = false;
/** 0314 is not live: asked once a page load, not every five seconds. */
let noRpc = false;

type Pulse = { now: string; rows: { id: string; kind: string }[]; inbox: string | null };

async function ask(): Promise<Pulse | null> {
  if (!noRpc) {
    const { data, error } = await supabase.rpc('admin_live_pulse', { p_since: since });
    if (!error) return data as Pulse | null;
    if (error.code !== 'PGRST202') throw error;
    noRpc = true;
  }
  // 0314 not pasted yet: the same question, as far as this person's RLS allows.
  const now = new Date().toISOString();
  const from = new Date(Date.parse(since ?? now) - 60_000).toISOString();
  const uid = (await supabase.auth.getSession()).data.session?.user.id ?? '';
  const [log, inbox] = await Promise.all([
    supabase.from('activity_log').select('id, subject_type').gt('occurred_at', from).order('occurred_at', { ascending: false }).limit(200),
    supabase.from('notifications').select('created_at').eq('user_id', uid).is('archived_at', null).order('created_at', { ascending: false }).limit(1),
  ]);
  return {
    now,
    rows: ((log.data ?? []) as { id: string; subject_type: string }[]).map((r) => ({ id: r.id, kind: r.subject_type })),
    inbox: (inbox.data?.[0] as { created_at: string } | undefined)?.created_at ?? null,
  };
}

async function pulse(): Promise<void> {
  if (busy || document.visibilityState !== 'visible') return;
  busy = true;
  try {
    const p = await ask();
    if (!p) return;
    const changed = new Set<LiveKind>();
    const ids = new Set(p.rows.map((r) => r.id));
    if (seen) for (const r of p.rows) if (!seen.has(r.id)) changed.add(r.kind);
    if (inboxAt !== undefined && p.inbox !== inboxAt) changed.add('inbox');
    // The first answer only sets the baseline: what is on screen was just loaded.
    seen = ids;
    inboxAt = p.inbox;
    since = p.now;
    if (changed.size) for (const l of listeners) if (l.kinds === '*' || l.kinds.some((k) => changed.has(k))) l.fire();
  } catch {
    // A failed pulse changes nothing on screen; the next one asks again.
  } finally {
    busy = false;
  }
}

const onVisible = () => { void pulse(); };

function start() {
  if (timer !== undefined) return;
  void pulse();
  timer = window.setInterval(() => { void pulse(); }, POLL_MS);
  document.addEventListener('visibilitychange', onVisible);
}

function stop() {
  window.clearInterval(timer);
  timer = undefined;
  document.removeEventListener('visibilitychange', onVisible);
}

/** Forget the last gym's baseline (switching gyms, in `clearAdminCaches`). */
export function clearLive(): void {
  since = null; seen = null; inboxAt = undefined;
}

/**
 * Calls `reload` when something of these kinds changes in the gym, from any app.
 * `'*'` is every change (the morning view, the alert bell). `reload` should refresh
 * quietly: no loading state, what is shown stays until the new rows arrive.
 */
export function useLive(kinds: LiveKind[] | '*', reload: () => unknown): void {
  const latest = useRef(reload);
  useEffect(() => { latest.current = reload; });
  const key = kinds === '*' ? '*' : kinds.join(',');
  useEffect(() => {
    let settle: number | undefined;
    const l: Listener = {
      kinds: key === '*' ? '*' : key.split(','),
      fire: () => { window.clearTimeout(settle); settle = window.setTimeout(() => { void latest.current(); }, SETTLE_MS); },
    };
    listeners.add(l);
    start();
    return () => {
      window.clearTimeout(settle);
      listeners.delete(l);
      if (!listeners.size) stop();
    };
  }, [key]);
}
