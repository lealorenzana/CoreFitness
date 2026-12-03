import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import { GLASS, SCRIM } from './glass';
import './centered-dialog.css';

/** A centered phone dialog: no drag handle or swipe-to-dismiss gesture. */
export default function CenteredDialog({ open, onClose, title, subtitle, className = '', children, footer, fullScreen = false }: {
  open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode;
  className?: string; children: ReactNode; footer?: ReactNode; fullScreen?: boolean;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useLayoutEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panel.current?.querySelector<HTMLButtonElement>('[data-dialog-close]')?.focus({ preventScroll: true });
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); }
      if (event.key !== 'Tab') return;
      const controls = Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]') ?? []).filter(e => e.getClientRects().length > 0);
      const first = controls[0], last = controls.at(-1);
      if (!first || !last) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || !panel.current?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !panel.current?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keys);
    return () => { document.removeEventListener('keydown', keys); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, [open]);
  if (!open) return null;
  const host = document.getElementById('modal-root') ?? document.body;
  return createPortal(
    <div className={`cf-dialog-overlay${fullScreen ? ' is-fullscreen' : ''}`}>
      <div className="absolute inset-0" style={SCRIM} onClick={onClose} aria-hidden="true" />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`cf-centered-dialog ${className}`} style={GLASS}>
        <div className="cf-dialog-header">
          <div className="min-w-0 flex-1"><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
          <button type="button" data-dialog-close aria-label="Close" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        </div>
        <div className="cf-dialog-body overflow-y-auto scrollbar-hide">{children}</div>
        {footer && <div className="cf-dialog-footer">{footer}</div>}
      </div>
    </div>, host,
  );
}
