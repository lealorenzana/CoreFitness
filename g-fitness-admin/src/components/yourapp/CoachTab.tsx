import { useCallback, useEffect, useState } from 'react';
import { CameraButton } from '../ui/CameraCapture';
import { Bolt, Bot, Coins, Paperclip, Smartphone } from 'lucide-react';
import { YaStage } from './stage';
import { useYaSave } from './stageCtx';
import { Link } from 'react-router-dom';
import { showToast } from '../../utils/toast';
import { shrinkImage } from '../../utils/shrinkImage';
import { formatUsd, getAiUsage, setAiLimits, type AiUsageResult } from '../../lib/api/aiCoach';
import { aiAllowance, buyTopUp, type AiAllowance } from '../../lib/api/aiTopups';
import { payOptions, type PayOption } from '../../lib/api/subscription';
import { payOnline, paymongoReady, waitForPayment } from '../../lib/api/paymongo';
import { getGymContext } from '../../lib/gymContext';
import SkelRows from '../ui/SkelRows';
import Modal from '../ui/Modal';

const peso = (n: string | number) => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });
const STATUS = { pending: 'Waiting for Core Fitness', paid: 'Added', rejected: 'Not added' } as const;
const PACKS = [1, 2, 3, 4, 5, 10];
/** The three sizes the mock-up offers as cards; the select below takes any of PACKS. */
const CARDS = [1, 3, 10];

/**
 * Your app → AI coach (0147, 0163, 0189), in the approved mock-up's layout
 * (2026-10-25): the switch, this month's totals, the two limits, buying more,
 * and a member's chat on the phone beside it.
 *
 * **Totals only**, as AiCoachCard (which Setup still uses): how many members,
 * never who — the mock-up's "busiest member" tile is not drawn, because a
 * per-person figure is exactly what this card promises not to show. The cost
 * is an estimate and says where the real bill is. Only the owner changes the
 * limits or buys messages; the desk reads them.
 */
