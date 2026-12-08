import { useCallback, useEffect, useState } from 'react';
import BillCard from '../components/BillCard';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowUpRight, CalendarClock, Check, CircleHelp, Cloud, Dumbbell,
  FileDown, FileText, Infinity as InfinityIcon, ListChecks, Lock, Pause, Play,
  Receipt, ShieldCheck, Sparkles, Users, UsersRound, Wallet,
} from 'lucide-react';
import './attendance/att.css';
import './subscription.css';
import GymReceiptSheet from '../components/GymReceiptSheet';
import PayOnline from '../components/PayOnline';
import PlanDiscount from '../components/PlanDiscount';
import PlanChange from '../components/PlanChange';
import ApplicationDocuments from '../components/ApplicationDocuments';
import { myGymApplication, type GymApplication } from '../lib/api/applications';
import { showToast } from '../utils/toast';
import { getGymContext } from '../lib/gymContext';
import {
  getGymFeatures, getSubscription, gymReceipt, myGymPayments,
  type GymFeature, type GymReceipt, type GymReceiptRow, type GymSubscription,
} from '../lib/api/subscription';
import { bytesWords, gymStorage, type GymStorage } from '../lib/api/reels';
import SkelRows from '../components/ui/SkelRows';
import { TopUps } from '../components/yourapp/CoachTab';
import { freeUp, storageParts, unusedFiles, type StorageParts, type UnusedFile } from '../lib/api/storageTidy';

const peso = (n: string | number) => '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 2 });
const day = (d: string) => new Date(d + 'T00:00:00+08:00').toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });

type State = { tone: 'good' | 'soon' | 'bad' | 'none'; title: string; lines: string[] };

/** Every state the page can be in, said in words — including the ones with no date at all. */
function explain(sub: GymSubscription): State {
  if (sub.lock_reason === 'trial_ended') return { tone: 'bad', title: 'The free trial has ended', lines: [
    `It ended on ${sub.paid_until ? day(sub.paid_until) : 'its last day'}. The app is paused for everyone at the gym until a plan is paid.`,
    'Pay online below and it opens again in about a minute, or send a reference and it opens once Core Fitness confirms it. Nothing is deleted.'] };
  if (sub.lock_reason === 'suspended') return { tone: 'bad', title: 'Suspended by Core Fitness', lines: ['Everything is read-only until Core Fitness reactivates the gym. Nothing is deleted. Ask in Help why.'] };
  if (sub.lock_reason === 'overdue') return { tone: 'bad', title: 'Paused until it is paid', lines: [`The plan ran out on ${sub.paid_until ? day(sub.paid_until) : 'its due date'}, and the grace and your members' extra days have passed.`, 'The app is paused for your staff, coaches and members until a payment is confirmed. Nothing is deleted.'] };
  if (!sub.paid_until) {
    return { tone: 'none', title: 'No billing for this gym', lines: [
      'Core Fitness has not given this gym a covered-until date, so nothing is due and nothing locks: usually because it is a founding or partner gym.',
      'If that changes, Core Fitness sets a date here first and you are told, with reminders before anything is due.'] };
  }
  const d = sub.days_left ?? 0;
  if (sub.on_trial) {
    return d >= 0
      ? { tone: d <= 7 ? 'soon' : 'good', title: `Free trial: ${d} day${d === 1 ? '' : 's'} left`, lines: [`Free until ${day(sub.paid_until)}. To keep everything open after that, pay for the plan before then.`, `If no plan is paid by then, the app stops for you, your staff and your members on ${sub.read_only_on ? day(sub.read_only_on) : 'the next day'}: nothing is deleted.`] }
      : { tone: 'bad', title: `The free trial ended ${-d} day${d === -1 ? '' : 's'} ago`, lines: [`Read-only from ${sub.read_only_on ? day(sub.read_only_on) : 'the end of the grace days'} unless it is paid.`] };
  }
  if (d < 0) return { tone: 'bad', title: `${-d} day${d === -1 ? '' : 's'} overdue`, lines: [`Covered until ${day(sub.paid_until)}; the grace runs ${sub.grace_days} days after the due date.`, `From ${sub.read_only_on ? day(sub.read_only_on) : 'the end of the grace days'} this app shows only the bill unless a payment is confirmed first; your members keep their app a few days more.`] };
  return { tone: d <= 7 ? 'soon' : 'good', title: d === 0 ? 'Runs out today' : `Covered for ${d} more day${d === 1 ? '' : 's'}`, lines: [
    `Paid until ${day(sub.paid_until)}. You are reminded before then.`,
    `If it is not paid, a ${sub.grace_days}-day grace follows; from ${sub.read_only_on ? day(sub.read_only_on) : 'the end of the grace days'} this app shows only the bill, and a few days later the app is paused for your members. Nothing is ever deleted.`] };
}

