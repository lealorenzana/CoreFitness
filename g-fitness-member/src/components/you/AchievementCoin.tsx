import type { CSSProperties } from 'react';
import { LockKeyhole, type LucideIcon } from 'lucide-react';
import { tierStyle, type AchievementDef } from '../../data/achievements';
import './achievement-coin.css';

const EDGE_LAYERS = Array.from({ length: 15 }, (_, index) => index);

export function Coin({ icon: Icon, metal, spin = false, size }: { icon: LucideIcon; metal: string; spin?: boolean; size?: number }) {
  return (
    <span className="trophy-coin" data-spin={spin || undefined} aria-hidden="true" style={{ '--coin-metal': metal, '--coin-size': size ? size + 'px' : undefined } as CSSProperties}>
      <span className="trophy-coin-spin">
        {EDGE_LAYERS.map(index => (
          <i key={index} className="trophy-coin-edge" style={{ '--edge-position': index / (EDGE_LAYERS.length - 1) - .5 } as CSSProperties} />
        ))}
        <span className="trophy-coin-face"><Icon strokeWidth={2.1} /></span>
        <span className="trophy-coin-face trophy-coin-back"><Icon strokeWidth={2.1} /></span>
      </span>
    </span>
  );
}

// eslint-disable-next-line react-refresh/only-export-components -- a helper shared with this component; only hot reload in development is affected
export function achievementMetal(def: AchievementDef, earned: boolean) {
  const tier = `var(--reward-${def.tier}, ${tierStyle(def.tier).ring})`;
  return earned ? tier : def.secret ? '#677287' : `color-mix(in srgb, ${tier} 48%, #677287)`;
}

export function AchievementCoin({ def, earned, size, spin }: { def: AchievementDef; earned: boolean; size?: number; spin?: boolean }) {
  const hidden = def.secret && !earned;
  const metal = achievementMetal(def, earned);
  return <Coin icon={hidden ? LockKeyhole : def.icon} metal={metal} size={size} spin={spin} />;
}
