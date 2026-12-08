import { useEffect, useMemo, useState } from 'react';
import { Archive, Banknote, CalendarX, FileText, Snowflake } from 'lucide-react';
import LegalPage, { type GlanceItem, type LegalSection } from '../components/legal/LegalPage';
import { describeWindow, getRefundTerms, type RefundTermsState } from '../lib/api/refundTerms';
import { prettyVersion, TERMS_VERSION } from '../lib/legalVersions';
import HouseRulesBlock from '../components/legal/HouseRulesBlock';
import { getBookingRules, type BookingRules } from '../lib/api/bookingRules';
import { cancelGlance, cancelTermsLine, noshowTermsLine, repeatTermsLine } from '../lib/bookingTermsWords';
import SkelRows from '../components/ui/SkelRows';
import { myTransferState, type TransferRules } from '../lib/api/membershipTransfer';

/**
 * The terms the gym actually operates by.
 *
 * This page used to be boilerplate, and boilerplate here is not a cosmetic
 * problem — it was **contradicting the system**. It said membership fees are
 * "non-refundable" while `refund_quote()` (0073) computes a pro-rata payout the
 * desk is required to pay; it invented a 30-day written-notice rule and early
 * termination fees that exist nowhere; it promised to forfeit a personal
 * training session cancelled inside 24 hours, which nothing enforces; and it
 * said nothing at all about freezing, which is the option most members actually
 * want. A member who read it would have been told they were owed nothing.
 *
 * So every clause below is now traceable to something that runs:
 *
 *   Freezing            0057, 0070      — twice a month, reason required
 *   Refunds             0070, 0073      — the gym's own tiers, and RA 7394's pro-rata floor
 *   Cancel a booking    0016, 0071, 0260 — your gym's cut-off per kind, and what a late cancel means
 *   Repeats, no-shows   0260            — your gym's own rules, read from its settings
 *   Account status      0069, 0078      — archived, never deleted; reasons kept
 *
 * The full reasoning, including the sources behind the numbers, is in
 * docs/MEMBERSHIP_POLICY.md. **If that document and this page ever disagree,
 * this page is the one members read** — fix it here first, then there.
 *
 * **The numbers a gym sets are read, never typed** (lib/api/refundTerms.ts):
 * the refund tiers come from the member's gym's `refund_rules`, the processing
 * fee and its reason and the yearly freeze guideline from its `gym_settings`.
 * A reader who is not signed in has no gym, so they are told each gym sets its
 * own and shown the one rule every gym shares: never less than pro-rata.
 */
const peso = (n: number) => '₱' + n.toLocaleString('en-PH', { maximumFractionDigits: 2 });
const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(2)}%`;

/**
 * Section 3's tiers, drawn as a table from the gym's own `refund_rules` — the
 * rows `refund_quote()` reads, in the order it reads them. Two rows are the
 * same for every gym and sit beneath: pro-rata at any time (0073's floor) and
 * the medical case an admin decides.
 */
function RefundTiers({ state }: { state: RefundTermsState }) {
  const rows: { when: string; get: string; share: number | null }[] = [];
  if (state.kind === 'ready') {
    for (const r of state.terms.rules) {
      rows.push({
        when: describeWindow(r),
        get: r.percent >= 100 ? '100% refunded' : r.percent > 0 ? `At least ${pct(r.percent)}` : 'No minimum — pro-rata applies',
        share: r.percent > 0 ? Math.min(100, r.percent) : null,
      });
    }
  }
  rows.push({ when: 'Any time', get: 'The unused part of your term, calculated pro-rata — if that is higher, it is what you are paid', share: null });
  rows.push({ when: 'Medical, with documentation', get: 'Decided by an admin, any amount, with the reason recorded', share: null });

  return (
    <div className="legal-table" role="table" aria-label="Refund tiers">
      {state.kind === 'ready' && (
        <p className="legal-table-cap">
          {state.terms.gymName ? `${state.terms.gymName}'s` : 'Your gym’s'} current minimums
          {state.terms.rules.length === 0 && ' — none are set, so your refund is pro-rata'}
        </p>
      )}
      {state.kind === 'guest' && (
        <p className="legal-table-cap">Each gym sets its own minimum percentages. Sign in and your gym’s appear here.</p>
      )}
      {state.kind === 'failed' && (
        <p className="legal-table-cap">Your gym’s minimum percentages could not be loaded just now. The desk can show you them, and the rule below holds whatever they are.</p>
      )}
      {state.kind === 'loading' && <SkelRows label="Loading your gym’s minimums…" />}
      <div className="legal-tr legal-th" role="row">
        <span role="columnheader">When you cancel</span><span role="columnheader">What you get back</span>
      </div>
      {rows.map((t, i) => (
        <div className="legal-tr" role="row" key={t.when} style={{ ['--i' as string]: i }}>
          <span role="cell">{t.when}</span>
          <span role="cell" className="legal-get">
            {t.share !== null && <i className="legal-meter" style={{ ['--share' as string]: t.share / 100 }} aria-hidden="true" />}
            <b>{t.get}</b>
          </span>
        </div>
      ))}
      <p className="legal-table-note">You are paid the higher of your gym’s minimum and pro-rata for the unused term — section 4.</p>
    </div>
  );
}

