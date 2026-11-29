import { useCallback, useEffect, useState } from 'react';
import { BadgePercent, Megaphone, Pencil, Plus, Ticket } from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import InfoDot from './InfoDot';
import SkelRows from './ui/SkelRows';
import { listPlatformPlans, type PlatformPlan } from '../lib/platform';

/**
 * Settings → Offers (0300, 0301): promo codes and the new-customer offer. Every rule is the database's: a code is
 * used once per gym or application, never past its limit or expiry, and replaces an offer only when it saves more.
 * 0302: each can be for some plans only (none picked = every plan). Renders a note before 0300.
 */
type Kind = 'percent' | 'amount';
interface Promo { id: string; code: string; kind: Kind; value: number | string; months: number | null; max_uses: number | null;
  expires_on: string | null; note: string | null; active: boolean; uses: number; plan_keys?: string[] | null }
interface Offer { on: boolean; kind: Kind | null; value: number | string | null; months: number | null; note: string | null; plans?: string[] | null }
interface Draft { id: string | null; code: string; kind: Kind; value: string; months: string; max_uses: string; expires_on: string; note: string; active: boolean; plans: string[] }

const BLANK: Draft = { id: null, code: '', kind: 'percent', value: '', months: '', max_uses: '', expires_on: '', note: '', active: true, plans: [] };
export const offerWords = (kind: Kind | null, value: number | string | null, months: number | null) =>
  kind == null || value == null ? '' : `${kind === 'percent' ? `${Number(value)}% off` : `₱${Number(value).toLocaleString('en-PH')} off a month`}${months ? ` for ${months} month${months === 1 ? '' : 's'}` : ', for good'}`;

