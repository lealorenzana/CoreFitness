import { useEffect, useMemo, useState } from 'react';
import { usePaged } from '../hooks/usePaging';
import Pager from '../components/ui/Pager';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowsClockwise, CaretRight, CheckCircle, DownloadSimple, HourglassMedium, PaperPlaneTilt, PenNib, Receipt, ShareNetwork } from '@phosphor-icons/react';
import { downloadReceiptPng, shareReceiptPng, type ReceiptDoc } from '../lib/receipt';
import { supabase } from '../lib/supabaseClient';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import GlassSheet from '../components/ui/GlassSheet';
import { errorMessage } from '../utils/errorMessage';
import { getCurrentMemberId } from '../services/bookingService';
import { listMemberPayments } from '../lib/api/payments';
import { getCurrentMembership, type MembershipWithPlan } from '../lib/api/memberships';
import { listMyRenewalRequests, type RenewalRequest } from '../lib/api/renewalRequests';
import { getGymSettings, type GymSettingsRow } from '../lib/api/settings';
import { listMySignatures, signPayment, type MySignature } from '../lib/api/paymentSignatures';
import type { PaymentRow, PaymentStatus } from '../types/db';
import { NocButton } from '../components/ui/noc';
import SignedReceipt, { receiptPeso } from '../components/payments/SignedReceipt';
import { CountNumber } from '../components/ui/lively';
import { RecordHead } from '../components/account/record';
import './sessions.css';
import './member-history-timeline.css';
import './payment-history.css';

/**
 * The member's real payment history, on the timeline the past sessions page uses (owner, 2026-12-04).
 *
 *   Summary     paid this year, in all, the last payment, and when the term ends
 *   Waiting     a renewal on its way to the desk, or a pending payment
 *   By month    every payment, each opening its signed receipt (0310)
 *
 * Amounts are dated by `paid_on` (when the cash changed hands), never `created_at`. The refund line
 * points at the Terms rather than restating a rule.
 */

const STATUS: Record<PaymentStatus, string> = { completed: 'Paid', pending: 'Pending', failed: 'Not completed' };

const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;
const day = (key: string) => new Date(`${key}T00:00:00`);
const longDate = (key: string) => day(key).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const METHOD: Record<string, string> = { cash: 'Cash', gcash: 'GCash', maya: 'Maya', card: 'Card', bank: 'Bank transfer', bank_transfer: 'Bank transfer', paymongo: 'PayMongo', qrph: 'QR Ph' };
const cap = (s: string) => METHOD[s.toLowerCase()] ?? s.replace(/^\w/, (c) => c.toUpperCase());

function PayRow({ p, plan, signed, signing, onOpen }: { p: PaymentRow; plan: string; signed: boolean; signing: boolean; onOpen: () => void }) {
  const at = day(p.paid_on);
  return (
    <button type="button" className="member-history-row pay-row" onClick={onOpen} aria-label={`${peso(Number(p.amount))}, ${plan}, ${STATUS[p.status]}. Opens the receipt`}>
      <div className="member-history-date">
        <time dateTime={p.paid_on}>
          <span className="member-history-day">{at.getDate()}</span>
          <span>{at.toLocaleDateString('en-US', { month: 'short' })} · {at.toLocaleDateString('en-US', { weekday: 'short' })}</span>
        </time>
      </div>
      <div className="member-history-entry">
        <div className="member-history-avatar" aria-hidden="true"><Receipt size={16} /></div>
        <div className="member-history-copy">
          <span className="member-history-title">{plan}</span>
          <span className="pay-row-sub">{cap(p.method)} · {STATUS[p.status]}{p.invoice_number ? ` · ${p.invoice_number}` : ''}</span>
          <span className="pay-row-foot">
            <strong data-status={p.status}>{peso(Number(p.amount))}</strong>
            {signing && p.status !== 'failed' && (signed
              ? <span className="pay-sign is-signed"><CheckCircle size={13} weight="fill" aria-hidden /> Signed</span>
              : <span className="pay-sign"><PenNib size={13} aria-hidden /> Sign receipt</span>)}
          </span>
        </div>
      </div>
    </button>
  );
}

/** Old links, including online-payment receipt callbacks, reach the unified Records page. */
export default function PaymentHistory() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.set('filter','payments');
  return <Navigate to={`/member/activity?${params.toString()}`} replace />;
}

