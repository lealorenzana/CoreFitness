import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { CaretRight, type Icon } from '@phosphor-icons/react';

/**
 * The Nocturne kit: the pieces every rebuilt member screen is made of.
 *
 * Nocturne's structure in Core Fitness colour (see the header of `index.css`),
 * and the colour roles are enforced **here**, by variant name, so a screen
 * cannot quietly invent a third meaning:
 *
 *   action     amber   something you can do next — book, renew, save, spend
 *   structure  violet  where you are, what you have — selection, progress, state
 *   ghost      neutral a secondary way out — "Chart", "Ask the assistant"
 *
 * Violet is never small text: text in a violet role uses `--color-primary-300`.
 *
 * Presentation only. Nothing here fetches, writes or decides a rule.
 */

type Tone = 'action' | 'structure' | 'muted';

const TONE_TEXT: Record<Tone, string> = {
  action: 'var(--color-secondary)',
  structure: 'var(--color-primary-300)',
  muted: 'var(--color-text-secondary)',
};

/** Small, spaced capitals. `mark` adds the 14×2 accent dash to the left. */
export function Eyebrow({
  children,
  mark,
  tone,
  className,
  style,
}: {
  children: ReactNode;
  mark?: boolean;
  /** Colour the text itself — for a live label like "Showing · Waist". */
  tone?: Tone;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <p className={cn('eyebrow flex items-center', className)}
      style={{ gap: 10, ...(tone ? { color: TONE_TEXT[tone] } : null), ...style }}>
      {mark && (
        <span aria-hidden className="flex-none" style={{
          width: 14, height: 2, borderRadius: 1,
          background: 'var(--color-primary)', boxShadow: '0 0 6px var(--color-primary)',
        }} />
      )}
      {children}
    </p>
  );
}

