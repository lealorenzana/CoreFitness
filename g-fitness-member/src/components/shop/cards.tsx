import { createElement, useRef, useState, type ReactNode } from 'react';
import { ZoomImg } from '../ui/PhotoViewer';
import { kindIcon, tint } from './shopArt';
import './shop.css';

/** The product's own photo filling its box (owner 2026-12-06; admin frames it square; taps open it big), or an icon for what it is on a tile in the gym's colours. */
export function ProductArt({ photo, category, name, k, size = 24 }: { photo: string | null; category: string; name: string; k: number; size?: number }) {
  if (photo) return <span className="shop-art" data-product-photo><ZoomImg src={photo} alt="" label={name} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /></span>;
  return (
    <span aria-hidden className="shop-art more-tile shop-tile" data-product-tile style={{ ['--k' as string]: tint(k) }}>
      {createElement(kindIcon(category), { size, weight: 'duotone' })}
      {/* The same mark, large and faint in the corner, so a photo-less product still fills its side. */}
      {createElement(kindIcon(category), { size: 150, weight: 'thin', className: 'shop-art__ghost' })}
    </span>
  );
}

/** One card in the owner's reference style (2026-12-06): a big figure, a name in the gym's colour, art on the right. */
export function ShopCard({ figure, name, sub, foot, art, dim, tag, square }: {
  figure: ReactNode; name: string; sub?: ReactNode; foot?: ReactNode; art: ReactNode; dim?: boolean; tag?: ReactNode;
  /** A product: the photo side is a square, so a square photo fills it whole. */
  square?: boolean;
}) {
  return (
    <div className="shop-card" data-dim={dim || undefined} data-square={square || undefined}>
      <div className="shop-card__body">
        <span className="shop-card__figure">{figure}</span>
        <span className="shop-card__name">{name}</span>
        {sub && <span className="shop-card__sub">{sub}</span>}
        {foot && <div className="shop-card__foot">{foot}</div>}
      </div>
      {art}
      {tag && <span className="shop-card__tag">{tag}</span>}
    </div>
  );
}

