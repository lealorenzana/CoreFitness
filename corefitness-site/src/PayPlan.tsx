import PromoCode from './PromoCode';
import { useCallback, useEffect, useState } from 'react';
import QrZoom from './QrZoom';
import { supabase } from './supabase';

const peso = (n: number) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });

interface Method { id: string; kind: string; label: string; account_name: string | null; account_number: string | null; qr_image: string | null; instructions: string | null }
interface PayState {
  due: boolean; plan_name: string | null; months: number | null; amount: number | null; ready: boolean; paid: boolean;
  last: { id: string; status: 'pending' | 'paid' | 'refused'; method_label: string; reference: string; amount: number; reason: string | null; created_at: string; decided_at: string | null } | null;
}

/**
 * Paying for the plan before approval (0224). Shown on the signed-in
 * application page for a paid plan only — the free trial pays nothing. It opens
 * once all six documents are verified: PayMongo (the price is the database's,
 * never this page's), or GCash / Maya / bank to the details Core Fitness
 * publishes, then the reference number for Core Fitness to find and confirm.
 */
/** A receipt screenshot as a small JPEG data URL (max 1100px, ~0.8 quality) — well under 0244's 1 MB limit. */
function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1100 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')); };
    img.src = url;
  });
}

export default function PayPlan({ applicationId, onChanged }: { applicationId: string; onChanged: () => Promise<void> | void }) {
  const [st, setSt] = useState<PayState | null>(null);
  const [methods, setMethods] = useState<Method[]>([]);
  const [online, setOnline] = useState<boolean | null>(null);
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** 0244: a screenshot of the receipt, shrunk here to a small JPEG — optional. */
  const [proof, setProof] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase.rpc('application_payment_state', { p_application: applicationId });
    if (e) { setError(e.message); return; }
    setSt(data as PayState | null);
  }, [applicationId]);

  useEffect(() => {
    void (async () => {
      if (!supabase) return;
      await load();
      const { data } = await supabase.rpc('platform_payment_options');
      const list = ((data ?? []) as Method[]);
      setMethods(list);
      setMethod((m) => m || list[0]?.id || '');
      const probe = await supabase.functions.invoke('paymongo-checkout', { body: { probe: true } });
      setOnline(probe.data?.configured === true);
      // Back from PayMongo: ask PayMongo itself whether it was paid, so a late webhook never leaves them waiting.
      const q = new URLSearchParams(window.location.search);
      const paid = q.get('paid');
      if (q.get('cancelled')) setNote('The online payment was cancelled. Nothing was charged.');
      if (paid) {
        setNote('Checking your payment…');
        const r = await supabase.functions.invoke('paymongo-checkout', { body: { reconcile: paid } });
        setNote(r.data?.status === 'paid' ? 'Payment received. We will let you in shortly.' : 'We have not seen the payment yet. If you paid, it shows here within a few minutes.');
        window.history.replaceState(null, '', `${window.location.pathname}#account`);
        await load(); await onChanged();
      }
    })();
  }, [load, onChanged]);

  if (!st || !st.due) return null;
  const amount = Number(st.amount ?? 0);
  const term = st.months === 12 ? 'a year' : 'a month';

  const payOnline = async () => {
    if (!supabase) return;
    setBusy(true); setError(null);
    const { data, error: e } = await supabase.functions.invoke('paymongo-checkout', {
      body: { purpose: 'application', details: { application: applicationId },
              returnUrl: `${window.location.origin}${window.location.pathname}?app=${applicationId}` },
    });
    setBusy(false);
    const why = data?.error ?? (e ? 'Could not open the online payment. Try GCash, Maya or bank below.' : null);
    if (why || !data?.url) { setError(why ?? 'Could not open the online payment.'); return; }
    window.location.href = data.url;
  };

  const sendReference = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!supabase) return;
    setBusy(true); setError(null);
    // The screenshot travels only when attached, so the form works before 0244 too.
    const { error: e } = await supabase.rpc('claim_application_payment', {
      p_application: applicationId, p_method: method, p_reference: reference.trim(), ...(proof ? { p_proof: proof } : {}),
    });
    setBusy(false);
    if (e) {
      setError(proof && /claim_application_payment|function/i.test(e.message)
        ? 'Sending a screenshot is not available yet. Remove it and send the reference alone.' : e.message);
      return;
    }
    setReference(''); setProof(null);
    setNote('Sent. We match it to the transfer and tell you here.');
    await load(); await onChanged();
  };

  const chosen = methods.find((m) => m.id === method);
  return (
    <div className="pay-plan" data-pay-plan>
      <h2 className="status-h">Pay for your plan</h2>
      {st.paid ? (
        <p className="status-sub" data-pay-state="paid">
          <strong>Paid:</strong> {st.plan_name}, {peso(amount)} for {term}
          {st.last?.method_label ? ` by ${st.last.method_label}` : ''}. Your plan starts the day we let you in.
        </p>
      ) : !st.ready ? (
        <>
        <p className="status-sub" data-pay-state="waiting">
          {st.plan_name} is {peso(amount)} for {term}. You pay here once all six documents are verified and your set-up answers are sent. Then we let you in.
          The free trial needs no payment.
        </p>
        <PromoCode applicationId={applicationId} onChanged={async () => { await load(); await onChanged(); }} />
        </>
      ) : st.last?.status === 'pending' ? (
        <p className="status-sub" data-pay-state="checking">
          We are checking your {st.last.method_label} payment (ref {st.last.reference}, sent {day(st.last.created_at)}).
          We tell you here once it is confirmed.
        </p>
      ) : (
        <>
          <div className="pay-sum">
            <span className="pay-sum__amt">{peso(amount)}</span>
            <span className="pay-sum__for">{st.plan_name}, {term}</span>
          </div>
          <p className="status-sub" data-pay-state="open">
            All six documents are verified. We let you in once the payment arrives, and your plan starts that day.
          </p>
          <PromoCode applicationId={applicationId} onChanged={async () => { await load(); await onChanged(); }} />
          {st.last?.status === 'refused' && (
            <p className="note bad" data-pay-refused>We could not find your payment (ref {st.last.reference}): {st.last.reason} Send it again below.</p>
          )}
          {online && (
            <div className="cta-row">
              <button type="button" className="cta" disabled={busy} onClick={() => void payOnline()} data-pay-online>
                {busy ? 'Opening…' : `Pay ${peso(amount)} online`}
              </button>
              <span className="note">GCash, Maya, card or online banking, through PayMongo</span>
            </div>
          )}
          {methods.length > 0 ? (
            <form className="paid-form" onSubmit={sendReference} data-pay-reference>
              <strong>{online ? 'Or send it yourself' : 'Send it by GCash, Maya or bank'}</strong>
              <div className="paid-fields">
                <div className="field">
                  <label htmlFor="pay-method">Paid to</label>
                  <select id="pay-method" value={method} onChange={(e) => setMethod(e.target.value)}>
                    {methods.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="pay-ref">Reference number</label>
                  <input id="pay-ref" required minLength={4} maxLength={60} placeholder="From your receipt" value={reference}
                    onChange={(e) => setReference(e.target.value)} />
                </div>
              </div>
              {/* Where to send it, plain to see (owner, 2026-11-11): the number was buried mid-sentence. */}
              {chosen && (
                <div className="send-to" data-send-to>
                  <div className="send-to__row">
                    <span className="send-to__lbl">Send exactly</span>
                    <span className="send-to__amt">{peso(amount)}</span>
                  </div>
                  <div className="send-to__row">
                    <span className="send-to__lbl">To {chosen.label}</span>
                    <span className="send-to__who">{chosen.account_name ?? 'Name not given'}</span>
                  </div>
                  {chosen.account_number && (
                    <div className="send-to__row">
                      <span className="send-to__lbl">{/^\+?\d[\d\s-]{8,}$/.test(chosen.account_number) && /^(\+63|0)9/.test(chosen.account_number.replace(/\s/g, '')) ? 'Number' : 'Account number'}</span>
                      <span className="send-to__num">
                        <b data-send-number>{chosen.account_number}</b>
                        <button type="button" className="send-to__copy" onClick={() => {
                          void navigator.clipboard?.writeText(chosen.account_number ?? '').then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined);
                        }}>{copied ? 'Copied' : 'Copy'}</button>
                      </span>
                    </div>
                  )}
                  {chosen.instructions && <p className="note" style={{ margin: '6px 0 0' }}>{chosen.instructions}</p>}
                </div>
              )}
              {chosen?.qr_image && <QrZoom src={chosen.qr_image} label={chosen.label} sub={chosen.account_name} />}
              {/* A screenshot of the receipt (0244, owner 2026-11-11: "an image reference for extra validity"). */}
              <label className="proof-pick" data-pay-proof>
                {proof ? <img src={proof} alt="Your receipt" /> : <span className="proof-pick__box" aria-hidden>+</span>}
                <span>
                  <b>{proof ? 'Receipt added' : 'Add a screenshot of the receipt'}</b>
                  <span className="note" style={{ display: 'block', margin: 0 }}>{proof ? 'Tap to change it.' : 'Optional. It helps us find your payment faster.'}</span>
                </span>
                <input type="file" accept="image/*" hidden onChange={(ev) => {
                  const f = ev.target.files?.[0];
                  if (f) void shrink(f).then(setProof).catch(() => setError('That image could not be read. Try another screenshot.'));
                }} />
              </label>
              <div className="cta-row" style={{ marginTop: 6 }}>
                <button className="cta ghost" type="submit" disabled={busy || reference.trim().length < 4}>{busy ? 'Sending…' : 'Send the reference'}</button>
              </div>
            </form>
          ) : !online && (
            <p className="note">Ask us below how to pay. We send our GCash, Maya or bank details here.</p>
          )}
        </>
      )}
      {note && <p className="note" role="status">{note}</p>}
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}
