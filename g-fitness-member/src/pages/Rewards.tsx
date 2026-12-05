import { useState, useEffect, useCallback } from 'react';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn, pointsWord } from '../lib/gymApp';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { CaretRight, Gift, Package, PushPin, Ranking, WarningCircle } from '@phosphor-icons/react';
import PointsCoin from '../components/rewards/PointsCoin';
import RewardDeck from '../components/rewards/RewardDeck';
import Challenges from './Challenges';
import { CountNumber } from '../components/ui/lively';
import FeatureLock from '../components/ui/FeatureLock';
import RedemptionRow from '../components/ui/RedemptionRow';
import { toast } from '../components/ui/Toast';
import { getCurrentMemberId } from '../services/bookingService';
import { useFeatures } from '../hooks/useFeatures';
import { isEnabled } from '../lib/api/planFeatures';
import { requestReward, cancelRedemption, setSavingFor, type Reward } from '../lib/api/points';
import { loadRewards, etaLabel, type RewardsView } from '../services/rewardsService';
import { errorMessage } from '../utils/errorMessage';
import { Page, PageTitle } from '../components/ui/page';
import { LineRow, SeeAll, TextTabs } from '../components/ui/noc';
import { RecordSection } from '../components/account/record';
import './sessions.css';
import './account-settings.css';
import './rewards-record.css';
import { SkeletonList } from '../components/ui/Skeleton';

/**
 * CORE Points — the balance, what it buys, how you earn, and what you asked
 * for (Nocturne redesign; reworked 2026-09-19 with 0092).
 *
 *   Balance     with this month's earnings and your weekly pace
 *   Saving for  one pinned reward, its progress and "about N weeks at your
 *               pace" — the gym sees how many members save for each (demand)
 *   Ready       an approved reward waiting at the desk says so, loudly
 *   Rewards     each row shows how close you are; a tap opens its sheet, where
 *               you redeem (with the balance after) or pin it
 *   Requests    the latest three and "See all" — collected ones carry the date
 *   How you earn the gym's rules (point_rules) with how often each paid you
 *               this month
 *
 * `points_earn` and `points_redeem` are separately gated (0049). The rules
 * come from the table, never a sentence typed here.
 */

type RewardsTab = 'rewards' | 'challenges';

/**
 * Rewards (simplify, 2026-10-28): points, challenges and spending them, one
 * place — **Rewards** (the balance, what you are saving for, the rewards, your
 * requests, how you earn) and **Challenges** (with this week's quests where the
 * gym runs them). The record wall is a row here while the gym runs engagement.
 */
