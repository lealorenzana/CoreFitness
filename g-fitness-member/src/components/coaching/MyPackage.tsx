import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Avatar from '../ui/Avatar';
import './training-choices.css';
import { ArrowsLeftRight, CalendarCheck, CaretRight, Check, Minus, UserCircle, UserSwitch, XCircle } from '@phosphor-icons/react';
import { SkeletonList } from '../ui/Skeleton';
import { toast } from '../ui/Toast';
import DateField from '../ui/DateField';
import GlassSheet from '../ui/GlassSheet';
import { LineRow, NocButton, Panel, ProgressBar, SectionHead, StatusPill } from '../ui/noc';
import { myConversations } from '../../lib/api/chat';
import PayChooser from '../payments/PayChooser';
import CoachingReceipt from './CoachingReceipt';
import { coachingReceiptsEnabled } from '../../lib/api/coachingReceipts';
import { TarotFrame } from '../booking/CoachTarot';
import '../../pages/coaching-tarot-surfaces.css';
import PackageCancelDialog from './PackageCancelDialog';
import { listGymPayMethods, type GymPayMethod } from '../../lib/api/renewalRequests';
import { useGymApp } from '../../hooks/useGymApp';
import { moduleOn } from '../../lib/gymApp';
import { gymOnlinePay, reconcilePending, waitForPayment } from '../../lib/api/paymongo';
import { errorMessage } from '../../utils/errorMessage';
import { addDays, todayKey } from '../../utils/dates';
import { listPublicTrainers, trainerName, type PublicTrainer } from '../../lib/api/directory';
import {
  cancelRequests, coachingApproval, coachingIsPaid, coachingSweep, currentMemberCoaching, getCoachingSettings, monthsLabel, myCoachings, OPEN_STATUSES, peso,
  packageSingleSessions, respondCoaching, withdrawCoachingCancel, type CancelRequest, setCoachingStandin, STATUS_WORDS, submitCoachingPayment, trainerPaymentMethods,
  type Coaching, type CoachingApproval, type CoachingSettings, type TrainerPaymentMethod,
} from '../../lib/api/coaching';
import { coachingPauses, type CoachingPause } from '../../lib/api/coachingRules';
import { useBookingModes, type BookingMode } from '../../hooks/useBookingModes';
import { approvalWords } from '../../data/memberAssistant';
import { useT } from '../../lib/i18n';

/** Where a package's chat is: its room, or — no room yet — the plain chat with the coach (CoachChat finds a room later). */
const chatPath = (c: Coaching) => (c.roomId ? `/member/rooms/${c.roomId}` : `/member/chat/${c.trainerId}`);