function feeLine(state: RefundTermsState): string {
  const tail = 'The exact amount, and the rule that produced it, is shown to you before you confirm.';
  if (state.kind !== 'ready') return `A documented processing fee may be deducted. ${tail}`;
  const { fee, feeReason } = state.terms;
  if (fee <= 0) return `Your gym deducts no processing fee. ${tail}`;
  return `A processing fee of ${peso(fee)} is deducted${feeReason ? ` (${feeReason})` : ''}. ${tail}`;
}

function freezeLine(state: RefundTermsState): string {
  const n = state.kind === 'ready' ? state.terms.maxFreezeDaysPerYear : null;
  return `The desk is shown how many frozen days you have used this year (${n !== null ? `${n} is your gym’s guideline` : 'your gym sets the guideline'}). Anything beyond the usual limits is an admin decision, made on the record.`;
}

/** Coaching on a freeze — the signed-in member's gym's own rule (0235); a reader with no session is told each gym sets its own. */
function coachingPauseLine(state: RefundTermsState): string {
  const rule = state.kind === 'ready' ? state.terms.coachingPause : null;
  if (rule === 'with_membership') return 'At your gym, a coaching package pauses with your membership, and its end date moves by the days you were frozen.';
  if (rule === 'coach_decides') return 'At your gym, your coach decides whether a coaching package pauses with your membership, and you are told. If they have not decided by the time you are back, it keeps running.';
  if (rule === 'never') return 'At your gym, freezing does not pause a coaching package — it keeps running to its end date.';
  return 'Whether a coaching package pauses with your membership is each gym’s own rule. The app tells you your gym’s before you ask to freeze.';
}

/** Transferring (0291): the signed-in member's gym's own rules; a reader with no session is told each gym sets its own. */
// 0321: whether a coach gives the gym a share of each single session. Never the amount: that is between the gym and its coaches.
function singleShareLine(state: RefundTermsState): string {
  const on = state.kind === 'ready' ? state.terms.singleShare : null;
  if (on === true) return 'At your gym, you pay your coach directly for a single 1-on-1 session, and your coach gives the gym a share of it. That share comes out of what your coach is paid: it never adds to your price.';
  if (on === false) return 'At your gym, what you pay your coach for a single 1-on-1 session is the coach’s; the gym takes no share of it.';
  return 'Whether a coach gives the gym a share of a single 1-on-1 session is each gym’s own rule. It never adds to what you pay.';
}

function transferLine(t: TransferRules | null): string {
  const base = 'You can give the days left on your membership to another person only where your gym allows it, and only by asking in the app. The front desk or the owner decides, as your gym chooses. Approving ends your membership that day and gives them the same plan for exactly the days that were left. Nothing is refunded, because the days move instead.';
  if (!t) return `${base} Whether transfers are allowed, and the rules for them, are each gym’s own; signed in, your gym’s appear here.`;
  if (t.mode === 'off') return 'Your gym does not transfer memberships.';
  return [base,
    `At your gym: ${t.receiver === 'members' ? 'the other person must already be a member' : 'the other person can be a member or someone new, whom the desk adds first'};`,
    `at least ${t.min_days} days must be left; the days can move ${t.max_times === 1 ? 'once' : `${t.max_times} times`};`,
    t.has_plan === 'refuse' ? 'a person who already has a plan running cannot receive;' : 'a person running the same plan has the days added to theirs;',
    t.consent === 'none' ? 'the other person is told once it is done;' : 'the other person accepts in the app first, and can say no;',
    t.fee > 0 ? `the transfer fee is ${peso(t.fee)}${t.fee_reason ? ` (${t.fee_reason})` : ''}, paid at the desk.` : 'there is no fee.',
    t.mode === 'days_package' ? `A coaching package can go with it, to the same coach and end date with nothing more to pay${t.coach === 'ask' ? ', once the coach accepts' : ''}; your chat with the coach stays yours.` : 'A coaching package does not transfer.',
  ].join(' ');
}

