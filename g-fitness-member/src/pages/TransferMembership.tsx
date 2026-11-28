import { useCallback, useEffect, useState } from 'react';
import { Page, PageTitle } from '../components/ui/page';
import { LineRow, NocButton, SectionHead, StatusPill } from '../components/ui/noc';
import { Field, TextInput } from '../components/ui/Field';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { myTransferState, requestTransfer, withdrawTransfer, type TransferState } from '../lib/api/membershipTransfer';

const peso = (n: number) => '₱' + n.toLocaleString('en-PH', { maximumFractionDigits: 2 });
const stamp = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * Give your remaining days (and, where the gym allows, your coaching package) to
 * someone (0291). Like Pause or cancel, this screen only asks: the desk (or the
 * owner) decides, and every rule shown is the gym's own, read from the database.
 */
export default function TransferMembership() {
  const [state, setState] = useState<TransferState | null | undefined>(undefined);
  const [who, setWho] = useState('');
  const [reason, setReason] = useState('');
  const [withPackage, setWithPackage] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => { setState(await myTransferState()); }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  if (state === undefined) return <Page><SkeletonList /></Page>;

  const rules = state?.rules;
  const req = state?.request ?? null;
  const open = req?.status === 'open' ? req : null;
  const packageOk = rules?.mode === 'days_package' && !!state?.package;

  const send = async () => {
    setBusy(true);
    try {
      const r = await requestTransfer(who.trim(), reason.trim(), packageOk && withPackage);
      toast.success(r.found ? `Sent. The desk will check it with ${r.receiver}.` : 'Sent. The desk will add the person first, then decide.');
      setWho(''); setReason(''); setWithPackage(false);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, 'That could not be sent'));
    } finally { setBusy(false); }
  };
  const withdraw = async () => {
    setBusy(true);
    try { await withdrawTransfer(); await load(); toast.success('Withdrawn.'); }
    catch (e) { toast.error(errorMessage(e, 'That could not be withdrawn')); }
    finally { setBusy(false); }
  };

  return (
    <Page className="cf-panels">
      <PageTitle back fallback="/member/pause-or-cancel" title="Transfer my membership" />
      <div data-transfer-page>

      {!rules || rules.mode === 'off' ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }} data-transfer-off>This gym does not transfer memberships.</p>
      ) : (
        <>
          <section>
            <SectionHead title="How it works here" />
            <LineRow title={`Your ${state?.days_left ?? 0} days left move to them`} meta="Your membership ends the day the desk approves. Nothing is refunded: the days move instead." />
            <LineRow title={rules.fee > 0 ? `A ${peso(rules.fee)} fee, paid at the desk` : 'No fee'} meta={rules.fee > 0 ? rules.fee_reason ?? 'The gym’s transfer fee.' : undefined} />
            <LineRow title={rules.receiver === 'members' ? 'They must already be a member here' : 'They can be a member here, or someone new'}
              meta={rules.has_plan === 'refuse' ? 'If they already have a plan running, the desk cannot move the days.' : 'If they run the same plan, the days are added to theirs.'} />
            <LineRow title={`At least ${rules.min_days} days must be left`}
              meta={`Days can move ${rules.max_times === 1 ? 'once' : `${rules.max_times} times`}. ${rules.approver === 'owner' ? 'The owner decides.' : 'The front desk decides.'}`} last />
          </section>

          {open && (
            <section>
              <SectionHead title="You asked" />
              <LineRow title={`To ${open.receiver}${open.with_package ? ', with your coaching' : ''}`} meta={`${open.reason} · sent ${stamp(open.created_at)}`}
                action={<StatusPill label="With the desk" tone="action" />} last />
              <NocButton variant="ghost" className="w-full" style={{ marginTop: 10 }} onClick={() => void withdraw()} disabled={busy}>Withdraw this</NocButton>
            </section>
          )}
          {req?.status === 'declined' && (
            <section>
              <SectionHead title="The desk replied" />
              <LineRow title="Your transfer was not approved" meta={req.close_note ?? 'No reason given.'} action={<StatusPill label="Closed" tone="muted" />} last />
            </section>
          )}
          {req?.status === 'granted' && (
            <section>
              <SectionHead title="Done" />
              <LineRow title={`${req.days_moved ?? ''} days moved to ${req.receiver}`} meta={req.closed_at ? stamp(req.closed_at) : ''} action={<StatusPill label="Transferred" tone="structure" />} last />
            </section>
          )}

          {!open && req?.status !== 'granted' && (state?.block ? (
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginTop: 8 }} data-transfer-block>{state.block}</p>
          ) : (
            <section>
              <SectionHead title="Who gets it?" />
              <Field label="Their username or phone number" hint="Only their name is shown back, to confirm.">
                <TextInput value={who} maxLength={80} placeholder="mariasantos or 0917 123 4567" onChange={(e) => setWho(e.target.value)} aria-label="Their username or phone number" data-transfer-who />
              </Field>
              <Field label="Why?" hint="The desk reads this.">
                <TextInput value={reason} maxLength={280} placeholder="Moving to another city" onChange={(e) => setReason(e.target.value)} aria-label="Reason" data-transfer-reason />
              </Field>
              {packageOk && state?.package && (
                <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, margin: '4px 0 12px' }}>
                  <input type="checkbox" checked={withPackage} onChange={(e) => setWithPackage(e.target.checked)} data-transfer-package style={{ marginTop: 3 }} />
                  <span>Give my coaching with {state.package.coach} too, until {stamp(state.package.ends_on)}.
                    {rules.coach === 'ask' ? ' The coach accepts first.' : ''} Our chat stays mine.</span>
                </label>
              )}
              <NocButton variant="action" className="w-full" onClick={() => void send()} disabled={busy || !who.trim() || !reason.trim()}>
                {busy ? 'Sending…' : 'Send to the desk'}
              </NocButton>
            </section>
          ))}
        </>
      )}
      </div>
    </Page>
  );
}
