import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { CaretRight, X } from '@phosphor-icons/react';
import { EVERYTHING, visibleDestinations, type Destination } from './memberNav';
import { useGymApp } from '../../hooks/useGymApp';
import { GLASS } from '../ui/glass';
import { useT } from '../../lib/i18n';
import './more-bento.css';

/**
 * Portalled into `#phone-overlay-root`, which is `pointer-events: none` like
 * every portal root in the chassis — so this sets `pointer-events-auto` itself,
 * or it paints perfectly and cannot be tapped (shipped three times before).
 * `createPortal` runs only while open, so nothing sits over the app at rest.
 * Opening and closing live in history (`useHistorySheet`): Back closes it.
 */
export default function EverythingSheet({ open, onClose, onGo }: { open: boolean; onClose: () => void; onGo: (path: string) => void }) {
  const [query, setQuery] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const gymApp = useGymApp();
  const t = useT();
  const location = useLocation();


  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    // Keep focus inside the sheet without opening the phone's keyboard.
    dialog.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button, input, a[href]') ?? []);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); if (previousFocus?.isConnected) previousFocus.focus(); };
  }, [open, onClose]);

  const root = document.getElementById('phone-overlay-root');
  if (!open || !root) return null;

  const here = `${location.pathname}${location.search}`;
  const go = (item: Destination) => { if (item.path === here) onClose(); else onGo(item.path); };
  // A group whose every item belongs to something this gym does not run
  // disappears with them, rather than leaving an empty heading.
  const groups = EVERYTHING
    .map(({ group, items }) => ({ group, items: visibleDestinations(items, gymApp) }))
    .map(({ group, items }) => ({ group, items: items.filter((item) => `${t(item.label)} ${item.blurb ? t(item.blurb) : ''}`.toLowerCase().includes(query.trim().toLowerCase())) }))
    .filter(({ items }) => items.length > 0);
  const tones = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
  const glows = ['rim', 'fill', 'corner', 'top', 'fill'];
  const tile = (d: Destination, index: number, wide: boolean) => {
    const Icon = d.icon;
    const current = d.path === here;
    return (
      <button type="button" key={d.path} onClick={() => go(d)} aria-current={current ? 'page' : undefined}
        data-more-row data-tone={tones[index % tones.length]} data-glow={glows[index % glows.length]}
        data-wide={wide || undefined} className="mb-tile">
        {Icon && <span className="mb-icon" aria-hidden="true"><Icon size={18} weight="bold" /></span>}
        <span className="min-w-0">
          <span className="mb-label">{t(d.label)}</span>
          {d.blurb && <span className="mb-blurb">{t(d.blurb)}</span>}
        </span>
        <CaretRight size={14} weight="bold" aria-hidden className="mb-arrow" />
      </button>
    );
  };

  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label="More"
      className="absolute inset-0 flex flex-col pointer-events-auto noc-sheet member-calm-more"
      style={{
        // Full-screen glass: the screen you came from stays, blurred, behind it.
        ...GLASS,
        // Above anything resting on the screen (What's new sits at 5).
        zIndex: 30,
        border: 'none',
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="flex-none" style={{ padding: '18px var(--gutter) 10px' }}>
        <div className="flex items-center justify-between">
          <h2 className="screen-title">{t('More')}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid place-items-center" style={{
            width: 34, height: 34, borderRadius: 8, border: '1px solid rgb(var(--hair-rgb, 233 233 237) / 0.14)', color: 'var(--color-text-secondary)',
          }}>
            <X size={16} />
          </button>
        </div>
      </div>

      <div style={{ padding: '0 8px 12px' }}><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find something..." aria-label="Search more features" /></div>
      <div className="flex-1 overflow-y-auto scrollbar-hide" style={{ padding: '4px 8px var(--stack)' }}>
        {groups.length === 0 && <p style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>No matches. Try another word.</p>}
        {groups.map(({ group, items }, groupIndex) => (
          <section key={group} aria-label={t(group)}>
            <h3 className="mb-group">{t(group)}</h3>
            <div className="mb-grid">{items.map((d, index) => tile(
              d, groups.slice(0, groupIndex).reduce((count, previous) => count + previous.items.length, 0) + index,
              index === 0 && items.length % 2 === 1,
            ))}</div>
          </section>
        ))}
      </div>
    </div>,
    root,
  );
}
