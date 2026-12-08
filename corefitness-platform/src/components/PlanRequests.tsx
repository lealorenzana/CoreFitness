import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight } from 'lucide-react';
import { decidePlanRequest, explain, planRequests, type PlanRequestRow } from '../lib/platform';

const when = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });
const WORD = { approved: 'approved', declined: 'declined', withdrawn: 'withdrawn by the owner' } as const;

/**
 * Plan changes owners asked for (0320). Approve moves the gym at once (its due date stays, the next bill is the
 * new price) and tells the owner; Decline needs a reason the owner reads.
 */
export default function PlanRequests() {
  const [rows, setRows] = useState<PlanRequestRow[] | null>(null);
  const [why, setWhy] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRows(await planRequests()); setError(null); }
    catch (e) { setRows([]); setError(explain(e, '0320')); }
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'That did not work'); } finally { setBusy(false); }
  };

  const pending = (rows ?? []).filter((r) => r.status === 'pending');
  return (
    <section className="card" style={{ marginTop: 16 }} data-plan-requests>
      <h2 className="section-title"><ArrowLeftRight size={14} /> Plan changes {pending.length > 0 && <span className="pill warn">{pending.length} to decide</span>}</h2>
      {error && <p className="err">{error}</p>}
      {rows && rows.length === 0 && <p className="empty">No owner has asked to change plans yet.</p>}
      {(rows ?? []).slice(0, 20).map((r) => {
        const over = r.max_members != null && r.members > r.max_members;
        return (
          <div key={r.id} className="fb-row" data-plan-request={r.id}>
            <span className="grow">
              <span className="name"><Link to={`/gyms/${r.gym_id}`}>{r.gym_name}</Link> · {r.from_name ?? 'no plan'} to {r.to_name}</span>
              <span className="meta">{when(r.created_at)} · {r.members} active member{r.members === 1 ? '' : 's'}{r.max_members != null ? ` of ${r.max_members} on ${r.to_name}` : ''}
                {over ? ' · more than the plan allows' : ''}{r.note ? ` · "${r.note}"` : ''}
                {r.status !== 'pending' ? ` · ${WORD[r.status]}${r.reason ? `: ${r.reason}` : ''}` : ''}</span>
            </span>
            {r.status === 'pending' && (
              <div className="fb-actions">
                <button type="button" className="btn" disabled={busy} onClick={() => void run(() => decidePlanRequest(r.id, true, null))}>Approve</button>
                <input value={why[r.id] ?? ''} placeholder="Why not (the owner reads this)" aria-label={`Why not for ${r.gym_name}`} maxLength={500}
                  onChange={(e) => setWhy({ ...why, [r.id]: e.target.value })} />
                <button type="button" className="btn ghost" disabled={busy || !(why[r.id] ?? '').trim()} onClick={() => void run(() => decidePlanRequest(r.id, false, why[r.id]!.trim()))}>Decline</button>
              </div>
            )}
          </div>
        );
      })}
    </section>
  );
}
