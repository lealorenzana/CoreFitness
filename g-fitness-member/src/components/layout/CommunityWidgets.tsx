import { useEffect, useState } from 'react';
import { ArrowUpRight, ChatsCircle, FilmSlate, Gift, Play, Trophy, UserPlus } from '@phosphor-icons/react';
import { getCurrentMemberId } from '../../services/bookingService';
import { getBalance, getSavingFor, listRewards, type Reward } from '../../lib/api/points';
import { listReels, type Reel } from '../../lib/api/reels';
import { chatUnread } from '../../lib/api/gymChat';
import { myReferrals, referralTerms } from '../../lib/api/referrals';
import { listChallenges, type Challenge } from '../../lib/api/challenges';
import { moduleOn } from '../../lib/gymApp';
import { todayKey } from '../../utils/dates';
import { ReelCover } from '../reels/ReelPlayer';
import { CountNumber } from '../ui/lively';
import { useGymApp } from '../../hooks/useGymApp';
import { useT } from '../../lib/i18n';

/** wide: the half widget left alone in its row (its partner switched off, or a search), drawn full width. */
type Props = { onOpen: () => void; current: boolean; wide?: boolean };
/** compact: a slim full width widget drawn as a box, to pair with a box whose partner the gym switched off. */
type SlimProps = { onOpen: () => void; current: boolean; compact?: boolean };

/**
 * More's Community as widgets (owner, 2026-12-05, after phone widget references). Rewards and Invite span the row,
 * Reels and Gym chat pair up. Every number is read: the balance the database enforces, the reward you are saving for
 * (else the next one you cannot reach yet), the newest reel's own cover, the chat badge, the friends who joined.
 */
/** The challenge a member is nearest to finishing, else how many are open to join. Progress is the database's. */
type ChallengeState = { closest: Challenge | null; open: number };

function daysLeft(endsOn: string): number {
  return Math.round((Date.parse(endsOn) - Date.parse(todayKey())) / 864e5);
}

/** Rewards' right half (owner, 2026-12-05): the closest challenge, on its own tap to the Challenges tab. */
function ChallengeHalf({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const [state, setState] = useState<ChallengeState | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('signed out');
        const list = await listChallenges(id);
        // A weekly quest counts everyone in, so it is yours without joining (0123).
        const mine = list.filter((c) => (c.joined || c.isQuest) && !c.completedOn && c.progress != null && c.startsOn <= todayKey());
        const share = (c: Challenge) => Math.min(1, (c.progress ?? 0) / Math.max(1, c.target));
        const closest = [...mine].sort((a, b) => share(b) - share(a) || a.endsOn.localeCompare(b.endsOn))[0] ?? null;
        if (alive) setState({ closest, open: list.filter((c) => !c.joined && !c.isQuest).length });
      } catch { if (alive) setState(null); }
    })();
    return () => { alive = false; };
  }, []);

  const c = state?.closest ?? null;
  const done = c ? Math.min(c.progress ?? 0, c.target) : 0;
  const left = c ? daysLeft(c.endsOn) : 0;
  const when = left <= 0 ? t('Ends today') : left === 1 ? t('1 day left') : `${left} ${t('days left')}`;
  return (
    <button type="button" className="mb-ch" onClick={onOpen}
      aria-label={c ? `${t('Challenges')}, ${c.title}, ${done} ${t('of')} ${c.target}, ${when}` : t('Challenges')}>
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Trophy size={15} weight="bold" /></span>{t('Challenges')}</span>
      {c ? <>
        <span className="mb-ch-ring" style={{ ['--p' as string]: `${Math.round((done / Math.max(1, c.target)) * 100)}%` }} aria-hidden="true">
          <b className="tabular-nums">{done}</b><small>{t('of')} {c.target}</small>
        </span>
        <span className="mb-ch-copy">
          <b>{c.title}</b>
          <small>{when}{c.rewardPoints > 0 ? ` · +${c.rewardPoints}` : ''}</small>
        </span>
      </> : <span className="mb-ch-copy mb-ch-empty">
        <b>{state === undefined ? t('Loading') : state === null ? t('Could not load') : state.open > 0 ? `${state.open} ${t('open to join')}` : t('No challenges now')}</b>
        {state && state.open > 0 && <small>{t('Join one')}</small>}
      </span>}
    </button>
  );
}