const buildSections = (state: RefundTermsState, booking: BookingRules | null, transfer: TransferRules | null): LegalSection[] => [
  {
    id: 'membership',
    title: '1. Your membership',
    body: 'Membership gives you access to the gym during posted opening hours. Membership is paid at the front desk in cash or — where your gym has turned it on — by GCash, Maya or bank transfer into the gym’s own account, which the desk confirms by hand before your plan changes. Where your gym has connected PayMongo, a licensed payment company, you can also pay in the app — by QRPh (scan with GCash, Maya or your bank app), or card and e-wallets where offered. That money goes to the gym’s own PayMongo account, and your plan changes the moment PayMongo confirms it. The app never sees or keeps card details. What the app shows you is the record of what was paid. Switching to a different plan while your current one still runs follows your gym’s own rule, which the app shows you before you pay: either the new plan starts when your current one ends, so no paid day is lost; or it starts at once and the days left on your current plan end, without a refund; or the switch is done at the front desk.',
  },
  {
    id: 'freezing',
    title: '2. Freezing your membership',
    body: [
      'You may freeze twice in a calendar month. A reason is required.',
      'While frozen you cannot check in or book — a freeze pauses the membership, not attendance alone.',
      'Frozen days are added back to your expiry date, so you are not charged for days you were denied access.',
      freezeLine(state),
      coachingPauseLine(state),
    ],
  },
  {
    id: 'refunds',
    title: '3. Cancelling, transferring, and what you get back',
    lead: <RefundTiers state={state} />,
    body: [
      'Days are counted from the start date of your membership, in Manila time — not from the day you paid.',
      feeLine(state),
      'Refunds are paid by the desk — in cash, or back to the GCash, Maya or bank account you paid from.',
      transferLine(transfer),
    ],
  },
  {
    id: 'floor',
    title: '4. Why those percentages are a floor',
    body: 'Republic Act 7394, the Consumer Act of the Philippines, expects the unused portion of something you prepaid to come back to you. The percentages above are the minimum the gym pays; where a pro-rata calculation comes out higher, you are paid the higher figure. Lowering a tier cannot reduce a payout below what the law expects.',
  },
  {
    id: 'classes',
    title: '5. Classes and personal training',
    body: [
      // 0260: cancelling, repeats and no-shows are the signed-in member's gym's own rules (lib/bookingTermsWords.ts).
      cancelTermsLine(booking),
      ...[repeatTermsLine(booking)].filter((x): x is string => !!x),
      noshowTermsLine(booking),
      'You cannot be booked into two things at once. A class that overlaps a session you already have is refused, and the app says which booking it clashes with.',
      'Some classes may be drop-in: there is nothing to book, and your check-in near the class counts for it. Your gym may set members-only hours, for certain plans, a group or a gender; during one that is not for you, the door can turn you away and says why.',
      'If your gym runs small-group coaching (2 to 4 people in one session), what you owe for a group session is shown on it before you join, under your gym’s own rule: the price split between everyone, each person paying the full price, or the person who booked paying for all. If the person who booked cancels, the session is cancelled for everyone in it and each of you is told.',
      singleShareLine(state),
      'If your gym offers meal plans, only the coach you have a coaching package with can write you one. It is your coach\u2019s guidance, not medical advice: check with a doctor or a dietitian first if you have a health condition, an allergy or an injury.',
      'Coaches accept or decline their own requests, oldest request first. An admin can reverse a decision.',
      'If a request sits unanswered, the system chases it: your coach after a day, you after two, and an admin after three, so a request cannot quietly expire.',
    ],
  },
  {
    id: 'using',
    title: '6. Using the gym',
    lead: <HouseRulesBlock />,
    body: [
      'Proper gym attire and footwear are required.',
      'Return equipment to where you found it.',
      'Respect other members and keep the space clean.',
      'No photography or video of other people without their permission.',
      'Your gym may add house rules of its own. They are shown here, dated and numbered, and you are asked to agree to each new version. They can never be changed after they are published — a change is a new version.',
      'If your gym shows its shop in the app, it decides how you buy: you may see the menu and pay at the desk, reserve something the desk keeps for you for a time the gym sets, or pay in the app. You always pick it up at the front desk. A reserved or unpaid order you do not collect in time goes back on the shelf, and nothing is charged. A paid order is cancelled at the desk, or in the app where your gym allows it; the gym then returns your money and the order is marked refunded.',
      'A product your coach recommends is their suggestion only. Your coach is not paid for it, and you never have to buy it.',
    ],
  },
  {
    id: 'health',
    title: '7. Health and safety',
    body: 'You use the facilities at your own risk. Talk to a doctor before starting a new programme, and report injuries or broken equipment immediately. The plans and suggestions in this app are generated from fixed rules, not by a medical professional, and they are not medical advice. If you tell the app about an injury it will point you to a professional rather than quietly change your exercises.',
  },
  {
    id: 'conduct',
    title: '8. Conduct',
    body: 'Harassment and abusive behaviour are not tolerated, and can end a membership immediately. Ending it does not cancel the refund rules in section 3 — a suspension is recorded with a reason, and the amount owed is worked out the same way it would be for anyone else. If your gym runs a gym chat, the same conduct applies there: everyone in the chat reads what you post. You can remove your own messages; the owner and the front desk can remove any message and can stop a person from posting, and in both cases you are told the reason. You can report a message to the gym, and you can mute the chat\'s alerts.',
  },
  {
    id: 'account',
    title: '9. Your account',
    body: 'When the gym closes your account it is archived, not deleted: your attendance and payment history are the gym\'s own records and it has to keep them. You can delete your own account yourself, in Settings → Your data: it is locked at once and erased after 7 days, unless you sign back in and keep it. Erased means your name, contact details, photo, workouts, measurements, photos, chats, assistant conversations and health answers are gone; your payments and visits stay in the gym\'s records under "Deleted member". Your future bookings are cancelled when you ask. If your account is suspended, the reason is recorded, and you are told what it is rather than being met with a locked door and no explanation. Core Fitness, which runs the app, can also suspend an account in every gym at once — for fraud, abuse or a legal order. You are shown the reason when you sign in and by email; your gym is told only that Core Fitness suspended it, and only Core Fitness can lift it.',
  },
  {
    // 0272: the streak's rules, where the gym runs streaks. The grace is the gym's setting, read on the streak itself.
    id: 'streaks',
    title: '10. Your streak',
    body: [
      'Where your gym runs streaks, a week counts when you check in or log a workout on your own target of days, Monday to Sunday. Rest days never break it.',
      'A week your membership is frozen pauses the streak. After your membership ends, it waits for the number of weeks your gym sets, shown on your streak; renew in that time and it carries on.',
      'Missed a week? You can restore it yourself on the Monday after, free: once a month, rising to five a month as your streak grows (12, 26, 52 and 104 weeks). Not restored that day, it resets to zero. The front desk can also restore a missed week within 14 days, for a reason it records.',
      'A restored week keeps your streak but adds no week to it. Streak points and badges come only from weeks you reached.',
    ],
  },
  {
    id: 'changes',
    title: '11. Changes to these terms',
    body: 'These terms can change. Significant changes are announced in the app rather than quietly edited in, and the date above is updated when they are.',
  },
];

