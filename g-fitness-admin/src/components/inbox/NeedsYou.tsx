import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeftRight, Banknote, CalendarClock, CalendarDays, CircleCheck, Dumbbell, Flag, PauseCircle,
  RefreshCw, ShoppingBag, UserPlus, Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import { listPendingRegistrations } from '../../lib/api/members';
import { listOpenRenewalRequests, type OpenRenewalRequest } from '../../lib/api/renewalRequests';
import { listOpenMembershipRequests, type OpenMembershipRequest } from '../../lib/api/membershipRequests';
import { openTransfers, type OpenTransfer } from '../../lib/api/membershipTransfer';
import { coachingPauses, decidePause, type CoachingPause } from '../../lib/api/coachingRules';
import { confirmCoachingPayment, type CoachingRow } from '../../lib/api/coaching';
import { approveRegistration, approveRenewalRequest, decideSession, deskMayAnswer, loadToDecide, type ToDecide } from '../../services/deskActions';
import { loadNeedsYou, type NeedsYou as Extras } from '../../services/todayService';
import { getGymContext } from '../../lib/gymContext';
import { useBranding } from '../../hooks/useBranding';
import { showToast } from '../../utils/toast';
import type { PendingRegistrationRow } from '../../types/db';
import SkelRows from '../ui/SkelRows';
import { useLive } from '../../lib/live';

/**
 * Notifications with nothing open: everything that waits on the owner or the desk, in one clean list (owner,
 * 2026-12-07; the greeting band and mascot are gone). Each row does what its page does (services/deskActions),
 * or opens that page when the answer needs a reason, a form or a choice: nothing here decides a rule of its own.
 * The counts come from the same reads as the dashboard's Needs you, so the two always agree.
 */
