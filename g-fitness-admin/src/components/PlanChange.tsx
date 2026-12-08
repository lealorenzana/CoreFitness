import { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, Check, Clock } from 'lucide-react';
import Modal from './ui/Modal';
import { showToast } from '../utils/toast';
import { myPlanRequest, priceList, requestPlanChange, withdrawPlanRequest, type PlanRequest, type PricePlan } from '../lib/api/subscription';

const peso = (n: number | string) => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Change plan (0320, owner 2026-12-08: "Ask Core Fitness"). The owner picks a plan from the public price list
 * and sends a request; Core Fitness approves or declines it. Approved, the gym moves at once and the next bill
 * is the new price; the due date stays. One open request at a time, withdrawable. Renders nothing before 0320.
 */
export default function PlanChange({ currentName, members, staff, onChanged }: {
  currentName: string | null; members: number; staff: number; onChanged: () => void;
}) {
  const [req, setReq] = useState<PlanRequest | null | undefined>(undefined);
  const [plans, setPlans] = useState<PricePlan[]>([]);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [r, p] = await Promise.all([myPlanRequest(), priceList().catch(() => [])]);
    setReq(r); setPlans(p);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  if (req === undefined) return null;
  const pending = req?.status === 'pending' ? req : null;
  const chosen = plans.find((p) => p.key === pick) ?? null;
  const tooSmall = (p: PricePlan) => (p.max_members != null && members > p.max_members) || (p.max_staff != null && staff > p.max_staff);

  const send = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      await requestPlanChange(chosen.key, note);
      showToast(`Sent. Core Fitness reviews your move to ${chosen.name}`, 'success');
      setOpen(false); setPick(null); setNote('');
      await load(); onChanged();
    } catch (e) { showToast(e instanceof Error ? e.message : 'Could not send it', 'error'); }
    finally { setBusy(false); }
  };
  const withdraw = async () => {
    if (!pending) return;
    setBusy(true);
    try { await withdrawPlanRequest(pending.id); showToast('Withdrawn', 'success'); await load(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Could not withdraw it', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="sp-plan-change" data-plan-change>
      {pending ? (
        <div className="sp-plan-change-row" data-plan-request="pending">
          <span className="sp-meter-icon"><Clock size={16} /></span>
          <div className="min-w-0 flex-1">
            <b>Waiting for Core Fitness: {pending.from_name ?? 'your plan'} to {pending.to_name}</b>
            <small className="a-sub">Asked on {day(pending.created_at)}. Your plan stays as it is until Core Fitness approves it; you are told either way.</small>
          </div>
          <button type="button" className="a-btn ghost sm" disabled={busy} onClick={() => void withdraw()} data-withdraw-plan>Withdraw</button>
        </div>
      ) : (
        <div className="sp-plan-change-row">
          <span className="sp-meter-icon"><ArrowLeftRight size={16} /></span>
          <div className="min-w-0 flex-1">
            <b>Need a different plan?</b>
            <small className="a-sub">
              {req?.status === 'declined' ? `Your last request (${req.to_name}) was not approved: ${req.reason ?? ''}`
                : req?.status === 'approved' ? `Moved to ${req.to_name} on ${req.decided_at ? day(req.decided_at) : ''}.`
                : 'Pick one and Core Fitness reviews it. Approved, it changes at once and your next bill is the new price.'}
            </small>
          </div>
          <button type="button" className="a-btn sm" onClick={() => setOpen(true)} disabled={plans.length === 0} data-open-plan-change>Change plan</button>
        </div>
      )}

      <Modal isOpen={open} onClose={() => setOpen(false)} title="Change plan" subtitle="Core Fitness reviews every change" size="lg"
        confirmLabel={busy ? 'Sending…' : chosen ? `Ask for ${chosen.name}` : 'Choose a plan'} confirmDisabled={busy || !chosen} onConfirm={() => void send()}>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="Plans" data-plan-options>
          {plans.map((p) => {
            const current = p.name === currentName;
            const small = tooSmall(p);
            const on = pick === p.key;
            return (
              <button key={p.key} type="button" role="radio" aria-checked={on} disabled={current} onClick={() => setPick(p.key)} data-plan-option={p.key}
                className="flex items-center gap-3 rounded-xl border px-4 py-3 text-left disabled:cursor-default"
                style={{ borderColor: on ? 'var(--color-primary)' : 'var(--color-border)', boxShadow: on ? 'inset 0 0 0 1px var(--color-primary)' : undefined, opacity: current ? 0.6 : 1 }}>
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border" style={{ borderColor: on ? 'var(--color-primary)' : 'var(--color-border)', background: on ? 'var(--color-primary)' : undefined }}>
                  {on && <Check size={12} color="#fff" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>{p.name}{current ? ' · your plan' : ''}</span>
                  <span className="block text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
                    {p.max_members != null ? `Up to ${p.max_members} members` : 'Any number of members'} · {p.max_staff != null ? `${p.max_staff} staff` : 'any number of staff'}
                    {p.ai_monthly_cap != null ? ` · ${p.ai_monthly_cap.toLocaleString('en-PH')} AI messages a month` : ''}
                  </span>
                  {small && !current && <span className="block text-xs mt-1" style={{ color: 'var(--a-a300, var(--color-secondary))' }} data-plan-too-small>
                    You have {members} active members and {staff} staff: more than this plan allows. Core Fitness may decline it.</span>}
                </span>
                <span className="shrink-0 text-right">
                  <b className="block text-sm" style={{ color: 'var(--color-text-primary)' }}>{p.price_monthly == null ? 'Talk to us' : Number(p.price_monthly) === 0 ? 'Free' : peso(p.price_monthly)}</b>
                  {p.price_monthly != null && Number(p.price_monthly) > 0 && <small className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>a month</small>}
                </span>
              </button>
            );
          })}
        </div>
        <label className="block text-xs mt-4 mb-1" style={{ color: 'var(--color-text-secondary)' }} htmlFor="plan-note">A note for Core Fitness (optional)</label>
        <textarea id="plan-note" className="a-in w-full" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)}
          placeholder="Why the change, or when you would like it" style={{ resize: 'vertical' }} />
      </Modal>
    </div>
  );
}
