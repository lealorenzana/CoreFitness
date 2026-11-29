import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';

interface Discount { kind: 'percent' | 'amount'; value: number | string; months: number | null; note: string | null; source: 'promo' | 'new_customer'; code: string | null }
export const discountWords = (d: { kind: 'percent' | 'amount'; value: number | string; months: number | null }) =>
  `${d.kind === 'percent' ? `${Number(d.value)}% off` : `₱${Number(d.value).toLocaleString('en-PH')} off each month`}${d.months ? ` for ${d.months} month${d.months === 1 ? '' : 's'}` : ', for good'}`;

/**
 * The applicant's discount and "Have a code?" (0300, 0301), before they pay. The database checks the code (valid, not
 * expired, not used up, once, and only when it saves more than the offer they have) and prices the payment; this
 * only asks and says what came back. Renders nothing before 0300.
 */
export default function PromoCode({ applicationId, onChanged }: { applicationId: string; onChanged: () => Promise<void> | void }) {
  const [d, setD] = useState<Discount | null | undefined>(undefined);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.rpc('application_price', { p_application: applicationId });
    setD(error || !data ? undefined : ((data as { discount: Discount | null }).discount));
  }, [applicationId]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (d === undefined || !supabase) return null;

  const use = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!supabase || code.trim().length < 3) return;
    setBusy(true); setMsg(null);
    const { error } = await supabase.rpc('apply_promo_to_application', { p_application: applicationId, p_code: code.trim() });
    setBusy(false);
    if (error) { setMsg({ text: error.message, bad: true }); return; }
    setCode(''); setMsg({ text: 'Code used. The amount above is updated.' });
    await load(); await onChanged();
  };

  return (
    <div className="promo" data-promo>
      {d && (
        <p className="status-sub" data-promo-discount>
          <strong>{discountWords(d)}</strong>
          {d.source === 'promo' && d.code ? `, from the code ${d.code}` : ', our new gym offer'}. It is already taken off the amount.{d.note ? ` ${d.note}` : ''}
        </p>
      )}
      <form className="paid-form" onSubmit={(ev) => void use(ev)} data-promo-form>
        <div className="paid-fields">
          <div className="field">
            <label htmlFor="promo-code">Have a code?</label>
            <input id="promo-code" maxLength={24} placeholder="Type it here" value={code} style={{ textTransform: 'uppercase' }}
              onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))} />
          </div>
        </div>
        <button type="submit" className="cta ghost" disabled={busy || code.trim().length < 3}>{busy ? 'Checking…' : 'Use code'}</button>
      </form>
      {msg && <p className={`note${msg.bad ? ' bad' : ''}`} role="status">{msg.text}</p>}
    </div>
  );
}
