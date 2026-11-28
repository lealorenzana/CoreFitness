import { useCallback, useEffect, useState } from 'react';
import { UsersThree } from '@phosphor-icons/react';
import { LineRow, SectionHead, StatusPill } from '../ui/noc';
import { toast } from '../ui/Toast';
import { supabase } from '../../lib/supabaseClient';
import { addToGroup, myGroupSessions, openSmallGroups, peso, removeFromGroup, PAY_WORDS, type MyGroupSession, type OpenGroup } from '../../lib/api/smallGroups';

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/**
 * The member's small groups (0296): the coming group sessions someone else booked and put them in (their share
 * and whether it is paid, and Leave), then the open groups they may join themselves when the gym allows.
 * Renders nothing when there is neither.
 */
export default function MySmallGroups() {
  const [mine, setMine] = useState<MyGroupSession[]>([]);
  const [open, setOpen] = useState<OpenGroup[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const [m, o] = await Promise.all([myGroupSessions(), openSmallGroups()]);
    setMine(m.filter((s) => s.status !== 'cancelled' && new Date(s.starts_at).getTime() > Date.now()));
    setOpen(o);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (mine.length === 0 && open.length === 0) return null;

  const run = async (fn: () => Promise<void>, said: string) => {
    setBusy(true);
    try { await fn(); toast.success(said); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not do that'); }
    finally { setBusy(false); }
  };
  const me = async () => (await supabase.auth.getUser()).data.user?.id ?? '';

  return (
    <div data-my-small-groups>
      {mine.length > 0 && (<>
        <SectionHead title="Small groups you are in" />
        <div className="noc-rows">
          {mine.map((s, i) => (
            <LineRow key={s.id} icon={UsersThree} tone="mine" title={`${s.coach} · ${when(s.starts_at)}`}
              meta={<>{s.people} of {s.size} · your share {peso(s.owed)} {s.paid_at && <StatusPill label="Paid" tone="structure" />}</>}
              action="Leave" actionTone="muted" last={i === mine.length - 1}
              onClick={busy ? undefined : () => void run(async () => removeFromGroup(s.id, await me()), 'You left the group')} />
          ))}
        </div>
      </>)}
      {open.length > 0 && (<>
        <SectionHead title="Open small groups" />
        <div className="noc-rows">
          {open.map((g, i) => (
            <LineRow key={g.id} icon={UsersThree} tone="act" title={`${g.coach} · ${when(g.starts_at)}`}
              meta={`${g.people} of ${g.size} · ${g.price == null ? 'No price set' : `${peso(g.price)}. ${PAY_WORDS[g.pay]}`}`}
              action="Join" actionTone="action" last={i === open.length - 1}
              onClick={busy ? undefined : () => void run(async () => addToGroup(g.id, await me()), 'You joined the group')} />
          ))}
        </div>
      </>)}
    </div>
  );
}