export function PaymentRecords() {
  const navigate = useNavigate();
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [membership, setMembership] = useState<MembershipWithPlan | null>(null);
  const [request, setRequest] = useState<RenewalRequest | null>(null);
  const [gym, setGym] = useState<GymSettingsRow | null>(null);
  /** Null before 0310 is live: nobody is asked to sign. */
  const [sigs, setSigs] = useState<MySignature[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<PaymentRow | null>(null);
  /** Their name, for the receipt's "Billed to". */
  const [myName, setMyName] = useState('');
  const [saving, setSaving] = useState<'save' | 'share' | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) {
          toast.error('Your session could not be verified. Please sign in again.');
          return;
        }
        const [rows, current, reqs, settings, me, signatures] = await Promise.all([
          listMemberPayments(id),
          getCurrentMembership(id).catch(() => null),
          listMyRenewalRequests(id),
          getGymSettings().catch(() => null),
          supabase.from('profiles').select('first_name, last_name').eq('id', id).maybeSingle(),
          listMySignatures(),
        ]);
        if (cancelled) return;
        setPayments(rows);
        setSigs(signatures);
        const who = me.data as { first_name: string | null; last_name: string | null } | null;
        setMyName([who?.first_name, who?.last_name].filter(Boolean).join(' '));
        // ?receipt=<payment id> or ?receipt=latest (after paying online): open that receipt at once.
        const want = new URLSearchParams(window.location.search).get('receipt');
        if (want) {
          const byDate = [...rows].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''));
          const hit = want === 'latest' ? byDate[0] : rows.find((r) => r.id === want);
          if (hit) setOpen(hit);
        }
        setMembership(current);
        setRequest(reqs?.find((r) => r.status === 'open') ?? null);
        setGym(settings);
      } catch (err) {
        if (!cancelled) toast.error(errorMessage(err, 'Could not load your payments'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const completed = payments.filter((p) => p.status === 'completed');
  const pending = payments.filter((p) => p.status === 'pending');
  const totalPaid = completed.reduce((sum, p) => sum + Number(p.amount), 0);
  const year = new Date().getFullYear();
  const thisYear = completed.filter((p) => p.paid_on?.startsWith(String(year))).reduce((s, p) => s + Number(p.amount), 0);
  const last = [...completed].sort((a, b) => b.paid_on.localeCompare(a.paid_on))[0] ?? null;
  const expiry = membership?.expiry_date ?? null;
  const currentPlanName = membership?.membership_plans?.name ?? null;

  // This year's completed payments by month (paid_on), for the card's chart. Real rows only.
  const thisMonth = new Date().getMonth();
  const byMonth = Array.from({ length: 12 }, (_, m) => ({
    name: new Date(year, m, 1).toLocaleDateString('en-US', { month: 'short' }),
    total: completed.filter((p) => p.paid_on.slice(0, 7) === `${year}-${String(m + 1).padStart(2, '0')}`).reduce((t, p) => t + Number(p.amount), 0),
  }));
  const chartMax = Math.max(1, ...byMonth.map((m) => m.total));
  /** How much of the current term is used, and the days left: start and expiry dates, nothing else. */
  const term = (() => {
    const start = membership?.start_date, end = membership?.expiry_date;
    if (!start || !end || membership?.never_expires) return null;
    const t0 = day(start).getTime(), t1 = day(end).getTime(), now = new Date(new Date().toDateString()).getTime();
    if (t1 <= t0) return null;
    return { used: Math.min(1, Math.max(0, (now - t0) / (t1 - t0))), left: Math.max(0, Math.round((t1 - now) / 86_400_000)) };
  })();

  // Twenty to a page, grouped by month; a month's total is the whole month's, not just this page's rows.
  const sortedPayments = useMemo(
    () => [...payments].sort((a, b) => (b.paid_on ?? '').localeCompare(a.paid_on ?? '')), [payments]);
  const paged = usePaged(sortedPayments);
  const monthTotal = (ym: string) => completed.filter((p) => p.paid_on.slice(0, 7) === ym).reduce((s, p) => s + Number(p.amount), 0);
  const months = useMemo(() => {
    const out: [string, PaymentRow[]][] = [];
    for (const p of paged.rows) {
      const ym = (p.paid_on ?? '').slice(0, 7);
      const lastGroup = out[out.length - 1];
      if (lastGroup && lastGroup[0] === ym) lastGroup[1].push(p);
      else out.push([ym, [p]]);
    }
    return out;
  }, [paged.rows]);

  /** The plan a payment bought: the 0091 snapshot, or, for older rows, the plan today, labelled as such. */
  const planOf = (p: PaymentRow): string =>
    p.plan_name ?? (currentPlanName ? `${currentPlanName} (current plan)` : 'Membership');
  const sigOf = (p: PaymentRow) => sigs?.find((s) => s.paymentId === p.id) ?? null;

  const infoOf = (p: PaymentRow) => [
    ...(myName ? [{ label: 'Billed to', value: myName }] : []),
    { label: 'Method', value: cap(p.method) },
    { label: 'Status', value: STATUS[p.status] },
    { label: 'Recorded', value: new Date(p.created_at).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) },
    ...(p.notes ? [{ label: 'Note', value: p.notes }] : []),
  ];

  /** The receipt image: the same lines, and the signature when there is one. */
  const receiptOf = (p: PaymentRow): ReceiptDoc => ({
    gymName: gym?.gym_name ?? 'Your gym',
    gymLines: [gym?.address, gym?.phone, gym?.email].filter((x): x is string => !!x && !!x.trim()),
    logoUrl: null,
    title: 'Official receipt',
    number: p.invoice_number ?? 'Pending',
    date: longDate(p.paid_on),
    status: { text: STATUS[p.status], tone: p.status === 'completed' ? 'done' : p.status === 'pending' ? 'waiting' : 'void' },
    lines: [
      ...(myName ? [{ label: 'Billed to', value: myName }] : []),
      { label: 'For', value: planOf(p) },
      { label: 'Method', value: cap(p.method) },
      ...(p.notes ? [{ label: 'Note', value: p.notes }] : []),
    ],
    total: Number(p.amount),
    footer: ['Thank you for your purchase!', 'Keep this receipt for your records.'],
    signature: sigOf(p),
  });
  const fileOf = (p: PaymentRow) => `receipt-${p.invoice_number ?? p.paid_on}`;
  const saveReceipt = async (p: PaymentRow, how: 'save' | 'share') => {
    setSaving(how);
    try {
      if (how === 'save') { await downloadReceiptPng(receiptOf(p), fileOf(p)); toast.success('Receipt saved'); }
      else {
        const out = await shareReceiptPng(receiptOf(p), fileOf(p));
        if (out === 'saved') toast.success('Receipt saved. This phone could not share it directly');
      }
    } catch (e) {
      toast.error(errorMessage(e, 'The receipt could not be made'));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="payments-page records-payments">

      {loading ? <SkeletonList /> : (
        <>
          {/* ── Summary (owner, 2026-12-04): this year's money month by month, then the term it bought ── */}
          <section className="pay-summary" aria-label="Your payments">
            <RecordHead kind="Payment summary" title={`Paid in ${year}`} />
            <strong className="pay-summary-total">₱<CountNumber value={thisYear} /></strong>

            <div className="pay-chart" role="img" aria-label={`Paid each month of ${year}: ${byMonth.filter((m) => m.total > 0).map((m) => `${m.name} ${peso(m.total)}`).join(', ') || 'nothing yet'}`}>
              {byMonth.map((m, i) => (
                <span key={m.name} className="pay-chart-col" data-now={i === thisMonth || undefined} data-future={i > thisMonth || undefined}>
                  <span className="pay-chart-track">
                    {m.total > 0 && <i style={{ height: `${Math.max(14, (m.total / chartMax) * 100)}%`, animationDelay: `${i * 35}ms` }} />}
                  </span>
                  <small>{m.name[0]}</small>
                </span>
              ))}
            </div>

            <div className="pay-summary-grid">
              <div>
                <strong>{peso(totalPaid)}</strong>
                <span>in all · {completed.length} {completed.length === 1 ? 'payment' : 'payments'}</span>
              </div>
              <div>
                <strong>{last ? day(last.paid_on).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'None yet'}</strong>
                <span>{last ? `last paid · ${peso(Number(last.amount))}` : 'no payment yet'}</span>
              </div>
            </div>

            {expiry && (
              <div className="pay-summary-plan">
                <div className="pay-summary-plan-copy">
                  <span><b>{currentPlanName ?? 'Your plan'}</b> runs until {longDate(expiry)}</span>
                  {term && <small>{term.left === 0 ? 'Ends today' : `${term.left} ${term.left === 1 ? 'day' : 'days'} left`}</small>}
                </div>
                <Link to="/member/renew-membership" className="pay-summary-renew"><ArrowsClockwise size={14} weight="bold" aria-hidden /> Renew</Link>
                {term && (
                  <span className="pay-term" role="progressbar" aria-label="Term used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(term.used * 100)}>
                    <i style={{ width: `${Math.max(3, term.used * 100)}%` }} />
                  </span>
                )}
              </div>
            )}
          </section>

          {/* ── Waiting on something ── */}
          {request && (
            <button type="button" onClick={() => navigate('/member/renew-membership')} className="sessions-package-history pay-waiting">
              <PaperPlaneTilt size={18} weight="fill" aria-hidden />
              <span>
                <strong>{request.paid ? 'Payment sent' : 'Renewal requested'} · {request.planName}</strong>
                <small>{request.paid ? 'Waiting for the desk to confirm it' : `${request.planPrice ? `Bring ${peso(request.planPrice)}. ` : ''}It appears here once the desk records it`}</small>
              </span>
              <CaretRight size={15} aria-hidden />
            </button>
          )}
          {pending.length > 0 && (
            <p className="pay-pending-note">
              <HourglassMedium size={15} aria-hidden />
              {pending.length === 1 ? 'One payment is' : `${pending.length} payments are`} waiting to be confirmed by the desk, not counted in your totals until then.
            </p>
          )}

          {/* ── By month ── */}
          <section className="sessions-activity-panel" aria-label="Payment history">
            <div className="sessions-activity-heading">
              <h2>Payment history</h2>
              <span>{payments.length} {payments.length === 1 ? 'payment' : 'payments'}</span>
            </div>
            <p className="sessions-activity-meta">Paid at the desk or in the app. Tap one to see its receipt{sigs ? ' and sign it' : ''}.</p>

            {months.length === 0 ? (
              <div className="sessions-empty-state">
                <span className="sessions-empty-icon" aria-hidden="true"><Receipt size={30} weight="duotone" /></span>
                <h3>No payments yet</h3>
                <p>Payments recorded at the front desk appear here, each with its receipt.</p>
              </div>
            ) : (
              <section className="noc-rows">
                {months.map(([ym, rows]) => (
                  <div key={ym}>
                    <h3 className="sessions-month-heading">
                      {ym ? day(`${ym}-01`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'Undated'}{monthTotal(ym) > 0 ? ` · ${peso(monthTotal(ym))}` : ''}
                    </h3>
                    {rows.map((p) => (
                      <PayRow key={p.id} p={p} plan={planOf(p)} signed={!!sigOf(p)} signing={sigs !== null} onOpen={() => setOpen(p)} />
                    ))}
                  </div>
                ))}
                <Pager page={paged.page} pages={paged.pages} total={paged.total} noun={paged.total === 1 ? 'payment' : 'payments'} onPage={paged.setPage} />
              </section>
            )}

            <button type="button" onClick={() => navigate('/terms')} className="pay-refunds">How refunds work</button>
          </section>
        </>
      )}

      {/* ── A receipt ── */}
      <GlassSheet className="payment-receipt-sheet" open={open != null} onClose={() => setOpen(null)} title="Receipt"
        subtitle={open ? `${STATUS[open.status]} · ${gym?.gym_name ?? 'Front desk'}` : undefined}>
        {open && (
          <div className="flex flex-col" style={{ gap: 12 }}>
            <SignedReceipt
              gymName={gym?.gym_name ?? 'Your gym'}
              number={open.invoice_number ?? 'Pending'}
              date={longDate(open.paid_on)}
              items={[{ label: planOf(open), value: receiptPeso(Number(open.amount)) }]}
              total={Number(open.amount)}
              info={infoOf(open)}
              signature={sigOf(open)}
              onSign={sigs && open.status !== 'failed' ? async (s) => {
                await signPayment(open.id, s);
                setSigs(await listMySignatures());
                toast.success('Receipt signed');
              } : undefined}
            />
            {!open.plan_name && (
              <p style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
                Older payments did not record their plan, so this shows the plan you are on now.
              </p>
            )}
            {open.status === 'pending' && (
              <p style={{ fontSize: 12.5, color: 'var(--color-secondary)' }}>Waiting for the desk to confirm it. It counts once confirmed.</p>
            )}
            {/* Keep it: as an image in the phone's photos or files, or straight to Messenger or email. */}
            <div className="grid grid-cols-2" style={{ gap: 8 }} data-receipt-actions>
              <NocButton variant="action" disabled={saving !== null} onClick={() => void saveReceipt(open, 'save')} data-receipt-save>
                <DownloadSimple size={16} weight="bold" /> {saving === 'save' ? 'Saving…' : 'Save receipt'}
              </NocButton>
              <NocButton variant="action" disabled={saving !== null} onClick={() => void saveReceipt(open, 'share')} data-receipt-share>
                <ShareNetwork size={16} weight="bold" /> {saving === 'share' ? 'Opening…' : 'Share'}
              </NocButton>
            </div>
            <NocButton variant="ghost" className="w-full" onClick={() => setOpen(null)}>Done</NocButton>
          </div>
        )}
      </GlassSheet>
    </div>
  );
}