export default function PlatformOffers() {
  const [promos, setPromos] = useState<Promo[] | null | undefined>(undefined);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [plans, setPlans] = useState<PlatformPlan[]>([]);
  useEffect(() => { void listPlatformPlans().then((p) => setPlans(p.filter((x) => x.key !== 'trial' && (x.is_active || x.price_monthly !== null))), () => setPlans([])); }, []);
  const planWords = (keys: string[] | null | undefined) => (keys && keys.length
    ? `${keys.map((k) => plans.find((p) => p.key === k)?.name ?? k).join(', ')} only` : 'every plan');

  const load = useCallback(async () => {
    const [p, o] = await Promise.all([supabase.rpc('platform_promos'), supabase.rpc('platform_offer_settings')]);
    setPromos(p.error ? null : ((p.data ?? []) as Promo[]));
    setOffer(o.error ? null : (o.data as Offer | null) ?? { on: false, kind: 'percent', value: null, months: null, note: null });
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, said: string) => {
    setBusy(true); setMsg(null);
    const { error } = await fn();
    setBusy(false);
    if (error) { setMsg({ text: error.message, bad: true }); return false; }
    setMsg({ text: said }); await load(); return true;
  };
  const num = (s: string) => (s.trim() === '' ? null : Number(s));

  if (promos === undefined) return <section className="card set-6"><SkelRows label="Loading offers…" /></section>;
  if (promos === null) return <section className="card set-6"><p className="empty">Paste migration 0300 to make promo codes and offers.</p></section>;

  const saveCode = () => draft && void run(() => supabase.rpc('platform_save_promo', {
    p_id: draft.id, p_code: draft.code, p_kind: draft.kind, p_value: num(draft.value), p_months: num(draft.months),
    p_max_uses: num(draft.max_uses), p_expires_on: draft.expires_on || null, p_note: draft.note || null, p_active: draft.active,
    p_plan_keys: draft.plans.length ? draft.plans : null,
  }), draft.id ? 'Code saved' : 'Code made').then((ok) => { if (ok) setDraft(null); });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }} data-platform-offers>
      <section className="card set-6" data-promo-codes>
        <h2 className="section-title"><Ticket size={14} /> Promo codes <InfoDot tip="An applicant types one before paying, an owner on Your plan. Each gym or application uses a code once. A code replaces an offer only when it saves them more." /></h2>
        {promos.length === 0 && !draft && <p className="empty">No codes yet.</p>}
        <div className="set-admins">
          {promos.map((p) => (
            <div key={p.id} className="set-admin" data-promo={p.code}>
              <span className="avatar"><BadgePercent size={15} /></span>
              <span className="grow" style={{ flexBasis: 160 }}>
                <span className="name" style={{ fontSize: 13.5 }}>{p.code}
                  {!p.active && <span className="pill" style={{ marginLeft: 8 }}>off</span>}
                  {p.active && p.expires_on && p.expires_on < new Date().toISOString().slice(0, 10) && <span className="pill" style={{ marginLeft: 8 }}>expired</span>}</span>
                <span className="meta" style={{ marginTop: 1 }}>
                  {offerWords(p.kind, p.value, p.months)} · {planWords(p.plan_keys)} · used {p.uses}{p.max_uses ? ` of ${p.max_uses}` : ''}{p.expires_on ? ` · until ${p.expires_on}` : ''}{p.note ? ` · ${p.note}` : ''}
                </span>
              </span>
              <button type="button" className="btn ghost sm" aria-label={`Edit ${p.code}`} onClick={() => setDraft({
                id: p.id, code: p.code, kind: p.kind, value: String(Number(p.value)), months: p.months ? String(p.months) : '',
                max_uses: p.max_uses ? String(p.max_uses) : '', expires_on: p.expires_on ?? '', note: p.note ?? '', active: p.active, plans: p.plan_keys ?? [] })}><Pencil size={13} /> Edit</button>
            </div>
          ))}
        </div>
        {draft ? (
          <form className="set-rules" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); saveCode(); }} data-promo-form>
            <div className="set-rule"><label htmlFor="pc-code">Code</label>
              <div className="set-rule__in"><input id="pc-code" required maxLength={24} value={draft.code} placeholder="LAUNCH50"
                onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} /></div>
              <small>Letters and numbers, 3 to 24.</small></div>
            <OfferFields id="pc" kind={draft.kind} value={draft.value} months={draft.months}
              onChange={(v) => setDraft({ ...draft, ...v })} />
            <PlanPick id="pc" plans={plans} value={draft.plans} onChange={(v) => setDraft({ ...draft, plans: v })} />
            <div className="set-rule"><label htmlFor="pc-uses">How many gyms may use it</label>
              <div className="set-rule__in"><input id="pc-uses" type="number" min={1} value={draft.max_uses} placeholder="no limit"
                onChange={(e) => setDraft({ ...draft, max_uses: e.target.value })} /><span>gyms</span></div><small>Empty: no limit.</small></div>
            <div className="set-rule"><label htmlFor="pc-exp">Last day to use it</label>
              <div className="set-rule__in"><input id="pc-exp" type="date" value={draft.expires_on}
                onChange={(e) => setDraft({ ...draft, expires_on: e.target.value })} /></div><small>Empty: it never expires.</small></div>
            <div className="set-rule"><label htmlFor="pc-note">Note</label>
              <div className="set-rule__in"><input id="pc-note" maxLength={300} value={draft.note} placeholder="Launch week, Facebook ad"
                onChange={(e) => setDraft({ ...draft, note: e.target.value })} /></div><small>Shown to the gym with its discount.</small></div>
            <span style={{ display: 'block', fontSize: 13, fontWeight: 650, marginBottom: 6 }}>People can use it</span>
            <div className="ptabs" role="radiogroup" aria-label="People can use it" style={{ marginBottom: 10 }} data-promo-active>
              <button type="button" role="radio" aria-checked={draft.active} className={draft.active ? 'on' : undefined} onClick={() => setDraft({ ...draft, active: true })}>On</button>
              <button type="button" role="radio" aria-checked={!draft.active} className={!draft.active ? 'on' : undefined} onClick={() => setDraft({ ...draft, active: false })}>Off</button>
            </div>
            <div className="row set-actions"><button className="btn" type="submit" disabled={busy}>{draft.id ? 'Save code' : 'Make code'}</button>
              <button className="btn ghost" type="button" onClick={() => setDraft(null)}>Cancel</button></div>
          </form>
        ) : (
          <div className="row set-actions"><button type="button" className="btn" onClick={() => setDraft(BLANK)} data-new-promo><Plus size={13} /> New code</button></div>
        )}
      </section>

      {offer && (
        <form className="card set-6" data-new-offer onSubmit={(e) => { e.preventDefault(); void run(() => supabase.rpc('platform_set_new_offer', {
          p_on: offer.on, p_kind: offer.kind ?? 'percent', p_value: offer.value === '' ? null : offer.value, p_months: offer.months, p_note: offer.note || null,
          p_plans: offer.plans && offer.plans.length ? offer.plans : null,
        }), offer.on ? 'The offer is on for new gyms' : 'The offer is off'); }}>
          <h2 className="section-title"><Megaphone size={14} /> New-customer offer <InfoDot tip="While it is on, every new application carries it, the website shows its line, and the gym gets it when you let it in, starting after its trial." /></h2>
          <span style={{ display: 'block', fontSize: 13, fontWeight: 650, marginBottom: 6 }}>On for new gyms</span>
          <div className="ptabs" role="radiogroup" aria-label="On for new gyms" style={{ marginBottom: 10 }} data-offer-on>
              <button type="button" role="radio" aria-checked={offer.on} className={offer.on ? 'on' : undefined} onClick={() => setOffer({ ...offer, on: true })}>On</button>
              <button type="button" role="radio" aria-checked={!offer.on} className={!offer.on ? 'on' : undefined} onClick={() => setOffer({ ...offer, on: false })}>Off</button>
            </div>
          <div className="set-rules">
            <OfferFields id="no" kind={(offer.kind ?? 'percent') as Kind} value={offer.value == null ? '' : String(Number(offer.value))}
              months={offer.months ? String(offer.months) : ''}
              onChange={(v) => setOffer({ ...offer, ...(v.kind ? { kind: v.kind } : {}), ...(v.value !== undefined ? { value: v.value === '' ? null : v.value } : {}),
                ...(v.months !== undefined ? { months: v.months === '' ? null : Number(v.months) } : {}) })} />
            <PlanPick id="no" plans={plans} value={offer.plans ?? []} onChange={(v) => setOffer({ ...offer, plans: v })} />
            <div className="set-rule"><label htmlFor="no-note">The line the website shows</label>
              <div className="set-rule__in"><input id="no-note" maxLength={300} value={offer.note ?? ''} placeholder="New gyms: 30% off your first 2 months"
                onChange={(e) => setOffer({ ...offer, note: e.target.value })} /></div>
              <small>Public: anyone visiting the website reads it.</small></div>
          </div>
          <div className="row set-actions"><button className="btn" type="submit" disabled={busy}>Save the offer</button></div>
        </form>
      )}
      {msg && <p className={`mail-result${msg.bad ? ' bad' : ''}`} role="status">{msg.text}</p>}
    </div>
  );
}

