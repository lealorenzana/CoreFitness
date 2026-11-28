import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Download } from 'lucide-react';
import InfoDot from './InfoDot';
import { downloadCsv } from '../lib/csv';
import { usd } from '../lib/insight';
import { aiMoney, aiOverview, aiRates, explain, setAiRates, type AiGym, type AiMoney, type AiRates } from '../lib/platform';

const n = (v: number) => v.toLocaleString('en-PH');
const tokens = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}k` : String(v));
const peso = (v: number) => (v < 0 ? '−' : '') + '₱' + Math.abs(v).toLocaleString('en-PH', { maximumFractionDigits: 2 });

/**
 * AI, per gym (0149): the AI coach (a real Claude model, 0143, paid per use)
 * and the in-app assistant (rule-based, 0046, free to run). Messages and how
 * many members use each; for the coach, tokens and a cost at the platform's
 * own token prices (0286). With a dollar rate set, the cost in pesos, the AI
 * top-ups the gym paid, the margin, and a flag when the AI cost more than
 * everything the gym paid. Counts only: no member is named and no message is read.
 */
export default function AiUsage({ days }: { days: number }) {
  const [rows, setRows] = useState<AiGym[] | null>(null);
  const [money, setMoney] = useState<Map<string, AiMoney> | null>(null);
  const [rates, setRates] = useState<AiRates | null>(null);
  const [form, setForm] = useState({ php: '', inp: '', out: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await aiOverview(days);
      setRows(r); setError(null);
      // 0286 may not be pasted yet: the counts above still show, the money columns do not.
      const [m, rt] = await Promise.all([aiMoney(days).catch(() => null), aiRates().catch(() => null)]);
      setMoney(m ? new Map(m.map((x) => [x.gym_id, x])) : null);
      setRates(rt);
      if (rt) setForm({ php: rt.usd_php == null ? '' : String(Number(rt.usd_php)), inp: String(Number(rt.usd_per_mtok_in)), out: String(Number(rt.usd_per_mtok_out)) });
    } catch (e) { setRows([]); setError(explain(e, '0149')); }
  }, [days]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const saveRates = async () => {
    setBusy(true);
    try { await setAiRates(form.php.trim() ? Number(form.php) : null, Number(form.inp), Number(form.out)); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : 'The rates were not saved'); }
    finally { setBusy(false); }
  };

  const sum = (k: keyof AiGym) => (rows ?? []).reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const using = (rows ?? []).filter((r) => r.coach_messages + r.assistant_messages > 0);
  const top = Math.max(1, ...(rows ?? []).map((r) => r.coach_messages + r.assistant_messages));
  const hasRate = rates?.usd_php != null;
  const m = (id: string) => money?.get(id);
  const costUsd = (r: AiGym) => m(r.gym_id)?.cost_usd ?? r.est_cost_usd;
  const losing = (id: string) => { const x = m(id); return !!x && x.cost_php != null && x.cost_php > x.topups_paid + x.plan_paid; };
  const losers = using.filter((r) => losing(r.gym_id)).length;

  return (
    <section className="card" style={{ marginBottom: 16 }} data-ai-usage>
      <h2 className="section-title" style={{ display: 'flex' }}><Bot size={14} /> AI, last {days} days
        <InfoDot tip="The AI coach is a real Claude model and costs money per message: an estimate at the token prices set below (the real bill is on console.anthropic.com). The in-app assistant is rule-based and free to run. AI paid is the top-ups a gym paid; Paid in all adds its plan payments. Counted, never read." />
        {losers > 0 && <span className="pill warn" style={{ marginLeft: 8 }}>{losers} cost more than they paid</span>}
        <button className="btn ghost" style={{ marginLeft: 'auto', height: 30, fontSize: 12 }} disabled={!rows?.length}
          onClick={() => downloadCsv(`core-fitness-ai-${days}d`, rows ?? [], [
            ['Gym', (r) => r.name], ['Coach messages', (r) => r.coach_messages], ['Members using the coach', (r) => r.coach_members],
            ['Tokens in', (r) => r.tokens_in], ['Tokens out', (r) => r.tokens_out], ['Estimated cost (USD)', (r) => costUsd(r)],
            ['Estimated cost (PHP)', (r) => m(r.gym_id)?.cost_php ?? ''], ['AI top-ups paid (PHP)', (r) => m(r.gym_id)?.topups_paid ?? ''],
            ['Paid in all (PHP)', (r) => (m(r.gym_id) ? m(r.gym_id)!.topups_paid + m(r.gym_id)!.plan_paid : '')],
            ['Assistant questions', (r) => r.assistant_messages], ['Members asking the assistant', (r) => r.assistant_members],
          ])}><Download size={13} /> CSV</button>
      </h2>
      {rates && (
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 10 }} data-ai-rates>
          <span className="meta" style={{ margin: 0 }}>₱</span>
          <input style={{ width: 80 }} inputMode="decimal" value={form.php} placeholder="rate" aria-label="Pesos per dollar" onChange={(e) => setForm({ ...form, php: e.target.value })} />
          <span className="meta" style={{ margin: 0 }}>per $1 · $</span>
          <input style={{ width: 70 }} inputMode="decimal" value={form.inp} aria-label="Dollars per million tokens in" onChange={(e) => setForm({ ...form, inp: e.target.value })} />
          <span className="meta" style={{ margin: 0 }}>in and $</span>
          <input style={{ width: 70 }} inputMode="decimal" value={form.out} aria-label="Dollars per million tokens out" onChange={(e) => setForm({ ...form, out: e.target.value })} />
          <span className="meta" style={{ margin: 0 }}>out per million tokens</span>
          <button className="btn ghost" disabled={busy || !form.inp.trim() || !form.out.trim()} onClick={() => void saveRates()}>Save</button>
          {!hasRate && <span className="meta" style={{ margin: 0 }}>Set the peso rate to see costs in pesos and which gyms cost more than they paid.</span>}
        </div>
      )}
      {error ? <p className="err">{error}</p> : rows === null ? <p className="empty">Counting…</p> : (
        <>
          <div className="mini-figs" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', marginTop: 0, paddingTop: 0 }}>
            <span><b>{n(sum('coach_messages'))}</b>AI coach messages</span>
            <span><b>{n(sum('coach_members'))}</b>members using the coach</span>
            <span><b>{usd(rows.reduce((s, r) => s + costUsd(r), 0))}</b>coach cost, estimated</span>
            <span><b>{n(sum('assistant_messages'))}</b>assistant questions</span>
            <span><b>{using.length} of {rows.length}</b>gyms using AI</span>
          </div>
          {using.length === 0 ? (
            <p className="meta">No gym's members used the AI coach or the assistant in these {days} days.
              {' '}The coach appears in the member app once its Edge Function is deployed and a gym's plan includes it.</p>
          ) : (
            <table className="dd-table" style={{ marginTop: 12 }}>
              <thead>
                <tr><th>Gym</th><th className="num">Coach messages</th><th className="num">Members</th><th className="num">Tokens in / out</th>
                  <th className="num">Est. cost</th>
                  {money && <><th className="num">AI paid</th><th className="num">Paid in all</th><th className="num">AI margin</th></>}
                  <th className="num">Assistant</th><th style={{ width: '16%' }}>Share</th></tr>
              </thead>
              <tbody>
                {using.map((r) => {
                  const x = m(r.gym_id);
                  return (
                    <tr key={r.gym_id} data-ai-gym={r.gym_id}>
                      <td><Link to={`/gyms/${r.gym_id}`}>{r.name}</Link>
                        {losing(r.gym_id) && <> <span className="pill warn" data-ai-losing>Costs more than it paid</span></>}</td>
                      <td className="num"><b style={{ color: 'var(--text)' }}>{n(r.coach_messages)}</b></td>
                      <td className="num">{n(r.coach_members)}</td>
                      <td className="num">{tokens(r.tokens_in)} / {tokens(r.tokens_out)}</td>
                      <td className="num">{x?.cost_php != null ? peso(x.cost_php) : usd(costUsd(r))}</td>
                      {money && <>
                        <td className="num">{x ? peso(x.topups_paid) : ''}</td>
                        <td className="num">{x ? peso(x.topups_paid + x.plan_paid) : ''}</td>
                        <td className="num">{x?.cost_php != null ? peso(x.topups_paid - x.cost_php) : <span className="meta">set a rate</span>}</td>
                      </>}
                      <td className="num">{n(r.assistant_messages)}{r.assistant_members ? ` · ${r.assistant_members} people` : ''}</td>
                      <td><div className="meter"><span style={{ width: `${((r.coach_messages + r.assistant_messages) / top) * 100}%` }} /></div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}
    </section>
  );
}
