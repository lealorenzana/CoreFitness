import { Trophy } from 'lucide-react';
import { tierStyle, type AchievementDef, type AchievementTier } from '../../data/achievements';
import { AchievementCoin } from './AchievementCoin';
import './trophy-board.css';

const TIERS: AchievementTier[] = ['bronze', 'silver', 'gold', 'platinum'];

/**
 * The trophy board (owner, 2026-12-07): the newest earned medal on a lit stage in the gym's colour,
 * the four tiers underneath. Shared by Account → Achievements and the Achievements page.
 */
export default function TrophyBoard({ badges, earned, latest, onOpen }: {
  /** Every badge in the gym's collection. */
  badges: AchievementDef[];
  /** Whether a badge is the member's. */
  earned: (def: AchievementDef) => boolean;
  /** The newest earned badge, if any, and when. */
  latest?: { def: AchievementDef; on: string };
  onOpen?: (def: AchievementDef) => void;
}) {
  const got = badges.filter(earned).length;
  return (
    <section className="gb-board" aria-label="Your trophy board">
      <p className="gb-board-title">Trophy board</p>
      <p className="gb-board-sub">{got} of {badges.length} badges earned</p>
      {latest ? (
        <button type="button" className="gb-stage" onClick={() => onOpen?.(latest.def)} aria-label={`${latest.def.title}, earned ${latest.on}`}>
          <span className="gb-halo" aria-hidden />
          <AchievementCoin def={latest.def} earned size={124} spin />
          <span className="gb-stage-tag">Latest · {latest.def.title}</span>
        </button>
      ) : (
        <div className="gb-stage gb-stage-empty">
          <span className="gb-halo" aria-hidden />
          <Trophy size={64} strokeWidth={1.4} aria-hidden />
          <span className="gb-stage-tag">Your first badge goes here</span>
        </div>
      )}
      <div className="gb-tiers">
        {TIERS.map((t) => {
          const total = badges.filter((a) => a.tier === t).length;
          if (total === 0) return null;
          const have = badges.filter((a) => a.tier === t && earned(a)).length;
          return (
            <span key={t} className="gb-tier" data-tier={t}>
              <i style={{ background: tierStyle(t).ring }}><Trophy size={18} aria-hidden /></i>
              <b>{have}/{total}</b>
              <small>{tierStyle(t).label}</small>
            </span>
          );
        })}
      </div>
    </section>
  );
}