export function RewardsWidget({ onOpen, onChallenges, current }: Props & { onChallenges: () => void }) {
  const t = useT();
  const app = useGymApp();
  const unit = app?.pointsNameShort ?? 'points';
  const challenges = moduleOn(app, 'engagement');
  const [state, setState] = useState<{ balance: number; target: Reward | null; saving: boolean; any: boolean } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('signed out');
        const [balance, savingId, rewards] = await Promise.all([getBalance(id), getSavingFor(id), listRewards()]);
        const saved = savingId ? rewards.find((r) => r.id === savingId) ?? null : null;
        const next = [...rewards].sort((a, b) => a.costPoints - b.costPoints).find((r) => r.costPoints > balance) ?? null;
        if (alive) setState({ balance, target: saved ?? next, saving: !!saved, any: rewards.length > 0 });
      } catch { if (alive) setState(null); }
    })();
    return () => { alive = false; };
  }, []);

  const target = state?.target ?? null;
  const left = target && state ? Math.max(0, target.costPoints - state.balance) : 0;
  const fill = target && state ? Math.min(100, Math.round((state.balance / Math.max(1, target.costPoints)) * 100)) : 0;
  return (
    <div data-more-row className="mb-rewards" data-split={challenges ? '' : undefined}>
      <button type="button" className="mb-rewards-main" onClick={onOpen} aria-current={current ? 'page' : undefined}
        aria-label={`${t('Rewards')}${state ? `, ${state.balance} ${unit}` : ''}`}>
        <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Gift size={15} weight="bold" /></span>{t('Rewards')}</span>
        <span className="mb-rewards-row">
          <strong>{state ? <CountNumber value={state.balance} /> : '·'}</strong>
          <small>{unit}</small>
        </span>
        {target ? <span className="mb-rewards-bar">
          <span className="mb-rewards-goal"><small>{state?.saving ? t('Saving for') : t('Next reward')}</small> <b>{target.name}</b></span>
          <i style={{ ['--fill' as string]: `${fill}%` }} aria-hidden="true" />
          <small>{left > 0 ? `${left.toLocaleString('en-PH')} ${t('to go')}` : t('You can get it')}</small>
        </span> : <small className="mb-rewards-note">
          {state === undefined ? t('Loading') : state === null ? t('Could not load') : state.any ? t('You can get every reward') : t('No rewards yet')}
        </small>}
      </button>
      {challenges && <ChallengeHalf onOpen={onChallenges} />}
    </div>
  );
}

/** shelf: Today's full width card (owner, 2026-12-07): the newest reel as a 9:16 poster, the next ones as thumbnails. */
export function ReelWidget({ onOpen, current, wide, shelf, onExplore }: Props & { shelf?: boolean; onExplore?: () => void }) {
  const t = useT();
  const [reels, setReels] = useState<Reel[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void listReels().then((r) => { if (alive) setReels(r); }, () => { if (alive) setReels(null); });
    return () => { alive = false; };
  }, []);
  const first = reels?.[0];
  if (shelf && first && reels) {
    const next = reels.slice(1, 4);
    const more = reels.length - 1 - next.length;
    return (
      <div className="rs-wrap" data-wide="">
      <button type="button" data-more-row className="mb-reel rs-shelf" data-wide="" data-cover={first.cover ? '' : undefined} onClick={onOpen}
        aria-label={`${t('Reels')}, ${reels.length}. ${t('Newest')}: ${first.title}`}>
        <span className="rs-poster" aria-hidden="true">
          <ReelCover reel={first} />
          <span className="rs-play"><Play size={18} weight="fill" /></span>
        </span>
        <span className="rs-side">
          <span className="mb-reel-pill"><FilmSlate size={14} weight="bold" aria-hidden="true" />{t('Reels')}{reels.length > 1 && <b>{reels.length}</b>}</span>
          <span className="rs-copy">
            <small>{t('Newest')}{first.author ? ` · ${first.author}` : ''}</small>
            <strong>{first.title}</strong>
          </span>
          <span className="rs-foot">
            {next.length > 0 && <span className="rs-next" aria-hidden="true">
              {next.map((r) => <span key={r.id} className="rs-thumb"><ReelCover reel={r} /></span>)}
              {more > 0 && <span className="rs-more">+{more}</span>}
            </span>}
            <span className="rs-watch"><Play size={13} weight="fill" aria-hidden="true" />{t('Watch')}</span>
          </span>
        </span>
      </button>
      {onExplore && <button type="button" className="rs-notch-btn" onClick={onExplore} aria-label={t('Explore')}>
        <ArrowUpRight size={20} weight="bold" aria-hidden="true" /></button>}
      </div>
    );
  }
  return (
    <button type="button" data-more-row className="mb-reel" data-wide={wide || undefined} data-cover={first?.cover ? '' : undefined} onClick={onOpen}
      aria-current={current ? 'page' : undefined} aria-label={`${t('Reels')}${first ? `, ${t('newest')}: ${first.title}` : ''}`}>
      {first && <span className="mb-reel-art" aria-hidden="true"><ReelCover reel={first} /></span>}
      <span className="mb-reel-top">
        <span className="mb-reel-pill"><FilmSlate size={14} weight="bold" aria-hidden="true" />{t('Reels')}
          {reels && reels.length > 1 && <b>{reels.length}</b>}</span>
        {first && <span className="mb-reel-play" aria-hidden="true"><Play size={14} weight="fill" /></span>}
      </span>
      {first ? <span className="mb-reel-copy">
        <small>{t('Newest')}{first.author ? ` · ${first.author}` : ''}</small>
        <strong>{first.title}</strong>
      </span> : <small className="mb-reel-note">{reels === undefined ? t('Loading') : reels === null ? t('Could not load') : t('No videos yet')}</small>}
    </button>
  );
}

