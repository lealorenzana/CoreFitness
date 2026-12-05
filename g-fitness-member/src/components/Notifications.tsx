import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { Bell, X, Checks, Archive, ArrowRight, CaretLeft } from '@phosphor-icons/react';
import { notificationService, type Notification } from '../services/notificationService';
import { supabase } from '../lib/supabaseClient';
import { getMyPrefs } from '../lib/api/notificationPrefs';
import { playNotificationSound } from '../utils/notificationSound';
import { bucketize } from '../utils/notificationDisplay';
import NotificationListItem from './ui/NotificationListItem';
import NotificationDetail from './ui/NotificationDetail';
import SwipeRow from './ui/SwipeRow';
import { TextTabs } from './ui/noc';
import './notifications-tray.css';
import '../pages/inbox-record.css';

/**
 * The notification bell — a worktray, not the archive.
 *
 * It shows only rows that are neither cleared nor archived (0029). The two
 * swipes mean different things and neither destroys anything:
 *
 *   swipe LEFT  → clear. Out of the bell, still in the full list.
 *   swipe RIGHT → archive. Out of the bell and out of the inbox, into Archived.
 *
 * The X button used to **delete**, so a payment receipt tidied away in a hurry
 * was gone for good. It now does the same thing as swipe-left, because a
 * gesture nobody discovers cannot be the only way to keep a record safe — and
 * because swiping is unavailable to anyone using a keyboard. Deleting now lives
 * on the full-list screen behind a multi-select.
 *
 * Tapping a row opens the whole message rather than navigating: the rows clamp
 * to two lines, and a trainer's recommendation is longer than that.
 *
 * Full screen since 2026-12-04 (owner: no floating cards): the bell opens a tray that covers the app, with
 * All and Unread, the day groups, and See all pinned at the foot. Motion is CSS (`ntr-*`), never framer.
 */

function getOverlayRoot(): HTMLElement | null {
  return document.getElementById('phone-overlay-root') ?? document.getElementById('phone-screen');
}

