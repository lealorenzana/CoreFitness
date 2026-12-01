import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSwipeToClose } from '../../lib/useSwipeToClose';
import { useT } from '../../lib/i18n';
import CheckInMascot from './CheckInMascot';
import { GLASS, SCRIM } from './glass';
import './check-in-motion.css';

export default function CheckInMotionSheet({
  open, onClose, children, footer,
}: { open: boolean; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  const t = useT();
  const [present, setPresent] = useState(open);
  const [expanded, setExpanded] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [mascotHidden, setMascotHidden] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const grip = useRef<HTMLButtonElement>(null);
  const swipe = useSwipeToClose(onClose, { onDraggingChange: setDragging, onExpandedChange: setExpanded });
  const attachPanel = useCallback((el: HTMLDivElement | null) => {
    panel.current = el;
    swipe(el);
  }, [swipe]);

  useEffect(() => {
    if (open) {
      const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const el = panel.current;
      grip.current?.focus({ preventScroll: true });
      const show = window.setTimeout(() => {
        setPresent(true);
        setExpanded(false);
        setDragging(false);
        setMascotHidden(false);
        el?.style.removeProperty('transform');
        el?.style.removeProperty('transition');
      }, 0);
      return () => {
        window.clearTimeout(show);
        trigger?.focus({ preventScroll: true });
      };
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hide = window.setTimeout(() => setPresent(false), still ? 0 : 320);
    return () => window.clearTimeout(hide);
  }, [open]);

  const root = document.getElementById('phone-overlay-root');
  if (!root || (!open && !present)) return null;

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not(:disabled):not([tabindex="-1"]), select:not(:disabled), input:not(:disabled), a[href]',
    ));
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return createPortal(
    <div className="checkin-motion-layer" data-open={open || undefined} inert={!open}>
      <div className="checkin-motion-scrim" aria-hidden="true" style={SCRIM} onClick={onClose} />
      <div className="checkin-motion-frame">
        <div ref={attachPanel}
          className="checkin-motion-panel" data-expanded={expanded || undefined}
          role="dialog" aria-modal="true" aria-label={t('Check-in QR code')}
          onKeyDown={handleKeys} style={GLASS}>
          <CheckInMascot visible={open && !dragging && !mascotHidden} onHide={() => {
            setMascotHidden(true);
            grip.current?.focus({ preventScroll: true });
          }} />
          <button ref={grip} className="checkin-motion-grip" type="button"
            aria-label={t(expanded ? 'Collapse check-in sheet' : 'Expand check-in sheet')}
            aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
            <span aria-hidden="true" />
          </button>
          <div className="checkin-motion-body">{children}</div>
          <footer className="checkin-motion-footer">{footer}</footer>
        </div>
      </div>
    </div>,
    root,
  );
}
