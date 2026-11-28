import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import Documents, { type AppDocument } from './Documents';
import SetupQuestions from './SetupQuestions';
import SignInMethods from './SignInMethods';
import PayPlan from './PayPlan';
import DeleteAccount from './DeleteAccount';
import ChangePlan from './ChangePlan';

const ADMIN_APP = 'https://corefitness-admin.vercel.app';
const peso = (n: number) => '₱' + n.toLocaleString('en-PH');
const when = (iso: string) => new Date(iso).toLocaleString('en-PH', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });

interface Pay { kind: string; label: string; account_name: string | null; account_number: string | null; qr_image: string | null; instructions: string | null }
interface Status {
  gym_name: string; owner_name: string; email: string; status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  reason: string | null; created_at: string; decided_at: string | null;
  plan: { key: string; name: string; price_monthly: string | null; price_yearly: string | null; trial_days: number | null } | null;
  billing: 'monthly' | 'yearly' | null; gym_slug: string | null; paid_until: string | null;
  /** `pay` on a message (0158): a way to pay Core Fitness sent in the conversation, drawn as it is now;
   *  null with `sent_method` when that method has since been switched off. */
  messages: { from_platform: boolean; body: string; created_at: string; sent_method?: boolean; pay?: Pay | null }[];
  pay: Pay[] | null;
  contact: { name: string; email: string | null; phone: string | null } | null;
  /** Signed in (0187): my_applications() adds these. */
  id?: string;
  documents?: AppDocument[];
  missing?: string[];
}

/** Core Fitness's "Pay online" message (the platform's Send a way to pay → Pay online). */
const PAY_ONLINE = /Pay for your plan/;

const KIND: Record<string, string> = { gcash: 'GCash', maya: 'Maya', bank: 'Bank transfer', other: 'Payment' };

