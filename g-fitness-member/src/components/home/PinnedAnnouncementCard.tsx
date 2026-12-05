import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import CenteredDialog from '../ui/CenteredDialog';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Megaphone, PushPin, X } from '@phosphor-icons/react';
import { NocButton } from '../ui/noc';
import { hidePinnedAnnouncement, myPinnedAnnouncement, type PinnedAnnouncement } from '../../lib/api/announcements';
import { useT } from '../../lib/i18n';
import { toast } from '../ui/Toast';
import './pinned-announcement.css';
import SwipeRow from './SwipeRow';

/**
 * The gym's pinned announcement, floating above Today (0294), for members and coaches it was
 * sent to. Renders nothing with no pin. Hide is on this account only, offered when the owner allows.
 * `openLinks` is false in the coach's app: the links point at member screens.
 */
export default function PinnedAnnouncementCard({ openLinks = true, appearance = 'plain', list = false }: { openLinks?: boolean; appearance?: 'plain' | 'notice' | 'row'; list?: boolean }) {
  const t = useT();
  const navigate = useNavigate();
  const [pin, setPin] = useState<PinnedAnnouncement | null>(null);
  const [busy, setBusy] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => { const p = await myPinnedAnnouncement(); if (alive) setPin(p); })();
    return () => { alive = false; };
  }, []);
  if (!pin) return null;

  const hide = async () => {
    setBusy(true);
    try { await hidePinnedAnnouncement(pin.id); setPin(null); }
    catch (e) { toast.error(e instanceof Error ? e.message : t('Could not hide it')); }
    finally { setBusy(false); }
  };

  const dialog = (
    <CenteredDialog open={viewing} onClose={() => setViewing(false)} title={pin.title} subtitle={t('Pinned by your gym')}>
      {pin.image_url && <img src={pin.image_url} alt="" className="today-pin-detail-image" />}
      <p className="today-pin-detail-message">{pin.message}</p>
      {openLinks && pin.action_url && <NocButton variant="ghost" onClick={() => navigate(pin.action_url!)}>{t('Open update')}<ArrowUpRight size={16} /></NocButton>}
    </CenteredDialog>
  );

  // A row in Today's Needs you (owner, 2026-12-05): in the day with everything else to decide, never floating over it.
  if (appearance === 'row') return <>
    <SwipeRow className="today-tile today-day-row" role="group" aria-label={t('Pinned by your gym')} data-pinned-announcement
      onDismiss={pin.hideable && !busy ? () => void hide() : undefined} data-open={list && open ? '' : undefined}>
      {list
        ? <button type="button" className="today-row-hit" aria-expanded={open} aria-label={pin.title} onClick={() => setOpen((o) => !o)} />
        : <button type="button" className="today-row-hit" onClick={() => setViewing(true)} tabIndex={-1} aria-hidden="true" />}
      <span className="today-day-icon" aria-hidden="true"><Megaphone size={20} weight="bold" /></span>
      <span className="today-tile-copy">
        <strong>{pin.title}</strong>
        <span className="today-tile-clamp">{pin.message}</span>
        <span className="today-row-actions">
          <button type="button" className="today-row-btn" data-tone="action" onClick={() => setViewing(true)}>{t('View update')}<ArrowUpRight size={14} weight="bold" /></button>
          {pin.hideable && <button type="button" className="today-row-btn" disabled={busy} onClick={() => void hide()}>{t('Hide')}</button>}
        </span>
      </span>
      <span className="today-tile-end">
      </span>
    </SwipeRow>
    {dialog}
  </>;

  if (appearance === 'notice') return <>
    {createPortal(<div className="today-pinned-overlay"><section className="today-pinned-notice is-compact" aria-label={t('Pinned by your gym')} data-pinned-announcement>
      <span className="today-pinned-notice-emblem" aria-hidden="true"><Megaphone size={20} weight="duotone" /></span>
      <button type="button" className="today-pin-preview" aria-label={t('View pinned announcement')} onClick={() => setViewing(true)}>
        <span>{t('From your gym')}</span><strong>{pin.title}</strong><p>{pin.message}</p>
      </button>
      {pin.hideable && <button type="button" className="today-pinned-notice-dismiss" aria-label={t('Hide announcement')} disabled={busy} onClick={() => void hide()}><X size={16} /></button>}
      <button type="button" className="today-pin-view" onClick={() => setViewing(true)}>{t('View update')}<ArrowUpRight size={14} /></button>
    </section></div>, document.getElementById('phone-overlay-root') ?? document.body)}
    {dialog}
  </>;

  return (
    <section aria-label={t('Pinned by your gym')} data-pinned-announcement
      style={{ border: '1px solid color-mix(in srgb, var(--color-primary) 45%, transparent)', borderRadius: 14,
        background: 'color-mix(in srgb, var(--color-primary) 12%, var(--color-surface))', padding: 12, marginBottom: 12 }}>
      <p className="flex items-center" style={{ gap: 6, fontSize: 12, fontWeight: 600, color: 'var(--color-primary-300)' }}>
        <PushPin size={14} weight="fill" aria-hidden /> {t('Pinned by your gym')}
      </p>
      {pin.image_url && <img src={pin.image_url} alt="" className="w-full object-cover" style={{ aspectRatio: '16 / 9', borderRadius: 10, marginTop: 8 }} />}
      <h2 style={{ fontSize: 15, fontWeight: 700, marginTop: 6, color: 'var(--color-text-primary)' }}>{pin.title}</h2>
      <p style={{ fontSize: 13.5, marginTop: 4, lineHeight: 1.45, whiteSpace: 'pre-line', color: 'var(--color-text-secondary)' }}>{pin.message}</p>
      {((openLinks && pin.action_url) || pin.hideable) && (
        <div className="flex flex-wrap" style={{ gap: 8, marginTop: 10 }}>
          {openLinks && pin.action_url && <NocButton variant="ghost" className="today-quiet-action" onClick={() => navigate(pin.action_url!)}>{t('Open')}</NocButton>}
          {pin.hideable && <NocButton variant="ghost" disabled={busy} onClick={() => void hide()}>{t('Hide')}</NocButton>}
        </div>
      )}
    </section>
  );
}
