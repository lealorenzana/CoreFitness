import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CaretLeft, CaretRight, Check, Clock, CrownSimple, Diamond, HandCoins, IdentificationCard, Lightning, Lock, PaperPlaneTilt, Sparkle, X } from '@phosphor-icons/react';
import { toast } from '../components/ui/Toast';
import { SkeletonList } from '../components/ui/Skeleton';
import { errorMessage } from '../utils/errorMessage';
import { membershipTerm } from '../utils/membershipTerm';
import { planAccess } from '../utils/planAccess';
import { getPlanFeatureMatrix } from '../lib/api/planFeatures';
import { getGymSettings, type GymSettingsRow } from '../lib/api/settings';
import { getCurrentMemberId } from '../services/bookingService';
import { listPlans } from '../lib/api/membershipPlans';
import {
  getCurrentMembership, hasUsedFreemiumTrial, type MembershipWithPlan,
} from '../lib/api/memberships';
import type { MembershipPlanRow, PlanTier } from '../types/db';
import { Page, PageTitle } from '../components/ui/page';
import { Chip, Eyebrow, NocButton, Panel, SectionHead, StatusPill } from '../components/ui/noc';
import Disclosure from '../components/ui/Disclosure';
import CenteredDialog from '../components/ui/CenteredDialog';
import './renew-membership.css';
import './sessions.css';
import './profile-record.css';
import './renewal-record.css';
import PayChooser from '../components/payments/PayChooser';
import PayMongoPay from '../components/payments/PayMongoPay';
import RenewalReceipt from '../components/payments/RenewalReceipt';
import { gymOnlinePay, myDayPass, reconcilePending, waitForPayment, type DayPassState } from '../lib/api/paymongo';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';
import {
  listMyRenewalRequests, requestRenewal, withdrawRenewalRequest, type RenewalRequest,
  listGymPayMethods, requestRenewalPaid, type GymPayMethod,
} from '../lib/api/renewalRequests';
import { basisLine, formatPeso, getRefundQuote, type RefundQuote } from '../lib/api/refunds';

/**
 * The membership screen: where a member sees what they have, what else exists,
 * and what it would take to move (Nocturne redesign).
 *
 * ## Why this is not just "Renew"
 *
 * It was called Renew Membership and it only ever framed itself that way — one
 * flat list of plans, a button reading "Renew Premium — ₱1,500", and a success
 * screen with a large tick. Three things were wrong with that, and they
 * compounded:
 *
 *  1. **Most people arriving here are not renewing.** They are on Free Access
 *     and want to know what Premium buys. The screen answered a question they
 *     had not asked and buried the one they had.
 *  2. **The plan cards showed a price and a duration and nothing about access.**
 *     `can_book_classes` / `can_book_pt` and the two quotas have been enforced
 *     in SQL since 0017; the member could not read any of it. Choosing between
 *     ₱0 and ₱1,500 with no statement of what separates them is not a choice.
 *  3. **"Renew Free Access — ₱0"** was a real button. So was renewing a plan
 *     that never expires — a payment for nothing, on a tier with nothing to
 *     extend.
 *
 * So the screen now names the move it is actually offering — renew, upgrade, or
 * switch down — and every plan states its access before its price.
 *
 * ## Still nothing is written here, and that is deliberate
 *
 * An earlier version wrote `SharedStorage.addPayment({ status: 'Pending' })` on
 * submit. That row went nowhere: the admin reads `payments` in Postgres, so the
 * "request" was invisible to the gym while telling the member it was submitted.
 * RLS blocks a member writing `payments` for good reason — a payment record is
 * the gym's evidence that cash changed hands, and only the person who took the
 * cash can assert it.
 *
 * The confirmation step is therefore worded as an instruction, not a receipt.
 *
 * ## …but the desk now knows you are coming (0091, 2026-09-19)
 *
 * "Tell the desk I'm coming" files a renewal request: intent, not money. The
 * desk sees it in a queue (admin → Payments) and is notified; it closes itself
 * when staff record the payment for that plan. The request panel sits at the
 * top of this screen and on You, with Withdraw. A plan also shows its price per
 * month, and the current plan what cancelling today would refund — the same
 * `refund_quote()` the desk's cancel dialog prints.
 *
 * Prices and rules come from `membership_plans`, the table the admin edits; the
 * gym's name and address come from `gym_settings` (both were typed in here).
 * The plans shown are exactly the active rows — the prototype's extra tiers and
 * guest passes do not exist, so they are not drawn.
 */

/** Cheapest commitment first, so the list reads as a ladder. Typed as a full
 *  Record on purpose: a new tier without a rank is a compile error. */
const TIER_ORDER: Record<PlanTier, number> = { free: 0, freemium: 1, premium: 2, pro: 3 };
const TIER_SIGIL = { free: Diamond, freemium: Sparkle, premium: Lightning, pro: CrownSimple };

/** What moving from the current plan to this one actually is. */
type Move = 'current' | 'upgrade' | 'downgrade' | 'sidegrade';

function describeTerm(plan: MembershipPlanRow): string {
  if (plan.duration_days == null) return 'No expiry';
  if (plan.duration_days % 30 === 0) {
    const months = plan.duration_days / 30;
    return `${months} ${months === 1 ? 'month' : 'months'}`;
  }
  return `${plan.duration_days} days`;
}

const peso = (n: number) => `₱${n.toLocaleString('en-PH')}`;