/** A section's heading: 17px title on the left, a quiet count or link on the right. */
export function SectionHead({ title, meta }: { title: ReactNode; meta?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between" style={{ gap: 12 }}>
      <h2 style={{ fontSize: 'var(--text-title)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
        {title}
      </h2>
      {meta != null && (
        <span className="flex-none" style={{ fontSize: 'var(--text-meta)', color: 'var(--color-text-muted)' }}>
          {meta}
        </span>
      )}
    </div>
  );
}

/**
 * The end of a preview list: "See all 12" and a caret, opening the list's own
 * page (2026-09-19, the user's rule). **A list never expands in place** — a
 * "Show 6 more" that stretched the screen pushed everything under it out of
 * reach; the full list gets a page with a title and Back.
 */
export function SeeAll({ label = 'See all', count, onClick }: { label?: string; count?: number; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full flex items-center justify-between noc-press-soft"
      style={{ minHeight: 44, marginTop: 4, padding: '10px 0', fontSize: 13.5, fontWeight: 600, color: 'var(--color-primary-300)' }}>
      <span>{label}{count != null ? ` · ${count}` : ''}</span>
      <CaretRight size={15} aria-hidden />
    </button>
  );
}

/**
 * A list row: optional gutter, title and meta, optional trailing action, and a
 * solid hairline beneath. Flat — no card. A list is rows on the page; a card
 * around each row was the "cards inside cards" that made screens read busy.
 *
 * The trailing action is **text in its role colour**, not a button inside a
 * button: the whole row is the target when `onClick` is set, and the word on
 * the right says what the tap does. A nested `<button>` would be invalid and
 * would eat the outer tap.
 */
export function LineRow({
  gutter,
  gutterWidth = 52,
  title,
  meta,
  action,
  actionTone = 'action',
  onClick,
  dim,
  last,
  icon: RowIcon,
  tone = 'info',
}: {
  /**
   * The kind of thing this row is, as a 38px tile before the text (redesign,
   * 2026-10-26): `mine` violet — yours, a state; `act` amber — something to do;
   * `info` grey — information.
   */
  icon?: Icon;
  tone?: 'mine' | 'act' | 'info';
  gutter?: ReactNode;
  gutterWidth?: number;
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  actionTone?: Tone;
  onClick?: () => void;
  /** Unavailable — a full class, a locked reward. Still readable, never below the text floor. */
  dim?: boolean;
  /** Omit the separator under the final row. */
  last?: boolean;
}) {
  const tile = tone === 'mine'
    ? { bg: 'var(--color-primary-light)', edge: 'color-mix(in srgb, var(--color-primary) 45%, transparent)', fg: 'var(--color-primary-300)' }
    : tone === 'act'
      ? { bg: 'var(--color-secondary-light)', edge: 'color-mix(in srgb, var(--color-secondary) 40%, transparent)', fg: 'var(--color-secondary-300)' }
      : { bg: 'var(--color-surface-raised)', edge: 'var(--color-hairline)', fg: 'var(--color-text-secondary)' };
  const body = (
    <>
      {RowIcon && (
        <span aria-hidden data-row-icon={tone} className="flex-none grid place-items-center" style={{
          width: 38, height: 38, borderRadius: 12, background: tile.bg, border: `1px solid ${tile.edge}`, color: tile.fg,
        }}>
          <RowIcon size={18} />
        </span>
      )}
      {gutter != null && (
        <span className="flex-none" style={{ width: gutterWidth, fontSize: 13, color: 'var(--color-text-muted)' }}>
          {gutter}
        </span>
      )}
      <span className="flex-1 min-w-0 block">
        <span className="block truncate" style={{
          fontSize: 14.5, fontWeight: 600, color: dim ? 'var(--color-text-muted)' : 'var(--color-text-primary)',
        }}>
          {title}
        </span>
        {meta != null && (
          <span className="block" style={{ fontSize: 12, color: 'var(--color-text-secondary)', marginTop: 2, lineHeight: 1.45 }}>
            {meta}
          </span>
        )}
      </span>
      {action != null && (
        <span className="flex-none" style={{ fontSize: 13, color: TONE_TEXT[actionTone] }}>{action}</span>
      )}
    </>
  );

  const rowStyle: CSSProperties = { gap: 12, padding: '13px 0' };
  return (
    <div>
      {onClick ? (
        <button onClick={onClick} className="w-full flex items-center text-left noc-row" style={rowStyle}>{body}</button>
      ) : (
        <div className="flex items-center" style={rowStyle}>{body}</div>
      )}
      {!last && <div className="hair" />}
    </div>
  );
}

/**
 * The one button shape: 46px, 8px radius, line and glow rather than a slab.
 *
 * `fill` is the solid amber slab, kept for the single most important action on
 * a screen when a line would undersell it (Renew on an expired membership).
 * Use it once per screen at most.
 */
export function NocButton({
  children,
  icon,
  variant = 'action',
  onClick,
  disabled,
  type = 'button',
  className,
  style,
}: {
  children: ReactNode;
  icon?: ReactNode;
  variant?: 'action' | 'fill' | 'structure' | 'ghost';
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
  style?: CSSProperties;
}) {
  const skin: CSSProperties =
    variant === 'fill'
      ? { background: 'var(--grad-action, var(--color-secondary))', color: 'var(--color-bg)', border: '1px solid var(--color-secondary)',
          boxShadow: '0 0 26px -8px var(--color-secondary)' }
      // Light mode (the owner, 2026-11-07): a solid fill with white words, not a white
      // inside with a glow — the --nb-* variables are set only under [data-mode="light"].
      : variant === 'action'
        ? { color: 'var(--nb-action-fg, var(--color-secondary))', border: '1px solid var(--color-secondary)',
            background: 'var(--nb-action-bg, color-mix(in srgb, var(--color-secondary) 8%, transparent))',
            boxShadow: 'var(--nb-action-shadow, 0 0 26px -10px var(--color-secondary))' }
        : variant === 'structure'
          ? { color: 'var(--nb-structure-fg, var(--color-primary-300))', border: '1px solid var(--nb-structure-line, var(--color-primary))',
              background: 'var(--nb-structure-bg, color-mix(in srgb, var(--color-primary) 12%, transparent))',
              boxShadow: 'var(--nb-structure-shadow, none)' }
          : { color: 'var(--color-text-secondary)', border: '1px solid var(--color-hairline)' };

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cn('flex items-center justify-center noc-press disabled:opacity-50 disabled:cursor-not-allowed', className)}
      style={{ height: 46, padding: '0 18px', whiteSpace: 'nowrap', borderRadius: 'var(--radius-btn)', gap: 7, fontSize: 14, fontWeight: 600, ...skin, ...style }}
    >
      {icon}
      {children}
    </button>
  );
}