export default function Notifications() {
  const navigate = useNavigate();
  const location = useLocation();
  const isTrainer = location.pathname.startsWith('/trainer');
  const allRoute = isTrainer ? '/trainer/notifications' : '/member/notifications';

  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [detail, setDetail] = useState<Notification | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundOn, setSoundOn] = useState(false);
  const [show, setShow] = useState<'all' | 'unread'>('all');

  const seenIds = useRef<Set<string> | null>(null);

  // Read when the panel opens (after a tap), when the phone's overlay root is surely in the page.
  const overlayRoot = isOpen ? getOverlayRoot() : null;

  // Real auth, not the legacy localStorage cache.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      setUserId(data.user?.id ?? null);
      if (!data.user) setLoading(false);
      setSoundOn((await getMyPrefs().catch(() => null))?.soundEnabled ?? false);
    })();
    return () => { cancelled = true; };
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const data = await notificationService.getBellNotifications(userId);
      setNotifications(data);

      // Chime only for arrivals after this component started watching, or
      // opening the app would replay a sound for everything already waiting.
      const ids = new Set(data.map((n) => n.id));
      if (seenIds.current) {
        const isNew = data.some((n) => !seenIds.current!.has(n.id) && !n.read);
        if (isNew && soundOn) playNotificationSound();
      }
      seenIds.current = ids;
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setLoading(false);
    }
  }, [userId, soundOn]);

  useEffect(() => { if (userId) void (async () => { await load(); })(); }, [userId, load]);

  // Poll in the foreground; stops entirely when the tab is hidden. Deliberately
  // not Supabase realtime — that needs the table in the `supabase_realtime`
  // publication, and a missing publication looks exactly like "nothing new".
  useEffect(() => {
    if (!userId) return;
    const tick = () => { if (!document.hidden) load(); };
    const id = setInterval(tick, 25_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [userId, load]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllRead = useCallback(async () => {
    if (!userId || unreadCount === 0) return;
    setNotifications((list) => list.map((n) => ({ ...n, read: true })));
    await notificationService.markAllAsRead(userId).catch(() => load());
  }, [userId, unreadCount, load]);

  // Closing does NOT mark everything read: peeking once should not wipe the
  // only signal that something arrived.
  const close = () => setIsOpen(false);
  const open = () => { setIsOpen(true); void load(); };

  /** Swipe left / X button. The row survives in the full list. */
  const clearFromBell = (n: Notification) => {
    setNotifications((list) => list.filter((x) => x.id !== n.id));
    void notificationService.setCleared([n.id], true).catch(() => load());
  };

  /** Swipe right. Archiving marks read too — you have dealt with it. */
  const archive = (n: Notification) => {
    setNotifications((list) => list.filter((x) => x.id !== n.id));
    void notificationService.setArchived([n.id], true).catch(() => load());
  };

  const openDetail = (n: Notification) => {
    setDetail({ ...n, read: true });
    if (!n.read) {
      setNotifications((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      void notificationService.setRead([n.id], true);
    }
  };

  const toggleRead = (n: Notification) => {
    const next = !n.read;
    setNotifications((list) => list.map((x) => (x.id === n.id ? { ...x, read: next } : x)));
    setDetail((d) => (d && d.id === n.id ? { ...d, read: next } : d));
    void notificationService.setRead([n.id], next).catch(() => load());
  };

  const toggleArchive = (n: Notification) => {
    setDetail(null);
    if (n.archived) {
      void notificationService.setArchived([n.id], false).catch(() => load());
    } else {
      archive(n);
    }
  };

  const buckets = bucketize(show === 'unread' ? notifications.filter((n) => !n.read) : notifications);

  // Escape closes the tray, as a page's Back would.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !detail) setIsOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, detail]);

  const panel = (
    <div className="ntr inbox-record-page" role="dialog" aria-modal="true" aria-label="Notifications" data-notif-tray>
      <header className="ntr-head">
        <button type="button" className="ntr-icon" onClick={close} aria-label="Close"><CaretLeft size={20} weight="bold" /></button>
        <div className="ntr-title">
          <h2>Notifications</h2>
          <p>{loading ? 'Loading' : unreadCount > 0 ? `${unreadCount} unread` : 'All caught up'}</p>
        </div>
        {unreadCount > 0 && (
          <button type="button" className="ntr-readall" onClick={markAllRead} aria-label="Mark all as read">
            <Checks size={16} weight="bold" /> Read all
          </button>
        )}
      </header>

      <div className="ntr-tabs">
        <TextTabs<'all' | 'unread'> label="Show" active={show} onChange={setShow}
          tabs={[
            // No number until the rows are in: a zero while loading would be a claim.
            { id: 'all', label: 'All', count: loading ? undefined : notifications.length },
            { id: 'unread', label: 'Unread', count: loading ? undefined : unreadCount },
          ]} />
      </div>

      <div className="ntr-list scrollbar-hide">
        {loading ? (
          <div className="ntr-skeleton">{[0, 1, 2, 3].map((i) => <span key={i} />)}</div>
        ) : buckets.length === 0 ? (
          <div className="ntr-empty">
            <span aria-hidden><Bell size={26} weight="duotone" /></span>
            <b>{show === 'unread' && notifications.length > 0 ? 'Nothing unread' : 'Nothing waiting'}</b>
            <p>{show === 'unread' && notifications.length > 0
              ? 'You have read everything here.'
              : 'Anything you swiped away is still in your full list.'}</p>
          </div>
        ) : (
          <>
            {/* Says what the gestures do. A swipe nobody knows about is the same as no swipe, and the hint costs one line. */}
            <p className="ntr-hint">
              <span><Archive size={13} /> Swipe right to archive</span>
              <span><X size={13} /> Swipe left to clear</span>
            </p>
            {buckets.map(([label, items]) => (
              <section key={label} className="ntr-group">
                <h3>{label}<span>{items.length}</span></h3>
                {items.map((n) => (
                  <SwipeRow
                    key={n.id}
                    onSwipeRight={() => archive(n)}
                    onSwipeLeft={() => clearFromBell(n)}
                    rightAction={{
                      icon: <Archive size={16} className="text-black" />,
                      label: 'Archive',
                      color: 'var(--color-secondary)',
                    }}
                    leftAction={{
                      icon: <X size={16} className="text-white" />,
                      label: 'Clear',
                      color: 'var(--color-primary)',
                    }}
                  >
                    <div className="ntr-row" data-notif-row>
                      <NotificationListItem
                        notification={n}
                        onClick={() => openDetail(n)}
                        trailing={
                          <button
                            onClick={(e) => { e.stopPropagation(); clearFromBell(n); }}
                            aria-label={`Clear ${n.title} from the bell`}
                            className="ntr-clear">
                            <X size={15} />
                          </button>
                        }
                      />
                    </div>
                  </SwipeRow>
                ))}
              </section>
            ))}
          </>
        )}
      </div>

      <footer className="ntr-foot">
        <button type="button" onClick={() => { close(); navigate(allRoute); }}>
          See all notifications <ArrowRight size={15} weight="bold" />
        </button>
      </footer>
    </div>
  );

  return (
    <div className="relative">
      {/* 34px visible, 44px to a thumb: the invisible ring of padding is the
          tap target, the hairline square is what you see. The count moved into
          the aria-label and onto Today, where "2 updates" is a sentence; on the
          bell it was a number in a badge competing with the title beside it.
          The dot is amber — something waiting is a call to look — and it is
          rendered only when there is something, never a zero. */}
      <button
        onClick={() => (isOpen ? close() : open())}
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
        className="relative grid place-items-center"
        style={{ width: 44, height: 44, margin: -5 }}
      >
        <span
          className="relative grid place-items-center"
          style={{
            width: 34, height: 34, borderRadius: 8,
            border: '1px solid rgb(var(--hair-rgb, 233 233 237) / 0.14)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <Bell size={16} />
          {unreadCount > 0 && (
            <span
              aria-hidden
              className="absolute rounded-full"
              style={{
                top: 7, right: 8, width: 7, height: 7,
                background: 'var(--color-secondary)',
                boxShadow: '0 0 8px var(--color-secondary)',
              }}
            />
          )}
        </span>
      </button>

      {overlayRoot && isOpen ? createPortal(panel, overlayRoot) : null}

      <NotificationDetail
        presentation="page"
        notification={detail}
        onClose={() => setDetail(null)}
        onToggleRead={toggleRead}
        onToggleArchive={toggleArchive}
        onOpenAction={(n) => {
          setDetail(null);
          setIsOpen(false);
          if (n.actionUrl) navigate(n.actionUrl);
        }}
      />
    </div>
  );
}