const fmt = (ymd: string | null) => (ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

/**
 * Your package (0181; on Train → Coach since the simplify, 2026-10-28 — it was
 * the Your coach page): the one package you have, in whatever state it is —
 * offered to you, waiting for the coach, waiting for your payment, running
 * until a date — and what you can do next. Running: its chat (the package's
 * room), how far through it you are, a stand-in when your coach is away,
 * switch or end. No package: where to find a coach.
 */
export default function MyPackage({ next, onCurrent, hideHistory = false, onPastCount, inline }: {
  /** Inside the Coach tab's package card (owner, 2026-12-06): its notes and the manage buttons, always shown. */
  inline?: boolean;
  /** The next session with this coach, already worded — or null for none booked; undefined to say nothing. */
  next?: string | null;
  hideHistory?: boolean;
  onPastCount?: (count: number) => void;
  /** Reports the current active/request/payment package so the hub reflects its real state. */
  onCurrent?: (c: Coaching | null) => void;
} = {}) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<CoachingSettings | null | undefined>(undefined);
  const [list, setList] = useState<Coaching[] | null | undefined>(undefined);
  const [coaches, setCoaches] = useState<PublicTrainer[]>([]);
  const [receiptUploads, setReceiptUploads] = useState(false);
  useEffect(() => { let alive = true; void coachingReceiptsEnabled().then(value => { if (alive) setReceiptUploads(value); }); return () => { alive = false; }; }, []);
  const [methods, setMethods] = useState<TrainerPaymentMethod[]>([]);
  /** The gym's own accounts (0167), for a package the gym prices. */
  const gymApp = useGymApp();
  const gymTransfer = moduleOn(gymApp, 'online_pay');
  const [gymMethods, setGymMethods] = useState<GymPayMethod[]>([]);
  useEffect(() => { if (gymTransfer) void listGymPayMethods().then(setGymMethods); }, [gymTransfer]);
  /** Who takes coaching payments online (0192): the gym, and which coaches. */
  const [onlinePay, setOnlinePay] = useState<{ gym: boolean; trainers: string[] } | null>(null);
  useEffect(() => { void gymOnlinePay().then(setOnlinePay); }, []);
  const [confirming, setConfirming] = useState<'waiting' | 'slow' | null>(null);
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now()); // how far through the package, as of opening the screen
  const [standinOpen, setStandinOpen] = useState(false);
  /** Cancel or end the package (0308): at once while unpaid, an ask the gym reviews once paid. */
  const [cancelOpen, setCancelOpen] = useState(false);
  const [requests, setRequests] = useState<CancelRequest[]>([]);
  /** The owner's switch (0308): may a member on a package also book single sessions with other coaches? */
  const [singles, setSingles] = useState(false);
  useEffect(() => { void packageSingleSessions().then(setSingles); }, []);
  /** Who approves a member's pick (0258), for the waiting line. */
  const [approval, setApproval] = useState<CoachingApproval>('coach');
  useEffect(() => { void coachingApproval().then(setApproval); }, []);
  /** Manage package (2026-11-14): stand-in, switch coach, end — one sheet, also opened from the chat's settings (?manage=1). */
  const [manageOpen, setManageOpen] = useState(() => new URLSearchParams(window.location.search).get('manage') === '1');
  /** Unread messages from the package's coach, for the chat row. */
  const [unread, setUnread] = useState(0);

  const ptMode = useBookingModes()?.ptMode ?? null;
  const ptOff = ptMode === 'off';
  const [pause, setPause] = useState<CoachingPause | null>(null);
  const load = useCallback(async () => {
    await coachingSweep();
    const [s, l, c, r] = await Promise.all([getCoachingSettings(), myCoachings(), listPublicTrainers().catch(() => [] as PublicTrainer[]), cancelRequests()]);
    setSettings(s);
    setList(l);
    setCoaches(c);
    setRequests(r);
    const open = (l ?? []).find((x) => x.iAm === 'member' && x.status === 'active');
    // A pause still open on it (0235): paused, kept running, or waiting for the coach to decide.
    setPause(open ? (await coachingPauses())?.find((p) => p.coachingId === open.id && !p.resumedOn) ?? null : null);
    const conv = open ? (await myConversations().catch(() => null))?.find((x) => x.otherId === open.trainerId) : undefined;
    setUnread(conv?.unread ?? 0);
  }, []);
  // Back from PayMongo (?paid=…): the coaching starts here the moment it is confirmed (0192).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('paid')) return;
    void reconcilePending('coaching').then((paid) => { if (paid.length) { toast.success('Payment received — your coaching has started'); void load(); } });
  }, [load]);
  useEffect(() => waitForPayment((state, row) => {
    if (row && row.purpose !== 'coaching') return;
    if (state === 'paid') { setConfirming(null); toast.success('Payment received — your coaching has started'); void load(); }
    else setConfirming(state);
  }), [load]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const mine = (list ?? []).filter((c) => c.iAm === 'member');
  const current = currentMemberCoaching(mine);
  const paymentPackage = current?.status === 'awaiting_payment' || current?.status === 'payment_sent';
  // The latest cancel ask on this package (newest first from SQL): pending, or the gym's answer to the last one.
  const ask = current ? requests.find((r) => r.coachingId === current.id && r.status !== 'withdrawn') ?? null : null;
  const pendingAsk = ask?.status === 'pending' ? ask : null;
  const past = mine.filter((c) => !OPEN_STATUSES.includes(c.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  useEffect(() => { if (list != null) onPastCount?.(past.length); }, [list, past.length, onPastCount]);
  const coach = current ? coaches.find((t) => t.id === current.trainerId) ?? null : null;
  useEffect(() => { if (list != null) onCurrent?.(current); }, [current, list, onCurrent]);

  useEffect(() => {
    if (current?.status === 'awaiting_payment' && current.feeMode === 'trainer_direct') {
      void trainerPaymentMethods(current.trainerId).then(setMethods);
    }
  }, [current?.status, current?.feeMode, current?.trainerId]);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try { await fn(); toast.success(done); await load(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };

  if (settings === undefined || list === undefined) return inline ? null : <SkeletonList count={2} />;
  if (inline && (list === null || current?.status !== 'active')) return null;
  if (list === null) return <Panel><p>Your coaching could not be loaded.</p><NocButton variant="ghost" onClick={() => void load()}>Try again</NocButton></Panel>;

  if (settings === null && !current) {
    return (
      <section aria-label="Your package" data-my-package>
        <TrainingChoices settings={null} ptMode={ptMode} />
      </section>
    );
  }

  const sameSpecialty = coaches.filter((t) => current && t.id !== current.trainerId
    && (!coach?.specialization || t.specialization === coach.specialization));
  const others = sameSpecialty.length > 0 ? sameSpecialty : coaches.filter((t) => current && t.id !== current.trainerId);

  if (inline && current) {
    const first = current.trainerName.split(' ')[0];
    return (
      <div className="pj-manage-root" data-my-package data-manage-inline>
        <div className="pj-manage">
        {pause && (
          <p className="pj-manage-note" data-coaching-paused={pause.decision}>
            {pause.decision === 'pause'
              ? `Paused with your membership since ${fmt(pause.frozenOn)}. The end date moves by the days you are away.`
              : pause.decision === 'pending'
                ? `Your membership is paused. ${first} is deciding whether your coaching pauses too.`
                : 'Your membership is paused; your coaching keeps running.'}
          </p>
        )}
        {current.standin ? (
          <p className="pj-manage-note" data-standin>{current.standin.name} stands in from {fmt(current.standin.from)} to {fmt(current.standin.to)}.</p>
        ) : coach?.presence && coach.presence !== 'available' && (
          <p className="pj-manage-note" data-coach-away>{first} is {coach.presence === 'on_leave' ? 'on leave' : 'away'} right now. You can pick a stand-in under Manage.</p>
        )}
        {pendingAsk && (
          <div className="pj-manage-ask" data-cancel-pending>
            <p>You asked to cancel ({pendingAsk.reason}). The gym is reviewing it; your package runs until they answer.</p>
            <button type="button" disabled={busy} onClick={() => void run(() => withdrawCoachingCancel(pendingAsk.id), 'Request withdrawn')}>Withdraw</button>
          </div>
        )}
        {ask?.status === 'declined' && (
          <p className="pj-manage-note" data-cancel-declined>The gym kept your package running{ask.decisionNote ? `: ${ask.decisionNote}` : '.'}</p>
        )}
        </div>
        {/* Always on the card, beside the percent (owner, 2026-12-06): nothing opens or stretches. */}
        <div className="pj-manage-acts" role="group" aria-label="Manage package" data-manage-sheet>
          <button type="button" disabled={!!current.standin} onClick={() => setStandinOpen(true)}
            aria-label={current.standin ? `Stand-in set: ${current.standin.name}` : `Pick a stand-in coach for days ${first} is away`}>
            <UserSwitch size={15} weight="bold" aria-hidden />{current.standin ? 'Stand-in set' : 'Stand-in'}
          </button>
          <button type="button" onClick={() => toast.info('Ask the front desk to arrange a change of coach. A stand-in is only for a while.')}>
            <ArrowsLeftRight size={15} weight="bold" aria-hidden />Change coach
          </button>
          {singles && (
            <button type="button" data-book-other-coach onClick={() => navigate('/member/book-session')} aria-label="Book a single session with another coach">
              <CalendarCheck size={15} weight="bold" aria-hidden />Single session
            </button>
          )}
          <button type="button" disabled={!!pendingAsk} onClick={() => setCancelOpen(true)}
            aria-label={pendingAsk ? 'You asked to cancel. The gym is reviewing it' : coachingIsPaid(current) ? 'Ask to cancel. The gym reviews it and decides your refund' : 'End package. Your chat and its history stay'}>
            <XCircle size={15} weight="bold" aria-hidden />{pendingAsk ? 'Cancel asked' : coachingIsPaid(current) ? 'Cancel' : 'End package'}
          </button>
        </div>
        <StandinSheet open={standinOpen} onClose={() => setStandinOpen(false)} coaches={others} busy={busy}
          onPick={(t, from, to) => void run(async () => { await setCoachingStandin(current.id, t, from, to); setStandinOpen(false); }, 'Your stand-in is set')} />
        <PackageCancelDialog open={cancelOpen} coaching={current} onClose={() => setCancelOpen(false)}
          onDone={(asked) => { setCancelOpen(false); toast.success(asked ? 'Sent. The gym will review it and tell you.' : 'Package cancelled'); void load(); }} />
      </div>
    );
  }

  return (
    <section aria-label="Your package" className="flex flex-col" style={{ gap: 12 }} data-my-package>
      {list === null && <Panel><p style={{ fontSize: 13.5, color: 'var(--color-secondary)' }}>Your coaching could not be loaded. Pull to try again.</p></Panel>}

      {current && (
        <div data-coaching={current.status}
          className={`flex flex-col${paymentPackage ? ' coaching-payment-tarot' : ''}`}
          style={{ gap: 10 }}>
          {paymentPackage && <TarotFrame />}
          {/* The active package is a pass, like Today's membership card: the coach's own photo, blurred, is its backdrop. */}
          {current.status === 'active' && <>
            <div className="coach-pass-photo" aria-hidden style={current.trainerPhoto ? { backgroundImage: `url("${current.trainerPhoto}")` } : undefined} />
            <div className="coach-pass-glow" aria-hidden />
          </>}
          {paymentPackage ? (
            <div className="coaching-payment-identity">
              <Avatar name={current.trainerName} photoUrl={current.trainerPhoto} size={44} />
              <div>
                <p>{current.trainerName}</p>
                <span>{monthsLabel(current.months)} package</span>
                <StatusPill label={STATUS_WORDS[current.status]} tone="action" />
              </div>
            </div>
          ) : <LineRow
            gutter={<Avatar name={current.trainerName} photoUrl={current.trainerPhoto} size={current.status === 'active' ? 56 : 44} />}
            gutterWidth={current.status === 'active' ? 70 : 58}
            title={current.trainerName}
            meta={`Package · ${monthsLabel(current.months)}${current.price ? ` · ${peso(current.price)}` : ''}`}
            action={current.status === 'active' && unread > 0
              ? <span data-package-unread className="grid place-items-center" style={{ minWidth: 22, height: 22, padding: '0 6px', borderRadius: 11, fontSize: 12, fontWeight: 700, background: 'var(--color-secondary)', color: 'var(--color-bg)' }}>{unread > 99 ? '99+' : unread}</span>
              : <StatusPill label={STATUS_WORDS[current.status]} tone={current.status === 'active' ? 'structure' : 'action'} />}
            onClick={current.status === 'active' ? () => navigate(chatPath(current)) : undefined}
            last
          />}

          {current.status === 'invited' && (
            <div className="flex" style={{ gap: 8, marginTop: 12 }}>
              <NocButton className="flex-1" disabled={busy} onClick={() => void run(() => respondCoaching(current.id, true), 'Accepted')}>Accept</NocButton>
              <NocButton className="flex-1" variant="ghost" disabled={busy} onClick={() => void run(() => respondCoaching(current.id, false), 'Declined')}>Decline</NocButton>
            </div>
          )}

          {current.status === 'requested' && (
            <Panel>
              <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>
                {approval === 'desk' ? 'The front desk has your request. You will be told the moment they answer.'
                  : current.coachOkAt ? `${current.trainerName.split(' ')[0]} said yes. The front desk confirms next, and you will be told.`
                  : `${current.trainerName.split(' ')[0]} has your request.${approval === 'coach_desk' ? ' After their yes, the front desk confirms.' : ''} You will be told the moment they answer.`}
              </p>
              <NocButton variant="ghost" className="w-full" disabled={busy} onClick={() => setCancelOpen(true)} style={{ marginTop: 10 }}>Cancel the request</NocButton>
            </Panel>
          )}

          {(current.status === 'awaiting_payment' || current.status === 'payment_sent') && (
            <div data-pay>
              <SectionHead title={current.feeMode === 'trainer_direct' ? `Pay ${current.trainerName.split(' ')[0]}` : 'Pay the gym'}
                meta={current.price != null ? peso(current.price) : undefined} />
              {current.status === 'awaiting_payment' && (() => {
                const direct = current.feeMode === 'trainer_direct';
                const first = current.trainerName.split(' ')[0];
                // Online (0192): to the gym's own PayMongo, or the coach's when they are paid directly.
                const onlineOk = current.price != null && Number(current.price) > 0 && !!onlinePay
                  && (direct ? onlinePay.trainers.includes(current.trainerId) : current.feeMode === 'gym_priced' && onlinePay.gym);
                const accounts: GymPayMethod[] = direct
                  ? methods.map((m) => ({ id: m.id, kind: m.kind, label: m.label, account_name: m.accountName, account_number: m.accountNumber, qr_image: m.qrUrl, instructions: null }))
                  : gymMethods;
                if (direct && !onlineOk && accounts.length === 0) {
                  return <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{first} has not added how to pay them yet. Ask them in your chat.</p>;
                }
                return (
                  <PayChooser compact amount={current.price != null ? peso(current.price) : ''}
                    online={onlineOk ? { purpose: 'coaching', details: { coaching_id: current.id }, returnPath: '/member/book-class?tab=coach&package=1', to: direct ? first : 'the gym' } : null}
                    transfer={accounts.length > 0 ? {
                      methods: accounts, whose: direct ? `${first}’s` : 'the gym’s', approver: direct ? first : 'the desk', allowProof: receiptUploads, qrHelp: true, receiptLabel: 'Add screenshot (optional)',
                      send: async (_method, reference, proof) => { await submitCoachingPayment(current.id, reference, receiptUploads ? proof : undefined); toast.success('Sent — they will confirm it'); await load(); },
                    } : null}
                    desk={direct ? null : { next: 'Pay at the counter — your coaching starts when the desk records it.' }} />
                );
              })()}
              {confirming && (
                <p style={{ fontSize: 13, marginTop: 10, color: 'var(--color-text-secondary)' }} data-coaching-confirming>
                  {confirming === 'waiting' ? 'Confirming your payment with PayMongo…' : 'PayMongo has not confirmed it yet — it updates here once it does.'}
                </p>
              )}
              {current.status === 'payment_sent' && (
                <p style={{ fontSize: 13, marginTop: 10, color: 'var(--color-text-secondary)' }}>
                  Sent (ref {current.payReference}). Waiting for {current.feeMode === 'trainer_direct' ? current.trainerName.split(' ')[0] : 'the desk'} to approve it.
                </p>
              )}
              {current.status === 'payment_sent' && <CoachingReceipt id={current.id} />}
              {current.status === 'awaiting_payment' && !confirming && (
                <NocButton variant="ghost" className="w-full" style={{ marginTop: 12 }} disabled={busy}
                  onClick={() => setCancelOpen(true)}>Cancel unpaid package</NocButton>
              )}
              {current.status === 'payment_sent' && (pendingAsk
                ? <CancelAskLine ask={pendingAsk} busy={busy} onWithdraw={() => void run(() => withdrawCoachingCancel(pendingAsk.id), 'Request withdrawn')} />
                : <NocButton variant="ghost" className="w-full" style={{ marginTop: 12 }} disabled={busy}
                    onClick={() => setCancelOpen(true)}>Ask to cancel</NocButton>)}
            </div>
          )}

          {current.status === 'active' && (() => {
            // How far through the package: only with both dates, never a guessed bar.
            const frac = current.startsOn && current.endsOn
              ? (openedAt - new Date(`${current.startsOn}T00:00:00`).getTime())
                / (new Date(`${current.endsOn}T00:00:00`).getTime() - new Date(`${current.startsOn}T00:00:00`).getTime())
              : null;
            const first = current.trainerName.split(' ')[0];
            return (
              <div data-coach-card><Panel>
                <p style={{ fontSize: 13.5, color: 'var(--color-text-primary)' }}>
                  {monthsLabel(current.months)} package · until {fmt(current.endsOn)}
                </p>
                {frac !== null && (
                  <div style={{ marginTop: 12 }}>
                    <div className="flex items-end justify-between" style={{ gap: 10, marginBottom: 8 }}>
                      <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>Through your package</span>
                      <span className="coach-pass-percent" data-package-percent>
                        {Math.round(Math.min(1, Math.max(0, frac)) * 100)}%
                      </span>
                    </div>
                    <ProgressBar fraction={frac} />
                  </div>
                )}
                {pause && (
                  <p data-coaching-paused={pause.decision} style={{ fontSize: 12.5, marginTop: 6, lineHeight: 1.5, color: 'var(--color-primary-300)' }}>
                    {pause.decision === 'pause'
                      ? `Paused with your membership since ${fmt(pause.frozenOn)} — the end date moves by the days you are away.`
                      : pause.decision === 'pending'
                        ? `Your membership is paused. ${current.trainerName} is deciding whether your coaching pauses too.`
                        : 'Your membership is paused; your coaching keeps running.'}
                  </p>
                )}
                {current.standin ? (
                  <p data-standin style={{ fontSize: 13, marginTop: 8, color: 'var(--color-text-secondary)' }}>
                    {current.standin.name} stands in from {fmt(current.standin.from)} to {fmt(current.standin.to)}.
                  </p>
                ) : coach?.presence && coach.presence !== 'available' && (
                  <p data-coach-away style={{ fontSize: 13, marginTop: 8, color: 'var(--color-secondary)' }}>
                    {first} is {coach.presence === 'on_leave' ? 'on leave' : 'away'} right now — you can pick a stand-in in Manage package.
                  </p>
                )}
                {pendingAsk && <CancelAskLine ask={pendingAsk} busy={busy} onWithdraw={() => void run(() => withdrawCoachingCancel(pendingAsk.id), 'Request withdrawn')} />}
                {ask?.status === 'declined' && (
                  <p data-cancel-declined style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                    The gym kept your package running{ask.decisionNote ? `: ${ask.decisionNote}` : '.'}
                  </p>
                )}
                {/* One card, one main action (owner, 2026-11-24: "I have a package with Gabby but still there's a
                    Book with Gabby"). The package does not book anything by itself: each session is asked for. */}
                {next !== undefined && (
                  <p data-next-session style={{ fontSize: 13, marginTop: 12, color: 'var(--color-text-secondary)' }}>
                    {next ? <>Next session: <b style={{ color: 'var(--color-text-primary)' }}>{next}</b></> : 'No session asked for yet.'}
                  </p>
                )}
                {ptOff ? (
                  <p data-pt-booking-off style={{ fontSize: 13, marginTop: 10, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
                    Your gym sets sessions at the front desk. Message {first} or ask at the desk.
                  </p>
                ) : (
                  <div data-ask-coach style={{ marginTop: 12 }}>
                    <NocButton variant="fill" className="w-full"
                      onClick={() => navigate('/member/book-session', { state: { trainerId: current.standin ? undefined : current.trainerId, onlyTrainers: [current.trainerId, ...(current.standin ? [current.standin.trainerId] : [])] } })}>
                      Ask {first} for a session
                    </NocButton>
                    {singles && (
                      <button type="button" data-book-other-coach onClick={() => navigate('/member/book-session')}
                        className="w-full" style={{ marginTop: 8, minHeight: 40, fontSize: 13, color: 'var(--color-primary-300)' }}>
                        Book a single session with another coach
                      </button>
                    )}
                  </div>
                )}
                {/* A package with no room yet still has its chat with the coach (2026-11-14). */}
                <div className="grid grid-cols-2" style={{ gap: 8, marginTop: 8 }}>
                  <div data-message-coach>
                    <NocButton variant="ghost" className="w-full" onClick={() => navigate(chatPath(current))}>
                      Message {first}{unread > 0 ? ` · ${unread > 99 ? '99+' : unread}` : ''}
                    </NocButton>
                  </div>
                  <div data-manage-package>
                    <NocButton variant="ghost" className="w-full" onClick={() => setManageOpen(true)}>
                      Manage package
                    </NocButton>
                  </div>
                </div>
              </Panel></div>
            );
          })()}
        </div>
      )}

      {!current && (
        <div data-no-coach>
          <TrainingChoices settings={settings} ptMode={ptMode} />
        </div>
      )}
      {!hideHistory && past.length > 0 && (
        <button type="button" data-package-history className="coach-package-history-link" onClick={() => navigate('/member/coaching-history')}>
          <span>Past packages <small>{past.length}</small></span><CaretRight size={16} aria-hidden="true" />
        </button>
      )}

      {current && (
        <StandinSheet open={standinOpen} onClose={() => setStandinOpen(false)} coaches={others} busy={busy}
          onPick={(t, from, to) => void run(async () => { await setCoachingStandin(current.id, t, from, to); setStandinOpen(false); }, 'Your stand-in is set')} />
      )}

      {current && current.status === 'active' && (
        <GlassSheet open={manageOpen} onClose={() => setManageOpen(false)} title="Manage package"
          subtitle={`${monthsLabel(current.months)} with ${current.trainerName} · until ${fmt(current.endsOn)}`}>
          <div data-manage-sheet>
            <LineRow icon={UserSwitch} title={current.standin ? `Stand-in: ${current.standin.name}` : 'Pick a stand-in coach'}
              meta={current.standin ? `${fmt(current.standin.from)} – ${fmt(current.standin.to)}` : `For days ${current.trainerName.split(' ')[0]} is away`}
              onClick={current.standin ? undefined : () => { setManageOpen(false); setStandinOpen(true); }} />
            <LineRow icon={ArrowsLeftRight} title="Change your coach" meta="Ask the front desk to arrange a change to this package. A stand-in above is temporary." />
            {pendingAsk
              ? <LineRow icon={XCircle} title="You asked to cancel" meta="The gym is reviewing it" last />
              : <LineRow icon={XCircle} title={coachingIsPaid(current) ? 'Ask to cancel' : 'End package'}
                  meta={coachingIsPaid(current) ? 'The gym reviews it and decides your refund' : 'Your chat and its history stay'} last
                  onClick={() => { setManageOpen(false); setCancelOpen(true); }} />}
          </div>
        </GlassSheet>
      )}

      <PackageCancelDialog open={cancelOpen} coaching={current} onClose={() => setCancelOpen(false)}
        onDone={(asked) => { setCancelOpen(false); toast.success(asked ? 'Sent. The gym will review it and tell you.' : 'Package cancelled'); void load(); }} />
    </section>
  );
}

/** A paid package's cancel ask while the gym reviews it (0308): the package runs meanwhile, and the member may take it back. */
function CancelAskLine({ ask, busy, onWithdraw }: { ask: CancelRequest; busy: boolean; onWithdraw: () => void }) {
  return (
    <div data-cancel-pending className="flex items-center justify-between" style={{ gap: 10, marginTop: 10 }}>
      <p style={{ fontSize: 12.5, lineHeight: 1.5, color: 'var(--color-primary-300)' }}>
        You asked to cancel ({ask.reason}). The gym is reviewing it; your package runs until they answer.
      </p>
      <NocButton variant="ghost" disabled={busy} onClick={onWithdraw}>Withdraw</NocButton>
    </div>
  );
}

function StandinSheet({ open, onClose, coaches, busy, onPick }: {
  open: boolean; onClose: () => void; coaches: PublicTrainer[]; busy: boolean;
  onPick: (trainerId: string, from: string, to: string) => void;
}) {
  const [pick, setPick] = useState<string | null>(null);
  const [from, setFrom] = useState(todayKey());
  const [to, setTo] = useState(addDays(todayKey(), 7));
  return (
    <GlassSheet open={open} onClose={onClose} className="ask-sheet" title="Pick a stand-in" subtitle="For the days your coach is away"
      footer={<NocButton variant="fill" className="w-full" disabled={busy || !pick || to < from} onClick={() => pick && onPick(pick, from, to)}>Set stand-in</NocButton>}>
      {coaches.length === 0
        ? <p className="ask-note">No other coach is free at your gym right now.</p>
        : <div className="ask-choices has-avatar" role="radiogroup" aria-label="Stand-in coach">
          {coaches.map((t) => (
            <button key={t.id} type="button" role="radio" aria-checked={pick === t.id} onClick={() => setPick(t.id)}>
              <Avatar name={trainerName(t)} photoUrl={t.photo_url} size={40} />
              <strong>{trainerName(t)}</strong>
              <small>{[t.specialization, t.presence && t.presence !== 'available' ? (t.presence === 'on_leave' ? 'on leave' : 'away') : null].filter(Boolean).join(' · ') || 'Coach'}</small>
              <i aria-hidden />
            </button>
          ))}
        </div>}
      <div className="grid grid-cols-2" style={{ gap: 8, marginTop: 12 }}>
        <DateField mode="future" label="From" value={from} onChange={setFrom} />
        <DateField mode="future" label="To" value={to} min={from} max={addDays(from, 90)} onChange={setTo} />
      </div>
      <p className="ask-note" style={{ marginTop: 10 }}>Your coach stays yours and sees the history when back.</p>
    </GlassSheet>
  );
}

/**
 * No package yet (owner, 2026-11-24): the two ways to train with a coach, each said once, from the gym's own
 * settings. A way the owner switched off is not drawn; `settings` null draws the single session only.
 */
function TrainingChoices({ settings, ptMode }: { settings: CoachingSettings | null; ptMode: BookingMode | null }) {
  const navigate = useNavigate();
  const t = useT();
  const one = ptMode !== 'off';
  const ways = settings?.modes ?? [];
  const pkg = ways.some((w) => w === 'pick_pt' || w === 'pick_group' || w === 'desk_assigns' || w === 'coach_invites');
  const months = settings?.lengths.length ? settings.lengths.join(', ').replace(/, (\d+)$/, ' or $1') : null;
  const start = [
    ...(ways.includes('desk_assigns') ? ['the front desk can assign you one'] : []),
    ...(ways.includes('coach_invites') ? ['a coach can invite you'] : []),
  ];
  const pick = ways.includes('pick_pt') || ways.includes('pick_group');
  const joined = start.join(', or ');
  const startLine = !joined ? '' : ` ${joined[0].toUpperCase()}${joined.slice(1)}.`;
  const fee = settings?.feeMode === 'included' ? ' It comes with your plan.'
    : settings?.feeMode === 'gym_priced' ? ' The gym sets the price.'
    : settings?.feeMode === 'trainer_direct' ? ' You pay the coach.' : '';
  if (!one && !pkg) {
    return <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>Your gym sets up coaching at the front desk. Ask there.</p>;
  }
  // Redesign (owner, 2026-12-07): the package first, in the gym's colour, then the single session. Each card
  // says what it includes, so a single session never reads as coming with classwork.
  return (
    <div className="ctc" data-train-choices>
      {pkg && (
        <section className="ctc-card ctc-card--package" data-way="package" aria-labelledby="ctc-package">
          <div className="ctc-top">
            <span className="ctc-icon" aria-hidden="true"><UserCircle size={24} weight="duotone" /></span>
            {months && <span className="ctc-tag">{months} months</span>}
          </div>
          <h3 id="ctc-package">{t('Coaching package')}</h3>
          <p className="ctc-lead">{t('One coach, ongoing.')}</p>
          <ul className="ctc-list">
            <li><Check size={14} weight="bold" aria-hidden />{t('Sessions with your coach')}</li>
            <li><Check size={14} weight="bold" aria-hidden />{t('Classwork and assignments')}</li>
            <li><Check size={14} weight="bold" aria-hidden />{t('A package room to chat')}</li>
          </ul>
          {(fee.trim() || startLine) && <p className="ctc-fine">{`${fee.trim()}${startLine}`.trim()}</p>}
          {pick && (
            <button type="button" className="ctc-btn ctc-btn--light" onClick={() => navigate('/member/coaching-packages')}>
              {t('Find a coach')}<CaretRight size={16} weight="bold" aria-hidden />
            </button>
          )}
        </section>
      )}
      {one && (
        <section className="ctc-card ctc-card--session" data-way="session" aria-labelledby="ctc-session">
          <div className="ctc-top">
            <span className="ctc-icon" aria-hidden="true"><CalendarCheck size={24} weight="duotone" /></span>
            <span className="ctc-tag">1 on 1</span>
          </div>
          <h3 id="ctc-session">{t('One session')}</h3>
          <p className="ctc-lead">{`Pick a coach and a time; ${approvalWords(ptMode)}.`}</p>
          <ul className="ctc-list">
            <li><Check size={14} weight="bold" aria-hidden />{t('Chat with that coach')}</li>
            <li data-off><Minus size={14} weight="bold" aria-hidden />{t('No classwork or assignments')}</li>
          </ul>
          <button type="button" className={pkg ? 'ctc-btn ctc-btn--ghost' : 'ctc-btn ctc-btn--light'} onClick={() => navigate('/member/book-session')}>
            {t('Ask for a session')}<CaretRight size={16} weight="bold" aria-hidden />
          </button>
        </section>
      )}
    </div>
  );
}
