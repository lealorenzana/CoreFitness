import type { CSSProperties } from 'react';
import GymMark from '../ui/GymMark';
import './today-hero-coin.css';

// Thin discs stacked between the two faces give the coin a solid edge as it turns.
const EDGE = Array.from({ length: 24 }, (_, i) => i);

/**
 * Today's hero art (owner, 2026-12-05: "sick and tired of the mascot"): the gym's own logo struck on a coin that
 * turns a full circle, in CSS 3D. The metal is the gym's colour, so every gym's coin is its own. With no logo the
 * coin carries the gym's initial (GymMark). Reduced motion leaves it still, turned a little to show its depth.
 */
export default function TodayHeroCoin({ gym }: { gym: { gymName: string; logoUrl?: string | null } | null }) {
  const mark = gym ? <GymMark name={gym.gymName} logoUrl={gym.logoUrl} size={150} accent="#ffffff" /> : null;
  return (
    <div className="today-coin" data-today-coin aria-hidden="true">
      <div className="today-coin-spin">
        {EDGE.map((i) => <i key={i} className="today-coin-edge" style={{ '--i': i } as CSSProperties} />)}
        <span className="today-coin-face is-front"><span className="today-coin-mark">{mark}</span></span>
        <span className="today-coin-face is-back"><span className="today-coin-mark">{mark}</span></span>
      </div>
      <span className="today-coin-shadow" />
    </div>
  );
}
