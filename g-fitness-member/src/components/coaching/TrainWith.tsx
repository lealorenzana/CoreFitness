import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import GlassSheet from '../ui/GlassSheet';
import { NocButton } from '../ui/noc';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import {
  coachingApproval, coachingPrices, currentMemberCoaching, getCoachingSettings, monthsLabel, myCoachings, peso, requestCoaching,
  type Coaching, type CoachingApproval, type CoachingSettings,
} from '../../lib/api/coaching';

/**
 * "Train with <coach>" on a coach's profile (0181): ask for a package — a
 * length from the gym's list (groups were removed by 0220),
 * see what it costs under the gym's arrangement, and ask. Nothing renders when
 * the gym does not let members pick a coach, or before 0181 — and a member who
 * already has a package is pointed at Train → Coach instead of a second ask.
 */
export default function TrainWith({ trainerId, firstName, presence, inline = false }: {
  trainerId: string; firstName: string; presence?: string | null; inline?: boolean;
}) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<CoachingSettings | null>(null);
  const [open, setOpen] = useState<Coaching | null | undefined>(undefined);
  const [prices, setPrices] = useState<{ kind: 'pt' | 'group'; months: number; price: number }[]>([]);
  const [sheet, setSheet] = useState(false);
  const [months, setMonths] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [approval, setApproval] = useState<CoachingApproval>('coach');
  const [loadError, setLoadError] = useState(false);
  useEffect(() => { void coachingApproval().then(setApproval); }, []);

  useEffect(() => {
    void (async () => {
      const [s, list, p] = await Promise.all([getCoachingSettings(), myCoachings(), coachingPrices()]);
      if (list === null) { setLoadError(true); return; }
      setSettings(s);
      setOpen(currentMemberCoaching(list));
      setPrices(p);
    })().catch(() => setLoadError(true));
  }, []);

  if (loadError) return <p role="alert">Your package status could not be verified. Reload to try again.</p>;
  if (open === undefined) return inline ? <p>Loading package options…</p> : null;

  if (open) {
    return (
      <NocButton variant="ghost" onClick={() => navigate('/member/book-class?tab=coach')}>
        {open.status !== 'active' ? 'Your package request is in progress. See details' : open.trainerId === trainerId ? `${firstName} is your coach. See details` : 'You already have a package. See it in Train, Coach'}
      </NocButton>
    );
  }
  if (!settings || !settings.modes.includes('pick_pt')) return inline ? <p>Your gym is not accepting package requests in the app. Ask the front desk about coaching packages.</p> : null;

  const priceOf = (m: number) => prices.find((p) => p.kind === 'pt' && p.months === m)?.price ?? null;
  const costLine = (m: number) => settings.feeMode === 'included' ? 'Included in your plan'
    : settings.feeMode === 'trainer_direct' ? `You pay ${firstName} directly — they say their price when they accept`
    : priceOf(m) != null ? `${peso(priceOf(m)!)}, paid to the gym` : 'Not priced yet — ask at the desk';

  const ask = async () => {
    if (months == null) return;
    setBusy(true);
    try {
      await requestCoaching(trainerId, 'pt', months);
      toast.success(approval === 'desk' ? 'The front desk has your request' : `${firstName} has your request`);
      setSheet(false);
      navigate('/member/book-class?tab=coach');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const options = <div className={inline ? 'package-term-options' : 'flex flex-col'} style={{ gap: 8 }} role="radiogroup" aria-label="How long">
    {settings.lengths.map(m => <button key={m} type="button" role="radio" aria-checked={months === m} data-length={m} onClick={() => setMonths(m)} className="text-left" style={{ minHeight: 64, padding: '12px 14px', borderRadius: 12, border: `1px solid ${months === m ? 'var(--color-primary)' : 'var(--color-separator)'}` }}><strong className="block package-term-number">{inline ? m : monthsLabel(m)}</strong>{inline && <span className="package-term-unit">{m === 1 ? 'month' : 'months'}</span>}<span className="block package-term-cost" style={{ marginTop: 4, fontSize: 12, color: 'var(--color-text-secondary)' }}>{inline && settings.feeMode !== 'gym_priced' ? '' : costLine(m)}</span></button>)}
  </div>;
  const submit = <NocButton className="w-full" style={inline ? { background: 'var(--color-primary-light)', color: 'var(--color-primary-300)', borderColor: 'var(--color-primary-300)' } : undefined} disabled={busy || months == null || (settings.feeMode === 'gym_priced' && months != null && priceOf(months) == null)} onClick={() => void ask()}>{busy ? 'Sending…' : 'Send my request'}</NocButton>;
  if (inline) return <section className="flex flex-col" style={{ gap: 16 }} data-package-request>
    <h2>Choose your package length</h2>
    <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{approval === 'desk' ? 'The front desk confirms your request.' : approval === 'coach_desk' ? `${firstName} accepts, then the front desk confirms.` : `${firstName} accepts or declines your request.`} Each training session is scheduled separately after your package starts.</p>
    {options}
    <div className="package-cost-note"><span>Payment</span><p>{settings.feeMode === 'trainer_direct' ? `You pay ${firstName} directly. They share their price when they accept.` : settings.feeMode === 'included' ? 'Included in your plan.' : 'Your selected term shows the gym’s price. Payment is arranged with the gym.'}</p></div>
    <div className="package-request-submit">{submit}<small>{months ? `${monthsLabel(months)} with ${firstName}` : 'Select a term above to continue'}</small></div>
  </section>;
  return (
    <>
      {/* The owner's words (2026-11-14): "I want this coach". */}
      <NocButton variant="structure" onClick={() => setSheet(true)}>
        I want {firstName} as my coach
      </NocButton>
      <GlassSheet open={sheet} onClose={() => setSheet(false)} title={`${firstName} as your coach`}
        subtitle={`${presence === 'on_leave' ? `${firstName} is on leave right now. ` : ''}Choose how long. ${
          approval === 'desk' ? 'The front desk decides and tells you.'
          : approval === 'coach_desk' ? `${firstName} says yes, then the front desk confirms.`
          : `${firstName} accepts or declines.`} You can end it early.`}
        footer={submit}>
        {options}
      </GlassSheet>
    </>
  );
}
