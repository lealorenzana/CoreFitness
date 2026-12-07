import { useCallback, useEffect, useState } from 'react';
import FigBreakdown from '../components/ui/FigBreakdown';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Handshake, Inbox, Settings2 } from 'lucide-react';
import PtSettingsWindow from '../components/PtSettingsWindow';
import { Av } from './attendance/parts';
import './attendance/att.css';
import Bookings from './Bookings';
import Coaching from './Coaching';
import { showToast } from '../utils/toast';
import type { QueueRow } from '../services/bookingQueueService';
import { loadToDecide, decideSession, deskMayAnswer, type ToDecide } from '../services/deskActions';
import { confirmCoachingPayment, deskDecideCoaching, type CancelRequest, type CoachingApproval, type CoachingRow } from '../lib/api/coaching';
import { listMembers } from '../lib/api/members';
import { listTrainers } from '../lib/api/trainers';
import { useGymModules, moduleOn } from '../hooks/useGymModules';
import { useTour } from '../components/tour/Tour';
import { tourFor } from '../lib/tours';
import SkelRows from '../components/ui/SkelRows';
import PackageCancelDecision from '../components/PackageCancelDecision';
import { useLive } from '../lib/live';
import { coachingPauses, decidePause, type CoachingPause } from '../lib/api/coachingRules';
import { getGymContext } from '../lib/gymContext';

type Tab = 'decide' | 'sessions' | 'packages';

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;
const when = (iso: string | null) => (iso
  ? new Date(iso).toLocaleString('en-PH', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  : 'Time to be set');
const waited = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? 'asked today' : days === 1 ? 'waiting 1 day' : `waiting ${days} days`;
};

type Decide = ToDecide;

/**
 * Personal training (simplify, 2026-10-28; mock-up approved): single sessions
 * and monthly packages, in one place — **To decide** (the 1-on-1 requests the
 * gym decides, package payments to confirm, and packages waiting on a coach),
 * **Sessions** (the Bookings page's 1-on-1s, everything it did) and
 * **Packages** (the Coaching page, everything it did). Class bookings have
 * their own page under Classes, shown only while the gym runs classes.
 */