export default function Rewards() {
  const gymApp = useGymApp();
  const navigate = useNavigate();
  const { state } = useLocation();
  const [params, setParams] = useSearchParams();
  const offeredTabs: RewardsTab[] = [
    ...(moduleOn(gymApp, 'points') ? ['rewards' as const] : []),
    ...(moduleOn(gymApp, 'engagement') ? ['challenges' as const] : []),
  ];
  const askedTab = params.get('tab') as RewardsTab | null;
  const rtab: RewardsTab = askedTab && offeredTabs.includes(askedTab) ? askedTab : offeredTabs[0] ?? 'rewards';
  const extras = [
    { label: 'Records', path: '/member/records', on: moduleOn(gymApp, 'engagement'), icon: Ranking, meta: 'This week’s record wall, and yours' },
  ].filter((x) => x.on);
  const { features } = useFeatures();
  const mayRedeem = isEnabled(features, 'points_redeem');

  const [memberId, setMemberId] = useState<string | null>(null);
  const [view, setView] = useState<RewardsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<Reward | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** Your target's Change: the picker strip opens in place of the target. */
  const [choosing, setChoosing] = useState(false);

  const load = useCallback(async (id: string) => {
    setView(await loadRewards(id));
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Could not identify your account.');
        if (!alive) return;
        setMemberId(id);
        await load(id);
      } catch (err) {
        // Named, never degraded to a zero balance — "you have 0 points" is a
        // claim, and a wrong one here would look like the gym took them away.
        if (alive) setError(errorMessage(err));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [load]);

  const balance = view?.balance ?? null;
  const rewards = view?.rewards ?? [];
  const target = view?.savingFor ? rewards.find((r) => r.id === view.savingFor) ?? null : null;
  const ready = (view?.mine ?? []).filter((m) => m.status === 'approved');

  const redeem = async (reward: Reward) => {
    if (!memberId) return;
    setBusy(reward.id);
    setError(null);
    try {
      await requestReward(memberId, reward);
      // Reaching the target clears it — there is nothing left to save for.
      if (view?.savingFor === reward.id) await setSavingFor(memberId, null).catch(() => {});
      await load(memberId);
      setOpen(null);
      setConfirming(false);
      toast.success('Requested. The gym will let you know when it is ready.');
    } catch (err) {
      // The database refuses for reasons worth reading out loud — not enough
      // points, out of stock, not on your plan — so its message is shown as-is.
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const pin = async (reward: Reward | null) => {
    if (!memberId) return;
    setBusy('pin');
    try {
      await setSavingFor(memberId, reward?.id ?? null);
      await load(memberId);
      toast.success(reward ? `Saving for ${reward.name}` : 'No longer saving for anything');
      setOpen(null);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save that'));
    } finally {
      setBusy(null);
    }
  };

  const withdraw = async (id: string) => {
    if (!memberId) return;
    setBusy(id);
    try {
      await cancelRedemption(id);
      await load(memberId);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const pageClass = 'sessions-page profile-record-page account-settings-page rewards-page';
  const title = (
    <>
      <PageTitle back hub={false} fallback="/member/home" title="Rewards" />
      {offeredTabs.length > 1 && (
        <div className="rw-tabs">
          <TextTabs<RewardsTab> label="Rewards"
            tabs={[{ id: 'rewards' as const, label: 'Rewards' }, { id: 'challenges' as const, label: 'Challenges' }].filter((x) => offeredTabs.includes(x.id))}
            active={rtab}
            onChange={(next) => setParams((old) => { const q = new URLSearchParams(old); q.set('tab', next); return q; }, { replace: true, state })} />
        </div>
      )}
      {extras.length > 0 && (
        <nav className="rw-extras" data-rewards-extras aria-label="More from Rewards">
          {extras.map((x) => (
            <button key={x.path} type="button" className="rw-extra" onClick={() => navigate(x.path)}>
              <x.icon size={20} aria-hidden />
              <span><b>{x.label}</b><small>{x.meta}</small></span>
              <CaretRight size={15} aria-hidden />
            </button>
          ))}
        </nav>
      )}
    </>
  );

  if (rtab === 'challenges') return <Page className={pageClass}>{title}<Challenges embedded /></Page>;

  if (loading) return <Page className={pageClass}>{title}<SkeletonList count={3} /></Page>;

  const soldOut = (r: Reward) => r.stock != null && r.stock <= 0;
  const unit = pointsWord(gymApp, true);
  let n = 0;
  const num = () => String(++n).padStart(2, '0');
  const canPin = view?.savingFor !== undefined;
  // Every reward you could still get can be a target; a sold out one cannot.
  const pickable = rewards.filter((r) => !soldOut(r));
  const targetEta = target && balance != null ? etaLabel(target.costPoints, balance, view?.perWeek ?? null) : null;

  return (
    <Page className={pageClass}>
      {title}
      <FeatureLock feature="points_earn" context={null}>
        <article className="pr-document rewards-record" aria-labelledby="pr-doc-title">
          {/* ── Balance: the coin heads the record ── */}
          <header className="pr-head pr-head-ruled">
            <h2 id="pr-doc-title" className="sr-only">Your balance</h2>
            <div className="rw-hero" data-rewards-balance>
              <PointsCoin name={pointsWord(gymApp)} />
              <div className="rw-hero-num">
                <p className="pr-kind">{pointsWord(gymApp)}</p>
                <strong className="tabular-nums">{balance == null ? '·' : <CountNumber value={balance} />}</strong>
              </div>
            </div>
            {view && !view.ledgerFailed && (
              <div className="rw-figures">
                <div><b>+{view.earnedThisMonth.toLocaleString()}</b><small>this month</small></div>
                <div><b>{view.perWeek ? `About ${view.perWeek}` : 'Not yet'}</b><small>{view.perWeek ? 'a week lately' : 'a weekly pace'}</small></div>
              </div>
            )}
            {!mayRedeem && (
              <p className="rw-warn">
                Your plan earns {unit} but does not include spending them yet. They keep adding up. Ask the front desk
                which plan lets you spend them.
              </p>
            )}
            {error && <p className="pr-read-error" role="alert"><WarningCircle size={15} aria-hidden /> {error}</p>}
          </header>

          {/* ── Waiting at the desk ── */}
          {ready.length > 0 && (
            <div className="rw-ready" role="status">
              <Package size={20} weight="fill" aria-hidden />
              <p>
                <b>{ready.length === 1 ? `${ready[0].rewardName} is ready` : `${ready.length} rewards are ready`}</b>
                <span>Collect at the front desk. They mark it handed over.</span>
              </p>
            </div>
          )}

          {/* ── Your target ── */}
          {canPin && rewards.length > 0 && (
            <RecordSection id="target" number={num()} title="Your target"
              action={target ? { label: choosing ? 'Done' : 'Change', onClick: () => setChoosing((c) => !c) } : undefined}>
              {target && balance != null && !choosing ? (
                <button type="button" className="rw-goal" onClick={() => { setConfirming(false); setOpen(target); }}
                  aria-label={`Saving for ${target.name}. Open it`}>
                  <span className="rw-goal-ring" style={{ ['--p' as string]: `${Math.round(Math.min(1, balance / target.costPoints) * 100)}%` }}>
                    <span>{target.imageUrl ? <img src={target.imageUrl} alt="" /> : <Gift size={24} weight="duotone" />}</span>
                  </span>
                  <span className="rw-goal-copy">
                    <small>Saving for</small>
                    <b>{target.name}</b>
                    {balance >= target.costPoints
                      ? <span className="is-ready">You have enough. Redeem it whenever you like.</span>
                      : <span>{(target.costPoints - balance).toLocaleString()} to go{targetEta ? ` · ${targetEta}` : ''}</span>}
                  </span>
                </button>
              ) : (
                <>
                  <p className="pr-section-note">
                    {target ? 'Swipe through and tap another reward to save for it instead.' : 'Swipe through and tap one to save for. This tracks how close you are.'}
                  </p>
                  <ul className="rw-pick" aria-label="Rewards you can save for">
                    {pickable.map((r) => {
                      const mine = target?.id === r.id;
                      return (
                        <li key={r.id}>
                          <button type="button" className="rw-pick-tile" aria-pressed={mine} disabled={busy === 'pin'}
                            aria-label={mine ? `${r.name}, your target` : `Save for ${r.name}`}
                            onClick={() => { setChoosing(false); if (!mine) void pin(r); }}>
                            <span className="rw-pick-photo" aria-hidden>
                              {r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" /> : <Gift size={30} weight="duotone" />}
                            </span>
                            <b>{r.name}</b>
                            <small><i className="rw-mini-coin" aria-hidden />{r.costPoints.toLocaleString()}</small>
                            <span className="rw-pick-tag"><PushPin size={12} weight="fill" aria-hidden /> {mine ? 'Your target' : 'Save for this'}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  {target && (
                    <button type="button" className="rw-turn" disabled={busy === 'pin'} onClick={() => { setChoosing(false); void pin(null); }}>
                      Stop saving for anything
                    </button>
                  )}
                </>
              )}
            </RecordSection>
          )}

          {/* ── Rewards: the coin track and the swipe deck ── */}
          <RecordSection id="list" number={num()} title={rewards.length ? `Rewards · ${rewards.length}` : 'Rewards'}>
            {rewards.length === 0 ? (
              <p className="pr-section-note">The gym has not listed any rewards right now. Your {unit} keep counting.</p>
            ) : (
              <>
                <p className="pr-section-note">Swipe through, or tap a stop on the track. Tap a reward to turn it over.</p>
                <RewardDeck rewards={rewards} balance={balance} targetId={target?.id ?? null} openId={open?.id ?? null}
                  confirming={confirming} busy={busy} mayRedeem={mayRedeem} canPin={canPin} unit={unit} perWeek={view?.perWeek ?? null}
                  onOpen={setOpen} onConfirm={setConfirming} onRedeem={(r) => void redeem(r)} onPin={(r) => void pin(r)} />
              </>
            )}
          </RecordSection>

          {/* ── Requests ── */}
          {(view?.mine.length ?? 0) > 0 && (
            <RecordSection id="requests" number={num()} title="Your requests">
              <div>
                {view!.mine.slice(0, 3).map((m, i, arr) => (
                  <RedemptionRow key={m.id} m={m} last={i === arr.length - 1} busy={busy === m.id} onWithdraw={() => void withdraw(m.id)} />
                ))}
              </div>
              {view!.mine.length > 3 && (
                <SeeAll label="See all requests" count={view!.mine.length} onClick={() => navigate('/member/rewards/requests')} />
              )}
            </RecordSection>
          )}

          {/* ── How you earn: the gym's own rules ── */}
          {(view?.rules.length ?? 0) > 0 && (
            <RecordSection id="earn" number={num()} title="How you earn">
              <p className="pr-section-note">Set by the gym. Each line shows how often it paid you this month.</p>
              <div>
                {view!.rules.map((r, i) => {
                  const c = view!.ruleCounts[r.key] ?? 0;
                  return (
                    <LineRow
                      key={r.key}
                      title={r.label}
                      meta={c > 0 ? `${c}× this month · +${(c * r.points).toLocaleString()}` : undefined}
                      action={<span className="rw-plus">+{r.points}</span>}
                      last={i === view!.rules.length - 1}
                    />
                  );
                })}
              </div>
              <SeeAll label={`Your ${unit} history`} onClick={() => navigate('/member/activity?filter=points')} />
            </RecordSection>
          )}

          <RecordSection id="know" number={num()} title="Good to know">
            <ul className="pr-list">
              <li>Redeeming sets the {unit} aside. The gym approves it, and you collect it at the front desk.</li>
              <li>If the gym declines, your {unit} come back.</li>
              <li>You can withdraw a request while it is still waiting for the gym.</li>
            </ul>
          </RecordSection>
        </article>
      </FeatureLock>
    </Page>
  );
}
