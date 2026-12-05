import { useCallback, useEffect, useMemo, useState } from 'react';
import { useUrlState } from '../hooks/useUrlState';
import { usePaged } from '../hooks/usePaging';
import Pager from '../components/ui/Pager';
import { useLocation, useNavigate } from 'react-router-dom';
import { Archive, CaretDown, Checks, Envelope, EnvelopeOpen, Trash, Tray } from '@phosphor-icons/react';
import { foldNotifications } from '../lib/foldNotifications';
import { IconButton } from '../components/layout/TabHeader';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';

import NotificationListItem from '../components/ui/NotificationListItem';
import NotificationDetail from '../components/ui/NotificationDetail';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { bucketize } from '../utils/notificationDisplay';
import { notificationService, type Notification } from '../services/notificationService';
import { supabase } from '../lib/supabaseClient';
import { Page, PageTitle } from '../components/ui/page';
import { TextTabs } from '../components/ui/noc';
import Modal from '../components/ui/Modal';
import './sessions.css';
import './profile-record.css';
import './inbox-record.css';
import NotificationSwipeActions from '../components/ui/NotificationSwipeActions';

/**
 * Every notification the user has, including the ones swiped out of the bell.
 *
 * The bell deliberately cannot delete anything (0029) — this is the only screen
 * that can, and only through an explicit multi-select. That asymmetry is the
 * point: one careless finger on a small row should never destroy a payment
 * receipt, but a member who genuinely wants rid of forty of them can select all
 * and say so once.
 *
 * Serves both roles from one component; the route decides which shell to go
 * back to, the same arrangement as ChangeEmail and Achievements.
 */

type Tab = 'inbox' | 'unread' | 'archived';

/** The one row of tabs (redesign, 2026-10-26). 'gym' is not a filter: it is the gym's own page. */
type RowTab = 'inbox' | 'unread' | 'gym';