interface Data {
  signups: PendingRegistrationRow[] | null;
  renewals: OpenRenewalRequest[] | null;
  asks: OpenMembershipRequest[] | null;
  transfers: OpenTransfer[] | null;
  pauses: CoachingPause[] | null;
  pt: ToDecide | null;
  extras: Extras | null;
  names: Record<string, string>;
  isOwner: boolean;
}
interface Act { label: string; run?: () => Promise<unknown>; href?: string; to?: string }
interface Item { key: string; icon: LucideIcon; title: string; line: string; acts: Act[] }
type Group = { id: string; label: string; items: Item[] };

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;
const day = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
const whenLabel = (iso: string | null) => (iso
  ? new Date(iso).toLocaleString('en-PH', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  : 'time to be set');
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function NeedsYou({ inboxLine, onChanged }: { inboxLine: string; onChanged: () => void }) {
  const navigate = useNavigate();
  const branding = useBranding();
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    const [signups, renewals, asks, transfers, pauses, pt, extras, ctx] = await Promise.all([
      listPendingRegistrations().catch(() => null), listOpenRenewalRequests().catch(() => null),
      listOpenMembershipRequests().catch(() => null), openTransfers().catch(() => null), coachingPauses().catch(() => null),
      loadToDecide().catch(() => null), loadNeedsYou().catch(() => null), getGymContext().catch(() => null),
    ]);
    // Package rows carry ids only: their names, in one read.
    const ids = [...new Set([...(pt?.payments ?? []), ...(pt?.asked ?? [])].flatMap((r) => [r.member_id, r.trainer_id]))];
    const names: Record<string, string> = {};
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, first_name, last_name').in('id', ids);
      for (const p of (ps ?? []) as { id: string; first_name: string | null; last_name: string | null }[]) names[p.id] = `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim();
    }
    setData({ signups, renewals, asks, transfers, pauses, pt, extras, names, isOwner: ctx?.role === 'admin' });
  }, []);
  useLive(['profile', 'member', 'membership', 'membership_request', 'pt_session', 'booking', 'coaching', 'coaching_cancel_requests', 'payment'], load);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const act = async (key: string, a: Act) => {
    if (a.to) { navigate(a.to); return; }
    if (!a.run || busy) return;
    setBusy(key);
    try { await a.run(); await load(); onChanged(); } catch (e) { showToast(e instanceof Error ? e.message : 'That could not be saved', 'error'); }
    finally { setBusy(''); }
  };
  const told = (done: string) => (r: { notified: boolean }) => showToast(r.notified ? done : `${done}, but the member could not be notified`, r.notified ? 'success' : 'error');

  if (!data) return <div className="nb-home"><SkelRows label="Loading what needs you" /></div>;

  const name = (id: string) => data.names[id] || 'Someone';
  const renewals = data.renewals ?? [];
  const pt = data.pt;
  const x = data.extras;
  const shop = x?.shopOrders;

  const groups: Group[] = [
    { id: 'signups', label: 'Sign-ups to approve', items: (data.signups ?? []).map((g): Item => ({
      key: `reg:${g.id}`, icon: UserPlus, title: `${g.first_name} ${g.last_name}`,
      line: `Signed up on the app ${day(g.created_at)}. Approving starts them on the free tier.`,
      acts: [
        { label: 'Approve', run: () => approveRegistration(g, branding.name).then(told(`${g.first_name} ${g.last_name} approved`)) },
        { label: 'Open', to: '/members?pending=1' },
      ],
    })) },
    { id: 'payments', label: 'Payments to confirm', items: [
      ...renewals.filter((r) => r.paid).map((r): Item => ({
        key: `paid:${r.id}`, icon: Banknote, title: `${r.memberName} paid ${peso(r.paid!.amount)} by ${r.paid!.method}`,
        line: `For ${r.planName}, reference ${r.paid!.reference}. Check your ${r.paid!.method} account first.`,
        acts: [
          { label: 'Mark paid', run: () => approveRenewalRequest(r).then(told('Payment recorded')) },
          r.paid!.proof ? { label: 'See proof', href: r.paid!.proof } : { label: 'Open', to: '/payments' },
        ],
      })),
      ...(pt?.payments ?? []).map((r: CoachingRow): Item => ({
        key: `pp:${r.id}`, icon: Dumbbell, title: `${name(r.member_id)}: ${r.months} month package`,
        line: `With ${name(r.trainer_id)}, ${r.price != null ? peso(r.price) : 'no price'}, ${r.pay_reference ? `reference ${r.pay_reference}` : 'to pay at the desk'}.`,
        acts: [
          { label: r.pay_reference ? 'Confirm payment' : 'Paid in cash', run: () => confirmCoachingPayment(r.id, true, r.pay_reference ? 'online' : 'cash').then(() => showToast('Confirmed: the package has started', 'success')) },
          ...(r.pay_reference ? [{ label: 'Not found', run: () => confirmCoachingPayment(r.id, false, null).then(() => showToast('They have been asked to check it', 'success')) }] : []),
        ],
      })),
      ...(shop && shop.check > 0 ? [{
        key: 'shopcheck:all', icon: ShoppingBag, title: `${plural(shop.check, 'shop payment')} to check`,
        line: 'Members paid for orders in the app. Check each one on Orders.', acts: [{ label: 'Open orders', to: '/shop?tab=orders' }],
      }] : []),
    ] },
    { id: 'renewals', label: 'Renewals at the desk', items: renewals.filter((r) => !r.paid).map((r): Item => ({
      key: `ren:${r.id}`, icon: RefreshCw, title: `${r.memberName} renews ${r.planName}`,
      line: `Pays ${peso(r.planPrice)} cash at the desk.${r.note ? ` "${r.note}"` : ''}`,
      acts: [
        { label: `Record ${peso(r.planPrice)}`, run: () => approveRenewalRequest(r).then(told('Payment recorded')) },
        { label: 'Open', to: '/payments' },
      ],
    })) },
    { id: 'requests', label: 'Member requests', items: [
      // Granting a freeze or cancel is doing it at the desk (0118), never a button here.
      ...(data.asks ?? []).map((r): Item => ({
        key: `ask:${r.id}`, icon: PauseCircle, title: `${r.memberName} asks to ${r.kind === 'freeze' ? `freeze${r.requestedDays ? ` for ${r.requestedDays} days` : ''}` : 'cancel'}`,
        line: `"${r.reason}" Freezing or cancelling them on Members closes the request.`,
        acts: [{ label: 'Open member', to: `/members?open=${r.memberId}` }],
      })),
      // A transfer may need the receiver picked (0292): decided on Members.
      ...(data.transfers ?? []).map((r): Item => ({
        key: `tr:${r.id}`, icon: ArrowLeftRight,
        title: `${r.member_name} asks to transfer ${plural(r.days_left, 'day')}${r.receiver_name || r.receiver_label ? ` to ${r.receiver_name ?? r.receiver_label}` : ''}`,
        line: `${r.reason}${r.waiting ? '. Waiting for the receiver to accept.' : '.'}`,
        acts: [{ label: 'Decide', to: '/members' }],
      })),
      // A paid package's cancel ask (0308): the refund is decided on Personal training, never here.
      ...(pt?.cancels ?? []).map((r): Item => ({
        key: `pc:${r.id}`, icon: Dumbbell, title: `${r.memberName} asks to cancel their package with ${r.trainerName}`,
        line: `${r.reason}${r.note ? `: "${r.note}"` : ''}. Review the refund first.`,
        acts: [{ label: 'Review', to: '/personal-training' }],
      })),
    ] },
    { id: 'pt', label: 'Personal training', items: [
      ...(pt?.sessions ?? []).map((r): Item => ({
        key: `pt:${r.id}`, icon: CalendarClock, title: `${r.memberName}: session${r.trainerName ? ` with ${r.trainerName}` : ''}`,
        line: `${whenLabel(r.when)}${r.coachOkName ? `. ${r.coachOkName} accepted; the gym confirms.` : '.'}`,
        acts: [
          { label: 'Confirm', run: () => decideSession(r, 'approved').then(told('Session confirmed')) },
          { label: 'Decline', run: () => decideSession(r, 'rejected').then(told('Session declined')) },
        ],
      })),
      ...(pt ? pt.asked.filter((r) => deskMayAnswer(pt.approval, r)) : []).map((r: CoachingRow): Item => ({
        key: `pa:${r.id}`, icon: Dumbbell, title: `${name(r.member_id)} asks ${name(r.trainer_id)} to coach them`,
        line: `${plural(r.months, 'month')}. Your rule says the desk answers this one.`,
        acts: [{ label: 'Answer', to: '/personal-training' }],
      })),
      // 0235: the coach decides; the owner may answer for them, the desk only sees it.
      ...(data.pauses ?? []).filter((p) => p.decision === 'pending' && !p.resumedOn).map((p): Item => ({
        key: `cp:${p.id}`, icon: PauseCircle, title: `${p.memberName}: coaching pause`,
        line: `Frozen since ${day(`${p.frozenOn}T00:00:00`)}. Does coaching with ${p.trainerName} pause too? No answer keeps it running.`,
        acts: data.isOwner ? [
          { label: 'Pause too', run: () => decidePause(p.id, true).then(() => showToast('Coaching paused with the membership', 'success')) },
          { label: 'Keep running', run: () => decidePause(p.id, false).then(() => showToast('Coaching keeps running', 'success')) },
        ] : [{ label: 'Open', to: '/personal-training' }],
      })),
    ] },
    { id: 'classes', label: 'Class bookings', items: (pt?.classes ?? []).length ? [{
      key: 'cls:all', icon: CalendarDays, title: `${plural(pt!.classes.length, 'class seat')} asked for`,
      line: pt!.classes.slice(0, 3).map((r) => `${r.memberName} for ${r.title}`).join(', ') + (pt!.classes.length > 3 ? `, +${pt!.classes.length - 3}` : ''),
      acts: [{ label: 'Open bookings', to: '/bookings/classes' }],
    }] : [] },
    { id: 'shop', label: 'Shop orders', items: shop && shop.handOver + shop.refunds > 0 ? [{
      key: 'shop:all', icon: ShoppingBag, title: [shop.handOver && `${shop.handOver} to hand over`, shop.refunds && `${plural(shop.refunds, 'refund')} asked`].filter(Boolean).join(', '),
      line: 'Orders members placed in the app.', acts: [{ label: 'Open orders', to: '/shop?tab=orders' }],
    }] : [] },
    { id: 'check', label: 'To check', items: [
      ...(x?.chatReports && x.chatReports.count > 0 ? [{
        key: 'chat:all', icon: Flag, title: `${plural(x.chatReports.count, 'chat message')} reported`,
        line: 'Members flagged them in the gym chat.', acts: [{ label: 'Review', to: '/gym-chat?reports=1' }],
      }] : []),
      ...(x?.coachDues && x.coachDues.count > 0 ? [{
        key: 'dues:all', icon: Wallet, title: `${plural(x.coachDues.count, 'coach', 'coaches')} behind on dues`,
        line: x.coachDues.names.join(', ') + (x.coachDues.count > x.coachDues.names.length ? `, +${x.coachDues.count - x.coachDues.names.length}` : ''),
        acts: [{ label: 'Record dues', to: '/trainers?view=pay' }],
      }] : []),
      ...(x?.singleShares && x.singleShares.count > 0 ? [{
        key: 'single:all', icon: Wallet, title: `${plural(x.singleShares.count, 'coach', 'coaches')} ${x.singleShares.count === 1 ? 'owes' : 'owe'} for single sessions`,
        line: x.singleShares.names.join(', ') + (x.singleShares.count > x.singleShares.names.length ? `, +${x.singleShares.count - x.singleShares.names.length}` : '') + ` · ₱${x.singleShares.total.toLocaleString('en-PH')}`,
        acts: [{ label: 'Mark paid', to: '/trainers?view=pay' }],
      }] : []),
      ...(x?.expiring && x.expiring.length > 0 ? [{
        key: 'exp:all', icon: AlertTriangle, title: `${plural(x.expiring.length, 'membership')} end${x.expiring.length === 1 ? 's' : ''} this week`,
        line: x.expiring.slice(0, 3).map((e) => e.fullName).join(', ') + (x.expiring.length > 3 ? `, +${x.expiring.length - 3}` : ''),
        acts: [{ label: 'Open members', to: '/members' }],
      }] : []),
    ] },
  ];
  const shown = groups.filter((g) => g.items.length > 0);
  const total = shown.reduce((s, g) => s + g.items.length, 0);
  const failed = [data.signups, data.renewals, data.asks, data.pt, data.extras].some((v) => v === null);
  let amberUsed = false;

  return (
    <div className="nb-home" data-needs-you>
      <header className="nb-hd">
        <div className="nb-title">
          <h2>Needs you</h2>
          {total > 0 && <span className="nb-total" data-needs-total>{total}</span>}
        </div>
        <p>{total === 0 ? 'Nothing waits on you right now.' : 'Approve here, or open its page to decide.'}</p>
        <p className="nb-inbox" data-overview>{inboxLine}</p>
        {shown.length > 1 && (
          <nav className="nb-jump" aria-label="Jump to">
            {shown.map((g) => (
              <button key={g.id} type="button" onClick={() => document.getElementById(`nb-${g.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
                {g.label}<em>{g.items.length}</em>
              </button>
            ))}
          </nav>
        )}
      </header>
      {failed && <p className="nb-fail" role="alert">Part of this could not be loaded. Reload the page to try again; what is shown is real.</p>}
      <div className="nb-need">
        {shown.map((g) => (
          <section key={g.id} id={`nb-${g.id}`} data-needs-group={g.id}>
            <h3>{g.label} <span>{g.items.length}</span></h3>
            {g.items.map((it) => (
              <div key={it.key} className="nb-item" data-needs-item={it.key.split(':')[0]}>
                <span className="nb-k"><it.icon size={16} /></span>
                <div className="min-w-0"><b>{it.title}</b><p>{it.line}</p></div>
                <div className="nb-acts">
                  {it.acts.map((a, i) => {
                    // One amber button in the area: the first thing waiting. The rest are plain.
                    const amber = i === 0 && !amberUsed && !!a.run; if (amber) amberUsed = true;
                    const cls = `nb-btn${amber ? ' go' : i === 0 ? ' strong' : ''}`;
                    return a.href
                      ? <a key={a.label} className={cls} href={a.href} target="_blank" rel="noreferrer">{a.label}</a>
                      : <button key={a.label} type="button" className={cls} disabled={busy === it.key} onClick={() => void act(it.key, a)}>{a.label}</button>;
                  })}
                </div>
              </div>
            ))}
          </section>
        ))}
        {total === 0 && !failed && (
          <p className="nb-none" data-needs-empty><CircleCheck size={16} aria-hidden /> All clear. Sign-ups, payments, renewals, requests and bookings show up here as they come in.</p>
        )}
      </div>
    </div>
  );
}
