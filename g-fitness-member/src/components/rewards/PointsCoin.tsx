import { useState } from 'react';
import './rewards-deck.css';

/**
 * The points coin at the head of Rewards (owner, 2026-12-05): the gym's second colour with the first letter of its
 * points name stamped on it. It turns now and then and spins when tapped. The stamp is CSS content, so the page's
 * words read the same with or without it.
 */
export default function PointsCoin({ name }: { name: string }) {
  const [spin, setSpin] = useState<'a' | 'b' | null>(null);
  const stamp = (name.trim()[0] ?? 'P').toUpperCase();
  return (
    <button type="button" className="rw-coin" aria-label={`Spin the ${name} coin`}
      onClick={() => setSpin((s) => (s === 'a' ? 'b' : 'a'))}>
      <span className="rw-coin-face" data-stamp={stamp} data-spin={spin ?? undefined}
        onAnimationEnd={(e) => { if (e.animationName.startsWith('rw-spin')) setSpin(null); }} />
    </button>
  );
}