/** One way to pay: the number with a copy button, and the QR code, which opens large for scanning off a screen. */
function PayCard({ m }: { m: Pay }) {
  const [copied, setCopied] = useState(false);
  const [big, setBig] = useState(false);
  return (
    <div className={`pay-card kind-${m.kind}`}>
      <div className="pay-head">
        {!m.label.toLowerCase().includes((KIND[m.kind] ?? 'Payment').toLowerCase()) && <span className="pay-kind">{KIND[m.kind] ?? 'Payment'}</span>}
        <strong>{m.label}</strong>
      </div>
      {m.qr_image && (
        <button type="button" className="pay-qr" onClick={() => setBig(true)} aria-label={`Show the ${m.label} QR code larger`}>
          <img src={m.qr_image} alt={`${m.label} QR code`} />
          <span>Tap to enlarge</span>
        </button>
      )}
      {m.account_name && <p className="pay-name">{m.account_name}</p>}
      {m.account_number && (
        <div className="pay-number">
          <code>{m.account_number}</code>
          <button type="button" onClick={() => void navigator.clipboard.writeText(m.account_number ?? '').then(() => setCopied(true))}>
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      )}
      {m.instructions && <p className="pay-note">{m.instructions}</p>}
      {big && m.qr_image && (
        <div className="qr-big" role="dialog" aria-modal="true" aria-label={`${m.label} QR code`} onClick={() => setBig(false)}>
          <div onClick={(e) => e.stopPropagation()}>
            <img src={m.qr_image} alt={`${m.label} QR code`} />
            <p>{m.label}{m.account_name ? ` · ${m.account_name}` : ''}</p>
            <div className="cta-row" style={{ marginTop: 12, justifyContent: 'center' }}>
              <a className="cta ghost" href={m.qr_image} download={`${m.label.replace(/[^a-z0-9]+/gi, '-')}-qr.png`}>Save image</a>
              <button type="button" className="cta" onClick={() => setBig(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * An applicant's own page (0148), opened from the private link the form gave
 * them — a page of its own, not a panel on top of the marketing site: where the
 * application stands, a conversation with Core Fitness, and how to pay. Ways to
 * pay arrive in the conversation whenever Core Fitness sends one (0158), so a
 * gym can pay before it is let in; once it is, every way is listed.
 *
 * The link is the only key, like a gym's invitation: nothing here is readable
 * without it, and it shows nothing about anybody else.
 */
export default function StatusPage({ token, accountId, onSignOut, onDeleted }: {
  /** The private link (0148) — or, signed in (0187), the application's id. */
  token?: string; accountId?: string; onSignOut?: () => void;
  /** Signed in: the account was just asked to be deleted (0225). */
  onDeleted?: () => void;
}) {
  const [s, setS] = useState<Status | null | undefined>(undefined);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [paid, setPaid] = useState<{ method: string; amount: string; reference: string } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  /** Which part of the page is open: one at a time, so it never becomes one long scroll. */
  const [tab, setTab] = useState<'overview' | 'documents' | 'setup' | 'messages' | 'account'>('overview');
  /** 0293, signed in: whether the set-up answers were sent. Null before 0293, or not signed in. */
  const [setupSent, setSetupSent] = useState<boolean | null>(null);
  /** 0224/0228, signed in: whether a payment is due, and whether one was sent (which locks the plan). */
  const [payState, setPayState] = useState<{ due: boolean; ready: boolean; paid: boolean; last: { status: string } | null } | null>(null);

  const load = useCallback(async () => {
    if (!supabase) { setS(null); return; }
    if (accountId) {
      const { data, error: e } = await supabase.rpc('my_applications');
      if (e) { setError(e.message); setS(null); return; }
      setS(((data ?? []) as Status[]).find((a) => a.id === accountId) ?? null);
      const { data: ps } = await supabase.rpc('application_payment_state', { p_application: accountId });
      setPayState((ps as typeof payState) ?? null);
      const { data: su, error: se } = await supabase.rpc('my_application_setup', { p_application: accountId });
      setSetupSent(se ? null : !!(su as { submitted_at: string | null } | null)?.submitted_at);
      return;
    }
    const { data, error: e } = await supabase.rpc('application_status', { p_token: token });
    if (e) { setError(e.message); setS(null); return; }
    setS((data as Status | null) ?? null);
  }, [token, accountId]);
  const [calling, setCalling] = useState(false);
  const callOff = async () => {
    if (!supabase || !accountId) return;
    setBusy(true); setError(null);
    const { error: e } = await supabase.rpc('withdraw_my_application', { p_application: accountId });
    setBusy(false); setCalling(false);
    if (e) { setError(e.message); return; }
    await load();
  };
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const post = async (text: string) => {
    if (!supabase || !text.trim()) return false;
    setBusy(true); setError(null);
    const { error: e2 } = accountId
      ? await supabase.rpc('my_application_reply', { p_application: accountId, p_body: text.trim() })
      : await supabase.rpc('application_reply', { p_token: token, p_body: text.trim() });
    setBusy(false);
    if (e2) { setError(e2.message); return false; }
    await load();
    window.setTimeout(() => end.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 50);
    return true;
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await post(body)) setBody('');
  };
  const sendPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paid) return;
    const amount = paid.amount.trim() ? ` ${paid.amount.trim().startsWith('₱') ? '' : '₱'}${paid.amount.trim()}` : '';
    const text = `I paid${amount} by ${paid.method}. Reference number: ${paid.reference.trim()}.`;
    if (await post(text)) setPaid(null);
  };

  if (s === undefined) {
    return <div className="status-page"><p className="status-loading">Opening your application…</p></div>;
  }
  if (s === null) {
    return (
      <div className="status-page">
        <a className="status-back" href="#top">← Core Fitness</a>
        <span className="eyebrow">Your application</span>
        <h1 className="status-title">This link does not open an application</h1>
        <p className="status-lede">Check that the whole link was copied. It is long. If it still does not open, apply again or write to us.</p>
        {error && <p className="note bad">{error}</p>}
        <a className="cta" href="#apply">Register your gym</a>
      </div>
    );
  }

  const price = s.plan?.price_monthly != null ? Number(s.plan.price_monthly) : null;
  const yearly = s.plan?.price_yearly != null ? Number(s.plan.price_yearly) : null;
  const sentMethods = s.messages.flatMap((m) => (m.pay ? [m.pay] : []));
  const methodsToName = s.pay?.length ? s.pay : sentMethods;
  const pill = s.status === 'approved' ? 'Let in' : s.status === 'rejected' ? 'Not this time' : s.status === 'withdrawn' ? 'Called off' : 'Being read';
  const docs = s.documents ?? [];
  const verifiedCount = 6 - (s.missing?.length ?? 6);
  const toSend = docs.length === 0 || docs.some((d) => d.status === 'rejected' || d.status === 'requested') || (s.missing?.length ?? 0) > docs.filter((d) => d.status === 'pending' || d.status === 'verified').length;
  const checking = !toSend && docs.some((d) => d.status === 'pending');
  const tabs: { id: 'overview' | 'documents' | 'setup' | 'messages' | 'account'; label: string; badge?: string; warn?: boolean }[] = [
    { id: 'overview', label: 'Overview' },
    ...(s.id && s.documents ? [{ id: 'documents' as const, label: 'Documents', badge: `${verifiedCount}/6`, warn: s.status === 'pending' && toSend }] : []),
    ...(s.id && setupSent !== null ? [{ id: 'setup' as const, label: 'Set-up questions', badge: setupSent ? '✓' : '10', warn: s.status === 'pending' && !setupSent }] : []),
    { id: 'messages', label: 'Messages', badge: s.messages.length ? String(s.messages.length) : undefined },
    ...(accountId ? [{ id: 'account' as const, label: 'Account' }] : []),
  ];
  type Next = { title: string; text: string; good?: boolean; go?: { label: string; tab?: typeof tab; href?: string } };
  const next: Next | null = s.status === 'approved'
    ? { good: true, title: `${s.gym_name} is in`, text: 'Sign in to the gym app with this same account and set your gym up.', go: { label: 'Open the gym app', href: ADMIN_APP } }
    : s.status !== 'pending' ? null
    : !accountId ? { title: 'Sign in to send your documents', text: 'Your six business documents are sent from your account.', go: { label: 'Sign in', href: '#account' } }
    : toSend ? { title: verifiedCount === 0 && docs.length === 0 ? 'Attach your six documents' : 'Send the documents we asked for', text: `${verifiedCount} of 6 verified. Attach each one, then press Submit. They go together.`, go: { label: 'Open Documents', tab: 'documents' } }
    : setupSent === false ? { title: 'Answer the set-up questions', text: 'Ten questions about how your gym works, so we set Core Fitness up the way you run it. Your answers save as you go.', go: { label: 'Open Set-up questions', tab: 'setup' } }
    : checking ? { title: 'We are checking your documents', text: 'Nothing to do for now. We tell you here and by email. Ask us anything in Messages.', go: { label: 'Open Messages', tab: 'messages' } }
    : payState?.due && !payState.paid ? { title: payState.last?.status === 'pending' ? 'We are checking your payment' : 'Pay for your plan', text: payState.last?.status === 'pending' ? 'We match it to the transfer and tell you here.' : 'All six documents are verified. Pay below, online or by GCash, Maya or bank.' }
    : { good: true, title: 'Ready for us', text: 'Everything is in. We let you in shortly. You will hear from us here and by email.' };
  /** Paying is the next step: the payment itself opens Overview, with nothing above it saying the same thing. */
  const payIsNext = !!accountId && s.status === 'pending' && setupSent !== false && !!payState?.due && payState.ready && !payState.paid && payState.last?.status !== 'pending';

  /** The track follows the real process: documents (counted), payment (a paid plan only), then setting up. */
  const approved = s.status === 'approved';
  const docsKnown = !!s.documents;
  const docsDone = approved || verifiedCount === 6;
  const payDone = approved || !!payState?.paid;
  type Step = { label: string; sub: string; state: 'done' | 'now' | '' };
  const steps: Step[] = [
    { label: 'Applied', sub: day(s.created_at), state: 'done' },
    { label: 'Documents', sub: docsKnown || approved ? (docsDone ? 'all six verified' : `${verifiedCount} of 6 verified`) : 'six to send', state: docsDone ? 'done' : 'now' },
    ...(setupSent !== null || approved ? [{ label: 'Set-up questions', sub: approved || setupSent ? 'sent' : 'ten questions', state: approved || setupSent ? 'done' : docsDone ? 'now' : '' } as Step] : []),
    ...(price ? [{ label: 'Payment', sub: payDone ? 'paid' : payState?.last?.status === 'pending' ? 'being checked' : `${peso(price)} a month`, state: payDone ? 'done' : docsDone && setupSent !== false ? 'now' : '' } as Step] : []),
    { label: 'Set up', sub: approved ? 'your turn' : 'once we let you in', state: approved ? 'now' : '' },
  ];
  const closed = s.status === 'rejected' || s.status === 'withdrawn';

  return (
    <div className="status-page">
      <div className="status-back-row">
        <a className="status-back" href="#top">← Core Fitness</a>
        {accountId ? (
          <span className="status-who">Signed in as {s.email}{onSignOut && <> · <button type="button" className="link-btn" onClick={onSignOut}>Sign out</button></>}</span>
        ) : <span className="status-who">Keep this link. It opens your application.</span>}
      </div>
      <div className="status-hero">
        <h1 className="status-title">{s.gym_name}</h1>
        <p className="status-lede">
          <span className={`status-pill is-${s.status}`}>{pill}</span>
          <span>{s.plan ? `${s.plan.name} · ` : ''}applied {day(s.created_at)} by {s.owner_name}</span>
        </p>
        {!closed && (
          <ol className="status-track" aria-label="Where your application is" style={{ ['--n' as string]: steps.length }}>
            {steps.map((st, i) => (
              <li key={st.label} className={st.state}>
                <span className="st-n" aria-hidden>{st.state === 'done' ? '✓' : i + 1}</span>
                <b>{st.label}</b><span className="st-sub">{st.sub}</span>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="status-grid">
        <div className="status-main">
          <nav className="app-tabs" role="tablist" aria-label="Your application" data-app-tabs>
            {tabs.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`app-tab${tab === t.id ? ' on' : ''}`}
                onClick={() => setTab(t.id)} data-tab={t.id}>
                {t.label}{t.badge ? <span className={`app-tab-badge${t.warn ? ' warn' : ''}`}>{t.badge}</span> : null}
              </button>
            ))}
          </nav>

          {tab === 'overview' && (
            <div className="app-panel" role="tabpanel" data-panel="overview">
              {payIsNext && s.id && <PayPlan key={`${s.plan?.key}-${s.billing}`} applicationId={s.id} onChanged={load} />}
              {next && !payIsNext && (
                <div className={`next-card${next.good ? ' is-good' : ''}`} data-next-step>
                  <span className="next-label">{next.good ? 'Where it stands' : 'Your next step'}</span>
                  <strong className="next-title">{next.title}</strong>
                  <p className="next-text">{next.text}</p>
                  {next.go && <button type="button" className="cta" onClick={() => next.go!.tab ? setTab(next.go!.tab) : next.go!.href && window.location.assign(next.go!.href)}>{next.go.label}</button>}
                </div>
              )}
              {accountId && s.id && s.status === 'pending' && !payIsNext && <PayPlan key={`${s.plan?.key}-${s.billing}`} applicationId={s.id} onChanged={load} />}
              {s.status === 'pending' && !price && (
                <p className="status-aside">The free trial needs no payment. We let you in once your six documents are verified and your set-up answers are in.</p>
              )}
              {s.status === 'withdrawn' && (
                <div className="status-callout"><p>You called this application off. You can still write to us in Messages, or apply again whenever you like.</p></div>
              )}
              {s.status === 'rejected' && (
                <div className="status-callout"><p>We cannot take {s.gym_name} on right now{s.reason ? `: ${s.reason}` : '.'} You can still write to us in Messages.</p></div>
              )}
              {s.status === 'approved' && (
                <div className="status-callout is-good">
                  <p><strong>{s.gym_name} is in.</strong> Sign in at <a href={ADMIN_APP}>the gym app</a> with {accountId
                    ? 'this same account (your email and password, or Google)'
                    : 'the account you made when you applied (your email and password, or Google)'},
                    then set your gym up.
                    {price ? ` ${s.plan?.name} has started, paid until ${s.paid_until ? day(s.paid_until) : 'the date on Your plan'}.` : s.plan?.trial_days ? ` Your ${s.plan.trial_days}-day free trial has started.` : ''}</p>
                  <a className="cta" href={ADMIN_APP}>Open the gym app</a>
                </div>
              )}
              {s.status === 'approved' && s.pay && s.pay.length > 0 && (
                <>
                  <h2 className="status-h">How to pay, from anywhere</h2>
                  <p className="status-sub">Send the amount to one of these, then sign in and open <strong>Your plan → Pay Core Fitness</strong> to send the
                    reference number and a screenshot. We check it and confirm.</p>
                  <div className="pay-grid">{s.pay.map((m) => <PayCard key={m.label + (m.account_number ?? '')} m={m} />)}</div>
                </>
              )}
              {!accountId && s.status === 'pending' && (
                <div className="status-callout">
                  <p>Before we can let {s.gym_name} in, we check six business documents: your permit, DTI or SEC registration, BIR 2303,
                    barangay clearance, your ID and a photo of the gym's front. <a href="#account">Sign in</a> with the account you made when
                    you applied to send them.</p>
                </div>
              )}
            </div>
          )}

          {tab === 'documents' && s.id && s.documents && (
            <div className="app-panel" role="tabpanel" data-panel="documents">
              <Documents applicationId={s.id} documents={s.documents} onChanged={load} locked={s.status !== 'pending'} />
            </div>
          )}

          {tab === 'setup' && s.id && (
            <div className="app-panel" role="tabpanel" data-panel="setup">
              <SetupQuestions applicationId={s.id} locked={s.status !== 'pending'} onSent={() => void load()} />
            </div>
          )}

          {tab === 'messages' && (
            <div className="app-panel" role="tabpanel" data-panel="messages">
              <div className="thread">
                {s.messages.length === 0 && <p className="status-sub">No messages yet. Ask us anything: pricing, setup, moving your members over.</p>}
                {s.messages.map((m, i) => (
                  <div key={i} className={`bubble${m.from_platform ? '' : ' mine'}${m.sent_method ? ' has-pay' : ''}`}>
                    <span className="who">{m.from_platform ? 'Core Fitness' : 'You'} · {when(m.created_at)}</span>
                    {m.body}
                    {m.pay && <PayCard m={m.pay} />}
                    {m.sent_method && !m.pay && <span className="pay-gone">This way to pay is no longer offered. Ask us for the current one.</span>}
                    {/* Core Fitness's "Pay online" card (0228): opens Pay for your plan. */}
                    {m.from_platform && PAY_ONLINE.test(m.body) && (
                      <span className="bubble-action"><button type="button" className="cta cta-sm pay-online-link" data-open-pay-plan
                        onClick={() => { if (accountId) { setTab('overview'); window.setTimeout(() => document.querySelector('[data-pay-plan]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); } else window.location.assign('#account'); }}>
                        Go to payment
                      </button></span>
                    )}
                  </div>
                ))}
                <div ref={end} />
              </div>

              {paid ? (
                <form className="paid-form" onSubmit={sendPaid}>
                  <strong>Tell us you paid</strong>
                  <div className="paid-fields">
                    <div className="field">
                      <label htmlFor="paid-method">Paid by</label>
                      <select id="paid-method" value={paid.method} onChange={(e) => setPaid({ ...paid, method: e.target.value })}>
                        {methodsToName.map((m) => <option key={m.label}>{m.label}</option>)}
                        <option>Other</option>
                      </select>
                    </div>
                    <div className="field">
                      <label htmlFor="paid-amount">Amount <span className="opt">(optional)</span></label>
                      <input id="paid-amount" inputMode="decimal" placeholder={price ? String(price) : '999'} value={paid.amount}
                        onChange={(e) => setPaid({ ...paid, amount: e.target.value })} />
                    </div>
                    <div className="field full">
                      <label htmlFor="paid-ref">Reference number</label>
                      <input id="paid-ref" required minLength={4} maxLength={60} placeholder="From your GCash / bank receipt" value={paid.reference}
                        onChange={(e) => setPaid({ ...paid, reference: e.target.value })} />
                    </div>
                  </div>
                  <p className="note">It goes to us as a message. We match it to the transfer and let you in. Keep your receipt screenshot in case we ask.</p>
                  <div className="cta-row" style={{ marginTop: 6 }}>
                    <button className="cta" type="submit" disabled={busy || paid.reference.trim().length < 4}>{busy ? 'Sending…' : 'Send'}</button>
                    <button className="cta ghost" type="button" onClick={() => setPaid(null)}>Cancel</button>
                  </div>
                </form>
              ) : (
                <form className="compose" onSubmit={send}>
                  <textarea value={body} maxLength={2000} rows={3} placeholder="Write to Core Fitness…" onChange={(e) => setBody(e.target.value)} />
                  <div className="cta-row" style={{ marginTop: 10 }}>
                    <button className="cta" type="submit" disabled={busy || !body.trim()}>{busy ? 'Sending…' : 'Send'}</button>
                    {/* With Pay for your plan (0224) a reference goes there, where Core Fitness can confirm it — not into the chat. */}
                    {s.status !== 'approved' && methodsToName.length > 0 && !payState?.due && (
                      <button className="cta ghost" type="button"
                        onClick={() => setPaid({ method: methodsToName[methodsToName.length - 1].label, amount: '', reference: '' })}>I've paid</button>
                    )}
                  </div>
                </form>
              )}
            </div>
          )}

          {tab === 'account' && accountId && (
            <div className="app-panel" role="tabpanel" data-panel="account">
              <SignInMethods />
              {onDeleted && <DeleteAccount onDeleted={onDeleted} />}
              {s.status === 'pending' && (
                calling ? (
                  <div className="status-callout" style={{ marginTop: 18 }}>
                    <p>Call off {s.gym_name}'s application? We stop reviewing it. You can apply again later.</p>
                    <div className="cta-row">
                      <button className="cta" type="button" disabled={busy} onClick={() => void callOff()}>Call it off</button>
                      <button className="cta ghost" type="button" onClick={() => setCalling(false)}>Keep it</button>
                    </div>
                  </div>
                ) : <button type="button" className="link-btn" style={{ marginTop: 18 }} onClick={() => setCalling(true)}>Call off this application</button>
              )}
            </div>
          )}
          {error && <p className="note bad" style={{ marginTop: 10 }}>{error}</p>}
        </div>

        <aside className="status-side">
          <div className="side-sec">
            <span className="side-label">Plan</span>
            {s.plan ? (
              <>
                <strong className="side-big">{s.plan.name}</strong>
                <p>{price ? `${peso(price)} a month` : price === 0 ? 'Free' : 'We will tell you the price'}
                  {s.billing === 'yearly' && yearly ? `, or ${peso(yearly)} a year` : ''}
                  {s.plan.trial_days ? ` · ${s.plan.trial_days}-day free trial` : ''}</p>
              </>
            ) : <p>Not chosen yet. Ask us which fits.</p>}
            {s.paid_until && <p className="note">Paid until {day(s.paid_until)}</p>}
            {accountId && s.id && s.status === 'pending' && (
              <ChangePlan applicationId={s.id} current={s.plan?.key ?? null} billing={s.billing}
                locked={!!payState && (payState.paid || payState.last?.status === 'pending')} onChanged={load} />
            )}
          </div>
          {!accountId && <div className="side-sec">
            <span className="side-label">This page</span>
            <p>Only someone with this link can open it. Bookmark it or keep it somewhere safe.</p>
            <button className="cta ghost" type="button" style={{ width: '100%' }}
              onClick={() => void navigator.clipboard.writeText(window.location.href).then(() => setCopied(true))}>
              {copied ? 'Link copied' : 'Copy this page’s link'}
            </button>
          </div>}
          {s.contact && (s.contact.phone || s.contact.email) && (
            <div className="side-sec">
              <span className="side-label">Reach us</span>
              {s.contact.phone && <p><a href={`tel:${s.contact.phone.replace(/\s+/g, '')}`}>{s.contact.phone}</a></p>}
              {s.contact.email && <p><a href={`mailto:${s.contact.email}`}>{s.contact.email}</a></p>}
              <p className="side-note">We read every application ourselves and answer in Messages, usually within a day or two.</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