/**
 * A 4px progress bar. **Renders nothing without a real fraction** — a bar is a
 * claim that there is a target, and a bar with no denominator is decoration
 * pretending to be a measurement (the same rule `RingStat` follows).
 */
export function ProgressBar({
  fraction,
  tone = 'structure',
  style,
  label = 'Progress',
}: {
  fraction: number | null | undefined;
  tone?: 'structure' | 'action';
  style?: CSSProperties;
  /** What a screen reader calls the bar (axe: a progress bar needs a name). */
  label?: string;
}) {
  if (fraction == null || !Number.isFinite(fraction)) return null;
  const pct = Math.max(0, Math.min(1, fraction));
  // A premium theme's gradient (0233) when the gym has one; its own colour otherwise.
  const fill = tone === 'action' ? 'var(--grad-action, var(--color-secondary))' : 'var(--grad-primary, var(--color-primary))';
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct * 100)}
      className="overflow-hidden" style={{ height: 4, borderRadius: 2, background: 'var(--color-surface-high)', ...style }}>
      {/* A 2% floor so "started" never renders as an empty track. */}
      {/* Grows in from the left — transform only, so the width stays the truth. */}
      <div className="noc-grow-x" style={{ width: `${Math.max(pct * 100, pct > 0 ? 2 : 0)}%`, height: '100%', background: fill,
        boxShadow: `0 0 12px ${fill}` }} />
    </div>
  );
}

/** A status marker: 12px, 4px radius, outlined in its role. */
export function StatusPill({ label, tone = 'structure' }: { label: string; tone?: Tone }) {
  return (
    <span className="inline-block whitespace-nowrap" style={{
      fontSize: 12, lineHeight: 1.4, padding: '1px 8px', borderRadius: 4,
      color: TONE_TEXT[tone],
      border: `1px solid ${tone === 'muted' ? 'var(--color-hairline)'
        : tone === 'action' ? 'color-mix(in srgb, var(--color-secondary) 55%, transparent)'
        : 'var(--color-primary-800)'}`,
    }}>
      {label}
    </span>
  );
}

/**
 * Text tabs with an underline: the Train filter, the Progress rail.
 * Selection is structure, so the underline is violet.
 *
 * A row wider than the screen scrolls sideways, and the selected tab is
 * scrolled into the row's view — only the row, never the page — so a tab
 * opened by link (Progress → Meals, the fifth) is not left cut off at the edge.
 */
export function TextTabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
  gap = 22,
}: {
  /** An optional icon sits before the label (Train's tabs). */
  tabs: { id: T; label: string; icon?: ReactNode }[];
  active: T;
  onChange: (id: T) => void;
  label: string;
  gap?: number;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = row.current;
    const on = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !on) return;
    const box = el.getBoundingClientRect();
    const tab = on.getBoundingClientRect();
    if (tab.right > box.right) el.scrollLeft += tab.right - box.right + 8;
    else if (tab.left < box.left) el.scrollLeft -= box.left - tab.left + 8;
  }, [active]);
  return (
    <div ref={row} role="tablist" aria-label={label} className="flex overflow-x-auto scrollbar-hide" style={{ gap, fontSize: 12.5 }}>
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            role="tab"
            aria-selected={on}
            tabIndex={on ? 0 : -1}
            onKeyDown={(event) => {
              const index = tabs.findIndex((item) => item.id === active);
              const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length
                : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length
                : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null;
              if (next !== null) {
                event.preventDefault(); onChange(tabs[next].id);
                row.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
              }
            }}
            onClick={() => onChange(t.id)}
            className="flex-none whitespace-nowrap relative noc-press"
            style={{
              paddingBottom: 7,
              color: on ? 'var(--color-text-primary)' : 'var(--color-text-secondary)',
              fontWeight: on ? 500 : 400,
            }}
          >
            <span className="inline-flex items-center" style={{ gap: 6 }}>
              {t.icon && <span aria-hidden className="inline-flex" style={{ color: on ? 'var(--color-primary-300)' : 'var(--color-text-muted)' }}>{t.icon}</span>}
              {t.label}
            </span>
            {/* The underline scales in from the left rather than appearing, so
                switching tabs reads as the selection moving. */}
            <span aria-hidden className="noc-underline absolute left-0 right-0 bottom-0" style={{
              height: 2, borderRadius: 1,
              // The orb's gradient, so the selection mark belongs to the same family.
              background: 'linear-gradient(90deg, var(--color-primary), var(--color-primary-300) 60%, var(--color-secondary))',
              boxShadow: on ? '0 0 10px color-mix(in srgb, var(--color-primary) 80%, transparent)' : 'none',
              transform: on ? 'scaleX(1)' : 'scaleX(0)', opacity: on ? 1 : 0,
            }} />
          </button>
        );
      })}
    </div>
  );
}

