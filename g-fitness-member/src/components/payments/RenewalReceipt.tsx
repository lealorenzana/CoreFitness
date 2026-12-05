import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle, HourglassMedium, PenNib, XCircle } from '@phosphor-icons/react';
import { listMyRenewalRequests, type RenewalRequest } from '../../lib/api/renewalRequests';
import { listMySignatures, signRenewalRequest, type MySignature } from '../../lib/api/paymentSignatures';
import { listMemberPayments } from '../../lib/api/payments';
import type { PaymentRow } from '../../types/db';
import { useLiveData } from '../../hooks/useLiveData';
import { Page } from '../ui/page';
import { NocButton } from '../ui/noc';
import { SkeletonList } from '../ui/Skeleton';
import { toast } from '../ui/Toast';
import SignedReceipt, { receiptPeso } from './SignedReceipt';
import './signed-receipt.css';

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

/**
 * After paying by transfer (owner, 2026-12-04): sign the receipt, wait while the desk approves (this
 * page checks every five seconds), then "You are now subscribed" with the receipt the desk recorded.
 * Every state is read from the request and the payment; nothing here decides that a payment went through.
 */
export default function RenewalReceipt({ memberId, requestId, gymName, onClose }: {
  memberId: string; requestId: string | null; gymName: string; onClose: () => void;
}) {
  const navigate = useNavigate();
  const [req, setReq] = useState<RenewalRequest | null | undefined>(undefined);
  const [sigs, setSigs] = useState<MySignature[] | null>(null);
  const [payment, setPayment] = useState<PaymentRow | null>(null);

  const load = async () => {
    const [reqs, signatures] = await Promise.all([listMyRenewalRequests(memberId), listMySignatures()]);
    const r = reqs?.find((x) => (requestId ? x.id === requestId : !!x.paid)) ?? null;
    setReq(r);
    setSigs(signatures);
    if (r?.status === 'fulfilled') {
      const pays = await listMemberPayments(memberId);
      const sig = signatures?.find((s) => s.requestId === r.id);
      // The payment the signature moved onto (0310), else the first one recorded after the request.
      const hit = pays.find((p) => p.id === sig?.paymentId)
        ?? [...pays].filter((p) => p.status === 'completed' && p.created_at >= r.createdAt)
          .sort((a, b) => a.created_at.localeCompare(b.created_at))[0] ?? null;
      setPayment(hit);
    }
  };
  useEffect(() => { void (async () => { await load(); })(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLiveData(load, { intervalMs: 5000, enabled: req?.status === 'open' });

  const sig = req ? sigs?.find((s) => s.requestId === req.id) ?? null : null;
  const phase = !req ? null
    : req.status === 'fulfilled' ? 'done'
    : req.status !== 'open' ? 'closed'
    : !sig && sigs !== null ? 'sign' : 'standby';

  const head = {
    sign: { Icon: PenNib, title: 'Sign your receipt', text: 'Your payment is sent. Sign below, then the desk approves it.' },
    standby: { Icon: HourglassMedium, title: 'Waiting for approval', text: 'The desk is checking that it reached the gym’s account. This page updates by itself.' },
    done: { Icon: CheckCircle, title: 'You are now subscribed', text: `${req?.planName ?? 'Your plan'} is active. The desk recorded your payment${req?.closedAt ? ` on ${dayOf(req.closedAt)}` : ''}.` },
    closed: { Icon: XCircle, title: req?.status === 'declined' ? 'Not approved by the desk' : 'Request withdrawn',
      text: req?.status === 'declined' ? (req.closeNote ? `The reason: ${req.closeNote}` : 'No reason was given. Ask at the desk.') : 'This payment request was withdrawn.' },
  } as const;

  return (
    <Page className="member-compact-page renewal-picker renewal-receipt">
      <header className="member-page-header">
        <button type="button" className="renewal-checkout-back" aria-label="Back to membership plans" onClick={onClose}>
          <ArrowLeft size={18} aria-hidden />
        </button>
        <div className="member-title-row"><h1>Receipt</h1></div>
      </header>

      {req === undefined ? <SkeletonList count={2} /> : !req || !phase ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>There is no online payment to show.</p>
      ) : (
        <div className="rr" data-phase={phase}>
          <section className="rr-status" aria-live="polite">
            <span className="rr-status-icon" aria-hidden>{(() => { const I = head[phase].Icon; return <I size={26} weight={phase === 'done' ? 'fill' : 'duotone'} />; })()}</span>
            <div>
              <h2>{head[phase].title}</h2>
              <p>{head[phase].text}</p>
            </div>
          </section>

          <SignedReceipt
            gymName={gymName}
            number={phase === 'done' && payment?.invoice_number ? payment.invoice_number : 'Pending'}
            date={phase === 'done' && payment ? dayOf(`${payment.paid_on}T00:00:00`) : dayOf(req.createdAt)}
            items={[{ label: req.planName ?? 'Membership', value: receiptPeso(phase === 'done' && payment ? Number(payment.amount) : req.paid?.amount ?? req.planPrice ?? 0) }]}
            total={phase === 'done' && payment ? Number(payment.amount) : req.paid?.amount ?? req.planPrice ?? 0}
            info={[
              ...(req.paid ? [{ label: 'Method', value: req.paid.method }, { label: 'Reference', value: req.paid.reference }] : []),
              { label: 'Status', value: phase === 'done' ? 'Paid' : phase === 'closed' ? (req.status === 'declined' ? 'Not approved' : 'Withdrawn') : 'Waiting for approval' },
            ]}
            signature={sig ?? (payment ? sigs?.find((s) => s.paymentId === payment.id) ?? null : null)}
            onSign={phase === 'sign' ? async (s) => {
              await signRenewalRequest(req.id, s);
              setSigs(await listMySignatures());
              toast.success('Receipt signed');
            } : undefined}
          />

          {phase === 'done' && (
            <div className="grid grid-cols-2" style={{ gap: 8 }}>
              <NocButton variant="action" onClick={() => navigate(payment ? `/member/payments?receipt=${payment.id}` : '/member/payments')}>View in Payments</NocButton>
              <NocButton variant="ghost" onClick={() => navigate('/member/membership')}>Done</NocButton>
            </div>
          )}
          {phase === 'standby' && <NocButton variant="ghost" className="w-full" onClick={onClose}>Back to plans</NocButton>}
        </div>
      )}
    </Page>
  );
}