/**
 * Your plan (0138; redesigned 2026-10-04): what this gym pays Core Fitness, what
 * the plan includes, where the gym stands — every state explained, including
 * "no billing" (a gym with no covered-until date, which never locks) and a plan
 * Core Fitness has not priced — how to pay, and a receipt for every payment.
 * Owner only; the reminders that link here go to owners only.
 *
 * The website's animated mascot and a highlighted entitlement column bring the
 * owner's Discord reference into the existing gym theme and billing flow.
 */
export default function Subscription() {
  const [motionPaused, setMotionPaused] = useState(false);
  const [sub, setSub] = useState<GymSubscription | null | undefined>(null);
  const [payments, setPayments] = useState<GymReceiptRow[]>([]);
  const [features, setFeatures] = useState<GymFeature[]>([]);
  const [loaded, setLoaded] = useState(false);
  /** 0247: uploads used against the plan's storage. Null before the migration, or unreadable — the card is then left out. */
  const [store, setStore] = useState<GymStorage | null>(null);
  const [parts, setParts] = useState<StorageParts | null>(null);
  const [unused, setUnused] = useState<UnusedFile[]>([]);
  const [freeing, setFreeing] = useState(false);
  const loadTidy = useCallback(async () => {
    const [p, u] = await Promise.all([storageParts(), unusedFiles()]);
    setParts(p); setUnused(u);
  }, []);
  useEffect(() => { void (async () => { await loadTidy(); })(); }, [loadTidy]);
  const free = async () => {
    setFreeing(true);
    try {
      const n = await freeUp(unused);
      showToast(`${n} unused photo${n === 1 ? '' : 's'} removed`, 'success');
      setStore(await gymStorage().catch(() => null)); await loadTidy();
    } catch (e) { showToast(e instanceof Error ? e.message : 'The photos could not be removed', 'error'); }
    finally { setFreeing(false); }
  };
  const [receipt, setReceipt] = useState<GymReceipt | null>(null);
  /** The application that made this gym (0187) — its business documents, renewed from here. */
  const [application, setApplication] = useState<GymApplication | null>(null);
  const loadApplication = async () => setApplication(await myGymApplication());

  /** Bumped when PayMongo confirms a payment (0191), so the date and receipts reload. */
  const [tick, setTick] = useState(0);
  useEffect(() => {
    void (async () => {
      const [s, p, f, a, st] = await Promise.all([getSubscription(), myGymPayments(), getGymFeatures(), myGymApplication(), gymStorage().catch(() => null)]);
      setStore(st);
      setSub(s); setPayments(p); setFeatures(f); setApplication(a); setLoaded(true);
      // 0198: paid at last — the trial's lock is gone, so the whole app comes back.
      const was = await getGymContext();
      // 0297: the bill-only screen comes back to the whole app too, once the state moves on.
      if (s && s.lock_reason === null && (was?.lockReason === 'trial_ended' || was?.lockReason === 'overdue' || was?.gymState === 'unpaid')
        && (await getGymContext(true))?.gymState !== 'unpaid') {
        await getGymContext(true);
        window.location.assign('/');
      }
    })();
  }, [tick]);
  const reloadAfterPay = useCallback(() => setTick((t) => t + 1), []);
  /** Bumped only when a discount or code changes, so Pay online re-reads its price. Never on a payment:
   *  remounting then wiped the "Paid ₱X" confirmation the owner had just come back to (audit 2026-11-30). */
  const [priceTick, setPriceTick] = useState(0);
  const discountChanged = useCallback(() => { setTick((t) => t + 1); setPriceTick((t) => t + 1); }, []);

  const open = async (id: string) => {
    try { const r = await gymReceipt(id); if (r) setReceipt(r); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Could not open the receipt', 'error'); }
  };

  if (!loaded) return <div className="att"><SkelRows shape="cards" label="Loading…" /></div>;
  if (sub === undefined) return <div className="att"><div className="a-card"><p className="a-sub">Your plan page needs migration 0138, which is not live on this database.</p></div></div>;
  if (sub === null) return <div className="att"><div className="a-card"><p className="a-sub">Only the gym's owner sees its Core Fitness plan.</p></div></div>;

  const st = explain(sub);
  const billed = !!sub.paid_until;
  const priced = sub.price_monthly !== null && Number(sub.price_monthly) > 0;
  const included = features.filter((f) => f.enabled);
  const notIncluded = features.filter((f) => !f.enabled);
  const warn = st.tone === 'bad' || st.tone === 'soon';
  // Usage, filling in as the page opens (CSS only): the fraction is the real one, never a stand-in.
  const meter = (label: string, used: number, cap: number | null, unit: string, key: string) => {
    const pct = cap !== null && cap > 0 ? Math.min(100, (used / cap) * 100) : null;
    return (
      <div className="sp-meter" data-meter={key}>
        <span className="sp-meter-head"><span className="sp-meter-icon">{key === 'members' ? <Users size={17} /> : <UsersRound size={17} />}</span><span className="a-lbl">{label}</span>{cap === null && <InfinityIcon size={19} className="sp-unlimited" aria-label="Unlimited" />}</span>
        <b>{used}{cap !== null ? <small> of {cap}</small> : <small> · no limit</small>}</b>
        {pct !== null && <span className="sp-bar"><i style={{ width: `${pct}%`, background: used >= cap! ? 'var(--a-amber)' : undefined }} /></span>}
        <small className="a-sub">{cap === null ? 'this plan has no ceiling' : used >= cap ? 'full: ask Core Fitness for a bigger plan' : `${cap - used} more ${unit}${cap - used === 1 ? '' : 's'} on this plan`}</small>
      </div>
    );
  };

  return (
    <div className={`att sp${motionPaused ? ' sp-paused' : ''}`} data-your-plan>
      {receipt && <GymReceiptSheet receipt={receipt} onClose={() => setReceipt(null)} />}
      <div className="a-head sp-head">
        <div className="min-w-0"><h1>Your plan<span className="sp-title-spark" aria-hidden="true"><Sparkles size={20} /></span></h1><p>A little more power for your everyday. Your plan, perks, and payments.</p></div>
        <button type="button" className="sp-motion" aria-pressed={motionPaused} onClick={() => setMotionPaused((paused) => !paused)}>{motionPaused ? <Play size={13} /> : <Pause size={13} />}{motionPaused ? 'Resume animation' : 'Pause animation'}</button>
      </div>

      {/* One scrolling column (owner, 2026-11-23, after a plan page that felt alive): the plan as a hero in the
          gym's colours beside how to pay it, usage that fills in, what is included, then every payment. */}
      <div className="sp-main">
        <section className="sp-top">
          <div className={`sp-hero ${warn ? 'warn' : ''}`} data-plan-state>
            <span className="sp-hero-glow" aria-hidden />
            <div className="sp-hero-art" aria-hidden="true">
              <span className="sp-orbit sp-orbit-one" />
              <span className="sp-orbit sp-orbit-two" />
              <Sparkles className="sp-art-spark sp-art-spark-one" />
              <Sparkles className="sp-art-spark sp-art-spark-two" />
              <div className="sp-mascot" />
              <span className="sp-art-sticker"><Dumbbell size={14} />Made for your gym</span>
            </div>
            <div className="sp-hero-copy">
              <span className="sp-kicker"><Sparkles size={13} />Your Core Fitness plan</span>
              <h2>{sub.plan_name ?? 'Not set'}<span className="sp-plan-dot">.</span></h2>
              <p className="sp-hero-tagline">Your people. Your progress.<br />One connected gym.</p>
              <div className="sp-hero-price">
                {priced ? <><b>{peso(sub.price_monthly ?? 0)}</b><span>a month</span></> : sub.price_monthly !== null ? <b>Free</b>
                  : <span>Core Fitness has not put a price on this plan: ask in <Link to="/help">Help</Link>.</span>}
              </div>
            </div>
            <div className="sp-state">
              <span className="sp-state-ic">{warn ? <AlertTriangle size={15} /> : billed ? <CalendarClock size={15} /> : <ShieldCheck size={15} />}</span>
              <div><b>{st.title}</b>{st.lines.map((l) => <small key={l}>{l}</small>)}</div>
            </div>
            <div className="sp-hero-foot">
              <span>{sub.on_trial ? `Free trial until ${sub.paid_until ? day(sub.paid_until) : 'its last day'}`
                : billed ? `Covered until ${day(sub.paid_until!)}${payments[0]?.method ? ` · last paid by ${payments[0].method}` : ''}` : 'No billing for this gym'}</span>
              <a href="https://corefitness-site.vercel.app/#pricing" target="_blank" rel="noreferrer" className="sp-ghost">Compare plans<ArrowUpRight size={15} /></a>
            </div>
          </div>

          <div className="sp-pay" id="pay">
            <div className="sp-pay-heading"><span className="sp-meter-icon"><Wallet size={18} /></span><div><span className="sp-eyebrow">The billing corner</span><h3>Pay for the plan</h3></div></div>
            <BillCard />
            {billed ? <><PayOnline key={priceTick} onPaid={reloadAfterPay} /><PlanDiscount onChanged={discountChanged} /></>
              : <div className="sp-pay-clear">
                <span className="sp-clear-art" aria-hidden="true"><Receipt size={34} /><span><Check size={14} /></span></span>
                <b>You're all clear.</b>
                <p>Nothing to pay right now. If billing starts, your amount and payment options will appear here.</p>
                <span className="sp-clear-status"><i />No payment due</span>
              </div>}
            <Link to="/help" className="sp-billing-help"><CircleHelp size={14} />Have a billing question?<ArrowUpRight size={14} /></Link>
          </div>
        </section>

        {/* 0320: the owner asks Core Fitness to change plans (owner, 2026-12-08). */}
        <PlanChange currentName={sub.plan_name} members={sub.members} staff={sub.staff} onChanged={reloadAfterPay} />

        <section className="sp-meters">
          {meter('Active members', sub.members, sub.max_members, 'member', 'members')}
          {meter('Owners and front desk', sub.staff, sub.max_staff, 'seat', 'staff')}
          {store && (
            <div className="sp-meter" data-plan-storage>
              <span className="sp-meter-head"><span className="sp-meter-icon"><Cloud size={17} /></span><span className="a-lbl">Storage</span>{store.limitBytes === null && <InfinityIcon size={19} className="sp-unlimited" aria-label="Unlimited" />}</span>
              <b>{bytesWords(store.usedBytes)}{store.limitBytes !== null ? <small> of {bytesWords(store.limitBytes)}</small> : <small> · no limit</small>}</b>
              {store.limitBytes !== null && store.limitBytes > 0 && <span className="sp-bar"><i style={{ width: `${Math.min(100, (store.usedBytes / store.limitBytes) * 100)}%`, background: store.usedBytes >= store.limitBytes ? 'var(--a-amber)' : undefined }} /></span>}
              <small className="a-sub">{store.limitBytes === null ? 'this plan has no ceiling'
                : store.usedBytes >= store.limitBytes ? 'full: remove a video, or ask Core Fitness for a bigger plan'
                : 'reel videos, chat photos and your gym’s pictures: links use none'}</small>
              {parts && <small className="a-sub" data-storage-parts>Photos {bytesWords(parts.photos)} · Reels {bytesWords(parts.reels)} · Chat {bytesWords(parts.chat)}</small>}
              {unused.length > 0 && (
                <span className="flex flex-wrap items-center gap-2" style={{ marginTop: 6 }} data-storage-unused>
                  <small className="a-sub">{unused.length} photo{unused.length === 1 ? '' : 's'} no longer used ({bytesWords(unused.reduce((t, f) => t + f.bytes, 0))})</small>
                  <button type="button" className="a-btn ghost sm" disabled={freeing} onClick={() => void free()}>{freeing ? 'Freeing…' : 'Free up space'}</button>
                </span>
              )}
            </div>
          )}
        </section>

        {/* The same AI coach top-up box as Your app → Assistant (task 2). It renders nothing before 0189. */}
        <section className="sp-sec" data-plan-ai><TopUps returnPath="/subscription" /></section>

        <section className="sp-sec">
          <div className="sp-section-heading"><div><span className="sp-eyebrow">The good stuff</span><h3><ListChecks size={16} />{sub.plan_name ?? 'Your plan'} includes</h3></div><span className="sp-feature-count">{included.length > 0 ? `${included.length} included features` : 'Your plan benefits'}</span></div>
          {features.length === 0 && <p className="a-sub">What the plan includes could not be loaded: a connection problem, not an empty plan.</p>}
          <div className="sp-cmp" role="table" aria-label="What the plan includes">
            <div className="sp-cmp-row sp-cmp-head" role="row"><div role="columnheader">Built for your everyday</div><div role="columnheader" className="sp-cmp-col"><Sparkles size={14} /><b>{sub.plan_name ?? 'Your plan'}</b><small>YOUR PLAN</small></div></div>
            {(sub.max_members !== null || sub.max_staff !== null) && (
              <div className="sp-cmp-row" role="row"><div role="cell"><b>{sub.max_members !== null ? `Up to ${sub.max_members} members` : 'Any number of members'}, {sub.max_staff !== null ? `${sub.max_staff} staff` : 'any number of staff'}</b></div>
                <div role="cell" className="sp-cmp-col"><Check size={16} aria-label="included" /></div></div>
            )}
            {included.map((f) => (
              <div key={f.feature_key} className="sp-cmp-row" role="row"><div role="cell"><b>{f.label}</b>{f.description ? <small>{f.description}</small> : null}</div>
                <div role="cell" className="sp-cmp-col"><Check size={16} aria-label="included" /></div></div>
            ))}
            {notIncluded.map((f) => (
              <div key={f.feature_key} className="sp-cmp-row off" role="row"><div role="cell"><b>{f.label}</b><small>Not on this plan: use Change plan above to ask for one that has it.</small></div>
                <div role="cell" className="sp-cmp-col"><Lock size={15} aria-label="not included" /></div></div>
            ))}
          </div>
        </section>

        <section className="sp-sec">
          <h3><Receipt size={16} />Payments to Core Fitness</h3>
          {payments.length === 0 ? <div className="sp-empty-payments"><span className="sp-meter-icon"><Receipt size={19} /></span><div><b>A home for every receipt</b><p className="a-sub">No payment has been recorded yet. Your payments and downloadable receipts will appear here.</p></div></div> : (
            <div className="sp-payment-table"><table className="a-table">
              <thead><tr><th>Paid</th><th>Covers</th><th>How</th><th>Receipt</th><th style={{ textAlign: 'right' }}>Amount</th></tr></thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td><b>{day(p.paid_on)}</b></td>
                    <td>to {day(p.covers_until)}{p.plan_name ? <div className="a-sub">{p.plan_name}</div> : null}</td>
                    <td>{p.method ? <span className="a-pill">{p.method}</span> : <span className="a-sub">not given</span>}</td>
                    <td className="a-sub">{p.receipt_no}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <b>{peso(p.amount)}</b>{' '}
                      <button type="button" className="a-btn ghost sm" onClick={() => void open(p.id)} aria-label={`Receipt ${p.receipt_no}`}><FileDown size={13} />Receipt</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          )}
        </section>

        {application && (
          <section className="sp-sec" id="documents">
            <h3><FileText size={16} />Business documents</h3>
            <p className="a-sub">What Core Fitness verified when it let {application.gym_name} in. Send the renewed permit each January, and any document before it runs out: you are reminded.</p>
            <div style={{ marginTop: 10 }}><ApplicationDocuments applicationId={application.id} documents={application.documents} onChanged={loadApplication} renewing /></div>
          </section>
        )}
      </div>
    </div>
  );
}
