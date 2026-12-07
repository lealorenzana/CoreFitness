import { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import FloatingWindow from '../ui/FloatingWindow';
import { approveTransfer, declineTransfer, mayDecideTransfers, openTransfers, type OpenTransfer } from '../../lib/api/membershipTransfer';
import { showToast } from '../../utils/toast';

/**
 * Members asking to transfer their membership (0291), above the roster beside the
 * pause and cancel requests. Approve is the transfer itself; when the member named
 * someone with no account here, the desk adds them as a member first and picks them.
 * Who may approve is the owner's setting; anyone at the desk can see the queue.
 * The first request sits above the roster; the rest open in a window, so many never push the table down.
 */
export default function TransferRequests({ people, onOpenMember, onChanged, list = false }: {
  people: { id: string; name: string }[];
  /** Every request in a column (the Members page's Requests window, 2026-12-07), not the first one and See all. */
  list?: boolean;
  onOpenMember: (id: string) => void;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<OpenTransfer[] | null>(null);
  const [mayDecide, setMayDecide] = useState(false);
  const [declining, setDeclining] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [pick, setPick] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);

  const load = useCallback(async () => {
    const [r, m] = await Promise.all([openTransfers(), mayDecideTransfers()]);
    setRows(r); setMayDecide(m);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (!rows || rows.length === 0) return null;

  const run = async (job: () => Promise<string>) => {
    setBusy(true);
    try { showToast(await job(), 'success'); setDeclining(null); await load(); onChanged(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'That did not work', 'error'); }
    finally { setBusy(false); }
  };

  const card = (t: OpenTransfer, more = 0) => {
        const to = t.receiver_name ?? t.receiver_label ?? 'someone';
        return (
          <div key={t.id} className="a-card" data-transfer-request style={{ flexDirection: 'column', gap: 8, padding: '11px 14px', borderColor: 'color-mix(in srgb, var(--a-amber) 32%, transparent)', background: 'var(--a-alight)' }}>
            <div className="flex items-center gap-3">
              <ArrowLeftRight size={18} style={{ color: 'var(--a-a300)' }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <b style={{ fontSize: 13 }}>{t.member_name} asks to transfer {t.days_left} days to {to}{t.with_package && t.coach_name ? `, with coaching by ${t.coach_name}` : ''}{t.plan_name ? ` (${t.plan_name})` : ''}</b>
                <div className="a-sub truncate">&ldquo;{t.reason}&rdquo;{t.receiver_id ? '' : ' · not a member here yet: add them, then pick them'}{t.waiting ? ` · waiting for ${to} to accept in the app` : ''}{t.block ? ` · cannot move now: ${t.block}` : ''}</div>
              </div>
              {more > 0 && <button type="button" className="a-btn ghost sm" style={{ color: 'var(--a-a300)' }} onClick={() => setAll(true)} data-see-all-transfers>See all {more + 1}</button>}
              <button type="button" className="a-btn soft sm" onClick={() => { setAll(false); onOpenMember(t.member_id); }}>Open</button>
              {mayDecide && <button type="button" className="a-btn ghost sm" onClick={() => { setDeclining(t.id); setWhy(''); }}>Turn down</button>}
              {mayDecide && (
                <button type="button" className="a-btn amber sm" disabled={busy || !!t.block || !!t.waiting || (!t.receiver_id && !pick[t.id])} data-transfer-approve
                  onClick={() => void run(async () => {
                    const r = await approveTransfer(t.id, t.receiver_id ? null : pick[t.id]);
                    const name = t.receiver_id ? to : people.find((p) => p.id === pick[t.id])?.name ?? 'them';
                    return r.waiting ? `Sent to ${name} to accept first.` : `${r.days} days moved to ${name}.`;
                  })}>
                  Approve
                </button>
              )}
            </div>
            {mayDecide && !t.receiver_id && (
              <label className="a-input sm" style={{ maxWidth: 320 }}>
                <select value={pick[t.id] ?? ''} aria-label="The person's account" onChange={(e) => setPick((p) => ({ ...p, [t.id]: e.target.value }))} data-transfer-pick>
                  <option value="">Pick {t.receiver_label}'s account</option>
                  {people.filter((p) => p.id !== t.member_id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            {!mayDecide && <div className="a-sub">The owner decides transfers at this gym.</div>}
            {declining === t.id && (
              <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { await declineTransfer(t.id, why.trim()); return 'The member has been told.'; }); }}>
                <label className="a-input sm" style={{ flex: 1 }}><input value={why} autoFocus maxLength={280} placeholder="Why? The member reads this." onChange={(e) => setWhy(e.target.value)} /></label>
                <button type="submit" className="a-btn violet sm" disabled={busy || why.trim().length === 0}>Send</button>
                <button type="button" className="a-btn ghost sm" onClick={() => setDeclining(null)}>Cancel</button>
              </form>
            )}
          </div>
        );
  };

  return (
    <div className="flex flex-col gap-2 flex-none" data-transfer-requests>
      {list ? rows.map((t) => card(t)) : card(rows[0], rows.length - 1)}
      <FloatingWindow open={all} onClose={() => setAll(false)} title="Requests to transfer" icon={ArrowLeftRight} count={rows.length} data-transfers-window>
        <div className="att flex flex-col gap-2" style={{ height: 'auto', overflow: 'visible', padding: '12px 18px' }}>{rows.map((t) => card(t))}</div>
      </FloatingWindow>
    </div>
  );
}