const buildGlance = (booking: BookingRules | null): GlanceItem[] => [
  { icon: Snowflake, label: 'Freeze twice a month', detail: 'Frozen days are added back to your expiry.', to: 'freezing' },
  { icon: Banknote, label: 'Refunds have a floor', detail: 'The tiers are a minimum — pro-rata wins when higher.', to: 'refunds' },
  { icon: CalendarX, ...cancelGlance(booking), to: 'classes' },
  { icon: Archive, label: 'Delete it yourself', detail: 'Erased after 7 days; payments and visits stay as "Deleted member".', to: 'account' },
];

export default function Terms() {
  const [state, setState] = useState<RefundTermsState>({ kind: 'loading' });
  useEffect(() => {
    let alive = true;
    // Wrapped, so the set-state-in-effect rule does not follow the call into setState.
    (async () => {
      try {
        const next = await getRefundTerms();
        if (alive) setState(next);
      } catch {
        if (alive) setState({ kind: 'failed' });
      }
    })();
    return () => { alive = false; };
  }, []);
  // 0260: the gym's booking rules — null with no session or before 0260, and the page says each gym sets its own.
  const [booking, setBooking] = useState<BookingRules | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => { const r = await getBookingRules(); if (alive) setBooking(r); })();
    return () => { alive = false; };
  }, []);
  // 0291: the gym's transfer rules — null with no session or before 0291.
  const [transfer, setTransfer] = useState<TransferRules | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => { const r = await myTransferState(); if (alive) setTransfer(r?.rules ?? null); })();
    return () => { alive = false; };
  }, []);
  const sections = useMemo(() => buildSections(state, booking, transfer), [state, booking, transfer]);
  const glance = useMemo(() => buildGlance(booking), [booking]);

  return (
    <LegalPage
      title="Terms of Service"
      icon={FileText}
      updated={prettyVersion(TERMS_VERSION)}
      agreement="member_terms"
      framework="RA 7394"
      intro="By using the gym and this app you agree to these terms. They describe what the system actually does — every rule below is one the app or the database enforces, and nothing here is a rule you will find out about only after it costs you money."
      glance={glance}
      sections={sections}
      contactLead="Questions about any of this?"
      other={{ to: '/privacy', label: 'Privacy Policy', blurb: 'What the gym holds about you, and who can see it.' }}
    />
  );
}