export default function PersonalTraining() {
  const navigate = useNavigate();
  const modules = useGymModules();
  const packagesOn = moduleOn(modules, 'coaching');
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') as Tab | null;
  const tab: Tab = asked === 'sessions' || (asked === 'packages' && packagesOn) ? asked : 'decide';
  const setTab = (t: Tab) => setParams(t === 'decide' ? {} : { tab: t }, { replace: true });
  useTour(tourFor(tab === 'decide' ? 'personal-training' : ''));

  const [data, setData] = useState<Decide | null | undefined>(undefined);
  const [names, setNames] = useState<Record<string, { name: string; photo: string | null }>>({});
  const [busy, setBusy] = useState('');
  // To decide pages by what fits its box: rows ~64px, less room for the pager and two group headings.
  const [ptdPage, setPtdPage] = useState(1);
  const [ptdPer, setPtdPer] = useState(6);
  const ptdFit = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const fit = () => { const n = Math.max(3, Math.floor((el.clientHeight - 56 - 2 * 40) / 64)); setPtdPer((x) => (x === n ? x : n)); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  /** Who approves a member's pick of a coach (0258). */
  const [approval, setApproval] = useState<CoachingApproval>('coach');
  /** A member's ask to cancel a paid package, open for the refund decision (0308). */
  const [deciding, setDeciding] = useState<CancelRequest | null>(null);
  /** Frozen members whose coach has not yet said whether coaching pauses too (0235); null when the read failed. */
  const [pauses, setPauses] = useState<CoachingPause[] | null>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      // What the gym (not the coach) answers: services/deskActions, shared with Notifications' Needs you.
      const [todo, ms, ts, ps, ctx] = await Promise.all([loadToDecide(), listMembers().catch(() => []), listTrainers().catch(() => []),
        coachingPauses(), getGymContext().catch(() => null)]);
      setPauses(ps && ps.filter((x) => x.decision === 'pending' && !x.resumedOn));
      setIsOwner(ctx?.role === 'admin');
      setApproval(todo.approval);
      setData(todo);
      setNames(Object.fromEntries([
        ...ms.map((x) => [x.profile.id, { name: `${x.profile.first_name} ${x.profile.last_name}`, photo: x.profile.photo_url ?? null }]),
        ...ts.map((x) => [x.profile.id, { name: `${x.profile.first_name} ${x.profile.last_name}`, photo: x.profile.photo_url ?? null }]),
      ]));
    } catch {
      setData(null);
    }
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  // A member asks, a coach decides, a package is paid or a cancel is asked, in another app (0314).
  useLive(['pt_session', 'booking', 'booking_repeats', 'coaching_cancel_requests', 'coaching', 'payment'], load);

  const name = (id: string | null) => (id ? names[id]?.name ?? 'Someone' : '—');
  // A package ask is the desk's to answer when the gym says so (0258): 'desk' always; 'coach, then desk' once the coach said yes.
  const deskMay = (r: CoachingRow) => deskMayAnswer(approval, r);
  const count = data ? data.sessions.length + data.payments.length + data.asked.filter(deskMay).length + data.cancels.length : 0;
  const answerAsk = async (r: CoachingRow, accept: boolean) => {
    let price: number | null = null;
    if (accept && r.fee_mode === 'trainer_direct' && r.price == null) {
      const said = window.prompt(`What ${name(r.trainer_id)} charges for ${r.months} month${r.months === 1 ? '' : 's'} (₱0 if nothing)`);
      if (said == null) return;
      price = Number(said.replace(/[^\d.]/g, ''));
      if (!Number.isFinite(price)) { showToast('Enter an amount in pesos', 'error'); return; }
    }
    setBusy(r.id);
    try {
      await deskDecideCoaching(r.id, accept, price);
      showToast(accept ? `${name(r.trainer_id)} is now ${name(r.member_id)}’s coach` : 'Declined: the member has been told', 'success');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'That could not be saved', 'error');
    } finally {
      setBusy('');
    }
  };

  const decide = async (r: QueueRow, decision: 'approved' | 'rejected') => {
    setBusy(r.id);
    try {
      const { notified } = await decideSession(r, decision);
      if (!notified) showToast('Decision saved, but the member could not be notified', 'error');
      showToast(decision === 'approved' ? 'Session confirmed' : 'Session declined', 'success');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'That could not be saved', 'error');
    } finally {
      setBusy('');
    }
  };
  // The coach decides; the owner may answer for them (decide_coaching_pause), the desk only sees who it waits on.
  const answerPause = async (r: CoachingPause, pause: boolean) => {
    setBusy(r.id);
    try {
      await decidePause(r.id, pause);
      showToast(pause ? 'Coaching paused: its end date moves by the days they are away' : 'Coaching keeps running', 'success');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'That could not be saved', 'error');
    } finally {
      setBusy('');
    }
  };
  const confirmPay = async (r: CoachingRow, found: boolean) => {
    setBusy(r.id);
    try {
      await confirmCoachingPayment(r.id, found, found ? (r.pay_reference ? 'online' : 'cash') : null);
      showToast(found ? 'Confirmed: the package has started' : 'They have been asked to check it', 'success');
      await load();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'That could not be saved', 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="att" data-personal-training>
      <div className="a-head">
        <div className="min-w-0">
          <h1>Personal training</h1>
          <p>Single sessions and monthly packages, in one place</p>
        </div>
        <nav className="a-tabs" aria-label="Personal training" data-pt-tabs>
          <button type="button" className={tab === 'decide' ? 'on' : ''} onClick={() => setTab('decide')}><Inbox size={14} />To decide{count > 0 && <em>{count}</em>}</button>
          <button type="button" className={tab === 'sessions' ? 'on' : ''} onClick={() => setTab('sessions')}><CalendarDays size={14} />Sessions</button>
          {packagesOn && <button type="button" className={tab === 'packages' ? 'on' : ''} onClick={() => setTab('packages')}><Handshake size={14} />Packages</button>}
        </nav>
        {isOwner && <button type="button" className="a-btn" onClick={() => setSettingsOpen(true)} data-pt-settings-btn data-tip="Coaching, small groups, meal plans, approval and marking"><Settings2 size={15} />Settings</button>}
      </div>

      <PtSettingsWindow open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      {tab === 'sessions' && <Bookings scope="pt" embedded />}
      {tab === 'packages' && <Coaching embedded />}
      {tab === 'decide' && (
        // To decide (owner, 2026-11-28, the Schedule's layout): the figures in a column on the left ending in who the
        // waiting is with, the answers grouped on the right with the width; one amber button for the first thing waiting.
        data === undefined ? <div className="a-card" style={{ flex: 1 }}><SkelRows label="Loading…" /></div>
          : data === null ? <div className="a-card" style={{ flex: 1 }} data-to-decide><p className="a-sub" style={{ padding: 18, color: 'var(--a-a300)' }}>What waits could not be loaded. Refresh to try again.</p></div>
          : (() => {
              const total = data.sessions.length + data.payments.length + data.asked.length + data.cancels.length + (pauses?.length ?? 0);
              const owed = data.payments.reduce((s, r) => s + (r.price ?? 0), 0);
              let amberUsed = false;
              /** The answer that moves things on: amber for the first one on the page, plain after that. */
              const yes = () => { const go = !amberUsed; amberUsed = true; return go ? 'nb-btn go' : 'nb-btn strong'; };
              const row = (key: string, kind: string, who: string, photo: string | null | undefined, title: React.ReactNode, line: React.ReactNode, acts: React.ReactNode) => (
                <div key={key} className="nb-item" data-decide-row={kind}>
                  <Av name={who} photo={photo} small />
                  <div className="min-w-0"><b>{title}</b><p>{line}</p></div>
                  <div className="nb-acts">{acts}</div>
                </div>
              );
              // Who each waiting thing is with, so the owner sees which coach's members are held up.
              const withCoach = new Map<string, number>();
              const tally = (n: string | null | undefined) => { const k = n || 'No coach yet'; withCoach.set(k, (withCoach.get(k) ?? 0) + 1); };
              data.sessions.forEach((r) => tally(r.trainerName));
              data.payments.forEach((r) => tally(name(r.trainer_id)));
              data.asked.forEach((r) => tally(name(r.trainer_id)));
              data.cancels.forEach((r) => tally(r.trainerName));
              pauses?.forEach((r) => tally(r.trainerName));
              const oldest = data.sessions.map((r) => r.requestedAt).sort()[0];
              /** A figure opens its group: scroll to it and point at the button that answers its first row. */
              const point = (sec: string) => {
                const idx = sec === 'first' ? 0 : flat.findIndex((x) => x.s.sec === sec);
                if (idx < 0) { showToast('Nothing is waiting there', 'info'); return; }
                setPtdPage(Math.floor(idx / per) + 1);
                window.setTimeout(() => pointAt(sec), 60);
              };
              const pointAt = (sec: string) => {
                const box = sec === 'first' ? document.querySelector('[data-ptd-sec]') : document.querySelector(`[data-ptd-sec="${sec}"]`);
                if (!box) { showToast('Nothing is waiting there', 'info'); return; }
                box.scrollIntoView({ behavior: 'smooth', block: 'start' });
                const btn = box.querySelector<HTMLElement>('.nb-acts button:last-child');
                document.querySelectorAll('.ptd-point').forEach((el) => el.classList.remove('ptd-point'));
                if (btn) { void btn.offsetWidth; btn.classList.add('ptd-point'); btn.focus({ preventScroll: true }); }
              };
              type Sec = { sec: string; extra: Record<string, true>; title: string; rows: (() => React.ReactNode)[] };
              const secs = ([
                { sec: 'sessions', extra: {}, title: 'Single sessions', rows: data.sessions.map((r) => () => row(`s:${r.id}`, 'session', r.memberName, names[r.memberId]?.photo,
                            <>{r.memberName} <span className="ptd-what">Single session{r.trainerName ? ` with ${r.trainerName}` : ''}</span></>,
                            <>{when(r.when)} · {waited(r.requestedAt)}{r.coachOkName ? ` · ${r.coachOkName} accepted` : ''}</>,
                            <>
                              <button type="button" className="nb-btn" disabled={busy === r.id} onClick={() => void decide(r, 'rejected')}>Decline</button>
                              <button type="button" className={yes()} disabled={busy === r.id} onClick={() => void decide(r, 'approved')}>Confirm</button>
                            </>)) },
                { sec: 'cancels', extra: { 'data-cancel-requests': true }, title: 'Package cancel requests', rows: data.cancels.map((r) => () => row(`c:${r.id}`, 'cancel', r.memberName, names[r.memberId]?.photo,
                            <>{r.memberName} <span className="ptd-what">Wants to cancel a {r.months}-month package with {r.trainerName}</span></>,
                            <>{r.reason}{r.note ? `: ${r.note}` : ''} · {waited(r.createdAt)} · suggested refund {peso(r.quote ?? 0)}</>,
                            <button type="button" className={yes()} onClick={() => setDeciding(r)} data-cancel-review>Review</button>)) },
                { sec: 'payments', extra: {}, title: 'Package payments', rows: data.payments.map((r) => () => row(`p:${r.id}`, 'payment', name(r.member_id), names[r.member_id]?.photo,
                            <>{name(r.member_id)} <span className="ptd-what">{r.months}-month package · {r.price != null ? peso(r.price) : 'no price'}</span></>,
                            <>With {name(r.trainer_id)} · {r.pay_reference ? `ref ${r.pay_reference}` : 'to pay at the desk'} · starts when confirmed</>,
                            <>
                              {r.pay_reference && <button type="button" className="nb-btn" disabled={busy === r.id} onClick={() => void confirmPay(r, false)}>Not found</button>}
                              <button type="button" className={yes()} disabled={busy === r.id} onClick={() => void confirmPay(r, true)}>{r.pay_reference ? 'Confirm payment' : 'Paid in cash'}</button>
                            </>)) },
                { sec: 'pauses', extra: { 'data-coaching-pauses': true }, title: 'Coaching pauses', rows: (pauses ?? []).map((r) => () => row(`z:${r.id}`, 'pause', r.memberName, names[r.memberId]?.photo,
                            <>{r.memberName} <span className="ptd-what">Membership frozen: does coaching with {r.trainerName} pause too?</span></>,
                            <>Frozen since {new Date(`${r.frozenOn}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })} · waiting for {r.trainerName} · no answer by the time they are back keeps it running</>,
                            isOwner ? (<>
                              <button type="button" className="nb-btn" disabled={busy === r.id} onClick={() => void answerPause(r, false)} data-pause-keep>Keep running</button>
                              <button type="button" className={yes()} disabled={busy === r.id} onClick={() => void answerPause(r, true)} data-pause-yes>Pause too</button>
                            </>) : null)) },
                { sec: 'asked', extra: {}, title: 'Package asks', rows: data.asked.map((r) => () => row(`a:${r.id}`, 'asked', name(r.member_id), names[r.member_id]?.photo,
                            <>{name(r.member_id)} <span className="ptd-what">Asked for a {r.months}-month package with {name(r.trainer_id)}</span></>,
                            <>{waited(r.created_at)} · {approval === 'desk' ? 'you decide'
                              : approval === 'coach_desk' ? (r.coach_ok_at ? `${name(r.trainer_id)} said yes: you confirm` : `waiting for ${name(r.trainer_id)} first`)
                              : 'the coach decides'}</>,
                            approval === 'coach' ? (
                              <button type="button" className="nb-btn" onClick={() => navigate('/personal-training?tab=packages')}>See packages</button>
                            ) : (<>
                              <button type="button" className="nb-btn" disabled={busy === r.id} onClick={() => void answerAsk(r, false)} data-ask-decline>Decline</button>
                              {deskMay(r) && <button type="button" className={yes()} disabled={busy === r.id} onClick={() => void answerAsk(r, true)} data-ask-confirm>Confirm</button>}
                            </>))) },
              ] as Sec[]).filter((x) => x.rows.length > 0);
              // One pager for the whole list (owner, 2026-12-08): as many rows as the box holds, a group's heading repeats
              // on the page it carries over to.
              const flat = secs.flatMap((x) => x.rows.map((b) => ({ s: x, b })));
              const per = ptdPer;
              const pages = Math.max(1, Math.ceil(flat.length / per));
              const at = Math.min(ptdPage, pages);
              const groups: { s: Sec; items: (() => React.ReactNode)[] }[] = [];
              for (const x of flat.slice((at - 1) * per, at * per)) {
                const g = groups.at(-1);
                if (g && g.s === x.s) g.items.push(x.b); else groups.push({ s: x.s, items: [x.b] });
              }
              return (
                <div className="mb-split">
                  <div className="a-figstrip mb-figs" data-decide-figures>
                    {/* The same count as the tab: what the gym answers, not a package ask its coach decides. */}
                    <button type="button" className="a-card press text-left" onClick={() => point('first')} data-point="first">
                      <div className="a-lbl">To decide</div>
                      <div className="a-num">{count}</div>
                      <div className="a-sub" style={{ marginTop: 4 }}>{count === 0 ? 'nothing waits for you' : 'each answer tells the member straight away'}</div>
                    </button>
                    <button type="button" className="a-card press text-left" onClick={() => point('sessions')} data-point="sessions">
                      <div className="a-lbl">Sessions to confirm</div>
                      <div className="a-num">{data.sessions.length}</div>
                      <div className="a-sub" style={{ marginTop: 4 }}>{oldest ? `oldest ${waited(oldest)}` : 'none waiting'}</div>
                    </button>
                    <button type="button" className="a-card press text-left" onClick={() => point('payments')} data-point="payments">
                      <div className="a-lbl">Package payments to check</div>
                      <div className="a-num">{peso(owed)}</div>
                      <div className="a-sub" style={{ marginTop: 4 }}>{data.payments.length} payment{data.payments.length === 1 ? '' : 's'}</div>
                    </button>
                    <button type="button" className="a-card press text-left" onClick={() => point('asked')} data-point="asked">
                      <div className="a-lbl">Package asks</div>
                      <div className="a-num">{data.asked.length}</div>
                      <div className="a-sub" style={{ marginTop: 4 }}>{approval === 'desk' ? 'you decide' : approval === 'coach_desk' ? 'the coach, then you' : 'the coach decides'}</div>
                    </button>
                    <FigBreakdown title="Waiting, by coach" empty="Nothing is waiting."
                      rows={[...withCoach].sort((x, y) => y[1] - x[1]).map(([k, v]) => ({ key: k, label: k, value: v }))} />
                  </div>
                  <div className="a-card ptd" style={{ padding: 0, overflow: 'hidden', minHeight: 0 }} data-to-decide>
                <div className="nb-home" ref={ptdFit}>
                  {total === 0 ? <p className="nb-none" style={{ padding: '18px 22px' }} data-decide-empty>Nothing waits for you: requests and payments show here as they come in.</p> : (
                    <div className="nb-need" data-ptd-page={at}>
                      {groups.map((g) => (
                        <section key={g.s.sec} data-ptd-sec={g.s.sec} {...g.s.extra}>
                          <h3>{g.s.title} <span>{g.s.rows.length}</span></h3>
                          {g.items.map((b) => b())}
                        </section>
                      ))}
                      {pages > 1 && (
                        <div className="ptd-pager" data-ptd-pager>
                          <span>{(at - 1) * per + 1}–{Math.min(at * per, flat.length)} of {flat.length}</span>
                          <button type="button" className="nb-btn" aria-label="Previous page" disabled={at === 1} onClick={() => setPtdPage(at - 1)}><ChevronLeft size={14} /></button>
                          <span>Page {at} of {pages}</span>
                          <button type="button" className="nb-btn" aria-label="Next page" disabled={at === pages} onClick={() => setPtdPage(at + 1)}><ChevronRight size={14} /></button>
                        </div>
                      )}
                    </div>
                  )}
                  {pauses === null && <p className="a-sub" style={{ padding: '0 22px 18px', color: 'var(--a-a300)' }} data-pauses-failed>Coaching pauses could not be loaded, so a frozen member's coaching may be waiting on an answer.</p>}
                </div>
                  </div>
                </div>
              );
            })()
      )}
      <PackageCancelDecision request={deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); void load(); }} />
    </div>
  );
}

