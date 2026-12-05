import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowCounterClockwise, CaretLeft, CaretRight, Gift, PushPin, Star, Storefront } from '@phosphor-icons/react';
import { NocButton, ProgressBar } from '../ui/noc';
import { etaLabel } from '../../services/rewardsService';
import type { Reward } from '../../lib/api/points';
import './rewards-deck.css';

const untilWords = (ymd: string) => new Date(`${ymd}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

type Props = {
  rewards: Reward[];
  balance: number | null;
  targetId: string | null;
  openId: string | null;
  confirming: boolean;
  busy: string | null;
  mayRedeem: boolean;
  /** False before the saving-for column exists: no Save for this. */
  canPin: boolean;
  unit: string;
  perWeek: number | null;
  onOpen: (r: Reward | null) => void;
  onConfirm: (v: boolean) => void;
  onRedeem: (r: Reward) => void;
  onPin: (r: Reward | null) => void;
};

/**
 * Rewards as a coin track and a swipe deck (owner, 2026-12-05). The track runs from 0 to the dearest reward with
 * your coin at your balance; each reward is a stop, lit once you can afford it. The deck below holds one tile per
 * reward: swiping it moves the lit stop, tapping a stop brings its tile, and tapping a tile turns it over to its
 * details, Redeem and Save for this. Only the turned tile's back is drawn, so each button exists once.
 */
export default function RewardDeck(p: Props) {
  const { rewards, balance } = p;
  const deck = useRef<HTMLUListElement>(null);
  const [sel, setSel] = useState(0);
  const frame = useRef(0);

  const show = useCallback((i: number, smooth = true) => {
    const el = deck.current;
    const tile = el?.children[i] as HTMLElement | undefined;
    if (!el || !tile) return;
    setSel(i);
    el.scrollTo({ left: tile.offsetLeft - (el.clientWidth - tile.offsetWidth) / 2, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  // A reward opened from elsewhere on the page (Your target's Change) comes to the middle of the deck.
  useEffect(() => {
    if (!p.openId) return;
    const i = rewards.findIndex((r) => r.id === p.openId);
    if (i >= 0) show(i);
  }, [p.openId, rewards, show]);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const el = deck.current;
      if (!el) return;
      const mid = el.scrollLeft + el.clientWidth / 2;
      let best = 0;
      let gap = Infinity;
      Array.from(el.children).forEach((c, i) => {
        const t = c as HTMLElement;
        const d = Math.abs(t.offsetLeft + t.offsetWidth / 2 - mid);
        if (d < gap) { gap = d; best = i; }
      });
      setSel(best);
    });
  };

  const max = Math.max(1, ...rewards.map((r) => r.costPoints));
  const at = (v: number) => `${Math.min(100, Math.max(0, (v / max) * 100))}%`;
  const soldOut = (r: Reward) => r.stock != null && r.stock <= 0;
  const current = rewards[sel] ?? rewards[0];
  const all = balance != null && balance >= max;

  return (
    <div className="rw-deck-wrap">
      {/* ── The coin track ── */}
      <div className="rw-track" role="group" aria-label={`Rewards by cost, from 0 to ${max.toLocaleString()} ${p.unit}`}>
        <div className="rw-track-rail">
          <span className="rw-track-line" aria-hidden><i style={{ width: at(balance ?? 0) }} /></span>
          {rewards.map((r, i) => {
            const can = balance != null && balance >= r.costPoints && !soldOut(r);
            return (
              <button key={r.id} type="button" className="rw-stop" style={{ left: at(r.costPoints) }}
                data-can={can || undefined} aria-current={i === sel ? 'true' : undefined}
                aria-label={`${r.costPoints.toLocaleString()} ${p.unit}${can ? ', you can get it' : ''}`}
                onClick={() => show(i)} />
            );
          })}
          {balance != null && (
            <span className="rw-track-coin" style={{ left: at(balance) }} aria-hidden>
              <i />
            </span>
          )}
        </div>
        <div className="rw-track-scale" aria-hidden>
          <span>0</span>
          <span className="rw-track-note">
            {balance == null ? '' : all ? 'You can get every reward' : `You · ${balance.toLocaleString()}`}
          </span>
          <span>{max.toLocaleString()}</span>
        </div>
      </div>

      {/* ── The deck ── */}
      <ul ref={deck} className="rw-deck" onScroll={onScroll} aria-label="Rewards">
        {rewards.map((r, i) => {
          const out = soldOut(r);
          const can = balance != null && balance >= r.costPoints && !out;
          const open = p.openId === r.id;
          const pinned = p.targetId === r.id;
          const left = balance != null ? r.costPoints - balance : null;
          const eta = balance != null ? etaLabel(r.costPoints, balance, p.perWeek) : null;
          return (
            <li key={r.id} className="rw-tile" data-open={open || undefined} data-can={can || undefined} data-out={out || undefined}
              aria-current={i === sel ? 'true' : undefined}>
              <div className="rw-flip">
                <button type="button" className="rw-front" inert={open} aria-expanded={open}
                  onClick={() => { show(i); p.onConfirm(false); p.onOpen(r); }}>
                  <span className="rw-photo" aria-hidden>
                    {r.imageUrl ? <img src={r.imageUrl} alt="" loading="lazy" /> : <Gift size={46} weight="duotone" />}
                  </span>
                  <span className="rw-price"><i className="rw-mini-coin" aria-hidden />{r.costPoints.toLocaleString()}</span>
                  {r.featured && <span className="rw-feat"><Star size={12} weight="fill" aria-hidden /> Featured</span>}
                  <span className="rw-front-copy">
                    <b>{r.name}</b>
                    {(r.category || pinned) && (
                      <small>{pinned ? <><PushPin size={11} weight="fill" aria-hidden /> Your target{r.category ? ` · ${r.category}` : ''}</> : r.category}</small>
                    )}
                    <span className="rw-state">
                      {out ? 'Sold out' : can ? 'You can get this' : left != null ? `${left.toLocaleString()} to go` : ''}
                      {!out && r.stock != null && r.stock <= 5 ? ` · ${r.stock} left` : ''}
                    </span>
                    {!out && balance != null && !can && <ProgressBar style={{ height: 4 }} fraction={balance / r.costPoints} />}
                  </span>
                  <span className="rw-hint" aria-hidden>Tap to turn</span>
                </button>

                <div className="rw-back" inert={!open} role="region" aria-label={`${r.name} details`}>
                  {open && (
                    <>
                      <p className="rw-back-name">{r.name}</p>
                      <p className="rw-back-cost"><i className="rw-mini-coin" aria-hidden />{r.costPoints.toLocaleString()} {p.unit}</p>
                      {/* Confirming needs the tile's room for the promise and Yes, so the details step aside. */}
                      {!p.confirming && r.description && <p className="rw-back-text">{r.description}</p>}
                      {!p.confirming && (r.availableUntil || r.perMemberMonthly || r.stock != null) && (
                        <ul className="rw-back-facts">
                          {r.availableUntil && <li>Until {untilWords(r.availableUntil)}</li>}
                          {r.perMemberMonthly && <li>Up to {r.perMemberMonthly} a month each</li>}
                          {r.stock != null && <li>{out ? 'Sold out' : `${r.stock} left`}</li>}
                        </ul>
                      )}
                      {balance != null && (
                        <div className="rw-back-progress">
                          <ProgressBar fraction={Math.min(1, balance / r.costPoints)} />
                          <small>
                            {balance >= r.costPoints
                              ? `You have ${balance.toLocaleString()}. ${(balance - r.costPoints).toLocaleString()} left after this.`
                              : `${balance.toLocaleString()} of ${r.costPoints.toLocaleString()}${eta ? ` · ${eta}` : ''}`}
                          </small>
                        </div>
                      )}
                      {p.confirming && (
                        <p className="rw-back-text">
                          The {p.unit} are set aside now. The gym approves it, then you collect it at the front desk. If they
                          decline, your {p.unit} come back.
                        </p>
                      )}
                      <div className="rw-back-actions">
                        {p.confirming ? (
                          <NocButton variant="fill" className="w-full" disabled={p.busy === r.id}
                            icon={<Storefront size={16} />} onClick={() => p.onRedeem(r)}>
                            {p.busy === r.id ? 'Requesting…' : `Yes, spend ${r.costPoints.toLocaleString()} ${p.unit}`}
                          </NocButton>
                        ) : (
                          <NocButton variant="action" className="w-full" disabled={!p.mayRedeem || out || !(balance != null && balance >= r.costPoints)}
                            onClick={() => p.onConfirm(true)}>
                            {!p.mayRedeem ? 'Spending is not on your plan' : out ? 'Sold out'
                              : balance != null && balance >= r.costPoints ? 'Redeem' : `${(r.costPoints - (balance ?? 0)).toLocaleString()} more ${p.unit} needed`}
                          </NocButton>
                        )}
                        {p.canPin && !out && !p.confirming && (
                          <NocButton variant="ghost" className="w-full" disabled={p.busy === 'pin'}
                            icon={<PushPin size={15} weight={pinned ? 'fill' : 'regular'} />}
                            onClick={() => p.onPin(pinned ? null : r)}>
                            {pinned ? 'Stop saving for this' : 'Save for this'}
                          </NocButton>
                        )}
                        <button type="button" className="rw-turn" onClick={() => { p.onConfirm(false); p.onOpen(null); }}>
                          <ArrowCounterClockwise size={14} aria-hidden /> Turn back
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {rewards.length > 1 && (
        <div className="rw-pager">
          <button type="button" aria-label="Previous reward" disabled={sel === 0} onClick={() => show(sel - 1)}><CaretLeft size={16} /></button>
          <span aria-live="polite">{current ? `${sel + 1} of ${rewards.length} · ${current.name}` : ''}</span>
          <button type="button" aria-label="Next reward" disabled={sel >= rewards.length - 1} onClick={() => show(sel + 1)}><CaretRight size={16} /></button>
        </div>
      )}
    </div>
  );
}