/** A filter chip. Selected is structure: violet tint, violet edge, violet text. */
export function Chip({ label, on, onClick, icon }: { label: string; on?: boolean; onClick: () => void; icon?: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      // Glass when idle, the orb (core in a gradient ring) when chosen.
      className={`flex-none whitespace-nowrap noc-press orb-cell ${on ? 'orb-cell--on' : ''}`}
      style={{
        padding: '8px 13px', borderRadius: 'var(--radius-pill)', fontSize: 12.5,
        fontWeight: on ? 600 : 500,
        color: on ? '#fff' : 'var(--color-text-secondary)',
      }}
    >
      {icon ? (
        <span className="inline-flex items-center" style={{ gap: 6 }}>
          <span aria-hidden className="inline-flex" style={{ color: on ? '#fff' : 'var(--color-primary-300)' }}>{icon}</span>
          {label}
        </span>
      ) : label}
    </button>
  );
}

/** A bare figure over its label — no box. */
export function InlineStat({ value, label }: { value: ReactNode; label: ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1, color: 'var(--color-text-primary)' }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 5 }}>{label}</div>
    </div>
  );
}

/**
 * A panel: 14px radius, hairline edge. `glow` lights it from the top-left in a
 * role colour with a hairline along the top edge — the Nocturne hero treatment,
 * for the one panel a screen leads with.
 */
export function Panel({
  children,
  glow,
  filled,
  onClick,
  className,
  style,
  ariaLabel,
}: {
  children: ReactNode;
  glow?: 'structure' | 'action';
  /** A card fill rather than the page ground — for the one current item in a list. */
  filled?: boolean;
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}) {
  // The gym's own two colours (applyAccent), never Core Fitness's violet and
  // amber written in as numbers — that is how an emerald-and-lime gym still had
  // a violet glow on every Today card.
  const hue = glow === 'action' ? 'var(--color-secondary)' : 'var(--color-primary)';
  const css: CSSProperties = {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 'var(--radius-card)',
    // Light gives a glow panel a tinted edge and a soft coloured shadow instead (--panel-edge-*, index.css).
    boxShadow: glow ? `var(--panel-edge-${glow === 'action' ? 'action' : 'primary'}, var(--shadow-panel))` : 'var(--shadow-panel)',
    padding: 'var(--card-pad)',
    // Light mode gives each glow a flat tint instead (--panel-glow-*, index.css): solid fills only.
    background: glow
      ? `var(--panel-glow-${glow === 'action' ? 'action' : 'primary'}, radial-gradient(150% 120% at 8% 0%, color-mix(in srgb, ${hue} 22%, transparent) 0%, transparent 66%)${filled ? ', var(--color-surface)' : ''})`
      : filled ? 'var(--color-surface)' : 'transparent',
    ...style,
  };
  const topLine = glow ? (
    <span aria-hidden className="noc-sweep" style={{
      position: 'absolute', top: 0, left: 16, right: 16, height: 1,
      background: `linear-gradient(to right, ${hue}, transparent)`,
    }} />
  ) : null;

  if (onClick) {
    return (
      <button onClick={onClick} aria-label={ariaLabel} className={cn('member-panel w-full text-left block noc-press-soft', className)} style={css}>
        {topLine}{children}
      </button>
    );
  }
  return <div className={cn('member-panel', className)} style={css}>{topLine}{children}</div>;
}
