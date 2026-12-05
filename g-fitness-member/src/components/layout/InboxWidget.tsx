import { useEffect, useState } from 'react';
import { Bell } from '@phosphor-icons/react';
import { getCurrentMemberId } from '../../services/bookingService';
import { getRelativeTime, notificationService, type Notification } from '../../services/notificationService';
import { useT } from '../../lib/i18n';
import { useCycle } from './useCycle';

/**
 * More's Inbox as a widget (owner, 2026-12-05, after phone widget references): one solid tile in the gym's colour,
 * the unread count big on the left, two messages as blocks on the right. The blocks step through the five newest
 * every few seconds (owner: "the messages showcasing is changing"). Real rows only: a failed read says so, and an
 * empty inbox says it is empty.
 */
export default function InboxWidget({ onOpen, current }: { onOpen: () => void; current: boolean }) {
  const t = useT();
  const [list, setList] = useState<Notification[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('signed out');
        const rows = await notificationService.getBellNotifications(id);
        if (alive) setList(rows);
      } catch { if (alive) setList(null); }
    })();
    return () => { alive = false; };
  }, []);

  const unread = list ? list.filter((n) => !n.read).length : null;
  const recent = list ? list.slice(0, 5) : [];
  const at = useCycle(recent.length, 7000);
  // The one in front, then the one after it: with a single message, just that one.
  const latest = recent.length > 1 ? [recent[at], recent[(at + 1) % recent.length]] : recent;
  return (
    <button type="button" data-more-row className="mb-inbox" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={`${t('Inbox')}${unread != null ? `, ${unread} ${t('unread')}` : ''}`}>
      <span className="mb-inbox-count">
        <span className="mb-inbox-head"><Bell size={15} weight="bold" aria-hidden="true" />{t('Inbox')}</span>
        <strong data-long={unread != null && unread > 99 ? '' : undefined}>{unread ?? '·'}</strong>
        <small>{unread == null ? (list === null ? t('Could not load') : t('Loading')) : unread === 0 ? t('All read') : t('unread')}</small>
      </span>
      <span className="mb-inbox-list">
        {list === undefined ? <span className="mb-inbox-msg is-empty">{t('Loading')}</span>
          : list === null ? <span className="mb-inbox-msg is-empty">{t('Open to try again')}</span>
            : latest.length === 0 ? <span className="mb-inbox-msg is-empty">{t('Nothing sent to you yet')}</span>
              : latest.map((n, i) => (
                <span key={`${n.id}-${i}`} className="mb-inbox-msg" data-first={i === 0 ? '' : undefined} data-unread={n.read ? undefined : ''}>
                  <strong>{n.title}</strong><small>{getRelativeTime(n.timestamp)}</small>
                </span>
              ))}
      </span>
    </button>
  );
}
