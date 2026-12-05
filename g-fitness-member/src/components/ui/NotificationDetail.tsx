import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ArrowRight } from '@phosphor-icons/react';
import type { Notification } from '../../services/notificationService';
import { fullTimestamp } from '../../utils/notificationDisplay';
import { NocButton } from './noc';
import { useSwipeToClose } from '../../lib/useSwipeToClose';
import { GLASS, SCRIM } from './glass';
import { useEffect, useRef } from 'react';

/**
 * The whole message, as a bottom sheet (Nocturne redesign).
 *
 * Rows in the bell and the list clamp to two lines, which is right for scanning
 * and wrong for reading — a trainer's recommendation is several sentences.
 * A sheet rather than a route: a notification is glanced at and dismissed, and
 * pushing a page would put the bell's own overlay behind a back-navigation the
 * member did not ask for.
 *
 * **Always-mounted wrapper, the only node declaring pointer-events.** The
 * overlay used to put `pointer-events-auto` on a motion node inside
 * AnimatePresence — the shape that leaves an invisible, tap-eating layer over
 * the app when an exit animation never finishes on a non-compositing page.
 */
export default function NotificationDetail({
  notification,
  onClose,
  onToggleRead,
  onToggleArchive,
  onOpenAction,
  presentation = 'sheet',
}: {
  notification: Notification | null;
  onClose: () => void;
  onToggleRead: (n: Notification) => void;
  onToggleArchive: (n: Notification) => void;
  /** Undefined when the host has nowhere to navigate from (rare). */
  onOpenAction?: (n: Notification) => void;
  presentation?: 'sheet' | 'page';
}) {
  const root = typeof document !== 'undefined' ? document.getElementById('modal-root') : null;
  const swipe = useSwipeToClose(onClose);
  const floatingPage = presentation === 'page';
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const detailId = notification?.id;
  useEffect(() => {
    if (!detailId || !floatingPage) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(
        panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href]') ?? [],
      );
      const first = controls[0],
        last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => {
      window.removeEventListener('keydown', keyboard);
      if (previous?.isConnected) previous.focus();
    };
  }, [detailId, floatingPage]);

  const body = (
    <div className="absolute inset-0 z-[250]" style={{ pointerEvents: notification ? 'auto' : 'none' }}>
      <AnimatePresence>
        {notification && (
          <motion.div
            className={`absolute inset-0 flex ${floatingPage ? 'items-center justify-center p-3' : 'items-end'}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          >
            <div className="absolute inset-0" style={SCRIM} />

            <motion.div
              className={`relative w-full flex flex-col${floatingPage ? ' notification-floating-page' : ''}`}
              style={{
                ...GLASS,
                ...(floatingPage
                  ? {
                      position: 'relative',
                      maxHeight: 'calc(100dvh - 24px)',
                      overflow: 'hidden',
                      width: '100%',
                      maxWidth: 680,
                      marginInline: 'auto',
                      borderRadius: 20,
                      background: 'var(--color-bg)',
                      border: '1px solid var(--color-hairline)',
                      boxShadow: '0 20px 70px #0006',
                    }
                  : { maxHeight: '85%', borderBottom: 'none', borderRadius: '20px 20px 0 0' }),
              }}
              initial={{ y: floatingPage ? 16 : '100%' }}
              animate={{ y: 0 }}
              exit={{ y: floatingPage ? 16 : '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 320 }}
              onClick={(e) => e.stopPropagation()}
              ref={floatingPage ? panel : swipe}
              role="dialog"
              aria-modal="true"
              aria-label={notification.title}
            >
              {!floatingPage && (
                <div
                  aria-hidden
                  className="mx-auto"
                  style={{
                    width: 42,
                    height: 4,
                    borderRadius: 2,
                    marginTop: 12,
                    background: 'rgb(var(--hair-rgb, 233 233 237) / 0.25)',
                  }}
                />
              )}
              <div
                className="flex items-start shrink-0"
                style={{ gap: 12, padding: '14px var(--gutter) 12px' }}
              >
                <div className="flex-1 min-w-0">
                  {floatingPage && (
                    <p className="pr-kind" style={{ marginBottom: 12 }}>
                      Notification details
                    </p>
                  )}
                  <h2
                    style={{
                      fontSize: 18,
                      fontWeight: 600,
                      lineHeight: 1.3,
                      color: 'var(--color-text-primary)',
                    }}
                  >
                    {notification.title}
                  </h2>
                  <p style={{ fontSize: 12, marginTop: 4, color: 'var(--color-text-muted)' }}>
                    {fullTimestamp(notification.timestamp)}
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="grid place-items-center shrink-0"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    border: '1px solid rgb(var(--hair-rgb, 233 233 237) / 0.14)',
                    color: 'var(--color-text-secondary)',
                  }}
                  aria-label="Close"
                >
                  <X size={16} />
                </button>
              </div>

              {/* The body, in full. `pre-wrap` keeps a writer's line breaks;
                  `.selectable` because a message is content someone may copy. */}
              <div
                className="overflow-y-auto scrollbar-hide flex-1"
                style={{ padding: '0 var(--gutter) 16px' }}
              >
                <p
                  className="whitespace-pre-wrap break-words selectable"
                  style={{ fontSize: 14.5, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}
                >
                  {notification.message}
                </p>
                {/* Under the words, not above them: the message is what the member
                    came to read. Nothing is drawn when there is no picture. */}
                {notification.imageUrl && (
                  <img
                    src={notification.imageUrl}
                    alt=""
                    loading="lazy"
                    className="w-full object-cover"
                    style={{
                      marginTop: 12,
                      borderRadius: 'var(--radius-card)',
                      background: 'var(--color-surface-high)',
                    }}
                  />
                )}
              </div>

              <div
                className="flex flex-col shrink-0"
                style={{ gap: 10, padding: '12px var(--gutter) calc(20px + env(safe-area-inset-bottom))' }}
              >
                {notification.actionUrl && onOpenAction && (
                  <NocButton variant="action" className="w-full" onClick={() => onOpenAction(notification)}>
                    <span className="flex items-center" style={{ gap: 7 }}>
                      Open <ArrowRight size={15} />
                    </span>
                  </NocButton>
                )}
                <div className="flex justify-center" style={{ gap: 24, fontSize: 13 }}>
                  <button
                    onClick={() => onToggleRead(notification)}
                    style={{ color: 'var(--color-primary-300)' }}
                  >
                    {notification.read ? 'Mark unread' : 'Mark read'}
                  </button>
                  <button
                    onClick={() => onToggleArchive(notification)}
                    style={{ color: 'var(--color-primary-300)' }}
                  >
                    {notification.archived ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  return root ? createPortal(body, root) : body;
}