export default function CoachTab({ enabled, sold, onToggle }: { enabled: boolean; sold: boolean; onToggle: () => void }) {
  const [res, setRes] = useState<AiUsageResult | null>(null);
  const [owner, setOwner] = useState(false);
  const [daily, setDaily] = useState('');
  const [monthly, setMonthly] = useState('');
  const [, setSaving] = useState(false);
  /** The owner's allowance from Core Fitness (0189): null for the desk, or before 0189. */
  const [allow, setAllow] = useState<AiAllowance | null>(null);

  const load = useCallback(async () => {
    const [r, ctx, a] = await Promise.all([getAiUsage(), getGymContext(), aiAllowance()]);
    setRes(r);
    setAllow(a);
    setOwner(ctx?.role === 'admin');
    if (r.ok) { setDaily(String(r.usage.daily_limit)); setMonthly(String(r.usage.monthly_limit)); }
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const save = async (quiet = false): Promise<boolean> => {
    const d = Number(daily), m = Number(monthly);
    const maxD = (res?.ok ? res.usage.plan_daily_cap : null) ?? 500;
    const maxM = (res?.ok ? res.usage.plan_monthly_cap : null) ?? 100000;
    if (!Number.isInteger(d) || d < 1 || d > maxD) { showToast(`A daily limit is 1 to ${maxD} messages${maxD < 500 ? ' on your plan' : ''}.`, 'error'); return false; }
    if (!Number.isInteger(m) || m < 1 || m > maxM) { showToast(`A monthly limit is 1 to ${maxM.toLocaleString('en-PH')} messages${maxM < 100000 ? ' on your plan' : ''}.`, 'error'); return false; }
    setSaving(true);
    try { await setAiLimits(d, m); await load(); if (!quiet) showToast('Saved. The new limits apply to the next message.', 'success'); return true; }
    catch (e) { showToast(e instanceof Error ? e.message : 'That could not be saved', 'error'); return false; }
    finally { setSaving(false); }
  };
  // One Save for Your app (2026-11-23): the AI limits join the page's save bar.
  const limitsDirty = owner && !!res?.ok && (daily !== String(res.usage.daily_limit) || monthly !== String(res.usage.monthly_limit));
  useYaSave('ai', 'AI assistant', limitsDirty, save, () => { if (res?.ok) { setDaily(String(res.usage.daily_limit)); setMonthly(String(res.usage.monthly_limit)); } });

  const u = res?.ok ? res.usage : null;
  const capD = u?.plan_daily_cap ?? null;
  const capM = u?.plan_monthly_cap ?? null;
  const pct = u && u.monthly_limit > 0 ? Math.min(100, Math.round((u.messages_month / u.monthly_limit) * 100)) : 0;
  const resets = (() => {
    if (!u?.month_start) return null;
    const [y, mo] = u.month_start.split('-').map(Number);
    return new Date(y, mo, 1).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
  })();

  return (
    <div className="a-grid" style={{ gridTemplateColumns: 'minmax(0, 1fr)', flex: 1 }}>
      <div className="a-card a-scroll" data-card="ai-coach">
        <div className="a-ct">
          <h3><Bot size={16} />AI assistant</h3>
          {owner && sold && (
            <button type="button" className={`a-toggle ${enabled ? '' : 'off'}`} onClick={onToggle}
              aria-pressed={enabled} aria-label={enabled ? 'Switch off the AI assistant' : 'Switch on the AI assistant'} />
          )}
        </div>
        {res === null ? <SkelRows label="Loading…" />
          : !res.ok ? <p className="a-sub">{res.missing ? 'This needs migration 0147.' : `The coach's usage could not be loaded: ${res.error}`}</p>
          : u && (
          <>
            <p className="a-sub" style={{ marginBottom: 16 }}>
              How much your members can talk to the assistant, and how much they have this month. You see totals for the whole gym — never who asked what.
              {!enabled && ' The coach is switched off, so your members do not see it right now.'}
            </p>
            {allow && <Credits a={allow} onRaise={() => { if (allow.plan_monthly) setMonthly(String(allow.plan_monthly)); }} />}
            <div className="a-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
              <div className="a-card" style={{ padding: 16 }} data-tip={`of the gym's ${u.monthly_limit.toLocaleString('en-PH')} for the month`}>
                <div className="a-lbl">Messages this month</div><div className="a-num" style={{ fontSize: 22 }}>{u.messages_month.toLocaleString('en-PH')}</div>
                <div className="a-meter" style={{ marginTop: 6 }}><i style={{ width: `${pct}%` }} /></div>
                <div className="a-sub" style={{ marginTop: 4 }}>of {u.monthly_limit.toLocaleString('en-PH')}{resets ? ` · resets ${resets}` : ''}</div>
              </div>
              <div className="a-card" style={{ padding: 16 }} data-tip="how many members asked it anything this month — a count, never who">
                <div className="a-lbl">Members using it</div><div className="a-num" style={{ fontSize: 22 }}>{u.members_using_month.toLocaleString('en-PH')}</div><div className="a-sub">this month</div>
              </div>
              <div className="a-card" style={{ padding: 16 }} data-tip="messages since midnight, Manila time">
                <div className="a-lbl">Today</div><div className="a-num" style={{ fontSize: 22 }}>{u.messages_today.toLocaleString('en-PH')}</div><div className="a-sub">messages</div>
              </div>
              <div className="a-card" style={{ padding: 16 }} data-tip="this month, in US dollars — an estimate, not a bill">
                <div className="a-lbl">Estimated cost</div><div className="a-num" style={{ fontSize: 22 }}>{formatUsd(u.est_cost_usd_month)}</div><div className="a-sub">this month</div>
              </div>
            </div>
            <p className="a-sub" style={{ marginTop: 14 }}>Estimated at Claude Sonnet 5.5's list price. Your real bill is on console.anthropic.com.</p>
            <DayBars days={u.days} />

            <div className="a-setting" style={{ marginTop: 18 }}>
              <div className="t"><b>Messages per member per day</b><small>keeps one person from using the gym's month{owner ? ` · 1 to ${capD ?? 500}${capD ? ', the most your plan allows' : ''}` : ''}</small></div>
              {owner ? (
                <div className="flex items-center gap-2">
                  {[10, 20, 40].filter((n) => n <= (capD ?? 500)).map((n) => (
                    <button key={n} type="button" className={`a-chip ${daily === String(n) ? 'on' : ''}`} onClick={() => setDaily(String(n))}>{n}</button>
                  ))}
                  <input id="ai-daily" type="number" min={1} max={capD ?? 500} step={1} className="a-in" style={{ width: 76, textAlign: 'center' }}
                    aria-label="Messages per member per day" value={daily} onChange={(e) => setDaily(e.target.value)} />
                </div>
              ) : <b id="ai-daily">{Number(daily).toLocaleString('en-PH')}</b>}
            </div>
            <div className="a-setting">
              <div className="t"><b>Messages for the whole gym per month</b><small>{owner ? `1 to ${(capM ?? 100000).toLocaleString('en-PH')}${capM ? ', the most your plan allows' : ''}` : 'the gym’s month'}</small></div>
              {owner ? (
                <input id="ai-monthly" type="number" min={1} max={capM ?? 100000} step={1} className="a-in" style={{ width: 110, textAlign: 'center' }}
                  aria-label="Messages for the whole gym per month" value={monthly} onChange={(e) => setMonthly(e.target.value)} />
              ) : <b id="ai-monthly">{Number(monthly).toLocaleString('en-PH')}</b>}
            </div>
            <div className="a-setting">
              <div className="t"><b>Who can use it</b><small>set per plan on Plans → What each unlocks</small></div>
              <Link to="/membership-plans" className="a-btn ghost sm">Open Plans</Link>
            </div>
            {(capD != null || capM != null) && (
              <div className="a-hint" style={{ marginTop: 4 }}>
                <Bolt size={15} />
                <span>Your Core Fitness plan allows up to {capD != null ? `${capD} a member a day` : 'any number a day'} and{' '}
                  {capM != null ? `${capM.toLocaleString('en-PH')} a month for the gym` : 'any number a month'}. You can set lower limits, never higher.{' '}
                  <Link to="/subscription" style={{ color: 'var(--a-p300)' }}>See plans →</Link></span>
              </div>
            )}
            {!owner && <p className="a-sub" style={{ marginTop: 8 }}>Only the gym's owner can change these.</p>}
          </>
        )}
        <TopUps />
      </div>

      <YaStage sec="coach">
      <div className="a-stage">
        <div className="cap"><Smartphone size={13} />Live preview · a member's chat</div>
        <div className="a-phone"><div className="scr">
          <b style={{ fontSize: 15 }}>Coach</b>
          <div className="a-phcard on-fill" style={{ alignSelf: 'flex-end', maxWidth: '85%', background: 'var(--fill-primary, #2a2050)', borderColor: 'transparent', color: '#fff' }}>What should I do today? Legs are sore.</div>
          <div className="a-phcard" style={{ maxWidth: '90%' }}>Then upper body: push-ups, rows and planks, kept light. Walking helps sore legs recover.</div>
          <div className="a-sub" style={{ textAlign: 'center', marginTop: 'auto' }}>
            {u ? `Each member gets ${u.daily_limit.toLocaleString('en-PH')} messages a day` : 'A sample conversation'}
          </div>
          <div className="a-sub" style={{ textAlign: 'center', fontSize: 10 }}>Sample conversation</div>
        </div></div>
      </div>
      </YaStage>
    </div>
  );
}

/**
 * What Core Fitness gives this gym, said first (2026-10-25): the plan's monthly
 * messages (set by the platform), the gym's own limit under it, what is used and
 * left this month, and prepaid top-ups. The owner asked to see "my credits"; it
 * was all here, at the bottom, under "Need more?".
 */
function Credits({ a, onRaise }: { a: AiAllowance; onRaise: () => void }) {
  const used = Number(a.used);
  const left = Math.max(0, a.monthly - used);
  const below = a.plan_monthly != null && a.monthly < a.plan_monthly;
  const pct = a.monthly > 0 ? Math.min(100, Math.round((used / a.monthly) * 100)) : 0;
  return (
    <div className="a-card glow" style={{ marginBottom: 20, padding: 20 }} data-ai-credits>
      <div className="a-ct"><h3><Coins size={16} />Your AI assistant credits</h3><small>set by Core Fitness, used by your members</small></div>
      <div className="a-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 18, marginTop: 6 }}>
        <div><div className="a-lbl">Your plan gives</div><div className="a-num" style={{ fontSize: 22 }}>{a.plan_monthly != null ? a.plan_monthly.toLocaleString('en-PH') : 'No cap'}</div><div className="a-sub">messages a month</div></div>
        <div><div className="a-lbl">Your limit</div><div className="a-num" style={{ fontSize: 22 }}>{a.monthly.toLocaleString('en-PH')}</div><div className="a-sub">{below ? 'below what your plan allows' : 'the month’s allowance'}</div></div>
        <div><div className="a-lbl">Left this month</div><div className="a-num" style={{ fontSize: 22, color: left === 0 ? 'var(--a-a300)' : undefined }}>{left.toLocaleString('en-PH')}</div><div className="a-sub">{used.toLocaleString('en-PH')} used · starts again on the 1st</div></div>
        <div><div className="a-lbl">Top-up credits</div><div className="a-num" style={{ fontSize: 22 }}>{a.credits.toLocaleString('en-PH')}</div><div className="a-sub">used after the month&rsquo;s, never expire</div></div>
      </div>
      <div className="a-meter" style={{ marginTop: 16 }}><i style={{ width: `${pct}%`, background: pct >= 100 ? 'var(--a-amber)' : undefined }} /></div>
      {below && (
        <div className="a-hint" style={{ marginTop: 16 }}><Coins size={15} />
          <span>Your plan allows {a.plan_monthly!.toLocaleString('en-PH')} a month, but your limit is {a.monthly.toLocaleString('en-PH')}.{' '}
            <button type="button" className="a-link" style={{ color: 'var(--a-p300)' }} onClick={onRaise}>Use all {a.plan_monthly!.toLocaleString('en-PH')}</button>, then Save below.</span>
        </div>
      )}
    </div>
  );
}

/** One bar per day of this Manila month so far; the height is that day's share of the busiest. */
function DayBars({ days }: { days: { day: string; messages: number }[] }) {
  if (days.length === 0) return null;
  const top = Math.max(1, ...days.map((d) => d.messages));
  const label = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }); };
  const [yy, mm] = days[0].day.split('-').map(Number);
  const slots = Math.max(days.length, new Date(yy, mm, 0).getDate() || days.length);
  return (
    <div style={{ marginTop: 22 }}>
      <div className="a-lbl" style={{ marginBottom: 10 }}>Messages each day this month</div>
      <div className="grid items-end gap-[3px] h-16" data-days={days.length} style={{ gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))` }}>
        {days.map((d) => (
          <div key={d.day} className="min-w-0 h-full flex items-end" tabIndex={0}
            data-tip={`${label(d.day)}: ${d.messages.toLocaleString('en-PH')} message${d.messages === 1 ? '' : 's'}`}>
            <div className="w-full rounded-sm" style={{ height: d.messages ? `${Math.max(6, (d.messages / top) * 100)}%` : 2, background: d.messages ? 'var(--a-p400)' : 'var(--a-high)' }} />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * More messages this month (0189): the allowance and what is used, the top-up
 * messages left, and buying more at the platform's price — online when PayMongo
 * is on, else by transfer with a reference Core Fitness checks. The owner's only.
 */
export function TopUps({ returnPath = '/gym-app?tab=coach' }: { returnPath?: string }) {
  const [a, setA] = useState<AiAllowance | null | undefined>(undefined);
  const [opts, setOpts] = useState<PayOption[]>([]);
  const [acct, setAcct] = useState<PayOption | null>(null);
  const [packs, setPacks] = useState(1);
  const [reference, setReference] = useState('');
  const [proof, setProof] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(false);
  const [confirming, setConfirming] = useState<'waiting' | 'slow' | null>(null);
  useEffect(() => { void paymongoReady().then(setOnline); }, []);
  const load = useCallback(async () => {
    const [x, o] = await Promise.all([aiAllowance(), payOptions()]);
    setA(x); setOpts(o ?? []);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  useEffect(() => waitForPayment((state, row) => {
    if (row && row.purpose !== 'ai_topup') return;
    if (state === 'paid') { setConfirming(null); showToast(`Payment received: ${row?.description ?? 'messages added'}`, 'success'); void load(); }
    else setConfirming(state);
  }), [load]);

  if (!a) return null; // before 0189, or not the owner: nothing to buy here
  const used = Number(a.used);
  const price = Number(a.topup_price);
  const payNow = async () => {
    setBusy(true);
    try { await payOnline('ai_topup', { packs }, returnPath); }
    catch (e) { setBusy(false); showToast(e instanceof Error ? e.message : 'Could not open the payment', 'error'); }
  };
  const send = async () => {
    setBusy(true);
    try { await buyTopUp(packs, reference.trim(), proof); showToast('Sent. Core Fitness adds the messages once it sees the payment', 'success'); setReference(''); setProof(null); await load(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Could not send', 'error'); }
    finally { setBusy(false); }
  };

  const left = Math.max(0, a.monthly - used);
  const pct = a.monthly > 0 ? Math.min(100, (used / a.monthly) * 100) : 0;
  const total = peso(packs * price);
  const panel = { border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.1)', borderRadius: 12, padding: 18, display: 'flex', flexDirection: 'column' as const, gap: 12, minWidth: 0 };
  const stat = (label: string, value: string, note: string, key: string) => (
    <div style={{ padding: '14px 16px', minWidth: 0 }} data-topup-stat={key}>
      <div className="a-lbl">{label}</div>
      <div className="a-num" style={{ fontSize: 22, marginTop: 4 }}>{value}</div>
      <div className="a-sub" style={{ marginTop: 2 }}>{note}</div>
    </div>
  );

  // Laid out 2026-12-08 (owner: "fix the alignment and spacing"): usage first, then the pack, then the two ways to pay side by side.
  return (
    <div data-ai-topups style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <div className="a-ct" style={{ marginBottom: 6 }}><h3><Bolt size={16} />Need more this month?</h3></div>
        <p className="a-sub" style={{ lineHeight: 1.5 }}>You are told at 80% and when they run out. Top-ups are used only after the month's messages and never expire. It starts again on the 1st.</p>
      </div>

      <div style={{ border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.1)', borderRadius: 12 }}>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
          {stat('Used this month', `${used.toLocaleString('en-PH')} of ${a.monthly.toLocaleString('en-PH')}`, a.plan_monthly != null ? `your plan includes ${a.plan_monthly.toLocaleString('en-PH')}` : 'set by your limits', 'used')}
          <div style={{ borderLeft: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.1)' }}>{stat('Left this month', left.toLocaleString('en-PH'), 'starts again on the 1st', 'left')}</div>
          <div style={{ borderLeft: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.1)' }}>{stat('Top-up messages', a.credits.toLocaleString('en-PH'), 'used after the month, never expire', 'credits')}</div>
        </div>
        <div style={{ padding: '0 16px 14px' }}>
          <span className="sr-only" data-ai-used>{used.toLocaleString('en-PH')} of {a.monthly.toLocaleString('en-PH')} used · {a.credits.toLocaleString('en-PH')} top-up message{a.credits === 1 ? '' : 's'} left</span>
          <div style={{ height: 6, borderRadius: 99, background: 'rgb(var(--hair-rgb, 255 255 255) / 0.1)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${pct}%`, borderRadius: 99, background: pct >= 80 ? 'var(--color-secondary, var(--a-amber))' : 'var(--color-primary)' }} />
          </div>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-end gap-3" style={{ marginBottom: 10 }}>
          <div className="min-w-0 flex-1"><div className="a-lbl">Choose a top-up</div>
            <div className="a-sub" style={{ marginTop: 2 }}>Buy more: {a.topup_messages.toLocaleString('en-PH')} messages for {peso(price)}</div></div>
          <label className="flex items-center gap-2 a-sub">Other sizes
            <select className="a-in" style={{ width: 'auto', height: 36 }} value={packs} onChange={(e) => setPacks(Number(e.target.value))} aria-label="Packs">
              {PACKS.map((n) => <option key={n} value={n}>{(n * a.topup_messages).toLocaleString('en-PH')} messages · {peso(n * price)}</option>)}
            </select>
          </label>
        </div>
        <div className="a-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {CARDS.map((n) => (
            <button key={n} type="button" className={`a-opt ${packs === n ? 'on' : ''}`} style={{ padding: '16px 18px', gap: 6 }} onClick={() => setPacks(n)} aria-pressed={packs === n}>
              <b>+{(n * a.topup_messages).toLocaleString('en-PH')} messages</b><div className="price">{peso(n * price)}</div>
            </button>
          ))}
        </div>
      </div>

      {confirming && <p className="a-sub" data-topup-confirming>{confirming === 'waiting' ? 'Confirming your payment with PayMongo…' : 'PayMongo has not confirmed it yet. The messages appear here once it does.'}</p>}

      <div className="a-grid" style={{ gridTemplateColumns: online ? 'minmax(0, 2fr) minmax(0, 3fr)' : 'minmax(0, 1fr)', gap: 12 }}>
        {online && (
          <div style={panel} data-topup-online>
            <div><b style={{ fontSize: 14 }}>Pay online</b><div className="a-sub" style={{ marginTop: 3, lineHeight: 1.5 }}>GCash, Maya, card or QR Ph through PayMongo. The messages are added the moment it clears.</div></div>
            <button type="button" className="a-btn amber" style={{ marginTop: 'auto', alignSelf: 'flex-start' }} disabled={busy} onClick={() => void payNow()}>
              {busy ? 'Opening PayMongo…' : `Pay ${total} online, added at once`}
            </button>
          </div>
        )}
        <div style={panel}>
          <div><b style={{ fontSize: 14 }}>{online ? 'Or pay by transfer' : 'Pay by transfer'}</b>
            <div className="a-sub" style={{ marginTop: 3 }}>Send {total} to Core Fitness, then the reference. Added once Core Fitness sees it.</div></div>
          {opts.length > 0 ? (
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 8 }} data-topup-accounts>
              {opts.map((o) => (
                <button type="button" key={o.id} onClick={() => setAcct(o)} className="text-left" style={{ padding: '8px 12px', borderRadius: 8, background: 'rgb(var(--hair-rgb, 255 255 255) / 0.05)', cursor: 'pointer' }}>
                  <div className="a-lbl">{o.label}</div><b style={{ fontSize: 13 }}>{o.account_number ?? o.account_name ?? 'QR code'}</b>
                  <span className="sr-only">{o.label} {o.account_number ?? ''}, open</span>
                </button>
              ))}
            </div>
          ) : <p className="a-sub">Core Fitness has not published how to pay yet. Ask in Help.</p>}
          <div className="flex flex-wrap items-center gap-2">
            <input className="a-in" style={{ flex: 1, minWidth: 160, width: 'auto', height: 38 }} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={60}
              placeholder="Reference number" aria-label="Reference number" />
            <label className="a-btn ghost sm" style={{ cursor: 'pointer', height: 38 }}>
              <Paperclip size={13} />{proof ? 'Receipt attached' : 'Attach receipt'}
              <input type="file" accept="image/*" aria-label="Receipt screenshot" className="sr-only"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void shrinkImage(f).then(setProof).catch((err) => showToast(err.message, 'error')); }} />
            </label>
            <CameraButton title="Receipt screenshot" className="a-btn ghost sm" label={proof ? 'Retake receipt' : 'Use camera'}
              onFile={(f) => void shrinkImage(f).then(setProof).catch((err) => showToast(err.message, 'error'))} />
            <button type="button" className="a-btn" style={{ height: 38 }} disabled={busy || reference.trim().length < 4 || opts.length === 0} onClick={() => void send()}>{busy ? 'Sending…' : 'Send'}</button>
          </div>
        </div>
      </div>

      {a.topups.length > 0 && (
        <div>
          <div className="a-lbl" style={{ marginBottom: 4 }}>Your top-ups</div>
          {a.topups.slice(0, 5).map((t) => (
            <div key={t.id} className="a-row" data-topup={t.status} style={{ padding: '10px 0' }}>
              <div className="t"><b>{t.messages.toLocaleString('en-PH')} messages · {peso(t.amount)}</b><small>ref {t.reference} · {day(t.created_at)}</small></div>
              <span className={`a-pill ${t.status === 'paid' ? 'v' : t.status === 'rejected' ? 'a' : ''}`}>{STATUS[t.status]}{t.reason ? `: ${t.reason}` : ''}</span>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={!!acct} onClose={() => setAcct(null)} title={acct?.label ?? 'Account'} subtitle={`Send ${total} here, then type the reference`} hideFooter size="sm">
        {acct && (
          <div className="flex flex-col" style={{ gap: 12 }} data-topup-account-window>
            {acct.account_name && <div><div className="a-lbl">Account name</div><b>{acct.account_name}</b></div>}
            {acct.account_number && (
              <div className="flex items-center justify-between gap-3">
                <div><div className="a-lbl">Account number</div><b style={{ fontSize: 18, letterSpacing: 0.5 }}>{acct.account_number}</b></div>
                <button type="button" className="a-btn ghost sm" onClick={() => void navigator.clipboard.writeText(acct.account_number!).then(() => showToast('Number copied', 'success'), () => showToast('Could not copy: select the number instead', 'error'))}>Copy number</button>
              </div>
            )}
            {acct.qr_image && <img src={acct.qr_image} alt={`${acct.label} QR code`} style={{ width: 220, maxWidth: '100%', borderRadius: 12, background: '#fff', padding: 8, alignSelf: 'center' }} />}
            {acct.instructions && <p className="a-sub" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{acct.instructions}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}