/** Included in violet with a tick; excluded muted, struck through, with a cross. */
function AccessList({ included, excluded }: { included: string[]; excluded: string[] }) {
  return (
    <ul className="flex flex-col" style={{ gap: 6 }}>
      {included.map((item) => (
        <li key={item} className="flex items-start" style={{ gap: 8, fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
          <Check size={13} weight="bold" className="flex-none" style={{ marginTop: 3, color: 'var(--color-primary-300)' }} />
          {item}
        </li>
      ))}
      {/* Struck through, not merely dimmed: skimmed as plain text, an excluded
          item under a small cross reads exactly like an included one. */}
      {excluded.map((item) => (
        <li key={item} className="flex items-start" style={{ gap: 8, fontSize: 12.5, color: 'var(--color-text-muted)' }}>
          <X size={13} className="flex-none" style={{ marginTop: 3 }} />
          <span className="line-through">{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function RenewMembership() {
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const checkoutId = params.get('checkout');
  const [plans, setPlans] = useState<MembershipPlanRow[]>([]);
  const [current, setCurrent] = useState<MembershipWithPlan | null>(null);
  const [trialUsed, setTrialUsed] = useState(false);
  const [browseId, setBrowseId] = useState<string | null>(null);
  const [browseDirection, setBrowseDirection] = useState(1);
  const [showBenefits, setShowBenefits] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [gym, setGym] = useState<GymSettingsRow | null>(null);
  // What each plan unlocks (0049), for every plan rather than just this
  // member's. Empty on failure, which degrades to the pre-0049 wording instead
  // of claiming a tier includes nothing.
  const [matrix, setMatrix] = useState<Record<string, { key: string; label: string; enabled: boolean }[]>>({});
  const [memberId, setMemberId] = useState<string | null>(null);
  /** Null before 0091 — the request flow then falls back to instructions only. */
  const [requests, setRequests] = useState<RenewalRequest[] | null>(null);
  const [quote, setQuote] = useState<RefundQuote | null>(null);
  const [when, setWhen] = useState<string | null>(null);
  // 0167: the gym's own accounts, when it takes payments online.
  const gymApp = useGymApp();
  const [payMethods, setPayMethods] = useState<GymPayMethod[]>([]);
  const onlineOn = moduleOn(gymApp, 'online_pay');
  useEffect(() => {
    if (!onlineOn) return;
    void (async () => { setPayMethods(await listGymPayMethods()); })();
  }, [onlineOn]);
  const [now] = useState(() => Date.now());
  /** The gym takes payments into its own PayMongo account (0192): renew in one step, recorded at once. */
  const [payMongo, setPayMongo] = useState(false);
  useEffect(() => { void gymOnlinePay().then((p) => setPayMongo(!!p?.gym)); }, []);
  const [confirming, setConfirming] = useState<'waiting' | 'slow' | 'paid' | null>(null);
  /** Just today (0194): a day pass for someone without a running membership. */
  const [dayPass, setDayPass] = useState<DayPassState | null>(null);
  useEffect(() => { void myDayPass().then(setDayPass); }, [confirming]);
  const [paidLine, setPaidLine] = useState<string | null>(null);
  /** The receipt screen (2026-12-04): sign after paying by transfer, wait for the desk, then subscribed. '' = the newest. */
  const [receiptFor, setReceiptFor] = useState<string | null>(null);
  useEffect(() => waitForPayment((state, row) => {
    if (row && row.purpose !== 'membership' && row.purpose !== 'day_pass') return;
    setConfirming(state);
    if (state === 'paid') {
      setPaidLine(row ? `Paid ${row.description}` : null);
      toast.success(row?.purpose === 'day_pass' ? 'Payment received — your day pass is ready' : 'Payment received — your membership is renewed');
    }
  }), []);
  // A renewal paid earlier but not yet recorded (a late webhook, a closed phone) is checked with PayMongo on opening.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('paid')) return;
    void reconcilePending('membership').then((paid) => {
      if (paid.length) { setConfirming('paid'); setPaidLine(`Paid ${paid[0].description}`); toast.success('Payment received — your membership is renewed'); }
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const id = await getCurrentMemberId();
        const [available, membership, usedTrial, features, settings, reqs] = await Promise.all([
          listPlans(),
          id ? getCurrentMembership(id).catch(() => null) : Promise.resolve(null),
          id ? hasUsedFreemiumTrial(id) : Promise.resolve(false),
          getPlanFeatureMatrix().catch(() => ({})),
          getGymSettings().catch(() => null),
          id ? listMyRenewalRequests(id) : Promise.resolve(null),
        ]);
        if (cancelled) return;
        setMemberId(id);
        setRequests(reqs);
        // What cancelling today would pay back — only for a paid, dated term;
        // a quote on a free or lifetime plan answers a question nobody asked.
        if (membership && !membership.never_expires && membership.expiry_date
            && Number(membership.membership_plans?.price ?? 0) > 0) {
          const q = await getRefundQuote(membership.id).catch(() => null);
          if (!cancelled) setQuote(q);
        }
        setMatrix(features);
        setGym(settings);
        setPlans(available
          .filter((p) => p.is_active)
          .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier]));
        setCurrent(membership);
        setTrialUsed(usedTrial);
        // Nothing is pre-selected. The old screen defaulted to the plan the
        // member was already on, so the button read "Renew Free Access — ₱0"
        // before they had touched anything. A link from Today can focus a plan for browsing.
        const url = new URLSearchParams(window.location.search);
        const asked = url.get('checkout') ?? url.get('plan');
        if (asked && available.some((p) => p.id === asked && p.is_active)) setBrowseId(asked);
      } catch (err) {
        if (!cancelled) toast.error(errorMessage(err, 'Could not load the plans'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const currentPlan = current?.membership_plans ?? null;
  const selected = plans.find((p) => p.id === (checkoutId ?? selectedId)) ?? null;

  /**
   * A plan the member cannot choose, and the reason why. Only the Freemium trial
   * locks, and only once spent — the rule lives in 0041's trigger; this is the
   * explanation, so it is read here rather than discovered at the desk.
   */
  const lockedReason = useMemo(
    () => (plan: MembershipPlanRow): string | null => {
      if (plan.tier !== 'freemium') return null;
      if (plan.id === currentPlan?.id) return null;
      if (!trialUsed) return null;
      return 'Trial already used — one per member';
    },
    [trialUsed, currentPlan]
  );

  const moveFor = (plan: MembershipPlanRow): Move => {
    if (plan.id === currentPlan?.id) return 'current';
    if (!currentPlan) return 'sidegrade';
    const from = TIER_ORDER[currentPlan.tier];
    const to = TIER_ORDER[plan.tier];
    return to > from ? 'upgrade' : to < from ? 'downgrade' : 'sidegrade';
  };

  const focused = plans.find(plan => plan.id === browseId) ?? plans.find(plan => plan.id === currentPlan?.id) ?? plans[0];
  const focusedIndex = focused ? plans.indexOf(focused) : -1;
  const focusedAccess = focused ? planAccess(focused, matrix[focused.id]) : null;
  const browse = (step: number) => {
    const next = plans[focusedIndex + step];
    if (!next) return;
    setBrowseDirection(step);
    setBrowseId(next.id);
  };

  /**
   * The primary button's wording, and whether pressing it means anything.
   * Renewing a plan that never expires is guarded: there is no term to extend,
   * so the button would be asking for cash in exchange for nothing.
   */
  const actionFor = (selected: MembershipPlanRow | null): { label: string; enabled: boolean; note?: string } => {
    if (!selected) return { label: 'Choose a plan above', enabled: false };
    const move = moveFor(selected);
    if (move === 'current') {
      if (selected.duration_days == null) {
        return {
          label: 'This plan never expires',
          enabled: false,
          note: 'There is nothing to renew — it keeps running until you change it.',
        };
      }
      return { label: `Renew ${selected.name}`, enabled: true };
    }
    if (Number(selected.price) === 0) return { label: `Switch to ${selected.name}`, enabled: true };
    return {
      label: `${move === 'downgrade' ? 'Switch to' : 'Upgrade to'} ${selected.name} — ${peso(Number(selected.price))}`,
      enabled: true,
    };
  };
  const openCheckout = (id: string) => {
    setBrowseId(id);
    const next = new URLSearchParams(params);
    next.set('checkout', id);
    setParams(next, { state: { ...location.state, renewalCheckout: true } });
  };

  const closeCheckout = (replace = false) => {
    if (!replace && location.state?.renewalCheckout) {
      navigate(-1);
      return;
    }
    const next = new URLSearchParams(params);
    next.delete('checkout');
    setParams(next, { replace: true });
  };

  const openRequest = requests?.find((r) => r.status === 'open') ?? null;
  // A decision the member has not acted on: declined (with the reason) or
  // fulfilled, in the last fortnight.
  const lastClosed = requests?.find((r) => (r.status === 'declined' || r.status === 'fulfilled')
    && r.closedAt != null && now - new Date(r.closedAt).getTime() < 14 * 86_400_000) ?? null;

  const reload = async () => {
    if (!memberId) return;
    setRequests(await listMyRenewalRequests(memberId));
  };

  const canPayOnline = onlineOn && payMethods.length > 0 && !!selected && Number(selected.price) > 0;
  /**
   * 0193: a different plan while a paid one still runs is a switch, and a switch mid-term is the desk's
   * (a refund or credit for the days left). Online pays only for the same plan then — or any plan once
   * the current one has ended, or from the free tier. The database refuses it too.
   */
  const currentRunning = !!current && current.status === 'active'
    && (current.never_expires || (!!current.expiry_date && new Date(`${current.expiry_date}T00:00:00`).getTime() >= new Date(new Date().toDateString()).getTime()))
    && Number(current.membership_plans?.price ?? 0) > 0;
  const switchMidTerm = !!selected && currentRunning && selected.id !== current?.plan_id;
  /** 0243: what the gym does with a switch paid online mid-term — its owner's rule (Plans → Switching plans online).
   *  'desk' (and any database before 0243) keeps 0193: online renews the plan you have, the desk switches. */
  const switchRule = gym?.plan_switch_mode ?? 'desk';
  const switchOnline = switchMidTerm && switchRule !== 'desk';
  const longDate = (d: Date) => d.toLocaleDateString('en-PH', { month: 'long', day: 'numeric', year: 'numeric' });
  const daysLeft = current?.expiry_date
    ? Math.max(0, Math.round((new Date(`${current.expiry_date}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000))
    : 0;
  /** When the new plan starts and ends under the rule — the same arithmetic the database does (0243). */
  const switchTerm = (() => {
    if (!selected || !switchOnline) return null;
    const today = new Date(new Date().toDateString());
    const start = switchRule === 'start_now' || !current?.expiry_date ? today : new Date(`${current.expiry_date}T00:00:00`);
    const end = selected.duration_days == null ? null : new Date(start.getTime() + selected.duration_days * 86_400_000);
    return { start, end };
  })();
  /** After the desk is told (or sent a reference): the request panel takes over. */
  const sent = async (paid: boolean) => {
    await reload();
    if (window.location.pathname === location.pathname && window.location.search === location.search) closeCheckout(true);
    setSelectedId(null);
    toast.success(paid ? 'Sent — waiting for the desk to approve your payment' : 'Sent — the front desk knows you are coming');
  };

  const withdraw = async () => {
    try {
      await withdrawRenewalRequest();
      await reload();
      toast.success('Request withdrawn');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not withdraw it'));
    }
  };

  /** Longer terms, stated per month so they compare against the monthly plan. */
  const perMonth = (plan: MembershipPlanRow): string | null => {
    const price = Number(plan.price);
    if (price === 0 || plan.duration_days == null || plan.duration_days < 60) return null;
    return `${peso(Math.round(price / (plan.duration_days / 30)))} a month`;
  };

  if (receiptFor !== null && memberId) {
    return <RenewalReceipt memberId={memberId} requestId={receiptFor || null} gymName={gym?.gym_name ?? 'Your gym'}
      onClose={() => { setReceiptFor(null); void reload(); }} />;
  }

  if (checkoutId && selected && !lockedReason(selected) && actionFor(selected).enabled) {
    const Sigil = TIER_SIGIL[selected.tier];
    const price = Number(selected.price);
    return (
      <Page className="sessions-page profile-record-page renewal-picker renewal-record-page">
        <header className="member-page-header">
          <button type="button" className="renewal-checkout-back" aria-label="Back to membership plans" onClick={() => closeCheckout()}>
            <ArrowLeft size={18} aria-hidden />
          </button>
          <div className="member-title-row"><h1>Payment options</h1></div>
        </header>
        <div className="renewal-checkout" data-tier={selected.tier} key={selected.id}>
          <section className="renewal-checkout-summary" aria-label="Selected membership plan">
            <div>
              <h2>{selected.name}</h2>
              <p><strong>{price > 0 ? peso(price) : 'Free'}</strong><span>{describeTerm(selected)}</span></p>
            </div>
            <span className="renewal-checkout-sigil"><Sigil size={30} weight="duotone" aria-hidden /></span>
          </section>
          {/* 0243: the gym lets members switch online — say exactly what happens to the days left, BEFORE paying. */}
          {payMongo && Number(selected.price) > 0 && switchOnline && switchTerm && (
            <div className="renewal-checkout-terms" data-switch-online={switchRule}>
              <strong>When your plan starts</strong>
              <span className="block" style={{ marginTop: 3 }}>
                {switchRule === 'start_now'
                  ? <>{selected.name} starts today{switchTerm.end ? ` and runs to ${longDate(switchTerm.end)}` : ''}. The {daysLeft} day{daysLeft === 1 ? '' : 's'} left on {current?.membership_plans?.name} end today and are not refunded.</>
                  : <>Your {daysLeft} {current?.membership_plans?.name} day{daysLeft === 1 ? ' is' : 's are'} kept; {selected.name} starts on {longDate(switchTerm.start)}{switchTerm.end ? ` and runs to ${longDate(switchTerm.end)}` : ''}.</>}
              </span>
              <span className="block" style={{ marginTop: 3, color: 'var(--color-text-muted)' }}>{gym?.gym_name ?? 'Your gym'}&rsquo;s rule for switching plans online.</span>
            </div>
          )}
          {payMongo && Number(selected.price) > 0 && switchMidTerm && !switchOnline && (
            <p className="renewal-checkout-terms" data-switch-at-desk>
              You are on {current?.membership_plans?.name} until {current?.expiry_date ? new Date(`${current.expiry_date}T00:00:00`).toLocaleDateString('en-PH', { month: 'long', day: 'numeric' }) : 'it ends'}.
              Paying online renews the plan you have; switching to {selected.name} now is done at the desk, so nothing you have paid is lost.
            </p>
          )}
          <section className="renewal-checkout-options" aria-labelledby="renewal-checkout-method">
            <h2 id="renewal-checkout-method">Payment method</h2>
            <PayChooser
              amount={peso(Number(selected.price))}
              online={payMongo && Number(selected.price) > 0 && (!switchMidTerm || switchOnline)
                ? { purpose: 'membership', details: { plan_id: selected.id }, returnPath: '/member/renew', to: gym?.gym_name ?? 'the gym' } : null}
              transfer={canPayOnline ? {
                methods: payMethods, whose: 'the gym’s', approver: 'the desk',
                send: async (methodId, reference, proof) => { await requestRenewalPaid(selected.id, methodId, reference, proof); await sent(true); setReceiptFor(''); },
              } : null}
              desk={{
                next: Number(selected.price) > 0
                  ? `Bring ${peso(Number(selected.price))} in cash — your plan changes when the desk records it.`
                  : 'Nothing to pay — the desk moves you when you come in.',
                button: openRequest ? 'Replace my request' : Number(selected.price) > 0 ? 'I’ll pay at the desk' : 'Tell the desk I am coming',
                choose: async () => { await requestRenewal(selected.id, when ? `Coming ${when.toLowerCase()}` : undefined); await sent(false); },
                body: (
                  <div className="flex flex-col" style={{ gap: 10 }}>
                    <div>
                      <p className="inline-flex items-center" style={{ gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--color-primary-300)' }}>
                        <Clock size={13} /> When will you come? (optional)
                      </p>
                      <div className="flex flex-wrap" style={{ gap: 8, marginTop: 8 }}>
                        {['Today', 'Tomorrow', 'This week'].map((w) => (
                          <Chip key={w} label={w} on={when === w} onClick={() => setWhen(when === w ? null : w)} />
                        ))}
                      </div>
                    </div>
                    {openRequest && (
                      <p style={{ fontSize: 12.5, color: 'var(--color-secondary)' }}>
                        This replaces your open request for {openRequest.planName}.
                      </p>
                    )}
                  </div>
                ),
              }}
            />
          </section>
          {payMongo && switchMidTerm && current && Number(current.membership_plans?.price ?? 0) > 0 && (
            <div className="renewal-checkout-alternate" data-renew-current-instead>
              <PayMongoPay purpose="membership" details={{ plan_id: current.plan_id }} amount={peso(Number(current.membership_plans?.price ?? 0))}
                label={`Renew ${current.membership_plans?.name} instead — pay ${peso(Number(current.membership_plans?.price ?? 0))} now`}
                returnPath="/member/renew" note={`Renews ${current.membership_plans?.name} instead — it runs on from your end date. GCash, Maya, card or QRPh, straight to the gym.`} />
            </div>
          )}
          <button type="button" className="renewal-checkout-help" onClick={() => {
            setSelectedId(selected.id);
            setConfirmed(true);
            closeCheckout(true);
          }}>View payment instructions <ArrowRight size={15} aria-hidden /></button>
        </div>
      </Page>
    );
  }

  if (confirmed && selected) {
    const free = Number(selected.price) === 0;
    const steps = [
      `Visit the front desk${gym?.gym_name ? ` at ${gym.gym_name}` : ''}.`,
      free ? `Ask to be moved to ${selected.name}.` : `Hand over ${peso(Number(selected.price))} in cash for ${selected.name}.`,
      'Staff record it on the spot — that is what activates the change.',
      // Named because it is the most common reason a member waits until the
      // last day, which is exactly when a lapse happens. recordPayment() carries
      // unused days forward.
      'Your access updates immediately, and any days already paid for carry over.',
    ];
    return (
      <Page className="sessions-page profile-record-page renewal-record-page">
        {/* Back returns to the plan list, not to the previous screen: this is a
            step of this screen, not a page of its own. */}
        <button onClick={() => setConfirmed(false)} className="self-start"
          style={{ fontSize: 13, height: 44, marginBottom: -12, color: 'var(--color-primary-300)' }}>
          ← Plans
        </button>
        <PageTitle title={free ? 'At the front desk' : 'How to pay'} subtitle={free ? 'Nothing is charged in the app' : `Every way ${gym?.gym_name ?? 'the gym'} takes it — pick one`} />

        {/* Deliberately not a tick in a circle. Nothing has been paid or
            recorded, and the membership is exactly as it was a second ago. */}
        <Panel glow="action" filled>
          <Eyebrow>What to ask for</Eyebrow>
          <p style={{ fontSize: 'var(--text-display)', fontWeight: 600, marginTop: 6, color: 'var(--color-text-primary)' }}>
            {selected.name}
          </p>
          <p style={{ fontSize: 15, marginTop: 4, color: 'var(--color-secondary)' }}>
            {free ? 'No payment' : peso(Number(selected.price))}
            <span style={{ fontSize: 12.5, marginLeft: 8, color: 'var(--color-text-muted)' }}>{describeTerm(selected)}</span>
          </p>
        </Panel>

        {/* Online, when this gym takes it (owner, 2026-11-11: "it only shows paying at the front desk"). */}
        {!free && payMongo && (!switchMidTerm || switchOnline) && (
          <section data-howto-paymongo>
            <SectionHead title="Pay in the app" />
            <ol className="flex flex-col" style={{ gap: 10, marginTop: 12 }}>
              {[
                'Open payment options below.',
                'Choose Pay online — GCash, Maya, card or QR Ph.',
                `Pay ${peso(Number(selected.price))}. It is confirmed the moment it goes through, and your plan changes by itself.`,
              ].map((s, i) => (
                <li key={i} className="flex" style={{ gap: 12, fontSize: 13.5, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                  <span className="flex-none" style={{ width: 18, color: 'var(--color-primary-300)' }}>{i + 1}</span>{s}
                </li>
              ))}
            </ol>
          </section>
        )}
        {!free && payMethods.length > 0 && (
          <section data-howto-transfer>
            <SectionHead title={`Send to the gym's ${payMethods.map((m) => m.label).join(' / ')}`} />
            <ol className="flex flex-col" style={{ gap: 10, marginTop: 12 }}>
              {[
                `Send exactly ${peso(Number(selected.price))} to one of these:`,
                'Keep the reference number from your receipt (a screenshot helps).',
                'Open payment options, choose Send to the gym, and enter the reference.',
                'The desk checks it reached them and approves — your plan changes then.',
              ].map((s, i) => (
                <li key={i} className="flex" style={{ gap: 12, fontSize: 13.5, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                  <span className="flex-none" style={{ width: 18, color: 'var(--color-primary-300)' }}>{i + 1}</span>{s}
                </li>
              ))}
            </ol>
            <div className="flex flex-col" style={{ gap: 8, marginTop: 12 }}>
              {payMethods.map((m) => (
                <div key={m.id} className="flex items-center" style={{ gap: 12, padding: '10px 12px', borderRadius: 14, border: '1px solid var(--color-hairline)' }}>
                  {m.qr_image && <img src={m.qr_image} alt={`${m.label} QR code`} style={{ width: 56, height: 56, objectFit: 'contain', background: '#fff', borderRadius: 8, padding: 3, flex: 'none' }} />}
                  <span className="min-w-0" style={{ fontSize: 13, lineHeight: 1.45 }}>
                    <b style={{ color: 'var(--color-text-primary)' }}>{m.label}</b>
                    {m.account_name && <span className="block" style={{ color: 'var(--color-text-secondary)' }}>{m.account_name}</span>}
                    {m.account_number && <span className="block" style={{ color: 'var(--color-primary-300)', fontWeight: 600 }}>{m.account_number}</span>}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        <section>
          <SectionHead title={free ? 'How this works' : 'Or pay at the front desk'} />
          <ol className="flex flex-col" style={{ gap: 10, marginTop: 12 }}>
            {steps.map((s, i) => (
              <li key={i} className="flex" style={{ gap: 12, fontSize: 13.5, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                <span className="flex-none" style={{ width: 18, color: 'var(--color-primary-300)' }}>{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
          {gym?.address && (
            <p style={{ fontSize: 12.5, marginTop: 14, color: 'var(--color-text-muted)' }}>{gym.address}</p>
          )}
        </section>

        {!free && (payMongo || payMethods.length > 0) && (
          <NocButton variant="fill" onClick={() => { setConfirmed(false); openCheckout(selected.id); }} className="w-full" data-howto-pay-now>
            Open payment options
          </NocButton>
        )}
        <NocButton variant="ghost" onClick={() => navigate('/member/payments')} className="w-full">
          See payment history
        </NocButton>
      </Page>
    );
  }

  return (
    <Page className="sessions-page profile-record-page renewal-picker renewal-record-page">
      <PageTitle back hub={false} fallback="/member/membership" title="Membership plans" />
      <header className="renewal-document-head"><p className="pr-kind">Membership & renewal</p><h2>Choose the plan that works for you</h2><p className="pr-intro">Review the price, term and included access before choosing how to pay. Your membership updates after a confirmed payment or when the front desk completes your request.</p></header>
      {/* Just today (0194): a day pass, for someone without a running membership. */}
      {dayPass?.today && (
        <div className="mt-3" data-day-pass-today><Panel>
          <p style={{ fontSize: 13.5, color: 'var(--color-text-primary)' }}>
            <b>Your day pass for today is ready.</b> Show your check-in code at the desk{dayPass.classes ? ', and you can book a class held today' : ''}.
          </p>
        </Panel></div>
      )}
      {dayPass && !dayPass.today && dayPass.on && dayPass.needed && Number(dayPass.price) > 0 && (
        // Shown at a cash-only gym too (2026-11-26): it hid whenever online payment was off, so the price and the desk way never showed.
        <div className="mt-3" data-day-pass-buy><Panel>
          <p style={{ fontSize: 13.5, marginBottom: 10, color: 'var(--color-text-secondary)' }}>
            <b style={{ color: 'var(--color-text-primary)' }}>Just today?</b> A day pass lets you in today{dayPass.classes ? ' and book a class held today' : ''}.
          </p>
          <PayChooser amount={peso(Number(dayPass.price))}
            online={dayPass.online ? { purpose: 'day_pass', details: {}, returnPath: '/member/renew', to: gym?.gym_name ?? 'the gym' } : null}
            desk={{ next: `${dayPass.online ? 'Or ask' : 'Ask'} the desk for a day pass when you arrive: ${peso(Number(dayPass.price))}, valid for today only.` }} />
        </Panel></div>
      )}
      {/* Back from PayMongo (0192): confirmed here, the moment PayMongo says so. */}
      {confirming && (
        <div className="mt-3" data-renew-confirming><Panel>
          {confirming === 'paid' ? (
            <div className="flex items-center" style={{ gap: 10 }}>
              <Check size={18} weight="bold" style={{ color: 'var(--color-primary-300)' }} />
              <span className="flex-1" style={{ fontSize: 13.5, color: 'var(--color-text-primary)' }}>Payment received{paidLine ? ` — ${paidLine.replace(/^Paid /, '')}` : ''}.{/^Paid Day pass/.test(paidLine ?? '') ? '' : ' Your membership is renewed.'}</span>
              <NocButton variant="ghost" onClick={() => navigate('/member/payments?receipt=latest')} data-see-receipt>Sign receipt</NocButton>
              <NocButton variant="ghost" onClick={() => navigate('/member/membership')}>See it</NocButton>
            </div>
          ) : (
            <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>
              {confirming === 'waiting' ? 'Confirming your payment with PayMongo…' : 'PayMongo has not confirmed it yet. If you were charged, it shows on your membership shortly — or ask the desk.'}
            </p>
          )}
        </Panel></div>
      )}

      {loading ? (
        <SkeletonList count={3} />
      ) : plans.length === 0 ? (
        <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-muted)' }}>
          No plans are available right now. Ask at the front desk about current membership options.
        </p>
      ) : (
        <>
          {/* ── A request on its way to the desk (0091) ── */}
          {openRequest ? (
            <Panel glow="action">
              <div className="flex items-center justify-between" style={{ gap: 10 }}>
                <Eyebrow tone="action">
                  <span className="inline-flex items-center" style={{ gap: 6 }}>
                    <PaperPlaneTilt size={13} weight="fill" /> {openRequest.paid ? 'Payment sent' : 'The desk knows you are coming'}
                  </span>
                </Eyebrow>
                <StatusPill label={openRequest.paid ? 'Waiting for approval' : 'Requested'} tone="action" />
              </div>
              <p style={{ fontSize: 19, fontWeight: 700, marginTop: 8, color: 'var(--color-text-primary)' }}>
                {openRequest.planName ?? 'Your plan'}
              </p>
              <p style={{ fontSize: 13, marginTop: 4, color: 'var(--color-text-secondary)' }}>
                {openRequest.paid ? `Paid ${peso(openRequest.paid.amount)} by ${openRequest.paid.method} · ref ${openRequest.paid.reference}`
                  : openRequest.planPrice ? `Bring ${peso(openRequest.planPrice)} in cash` : 'No payment needed'}
                {' · '}sent {new Date(openRequest.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                {openRequest.note && !openRequest.paid ? ` · ${openRequest.note}` : ''}
              </p>
              <p style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
                {openRequest.paid
                  ? 'Waiting for the desk to approve it: they check it reached the gym’s account, then record it — your plan changes then. If they turn it down, the reason shows here.'
                  : 'It closes by itself once staff record your payment — your plan changes then, not before.'}
              </p>
              {openRequest.paid && (
                <NocButton variant="action" className="w-full" style={{ marginTop: 12 }} onClick={() => setReceiptFor(openRequest.id)} data-open-receipt>
                  Your receipt
                </NocButton>
              )}
              <NocButton variant="ghost" className="w-full" style={{ marginTop: openRequest.paid ? 8 : 12 }} onClick={() => void withdraw()}>
                Withdraw request
              </NocButton>
            </Panel>
          ) : lastClosed ? (
            <Panel glow={lastClosed.status === 'declined' ? 'action' : 'structure'}>
              <Eyebrow tone={lastClosed.status === 'declined' ? 'action' : undefined}>
                {lastClosed.status === 'fulfilled' ? 'Renewal recorded' : 'Not approved by the desk'}
              </Eyebrow>
              <p style={{ fontSize: 14, marginTop: 8, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                {lastClosed.status === 'fulfilled'
                  ? `${lastClosed.planName ?? 'Your plan'} — the desk recorded your payment on ${new Date(lastClosed.closedAt as string).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.`
                  : `${lastClosed.planName ?? 'Your request'} — ${lastClosed.closeNote ? `the reason: ${lastClosed.closeNote}` : 'no reason was given; ask at the desk'}.`}
              </p>
              {lastClosed.status === 'fulfilled' && lastClosed.paid && (
                <NocButton variant="ghost" className="w-full" style={{ marginTop: 12 }} onClick={() => setReceiptFor(lastClosed.id)}>See your receipt</NocButton>
              )}
            </Panel>
          ) : null}

          <fieldset className="renewal-plan-options">
            <legend>01 · Choose a plan</legend>
            {plans.map(plan => <label key={plan.id} data-selected={focused?.id === plan.id}>
              <input type="radio" name="renewal-plan" value={plan.id} checked={focused?.id === plan.id} onChange={() => setBrowseId(plan.id)} />
              <span><strong>{plan.name}</strong><small>{describeTerm(plan)}{plan.id === currentPlan?.id ? ' · Current plan' : ''}</small></span>
              <b>{Number(plan.price) === 0 ? 'Free' : peso(Number(plan.price))}</b>
            </label>)}
          </fieldset>
          {focused && (() => {
            const isCurrent = focused.id === currentPlan?.id;
            const locked = lockedReason(focused);
            const choice = actionFor(focused);
            const highlights = focusedAccess?.included.slice(0, 3) ?? [];
            const price = Number(focused.price);
            const Sigil = TIER_SIGIL[focused.tier];
            return (
              <section aria-label="Browse membership plans" className="renewal-carousel"
                onTouchStart={event => {
                  const point = event.touches[0];
                  touchStart.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
                }}
                onTouchCancel={() => { touchStart.current = null; }}
                onTouchEnd={event => {
                  const start = touchStart.current;
                  touchStart.current = null;
                  if (!start) return;
                  const point = event.changedTouches[0];
                  const dx = point.clientX - start.x;
                  if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(point.clientY - start.y) * 1.4) browse(dx < 0 ? 1 : -1);
                }}>
                {plans.length > 1 && (
                  <div className="renewal-pager">
                    <button type="button" aria-label="Previous plan" disabled={focusedIndex === 0} onClick={() => browse(-1)}><CaretLeft size={17} /></button>
                    <span aria-live="polite">Plan {focusedIndex + 1} of {plans.length}</span>
                    <button type="button" aria-label="Next plan" disabled={focusedIndex === plans.length - 1} onClick={() => browse(1)}><CaretRight size={17} /></button>
                  </div>
                )}
                <article className="renewal-plan" key={focused.id} data-current={isCurrent} data-tier={focused.tier}
                  data-direction={browseDirection > 0 ? 'next' : 'previous'} aria-labelledby="renewal-plan-name">
                  <div className="renewal-plan-hero">
                    <div className="renewal-plan-sigil" aria-hidden="true">
                      <span className="renewal-plan-orbit" />
                      <Sigil size={38} weight="duotone" />
                    </div>
                    <div className="renewal-plan-identity">
                      {(isCurrent || focused.tier === 'freemium') && <span className="renewal-plan-status">{isCurrent ? 'Your current plan' : 'One trial per member'}</span>}
                      <h2 id="renewal-plan-name">{focused.name}</h2>
                      <p className="renewal-plan-price">
                        {(price !== 0 || focused.name.trim().toLowerCase() !== 'free') && <strong>{price === 0 ? 'Free' : peso(price)}</strong>}
                        <span>{describeTerm(focused)}</span>
                      </p>
                      {perMonth(focused) && <p className="renewal-plan-rate">{perMonth(focused)} equivalent</p>}
                    </div>
                  </div>
                  <div className="renewal-plan-body">
                    {focused.description && <p className="renewal-plan-description">{focused.description}</p>}
                    <AccessList included={highlights} excluded={[]} />
                    {(focused.description || (focusedAccess && (focusedAccess.excluded.length > 0 || focusedAccess.included.length > highlights.length))) && (
                      <button type="button" className="renewal-benefits" onClick={() => setShowBenefits(true)}>Plan details <CaretRight size={14} /></button>
                    )}
                    {locked && <p className="renewal-plan-note"><Lock size={14} />{locked}</p>}
                    {choice.note && <p className="renewal-plan-note">{choice.note}</p>}
                    <button type="button" className="renewal-plan-cta" disabled={!!locked || !choice.enabled}
                      onClick={() => {
                        setSelectedId(focused.id);
                        if (requests) openCheckout(focused.id);
                        else setConfirmed(true);
                      }}>
                      {locked ? 'Trial unavailable' : !choice.enabled ? choice.label : isCurrent ? 'Renew this plan' : 'Choose this plan'}
                      {!locked && choice.enabled && <ArrowRight size={17} />}
                    </button>
                  </div>
                </article>
              </section>
            );
          })()}
          <CenteredDialog open={showBenefits && !!focused} onClose={() => setShowBenefits(false)} className="renewal-benefits-dialog"
            title={focused ? `${focused.name} benefits` : 'Plan benefits'}>
            {focused?.description && <p className="renewal-full-description">{focused.description}</p>}
            {focusedAccess && <AccessList included={focusedAccess.included} excluded={focusedAccess.excluded} />}
          </CenteredDialog>

          {(currentPlan || quote) && <div className="renewal-account-panel" role="group" aria-label="Membership and refund details">
            {/* ── What you have ── */}
            {current && currentPlan && (() => {
              const today = new Date();
              const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
              const daysLeft = current.expiry_date
                ? Math.round((new Date(`${current.expiry_date}T00:00:00`).getTime() - midnight.getTime()) / 86_400_000)
                : null;
              const usable = current.status === 'active' && (current.never_expires || (daysLeft ?? -1) >= 0);
              const term = membershipTerm(daysLeft, current.never_expires);
              const access = planAccess(currentPlan, matrix[currentPlan.id]);

              return (
                <Disclosure title="Current membership" icon={<IdentificationCard size={17} weight="duotone" />} meta={currentPlan.name}>
                  <div className="flex items-start justify-between" style={{ gap: 12 }}>
                    <div className="min-w-0">
                      <Eyebrow>Your plan today</Eyebrow>
                      <p style={{ fontSize: 20, fontWeight: 600, marginTop: 6, color: 'var(--color-text-primary)' }}>{currentPlan.name}</p>
                    </div>
                    <StatusPill label={usable ? 'Active' : current.status} tone={usable ? 'structure' : 'action'} />
                  </div>

                  <div className="rule" style={{ margin: '14px 0' }} />

                  {term.kind === 'unlimited' ? (
                    <p style={{ fontSize: 14, color: 'var(--color-text-primary)' }}>{term.caption}</p>
                  ) : current.expiry_date ? (
                    <div className="flex items-end justify-between" style={{ gap: 12 }}>
                      <div>
                        <p style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Valid until</p>
                        <p style={{ fontSize: 14, marginTop: 3, color: 'var(--color-text-primary)' }}>
                          {new Date(`${current.expiry_date}T00:00:00`).toLocaleDateString('en-US', {
                            month: 'short', day: 'numeric', year: 'numeric',
                          })}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="flex items-baseline justify-end" style={{ gap: 5 }}>
                          <span style={{ fontSize: 26, fontWeight: 600, lineHeight: 1, color: 'var(--color-text-primary)' }}>{term.value}</span>
                          {term.unit && <span style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{term.unit}</span>}
                        </p>
                        <p style={{ fontSize: 12, marginTop: 3, color: 'var(--color-text-muted)' }}>{term.caption}</p>
                      </div>
                    </div>
                  ) : (
                    // No date and not a lifetime plan: never activated. Saying
                    // nothing is how this used to render as a blank card.
                    <p style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>
                      Not activated yet — the front desk starts it when you first pay.
                    </p>
                  )}

                  {access && (
                    <div style={{ marginTop: 14 }}>
                      <AccessList included={access.included} excluded={access.excluded} />
                    </div>
                  )}
                </Disclosure>
              );
            })()}

            {/* What cancelling today would pay back — the desk's own figure. */}
            {quote && (
              <Disclosure title="Refund estimate" icon={<HandCoins size={17} weight="duotone" />}
                meta={quote.amount != null ? formatPeso(quote.amount) : 'Ask the desk'}>
                <p style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--color-text-primary)' }}>{quote.rule_label}</p>
                {basisLine(quote) && (
                  <p style={{ fontSize: 12.5, marginTop: 6, color: 'var(--color-text-secondary)' }}>{basisLine(quote)}</p>
                )}
                {quote.fee_deducted > 0 && (
                  <p style={{ fontSize: 12.5, marginTop: 4, color: 'var(--color-text-secondary)' }}>
                    Less a {formatPeso(quote.fee_deducted)} processing fee.
                  </p>
                )}
                <p style={{ fontSize: 12, marginTop: 10, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
                  This is what you could receive if you cancelled today. The front desk handles cancellations.{' '}
                  <button onClick={() => navigate('/terms')} style={{ color: 'var(--color-primary-300)' }}>How refunds work</button>
                </p>
              </Disclosure>
            )}
          </div>}


        </>
      )}
    </Page>
  );
}