/** Percent or an amount off each month, and for how many months (empty: for good). */
export function OfferFields({ id, kind, value, months, onChange }: {
  id: string; kind: Kind; value: string; months: string; onChange: (v: Partial<{ kind: Kind; value: string; months: string }>) => void;
}) {
  return (
    <>
      <div className="set-rule"><label htmlFor={`${id}-kind`}>Discount</label>
        <div className="set-rule__in">
          <select id={`${id}-kind`} value={kind} style={{ flex: 1, minWidth: 0 }} onChange={(e) => onChange({ kind: e.target.value as Kind })}>
            <option value="percent">Percent off</option><option value="amount">Pesos off each month</option>
          </select>
          <input id={`${id}-value`} aria-label={kind === 'percent' ? 'Percent' : 'Pesos'} type="number" min={1} max={kind === 'percent' ? 100 : undefined}
            step="0.01" required value={value} style={{ width: 96, flex: 'none' }} onChange={(e) => onChange({ value: e.target.value })} /><span>{kind === 'percent' ? '%' : '₱'}</span>
        </div>
        <small>{kind === 'percent' ? 'Off the plan price, each covered month.' : 'Off each covered month, never below ₱0.'}</small></div>
      <div className="set-rule"><label htmlFor={`${id}-months`}>For how many months</label>
        <div className="set-rule__in"><input id={`${id}-months`} type="number" min={1} max={60} value={months} placeholder="for good" style={{ minWidth: 110 }}
          onChange={(e) => onChange({ months: e.target.value })} /><span>months</span></div>
        <small>Empty: for good. Counts from the gym's next unpaid month.</small></div>
    </>
  );
}

/** 0302: which plans it is for. None picked = every plan. */
function PlanPick({ id, plans, value, onChange }: { id: string; plans: PlatformPlan[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="set-rule" data-plan-pick={id}>
      <span style={{ display: 'block', fontSize: 13, fontWeight: 650, marginBottom: 6 }}>For which plans</span>
      <div className="ptabs" role="group" aria-label="For which plans" style={{ flexWrap: 'wrap' }}>
        <button type="button" aria-pressed={value.length === 0} className={value.length === 0 ? 'on' : undefined} onClick={() => onChange([])}>Every plan</button>
        {plans.map((p) => {
          const on = value.includes(p.key);
          return <button key={p.key} type="button" aria-pressed={on} className={on ? 'on' : undefined}
            onClick={() => onChange(on ? value.filter((k) => k !== p.key) : [...value, p.key])}>{p.name}</button>;
        })}
      </div>
      <small>Pick one or more, or Every plan. The website shows the discount only on the plans you pick.</small>
    </div>
  );
}
