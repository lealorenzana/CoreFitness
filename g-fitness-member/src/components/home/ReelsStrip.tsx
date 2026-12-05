import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaretRight, Play } from '@phosphor-icons/react';
import { ReelCover } from '../reels/ReelPlayer';
import { listReels, type Reel } from '../../lib/api/reels';
import { useGymApp } from '../../hooks/useGymApp';
import { moduleOn } from '../../lib/gymApp';
import { useT } from '../../lib/i18n';

/** At most this many tiles on Today; the rest are on the Reels screen. */
const MAX_TILES = 8;

/**
 * Today's line of the gym's reels (0245): small 9:16 tiles, the newest first,
 * then See all into the player. **Renders nothing** while the gym has reels off,
 * has none, or the read failed — it is an extra on Today, read in its own effect
 * so it never holds the day up.
 */
export default function ReelsStrip() {
  const t = useT();
  const navigate = useNavigate();
  const app = useGymApp();
  // Only once the gym is known: an unknown module reads as on, and that is no reason to ask.
  const on = app ? moduleOn(app, 'reels') : false;
  const [reels, setReels] = useState<Reel[] | null>(null);

  useEffect(() => {
    if (!on) return;
    let alive = true;
    void (async () => {
      const list = await listReels().catch(() => null);
      if (alive) setReels(list);
    })();
    return () => { alive = false; };
  }, [on]);

  if (!on || !reels || reels.length === 0) return null;
  const [first, ...rest] = reels.slice(0, MAX_TILES);
  const open = (r: Reel) => navigate(`/member/reels?reel=${encodeURIComponent(r.id)}`);

  // From your gym (owner, 2026-12-05): the newest reel as one poster, the rest in a row that snaps under it.
  return (
    <div aria-label={t('Reels')} data-today-reels className="fyg-reels">
      <button type="button" data-reel-tile-id={first.id} className="fyg-poster noc-press-soft" onClick={() => open(first)} aria-label={first.title}>
        <span className="fyg-poster-art"><ReelCover reel={first} /></span>
        <span className="fyg-poster-play" aria-hidden="true"><Play size={22} weight="fill" /></span>
        <span className="fyg-poster-copy on-fill">
          <small>{t('Newest')}{first.author ? ` · ${first.author}` : ''}</small>
          <strong>{first.title}</strong>
        </span>
      </button>
      {rest.length > 0 && <>
        <div className="fyg-row-head"><h3>{t('More reels')}</h3>
          <button type="button" className="fyg-link" onClick={() => navigate('/member/reels')}>
            {t('See all')} {reels.length}<CaretRight size={13} weight="bold" aria-hidden="true" /></button></div>
        <div className="fyg-rail">
          {rest.map((r) => (
            <button key={r.id} type="button" data-reel-tile-id={r.id} className="fyg-reel noc-press-soft" onClick={() => open(r)} aria-label={r.title}>
              <span className="fyg-reel-art"><ReelCover reel={r} /></span>
              <span className="fyg-reel-title">{r.title}</span>
            </button>
          ))}
        </div>
      </>}
    </div>
  );
}