export default function NotificationsAll() {
  const navigate = useNavigate();
  const location = useLocation();
  const isTrainer = location.pathname.startsWith('/trainer');

  const [all, setAll] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useUrlState<Tab>('show', 'inbox', ['inbox', 'unread', 'archived']);
  const [detail, setDetail] = useState<Notification | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [userId, setUserId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  /** Folded rows the member opened ("Checked in ×4" → each one). */
  const [openFolds, setOpenFolds] = useState<Set<string>>(new Set());
  const [swipeRow, setSwipeRow] = useState<{id: string; side: -1|1} | null>(null);
  const gymApp = useGymApp();
  // What the gym posts lives on its own page (/member/events); the tab goes there. Off with push (0141).
  const gymTab = !isTrainer && moduleOn(gymApp, 'push');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase.auth.getUser();
      const uid = data.user?.id ?? null;
      setUserId(uid);
      if (!uid) return;
      setAll(await notificationService.getNotifications(uid));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not load your notifications'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  // Archived rows are excluded from Inbox — that is what archiving is for.
  // Cleared rows are *not*: swiping out of the bell is not the same as filing
  // something away, and the whole promise of the left swipe is that the row is
  // still here.
  const visible = useMemo(() => {
    if (tab === 'archived') return all.filter((n) => n.archived);
    const inbox = all.filter((n) => !n.archived);
    return tab === 'unread' ? inbox.filter((n) => !n.read) : inbox;
  }, [all, tab]);

  // What the gym itself wrote (0215) in the last fortnight pins above the day
  // groups on All, newest first; archiving one takes it out of the pin.
  const PIN_DAYS = 14;
  // Read once when the page opens (a clock read during render is not pure).
  const [openedAt] = useState(() => Date.now());
  const pinned = useMemo(() => (tab === 'inbox'
    ? visible.filter((n) => n.fromGym && openedAt - new Date(n.timestamp).getTime() < PIN_DAYS * 86_400_000)
    : []), [visible, tab, openedAt]);
  const pinnedIds = useMemo(() => new Set(pinned.map((n) => n.id)), [pinned]);
  const listed = useMemo(() => visible.filter((n) => !pinnedIds.has(n.id)), [visible, pinnedIds]);

  // Twenty to a page (2026-10-10); a new tab starts on page 1.
  const paged = usePaged(listed, undefined, tab);
  const buckets = bucketize(paged.rows);
  const unreadCount = all.filter((n) => !n.archived && !n.read).length;
  const allSelected = visible.length > 0 && visible.every((n) => selected.has(n.id));

  // Leaving select mode must also drop the selection, or reopening it restores
  // ticks the member cannot see against a list that may have changed.
  const exitSelect = () => { setSelecting(false); setSelected(new Set()); };

  const toggleSelect = (id: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(visible.map((n) => n.id)));
  };

  const patch = (ids: Set<string> | string[], change: Partial<Notification>) => {
    const set = ids instanceof Set ? ids : new Set(ids);
    setAll((list) => list.map((n) => (set.has(n.id) ? { ...n, ...change } : n)));
  };

  const bulkSetRead = async (read: boolean) => {
    const ids = [...selected];
    if (ids.length === 0) return;
    patch(selected, { read });
    exitSelect();
    await notificationService.setRead(ids, read).catch(() => load());
  };

  const bulkArchive = async (archived: boolean) => {
    const ids = [...selected];
    if (ids.length === 0) return;
    patch(selected, archived ? { archived: true, cleared: true, read: true } : { archived: false });
    exitSelect();
    await notificationService.setArchived(ids, archived).catch(() => load());
  };

  const bulkDelete = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    setConfirmDelete(false);
    setAll((list) => list.filter((n) => !selected.has(n.id)));
    exitSelect();
    try {
      await notificationService.deleteMany(ids);
      toast.success(`${ids.length} notification${ids.length === 1 ? '' : 's'} deleted`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete those'));
      void load();
    }
  };

  const openDetail = (n: Notification) => {
    setDetail({ ...n, read: true });
    if (!n.read) {
      patch([n.id], { read: true });
      void notificationService.setRead([n.id], true);
    }
  };

  const toggleRead = (n: Notification) => {
    const next = !n.read;
    patch([n.id], { read: next });
    setDetail((d) => (d && d.id === n.id ? { ...d, read: next } : d));
    void notificationService.setRead([n.id], next).catch(() => load());
  };

  const toggleArchive = (n: Notification) => {
    const next = !n.archived;
    patch([n.id], next ? { archived: true, cleared: true, read: true } : { archived: false });
    setDetail(null);
    void notificationService.setArchived([n.id], next).catch(() => load());
  };

  const markAllRead = async () => {
    if (!userId || unreadCount === 0) return;
    setAll((list) => list.map((n) => (n.archived ? n : { ...n, read: true })));
    await notificationService.markAllAsRead(userId).catch(() => load());
  };

  const renderRow = (n: Notification) => {
    const row = <NotificationListItem notification={n} selectable={selecting} selected={selected.has(n.id)} onToggleSelect={() => toggleSelect(n.id)} onClick={() => openDetail(n)} />;
    if (isTrainer) return <div key={n.id}>{row}</div>;
    return <NotificationSwipeActions key={n.id} name={n.title} read={n.read} archived={n.archived} disabled={selecting}
      open={swipeRow?.id===n.id?swipeRow.side:0}
      onReveal={side=>setSwipeRow(side?{id:n.id,side}:null)}
      onRead={()=>toggleRead(n)} onArchive={()=>toggleArchive(n)}
      onDelete={()=>{setSelected(new Set([n.id]));setConfirmDelete(true);}}>{row}</NotificationSwipeActions>;
  };

  return (
    <Page className={isTrainer ? undefined : 'sessions-page profile-record-page inbox-record-page'}>
      {/* Back undoes the last step. It hardcoded Home — the rule in CLAUDE.md,
          broken here — so opening Updates from Train and pressing back landed
          somewhere the member had not been. A trainer falls back to theirs. */}
      <PageTitle
        back
        hub={false}
        fallback={isTrainer ? '/trainer/home' : '/member/home'}
        title={tab === 'archived' ? 'Archived' : isTrainer ? 'Updates' : 'Inbox'}
        subtitle={loading ? undefined : `${unreadCount} unread · ${all.length} in all`}
        action={!loading && all.length > 0 ? (
          <div className="flex items-center" style={{ gap: 10 }}>
            {!selecting && tab !== 'archived' && unreadCount > 0 && (
              <IconButton label="Mark all as read" onClick={() => void markAllRead()}><Checks size={16} /></IconButton>
            )}
            {!selecting && (
              <IconButton label={tab === 'archived' ? 'Back to the inbox' : 'Archived'}
                onClick={() => { setTab(tab === 'archived' ? 'inbox' : 'archived'); setSelected(new Set()); }}>
                {tab === 'archived' ? <Tray size={16} /> : <Archive size={16} />}
              </IconButton>
            )}
            <button onClick={() => (selecting ? exitSelect() : setSelecting(true))}
              style={{ fontSize: 13, color: selecting ? 'var(--color-secondary)' : 'var(--color-primary-300)' }}>
              {selecting ? 'Done' : 'Select'}
            </button>
          </div>
        ) : undefined}
      />

      {!isTrainer && <header className="inbox-document-head">
        <p className="pr-kind">Notifications & records</p>
        <p className="pr-intro">Booking decisions, payment receipts and updates from your gym. Open an update to read its details.</p>
      </header>}

      {tab !== 'archived' && (
        <TextTabs<RowTab>
          label="Notifications"
          tabs={([
            { id: 'inbox' as RowTab, label: 'All' },
            { id: 'unread' as RowTab, label: unreadCount > 0 ? `Unread · ${unreadCount}` : 'Unread' },
            ...(gymTab ? [{ id: 'gym' as RowTab, label: 'From the gym' }] : []),
          ])}
          active={tab as RowTab}
          onChange={(id) => {
            if (id === 'gym') { navigate('/member/events'); return; }
            setTab(id); setSelected(new Set());
          }}
        />
      )}

      {selecting && (
        <div className="flex items-center justify-between" style={{ gap: 12, marginTop: -8, fontSize: 13 }}>
          <button onClick={toggleSelectAll} disabled={visible.length === 0} className="disabled:opacity-40"
            style={{ color: 'var(--color-secondary)' }}>
            {allSelected ? 'Clear selection' : `Select all · ${visible.length}`}
          </button>
          <span style={{ color: 'var(--color-text-muted)' }}>{selected.size} selected</span>
        </div>
      )}

      {!isTrainer && !selecting && visible.length > 0 && <p className="inbox-swipe-hint">Swipe either way or tap ··· for read, archive and delete actions.</p>}
      {loading ? (
        <SkeletonList count={5} />
      ) : visible.length === 0 ? (
        <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-muted)' }}>
          {tab === 'archived'
            ? 'Nothing archived. Swipe a notification right in the bell to file it here.'
            : tab === 'unread'
              ? 'Nothing unread.'
              : 'Nothing yet. Booking decisions, payment receipts and gym announcements land here.'}
        </p>
      ) : (
        <div className="inbox-record-list" style={{
          margin: '0 calc(var(--card-pad) * -1)',
          // Room for the action bar so the last row is never trapped under it.
          marginBottom: selecting && selected.size > 0 ? '5rem' : undefined,
        }}>
          {pinned.length > 0 && paged.page === 1 && (
            <div data-pinned>
              <p className="eyebrow" style={{ padding: '14px var(--card-pad) 4px' }}>Pinned · from the gym</p>
              {pinned.map(renderRow)}
            </div>
          )}
          {buckets.map(([label, items]) => (
            <div key={label}>
              <p className="eyebrow" style={{ padding: '14px var(--card-pad) 4px' }}>{label}</p>
              {foldNotifications(items).map((e) => {
                const row = renderRow;
                if (e.kind === 'single') return row(e.item);
                // Selecting works on each notice, so a fold opens while selecting.
                const open = selecting || openFolds.has(`${label}:${e.key}`);
                const unread = e.items.filter((n) => !n.read).length;
                return (
                  <div key={`${label}:${e.key}`} data-fold={e.title}>
                    <NotificationListItem
                      notification={{ ...e.items[0], title: `${e.title} ×${e.items.length}`, read: unread === 0,
                        message: unread > 0 ? `${unread} new · tap to ${open ? 'fold them' : 'see each one'}` : `Tap to ${open ? 'fold them' : 'see each one'}` }}
                      onClick={() => setOpenFolds((s) => {
                        const k = `${label}:${e.key}`; const next = new Set(s);
                        if (next.has(k)) next.delete(k); else next.add(k);
                        return next;
                      })}
                      trailing={<CaretDown size={14} aria-hidden style={{ marginTop: 10, flex: 'none', color: 'var(--color-text-muted)', transform: open ? 'rotate(180deg)' : 'none' }} />}
                    />
                    {open && <div style={{ paddingLeft: 24 }}>{e.items.map(row)}</div>}
                  </div>
                );
              })}
            </div>
          ))}
          <div style={{ padding: '0 var(--card-pad)' }}>
            <Pager page={paged.page} pages={paged.pages} total={paged.total}
              noun={paged.total === 1 ? 'notification' : 'notifications'} onPage={paged.setPage} />
          </div>
        </div>
      )}

      {/* Bulk actions, above the bar while something is selected. Fixed, and
          measured from the bar's own height rather than a guess at the dock. */}
      {selecting && selected.size > 0 && (
        <div
          className="fixed z-[60] flex items-center"
          style={{
            left: 'var(--gutter)', right: 'var(--gutter)',
            bottom: 'calc(var(--bar-height) + env(safe-area-inset-bottom) + 12px)',
            gap: 6, padding: 6, borderRadius: 12,
            background: 'var(--color-surface)',
            boxShadow: '0 0 0 1px rgb(var(--hair-rgb, 233 233 237) / 0.18), 0 10px 30px rgba(0, 0, 0, 0.6)',
          }}
        >
          <button onClick={() => bulkSetRead(true)} className="flex-1 flex items-center justify-center"
            style={{ gap: 6, height: 40, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            <EnvelopeOpen size={15} /> Read
          </button>
          <button onClick={() => bulkSetRead(false)} className="flex-1 flex items-center justify-center"
            style={{ gap: 6, height: 40, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            <Envelope size={15} /> Unread
          </button>
          <button onClick={() => bulkArchive(tab !== 'archived')} className="flex-1 flex items-center justify-center"
            style={{ gap: 6, height: 40, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            <Archive size={15} /> {tab === 'archived' ? 'Restore' : 'Archive'}
          </button>
          <button onClick={() => setConfirmDelete(true)} className="grid place-items-center flex-none"
            style={{ width: 44, height: 40, borderRadius: 8, color: 'var(--color-secondary)', border: '1px solid color-mix(in srgb, var(--color-secondary) 55%, transparent)' }}
            aria-label={`Delete ${selected.size} notifications`}>
            <Trash size={16} />
          </button>
        </div>
      )}

      {/* Delete is the one irreversible action in the feature, so it asks —
          through Modal, which portals and releases pointer events correctly.
          This was an inline `fixed` overlay inside the scroller. */}
      <Modal
        isOpen={confirmDelete}
        onClose={() => { setConfirmDelete(false); if (!selecting) setSelected(new Set()); }}
        title={`Delete ${selected.size} notification${selected.size === 1 ? '' : 's'}`}
        subtitle="This cannot be undone. Archiving keeps them out of the way without removing the record."
        cancelLabel="Keep them"
        confirmLabel="Delete"
        onConfirm={bulkDelete}
      >
        <span />
      </Modal>

      <NotificationDetail
        presentation={isTrainer ? 'sheet' : 'page'}
        notification={detail}
        onClose={() => setDetail(null)}
        onToggleRead={toggleRead}
        onToggleArchive={toggleArchive}
        onOpenAction={(n) => { setDetail(null); if (n.actionUrl) navigate(n.actionUrl); }}
      />
    </Page>
  );
}
