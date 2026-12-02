import { useEffect, useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import { useSwipeToClose } from '../../lib/useSwipeToClose';
import { GLASS, SCRIM } from './glass';
import './sheet.css';

/**
 * A bottom sheet in the app's dark glass — the trainer screens' detail and
 * form sheets, drawn like the member app's (Nocturne).
 *
 * Portalled into `#phone-overlay-root`, which is `pointer-events: none` like
 * every portal root in the chassis, so the sheet sets `pointer-events-auto`
 * itself — and it only mounts while open, so nothing sits over the app at rest.
 * Never `fixed` inside `<main>`: an overlay there scrolls with the page.
 */
export default function GlassSheet({
  open,
  onClose,
  title,
  subtitle,
  leading,
  className,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Beside the title — an avatar, usually. */
  leading?: ReactNode;
  className?: string;
  children: ReactNode;
  /** Pinned under the scrolling body — a form's submit. */
  footer?: ReactNode;
}) {
  // Drag it down by the handle (or anywhere, once its list is at the top) to close it (2026-11-11).
  const swipe = useSwipeToClose(onClose);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Outside the app shell (the gym map, /join/map) there is no overlay root: the sheet then
  // covers the window itself. It used to return nothing there — tapping a gym on the map
  // opened no card at all (2026-10-11).
  const shellRoot = document.getElementById('phone-overlay-root');
  const root = shellRoot ?? document.body;
  if (!open) return null;

  return createPortal(
    <div className={`${shellRoot ? 'absolute' : 'fixed'} inset-0 flex flex-col justify-end pointer-events-auto`} style={{ zIndex: shellRoot ? 120 : 2000 }}>
      <div aria-hidden className="absolute inset-0" style={SCRIM} onClick={onClose} />
      <div
        ref={swipe}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative flex flex-col noc-sheet cf-sheet${className ? ` ${className}` : ''}`}
        style={{
          ...GLASS,
          borderRadius: '24px 24px 0 0',
          borderBottom: 'none',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        {/* Hold and drag: down closes, up stretches it (lib/useSwipeToClose). */}
        <div aria-hidden className="cf-sheet-grip"><span /></div>
        <div className="flex-none flex items-center cf-sheet-head" style={{ gap: 12, padding: '4px var(--gutter) 12px' }}>
          {leading}
          <div className="flex-1 min-w-0">
            <h2 id={titleId} className="truncate">{title}</h2>
            {subtitle && (
              <p className="truncate" style={{ fontSize: 12.5, marginTop: 2, color: 'var(--color-text-muted)' }}>{subtitle}</p>
            )}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex-none grid place-items-center noc-press cf-sheet-close"
          >
            <X size={16} />
          </button>
        </div>
        <div aria-hidden style={{
          height: 1, margin: '0 var(--gutter)',
          background: 'linear-gradient(90deg, transparent, var(--color-primary) 25%, var(--color-primary-300) 55%, var(--color-secondary) 85%, transparent)', opacity: 0.55,
        }} />
        <div className="flex-1 min-h-0 overflow-y-auto scrollbar-hide" style={{ padding: '14px var(--gutter) 18px' }}>
          {children}
        </div>
        {footer && (
          <div className="flex-none" style={{ padding: '10px var(--gutter) 16px', borderTop: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
            {footer}
          </div>
        )}
      </div>
    </div>,
    root,
  );
}
