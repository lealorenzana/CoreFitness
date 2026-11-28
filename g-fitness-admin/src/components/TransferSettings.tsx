import { useEffect, useState, type ReactNode } from 'react';
import { listPlans } from '../lib/api/membershipPlans';
import { saveTransferRules, transferRules, type TransferRules } from '../lib/api/membershipTransfer';
import { showToast } from '../utils/toast';

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="a-setting"><div className="t"><b>{title}</b><small>{hint}</small></div>
      <div role="group" aria-label={title} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{children}</div></div>
  );
}

/**
 * Membership transfer (0291): every rule is the owner's. Off at every gym until
 * the owner picks one. Renders nothing before 0291. The desk can read the rules
 * (the server refuses its saves), so the choices are buttons the owner uses.
 */
export default function TransferSettings() {
  const [rules, setRules] = useState<TransferRules | null>(null);
  const [plans, setPlans] = useState<{ id: string; name: string }[]>([]);
  const [fee, setFee] = useState('');
  const [feeWhy, setFeeWhy] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      const r = await transferRules();
      setRules(r);
      if (r) { setFee(String(r.fee ?? 0)); setFeeWhy(r.fee_reason ?? ''); }
      const all = await listPlans().catch(() => []);
      setPlans(all.filter((p) => p.is_active !== false && p.tier !== 'free' && Number(p.price ?? 0) > 0).map((p) => ({ id: p.id, name: p.name })));
    })();
  }, []);
  if (!rules) return null;

  const save = async (patch: Partial<TransferRules>, said: string) => {
    const before = rules;
    setRules({ ...rules, ...patch });
    setSaving(true);
    try { await saveTransferRules(patch); showToast(said, 'success'); }
    catch (e) { setRules(before); showToast(e instanceof Error ? e.message : 'Could not save that', 'error'); }
    finally { setSaving(false); }
  };
  const chip = <K extends keyof TransferRules>(key: K, value: TransferRules[K], label: string, said: string) => (
    <button type="button" className={`a-chip${rules[key] === value ? ' v' : ''}`} aria-pressed={rules[key] === value} disabled={saving}
      data-transfer-rule={`${String(key)}:${String(value)}`} onClick={() => void save({ [key]: value } as Partial<TransferRules>, said)}>{label}</button>
  );
  const off = rules.mode === 'off';
  const picked = rules.plan_ids;

  return (
    <div data-transfer-settings>
      <Row title="Members can transfer" hint="their remaining days to another person, who asks for nothing">
        {chip('mode', 'off', 'Off', 'Transfers are off')}
        {chip('mode', 'days', 'Remaining days', 'Members can transfer their remaining days')}
        {chip('mode', 'days_package', 'Days and coaching package', 'Members can transfer days and their coaching package')}
      </Row>
      {!off && (<>
        <Row title="Who can receive" hint="someone new is added by the desk first">
          {chip('receiver', 'members', 'Members only', 'Only members can receive')}
          {chip('receiver', 'anyone', 'Anyone', 'Anyone can receive')}
        </Row>
        <Row title="If they already have a plan" hint="days are added only to the same running plan">
          {chip('has_plan', 'refuse', 'Refuse', 'A receiver with a plan is refused')}
          {chip('has_plan', 'add_days', 'Add the days', 'Days are added to the same plan')}
        </Row>
        <Row title="Which plans" hint="free plans and the free trial never transfer">
          <button type="button" className={`a-chip${picked === null ? ' v' : ''}`} aria-pressed={picked === null} disabled={saving}
            onClick={() => void save({ plan_ids: null }, 'Every paid plan can transfer')}>Every paid plan</button>
          {plans.map((p) => {
            const on = picked?.includes(p.id) ?? false;
            const next = on ? (picked ?? []).filter((x) => x !== p.id) : [...(picked ?? []), p.id];
            return (
              <button key={p.id} type="button" className={`a-chip${on ? ' v' : ''}`} aria-pressed={on} disabled={saving}
                onClick={() => void save({ plan_ids: next.length ? next : null }, 'Saved')}>{p.name}</button>
            );
          })}
        </Row>
        <Row title="Days that must be left" hint="fewer than this cannot move">
          {[1, 7, 14, 30].map((n) => <span key={n}>{chip('min_days', n, `${n} ${n === 1 ? 'day' : 'days'}`, `At least ${n} days must be left`)}</span>)}
        </Row>
        <Row title="Times the days can move" hint="from one person to the next">
          {[1, 2, 3].map((n) => <span key={n}>{chip('max_times', n, n === 1 ? 'Once' : `${n} times`, 'Saved')}</span>)}
        </Row>
        {rules.consent && (
          <Row title="The person receiving" hint="whether they say yes in the app before anyone approves">
            {chip('consent', 'ask', 'Accepts first', 'The person receiving accepts first')}
            {chip('consent', 'none', 'Is told after', 'The person receiving is told after')}
          </Row>
        )}
        <Row title="Who approves" hint="a declined member is told your reason">
          {chip('approver', 'desk', 'Owner or front desk', 'The owner or front desk approves')}
          {chip('approver', 'owner', 'Owner only', 'Only you approve transfers')}
        </Row>
        {rules.mode === 'days_package' && (
          <Row title="The coach" hint="the package keeps its coach and end date, with nothing to pay">
            {chip('coach', 'ask', 'Accepts first', 'The coach accepts first')}
            {chip('coach', 'direct', 'Moves at once', 'The package moves at once')}
          </Row>
        )}
        <form className="a-setting" onSubmit={(e) => {
          e.preventDefault();
          const n = Number(fee);
          if (!Number.isFinite(n) || n < 0) { showToast('Type a fee of ₱0 or more', 'error'); return; }
          void save({ fee: n, fee_reason: feeWhy.trim() || null }, n > 0 ? `A ₱${n.toLocaleString('en-PH')} fee is saved` : 'No fee');
        }}>
          <div className="t"><b>Transfer fee</b><small>paid in cash at the desk; members see it and your reason before they ask</small></div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <label className="a-input sm" style={{ width: 110 }}>₱<input value={fee} inputMode="decimal" aria-label="Transfer fee" data-transfer-fee
              onChange={(e) => setFee(e.target.value.replace(/[^0-9.]/g, '').slice(0, 9))} /></label>
            <label className="a-input sm" style={{ width: 220 }}><input value={feeWhy} maxLength={200} placeholder="Reason, e.g. paperwork" aria-label="Reason for the fee"
              onChange={(e) => setFeeWhy(e.target.value)} /></label>
            <button type="submit" className="a-btn violet sm" disabled={saving}>Save fee</button>
          </div>
        </form>
      </>)}
      <p className="a-sub" style={{ marginTop: 6, whiteSpace: 'normal' }}>
        Approving ends the member's membership that day and gives the other person the same plan for exactly the days that were left.
        Nothing is refunded, because the days move instead. Your Terms for members describe these rules as you set them.
      </p>
    </div>
  );
}
