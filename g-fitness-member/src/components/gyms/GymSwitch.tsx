import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { getGymContext } from '../../lib/gymContext';
import { NocButton } from '../ui/noc';
import { RecordRow, RecordSection } from '../account/record';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import { claimReferral } from '../../lib/api/referrals';

const peso = (n: number) => '₱' + Number(n).toLocaleString('en-PH');
const day = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });

export interface SwitchTarget { gym: { id: string; name: string }; via?: string; ref?: string | null }
interface SwitchState {
  from_gym: { id: string; name: string } | null;
  pending: { id: string; to_gym: string; to_name: string; created_at: string } | null;
}
interface Quote { amount: number; days_unused: number; rule_label: string | null; fee_deducted: number | null }

const MOVES = ['Your workouts, sets and records', 'Your routines and weekly plan', 'Body readings and targets', 'Progress photos',
  'Your earned level and training badges'];
const RESTARTS = ['Your points start at zero', 'Badges for visits (check-ins, early bird, weekend, classes, streaks) lock again'];
const ENDS = ['Your membership there ends when the new gym accepts you', 'A package with a coach there ends; future sessions there are cancelled',
  'Your payments and visits stay in that gym\'s records'];

/** What a switch does, in three short lists. Shown before a gym is picked and again on the review. */
function WhatHappens({ from }: { from: string }) {
  return (
    <div className="cg-happens">
      <div data-switch-moves><h3>Comes with you</h3><ul className="pr-list">{MOVES.map((t) => <li key={t}>{t}</li>)}</ul></div>
      <div><h3>Starts over</h3><ul className="pr-list">{RESTARTS.map((t) => <li key={t}>{t}</li>)}</ul></div>
      <div><h3>Ends at {from}</h3><ul className="pr-list">{ENDS.map((t) => <li key={t}>{t}</li>)}</ul></div>
    </div>
  );
}

/**
 * Switching gyms, on the Gyms page itself (owner, 2026-12-05: it used to be a page of its own at /switch-gym).
 * A member belongs to one gym at a time (0227). Before a gym is picked: what a switch does and a way to find the
 * gym. With one picked: the old gym's refund quote, what moves, what starts over and what ends, and consent to the
 * data moving (each gym keeps its own records under RA 10173). While the new gym decides: the wait, and Withdraw.
 */
export default function GymSwitch({ target, numberFrom }: { target: SwitchTarget | null; numberFrom: number }) {
  const navigate = useNavigate();
  const [st, setSt] = useState<SwitchState | null>(null);
  const [quote, setQuote] = useState<Quote | null | undefined>(undefined);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const n = (k: number) => String(numberFrom + k).padStart(2, '0');

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('my_gym_switch');
    setSt((data as SwitchState | null) ?? { from_gym: null, pending: null });
    const { data: { user } } = await supabase.auth.getUser();
    const { data: ms } = await supabase.from('memberships').select('id').eq('member_id', user?.id ?? '')
      .in('status', ['active', 'frozen']).order('expiry_date', { ascending: false, nullsFirst: false }).limit(1);
    const mid = (ms as { id: string }[] | null)?.[0]?.id;
    if (!mid) { setQuote(null); return; }
    const { data: q } = await supabase.rpc('refund_quote', { p_membership: mid });
    setQuote(((Array.isArray(q) ? q[0] : q) as Quote | undefined) ?? null);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const ask = async () => {
    if (!target) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('request_gym_switch', {
        p_to_gym: target.gym.id, p_via: target.via ?? 'list', p_code: null, p_consent: true,
      });
      if (error) throw error;
      // Named after the request, so the member row it needs already exists (as JoinGym does).
      if (target.ref) await claimReferral(target.gym.id, target.ref).catch((e: Error) => toast.info(e.message));
      await getGymContext(true);
      if (data === 'auto') {
        toast.success(`You switched to ${target.gym.name}. Your training came with you.`);
        navigate('/member/home', { replace: true });
        return;
      }
      toast.success(`${target.gym.name} has your request. You stay at ${st?.from_gym?.name ?? 'your gym'} until they accept.`);
      navigate('/choose-gym', { replace: true, state: null });
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('withdraw_gym_switch');
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Switch withdrawn. Nothing changed.');
    await load();
  };

  const from = st?.from_gym?.name ?? 'your gym';
  if (!st) return <RecordSection id="switch" number={n(0)} title="Switch gym"><p className="pr-section-note">Reading your gym…</p></RecordSection>;

  if (st.pending) {
    return (
      <RecordSection id="switch" number={n(0)} title="Switch gym">
        <div data-switch-pending>
          <dl className="pr-fields">
            <RecordRow label="Moving to" value={st.pending.to_name} note={`Asked ${day(st.pending.created_at)}`} />
            <RecordRow label="Status" value={`Waiting for ${st.pending.to_name} to accept you`} />
          </dl>
          <p className="pr-section-note">Until they do, you stay at {from} and nothing moves. You can withdraw any time before then.</p>
        </div>
        <NocButton variant="ghost" className="w-full" disabled={busy} onClick={() => void withdraw()}>Withdraw the switch</NocButton>
      </RecordSection>
    );
  }

  if (!target) {
    return (
      <RecordSection id="switch" number={n(0)} title="Switch gym">
        <p className="pr-section-note cg-lead">
          You train at one gym at a time. Moving to another gym brings your training with you. The new gym decides
          whether to accept you, and until it does, nothing changes here and you can withdraw.
        </p>
        <WhatHappens from={from} />
        <NocButton variant="action" className="w-full" onClick={() => navigate('/join')}>Find the gym you are moving to</NocButton>
      </RecordSection>
    );
  }

  return (
    <>
      <RecordSection id="refund" number={n(0)} title={`Leaving ${from}`}>
        <p className="pr-section-note" data-switch-refund>
          {quote === undefined ? 'Reading your refund…'
            : quote === null ? 'You have no paid membership running there, so there is nothing to refund.'
            : `Their refund rules would pay back ${peso(quote.amount)} for ${quote.days_unused} unused day${quote.days_unused === 1 ? '' : 's'}${quote.fee_deducted ? `, after a ${peso(quote.fee_deducted)} fee` : ''}. Asking to switch files a cancellation with their desk, which pays it out as usual.`}
        </p>
      </RecordSection>
      <RecordSection id="happens" number={n(1)} title="What happens">
        <WhatHappens from={from} />
      </RecordSection>
      <RecordSection id="agree" number={n(2)} title="Your consent">
        <label className="cg-consent" data-switch-consent>
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>I agree to my training data moving from {from} to {target.gym.name}. Each gym keeps its own records, and {target.gym.name} decides whether to accept me.</span>
        </label>
        <NocButton variant="action" className="w-full" disabled={!agreed || busy} onClick={() => void ask()}>
          {busy ? 'Asking…' : `Switch to ${target.gym.name}`}
        </NocButton>
        <button type="button" className="account-text-link cg-other" onClick={() => navigate('/join')}>Choose a different gym</button>
      </RecordSection>
    </>
  );
}
