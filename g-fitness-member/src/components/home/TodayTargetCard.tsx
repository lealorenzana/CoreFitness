import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaretRight, Gift } from '@phosphor-icons/react';
import { getBalance, getSavingFor, listRewards, type Reward } from '../../lib/api/points';
import { getCurrentMemberId } from '../../services/bookingService';
import { useLiveData } from '../../hooks/useLiveData';
import { useFeatures } from '../../hooks/useFeatures';
import { isEnabled } from '../../lib/api/planFeatures';
import { useGymApp } from '../../hooks/useGymApp';
import { moduleOn, pointsWord } from '../../lib/gymApp';
import './today-target.css';

type Shown = { reward: Reward; balance: number; pinned: boolean };

/**
 * Your target on Today (owner, 2026-12-05): the reward you are saving for, in a ring filled to your balance. With no
 * target it shows the closest reward still out of reach (or, when you can afford them all, the dearest), and says
 * which it is. Renders nothing when points are off, the plan earns none, there are no rewards, or a read failed.
 */
export default function TodayTargetCard() {
  const navigate = useNavigate();
  const app = useGymApp();
  const { features } = useFeatures();
  const on = !!app && moduleOn(app, 'points') && isEnabled(features, 'points_earn');
  const [shown, setShown] = useState<Shown | null>(null);

  const load = useCallback(async () => {
    if (!on) return;
    try {
      const id = await getCurrentMemberId();
      if (!id) { setShown(null); return; }
      const [balance, rewards, saving] = await Promise.all([getBalance(id), listRewards(), getSavingFor(id)]);
      const live = rewards.filter((r) => r.stock == null || r.stock > 0).sort((a, b) => a.costPoints - b.costPoints);
      const pinned = saving ? live.find((r) => r.id === saving) : undefined;
      const reward = pinned ?? live.find((r) => r.costPoints > balance) ?? live[live.length - 1];
      setShown(reward ? { reward, balance, pinned: !!pinned } : null);
    } catch {
      setShown(null);
    }
  }, [on]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  useLiveData(load);

  if (!on || !shown) return null;
  const { reward, balance, pinned } = shown;
  const left = reward.costPoints - balance;
  const unit = pointsWord(app, true);
  return (
    <button type="button" className="today-target" data-today-target onClick={() => navigate('/member/rewards?tab=rewards')}
      aria-label={`${pinned ? 'Saving for' : 'Closest reward'}: ${reward.name}. ${left > 0 ? `${left.toLocaleString()} ${unit} to go` : 'You have enough'}. Open Rewards`}>
      <span className="today-target-ring" style={{ ['--p' as string]: `${Math.round(Math.min(1, balance / reward.costPoints) * 100)}%` }} aria-hidden>
        <span>{reward.imageUrl ? <img src={reward.imageUrl} alt="" loading="lazy" /> : <Gift size={22} weight="duotone" />}</span>
      </span>
      <span className="today-target-copy" aria-hidden>
        <small>{pinned ? 'Saving for' : 'Closest reward'}</small>
        <b>{reward.name}</b>
        {left > 0
          ? <span>{left.toLocaleString()} {unit} to go · you have {balance.toLocaleString()}</span>
          : <span className="is-ready">You have enough. Redeem it in Rewards.</span>}
      </span>
      <CaretRight size={16} aria-hidden />
    </button>
  );
}