export function ChatWidget({ onOpen, current, wide }: Props) {
  const t = useT();
  const [unread, setUnread] = useState<number | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    // chatUnread reads 0 on a failed read, as the badge does: a chat count is never worth an error here.
    void chatUnread().then((n) => { if (alive) setUnread(n); });
    return () => { alive = false; };
  }, []);
  return (
    <button type="button" data-more-row className="mb-count mb-chat" data-wide={wide || undefined} data-live={unread ? '' : undefined} data-tone="primary" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={`${t('Gym chat')}${unread != null ? `, ${unread} ${t('unread')}` : ''}`}>
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><ChatsCircle size={15} weight="bold" /></span>{t('Gym chat')}</span>
      <strong>{unread ?? '·'}</strong>
      <small>{unread === undefined ? t('Loading') : unread === 0 ? t('All caught up') : t('unread')}</small>
    </button>
  );
}

export function InviteWidget({ onOpen, current, compact }: SlimProps) {
  const t = useT();
  const unit = useGymApp()?.pointsNameShort ?? 'points';
  const [state, setState] = useState<{ joined: number; points: number | null; desk: string | null } | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [list, terms] = await Promise.all([myReferrals(), referralTerms().catch(() => null)]);
      if (alive) setState({ joined: list.filter((r) => r.status !== 'void').length, points: terms?.referrer ?? null, desk: terms?.deskReferrer ?? null });
    })();
    return () => { alive = false; };
  }, []);
  const reward = state?.points ? `${state.points} ${unit} ${t('a friend')}` : state?.desk ?? null;
  if (compact) return (
    <button type="button" data-more-row className="mb-count" data-tone="secondary" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={`${t('Invite a friend')}${state ? `, ${state.joined} ${t('joined')}` : ''}`}>
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><UserPlus size={15} weight="bold" /></span>{t('Invite a friend')}</span>
      <strong>{state ? state.joined : '·'}</strong>
      <small>{state ? t('friends joined') : t('Loading')}</small>
    </button>
  );
  return (
    <button type="button" data-more-row className="mb-invite" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={`${t('Invite a friend')}${state ? `, ${state.joined} ${t('joined')}` : ''}`}>
      <span className="mb-invite-icon" aria-hidden="true"><UserPlus size={20} weight="bold" /></span>
      <span className="mb-invite-copy">
        <strong>{t('Invite a friend')}</strong>
        <small>{reward ? `${t('You get')} ${reward}` : t('Share your gym')}</small>
      </span>
      {state && <span className="mb-invite-count"><strong>{state.joined}</strong><small>{t('joined')}</small></span>}
    </button>
  );
}
