import { useEffect, useState } from 'react';
import { BadgePercent, Ticket } from 'lucide-react';
import { myGymPrice, redeemPromoCode, type GymDiscount } from '../lib/api/subscription';
import { showToast } from '../utils/toast';

const day = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });
const words = (d: GymDiscount) => `${d.kind === 'percent' ? `${Number(d.value)}% off` : `₱${Number(d.value).toLocaleString('en-PH')} off each month`}${d.months ? ` for ${d.months} month${d.months === 1 ? '' : 's'}` : ', for good'}`;

/**
 * Your plan → the gym's discount and "Have a code?" (0300, 0301). What it says is the database's: the discount, its
 * dates, its note. A code is checked there (valid, not expired, not used up, once per gym, and only when it saves
 * more than the discount you have). Renders nothing before 0300.
 */
export default function PlanDiscount({ onChanged }: { onChanged: () => void }) {
  const [d, setD] = useState<GymDiscount | null | undefined>(undefined);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void myGymPrice().then((p) => setD(p ? p.discount : undefined)); }, []);
  if (d === undefined) return null;

  const use = async () => {
    setBusy(true);
    try { const p = await redeemPromoCode(code.trim()); setD(p.discount); setCode(''); showToast('Code used. Your prices are updated.', 'success'); onChanged(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'That code did not work', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="sp-discount" data-plan-discount style={{ marginTop: 12 }}>
      {d && (
        <p className="a-hint" data-discount-line style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <BadgePercent size={16} style={{ flex: 'none', marginTop: 2 }} />
          <span><b>{words(d)}</b>
            {d.source === 'promo' && d.code ? `, from the code ${d.code}` : d.source === 'new_customer' ? ', your new gym offer' : ', from Core Fitness'}
            {d.starts_on ? `. From ${day(d.starts_on)}` : ''}{d.ends_on ? ` to ${day(d.ends_on)}` : ''}.{d.note ? ` ${d.note}` : ''}</span>
        </p>
      )}
      <form className="a-row" style={{ display: 'flex', gap: 8, marginTop: 8 }} onSubmit={(e) => { e.preventDefault(); if (code.trim()) void use(); }}>
        <label className="sr-only" htmlFor="promo-code">Promo code</label>
        <input id="promo-code" className="a-input uppercase placeholder:normal-case" style={{ flex: 1, minWidth: 0 }} maxLength={24} value={code}
          placeholder="Have a code?" onChange={(e) => setCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))} />
        <button type="submit" className="a-btn ghost sm" disabled={busy || code.trim().length < 3} data-use-code><Ticket size={14} />{busy ? 'Checking…' : 'Use code'}</button>
      </form>
    </div>
  );
}