/** A row of cards you swipe sideways, with a dot for each and the one in view marked. */
export function SwipeRow({ children }: { children: ReactNode[] }) {
  const [at, setAt] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const show = (i: number) => {
    const el = row.current; const card = el?.children[i] as HTMLElement | undefined;
    if (el && card) el.scrollTo({ left: card.offsetLeft - el.offsetLeft, behavior: 'smooth' });
  };
  return (
    <>
      <div className="shop-row" ref={row} onScroll={(e) => {
        const el = e.currentTarget; const card = el.firstElementChild as HTMLElement | null;
        if (card) setAt(Math.round(el.scrollLeft / (card.offsetWidth + 12)));
      }}>
        {children}
      </div>
      {children.length > 1 && (
        <div className="shop-dots">
          {children.map((_, i) => (
            <button key={i} type="button" aria-label={`Card ${i + 1} of ${children.length}`} aria-current={i === at || undefined} onClick={() => show(i)}>
              <span data-on={i === at || undefined} />
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Cards stacked like a wallet: the front one whole, the rest peeking above it. Tapping a peeking card brings it
 * forward. `labels` names each card for the button that does that.
 */
export function Deck({ items, labels }: { items: { key: string; card: ReactNode }[]; labels: string[] }) {
  const [front, setFront] = useState(0);
  const f = Math.min(front, items.length - 1);
  const order = [...items.map((it, i) => ({ ...it, i })).filter((it) => it.i !== f), { ...items[f], i: f }];
  return (
    <div className="shop-deck">
      {order.map((it, n) => (
        <div key={it.key} className="shop-deck__slot" data-back={n < order.length - 1 || undefined}>
          {/* A card behind is out of reach until it comes forward, so its buttons are too. */}
          <div inert={n < order.length - 1}>{it.card}</div>
          {n < order.length - 1 && (
            <button type="button" className="shop-deck__peek" aria-label={`Show ${labels[it.i]}`} onClick={() => setFront(it.i)} />
          )}
        </div>
      ))}
    </div>
  );
}

/** A product as the shelves draw it: what every layout below needs. */
export interface Shelved { key: string; name: string; price: string; sub?: string; art: ReactNode; action?: ReactNode; tag?: ReactNode; dim?: boolean }

/** The coach's pick, large: the whole photo on top, their note as a quote, then price and Add. */
export function Spotlight({ p, note, coach }: { p: Shelved; note: string | null; coach: string | null }) {
  return (
    <article className="shop-spot" data-dim={p.dim || undefined}>
      <div className="shop-spot__art">{p.art}{p.tag && <span className="shop-card__tag">{p.tag}</span>}</div>
      <div className="shop-spot__body">
        {note && <p className="shop-spot__quote">{note}</p>}
        {coach && <p className="shop-spot__coach">{coach}, your coach</p>}
        <div className="shop-spot__foot">
          <div className="min-w-0">
            <p className="shop-card__name">{p.name}</p>
            <p className="shop-spot__price">{p.price}</p>
          </div>
          {p.action}
        </div>
      </div>
    </article>
  );
}

/** Two columns of photo tiles: the whole photo on top, the name, the price and Add under it. */
export function GridShelf({ items }: { items: Shelved[] }) {
  return (
    <div className="shop-grid">
      {items.map((p) => (
        <article key={p.key} className="shop-tile2" data-dim={p.dim || undefined}>
          <div className="shop-tile2__art">{p.art}{p.tag && <span className="shop-card__tag">{p.tag}</span>}</div>
          <p className="shop-tile2__name">{p.name}</p>
          {p.sub && <p className="shop-card__sub" style={{ WebkitLineClamp: 1 }}>{p.sub}</p>}
          <div className="shop-tile2__foot"><span className="shop-tile2__price">{p.price}</span>{p.action}</div>
        </article>
      ))}
    </div>
  );
}

/** A long shelf as a compact list: a small photo, the name and price, Add on the right. */
export function ListShelf({ items }: { items: Shelved[] }) {
  return (
    <div className="shop-list">
      {items.map((p) => (
        <div key={p.key} className="shop-line" data-dim={p.dim || undefined}>
          <span className="shop-line__art">{p.art}</span>
          <span className="min-w-0 flex-1">
            <span className="shop-line__name">{p.name}</span>
            <span className="shop-line__meta">{p.price}{p.sub ? ` · ${p.sub}` : ''}</span>
            {p.tag}
          </span>
          {p.action}
        </div>
      ))}
    </div>
  );
}

/**
 * The header band's drawing (owner 2026-12-06, "counter shelves"): two shelves on the right with a bottle, a tub, a
 * ticket, a shirt and a dumbbell standing on them, in the gym's two colours. Decoration only.
 */
export function CounterShelves() {
  const a = 'var(--color-primary)'; const b = 'var(--color-secondary)';
  const soft = 'color-mix(in srgb, var(--color-primary) 55%, var(--shop-head-bg))';
  return (
    <svg className="shop-shelves" viewBox="0 0 170 124" aria-hidden>
      <g className="shop-shelves__item" style={{ ['--i' as string]: 0 }}>
        <rect x="18" y="9" width="10" height="5" rx="1.5" fill={b} /><rect x="19" y="13" width="8" height="9" rx="2" fill={a} />
        <rect x="14" y="21" width="18" height="35" rx="5" fill={a} /><rect x="14" y="32" width="18" height="10" fill={soft} />
      </g>
      <g className="shop-shelves__item" style={{ ['--i' as string]: 1 }}>
        <rect x="42" y="24" width="34" height="8" rx="3" fill={b} /><rect x="44" y="30" width="30" height="26" rx="6" fill={a} />
        <rect x="44" y="38" width="30" height="8" fill={soft} />
      </g>
      <g className="shop-shelves__item" style={{ ['--i' as string]: 2 }}>
        <rect x="86" y="34" width="40" height="22" rx="4" fill={b} />
        <circle cx="86" cy="45" r="4" fill="var(--shop-head-bg)" /><circle cx="126" cy="45" r="4" fill="var(--shop-head-bg)" />
        <rect x="96" y="43" width="20" height="3" rx="1.5" fill="var(--shop-head-bg)" />
      </g>
      <g className="shop-shelves__item" style={{ ['--i' as string]: 3 }}>
        <rect x="139" y="23" width="12" height="5" rx="1.5" fill={a} /><rect x="136" y="27" width="18" height="29" rx="4" fill={b} />
      </g>
      <g className="shop-shelves__item" style={{ ['--i' as string]: 4 }}>
        <path d="M18 78 L8 84 L12 94 L18 91 L18 116 L46 116 L46 91 L52 94 L56 84 L46 78 Q32 86 18 78 Z" fill={b} />
      </g>
      <g className="shop-shelves__item" style={{ ['--i' as string]: 5 }}>
        <rect x="64" y="104" width="44" height="5" rx="2" fill={soft} />
        <rect x="58" y="100" width="7" height="14" rx="2" fill={a} /><rect x="66" y="96" width="8" height="20" rx="2" fill={a} />
        <rect x="98" y="96" width="8" height="20" rx="2" fill={a} /><rect x="107" y="100" width="7" height="14" rx="2" fill={a} />
      </g>
      <g className="shop-shelves__item" style={{ ['--i' as string]: 6 }}>
        <rect x="122" y="80" width="42" height="8" rx="3" fill={a} /><rect x="124" y="86" width="38" height="30" rx="7" fill={b} />
        <rect x="124" y="95" width="38" height="9" fill="color-mix(in srgb, var(--color-secondary) 55%, var(--shop-head-bg))" />
      </g>
      <rect x="0" y="56" width="170" height="3" rx="1.5" className="shop-shelves__board" />
      <rect x="0" y="116" width="170" height="3" rx="1.5" className="shop-shelves__board" />
    </svg>
  );
}
