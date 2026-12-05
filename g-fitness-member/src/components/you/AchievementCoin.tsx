import type { CSSProperties } from 'react';
import { LockKeyhole, TrendingUp, type LucideIcon } from 'lucide-react';
import { ACHIEVEMENT_ICONS, tierStyle, type AchievementDef } from '../../data/achievements';
import './achievement-coin.css';

const EDGE_LAYERS = Array.from({ length: 15 }, (_, index) => index);

// Column order of the 16px tiles in achievement-pixels.png.
const PIXEL_SOURCE: Record<string, LucideIcon> = { ...ACHIEVEMENT_ICONS, LockKeyhole, TrendingUp };
const PIXEL_ICONS = (
  'Award CalendarCheck CalendarHeart ClipboardList Crown Dumbbell Flame Footprints Gem Gift ' +
  'GraduationCap Handshake Heart HeartHandshake Medal Moon Mountain PartyPopper Repeat Rocket Ruler ' +
  'Shapes Shield Smile Sparkles Star Sunrise Swords Target ThumbsUp Timer Trophy UserCheck Users Zap LockKeyhole TrendingUp'
).split(' ').map(name => PIXEL_SOURCE[name]);

export function PixelIcon({ icon }: { icon: LucideIcon }) {
  const position = Math.max(0, PIXEL_ICONS.indexOf(icon));
  return <span className="trophy-pixel-icon" aria-hidden="true" style={{
    backgroundSize: `${PIXEL_ICONS.length * 100}% 100%`,
    backgroundPositionX: `${position * 100 / (PIXEL_ICONS.length - 1)}%`,
  }} />;
}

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

export function achievementMetal(def: AchievementDef, earned: boolean) {
  const tier = tierStyle(def.tier).ring;
  return earned ? tier : def.secret ? '#677287' : `color-mix(in srgb, ${tier} 48%, #677287)`;
}

export function AchievementCoin({ def, earned, size, spin }: { def: AchievementDef; earned: boolean; size?: number; spin?: boolean }) {
  const hidden = def.secret && !earned;
  const metal = achievementMetal(def, earned);
  return <Coin icon={hidden ? LockKeyhole : def.icon} metal={metal} size={size} spin={spin} />;
}
