import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import CenteredDialog from '../ui/CenteredDialog';
import MemberHoursCard from './MemberHoursCard';
import PushPrompt from '../PushPrompt';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Megaphone, PushPin, X } from '@phosphor-icons/react';
import { NocButton } from '../ui/noc';
import { hidePinnedAnnouncement, myPinnedAnnouncement, type PinnedAnnouncement } from '../../lib/api/announcements';
import { useT } from '../../lib/i18n';
import { toast } from '../ui/Toast';
import './pinned-announcement.css';

/**
 * The gym's pinned announcement (0294), for members and coaches it was
 * sent to. Today collects notices in a floating launcher and dialog. The plain trainer card
 * renders nothing with no pin. Hide is account-only, offered when the owner allows.
 * `openLinks` is false in the coach's app: the links point at member screens.
 */
export default function PinnedAnnouncementCard({ openLinks = true, appearance = 'plain', nextEvent }: { openLinks?: boolean; appearance?: 'plain' | 'notice'; nextEvent?: { id: string; title: string; startsAt: string; location: string | null } | null }) {
  const t = useT();
  const navigate = useNavigate();
  const [pin, setPin] = useState<PinnedAnnouncement | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => { const p = await myPinnedAnnouncement(); if (alive) setPin(p); })();
    return () => { alive = false; };
  }, []);
  if (!pin && appearance !== 'notice') return null;

  const hide = async () => {
    if (!pin) return;
    setBusy(true);
    try { await hidePinnedAnnouncement(pin.id); setPin(null); }
    catch (e) { toast.error(e instanceof Error ? e.message : t('Could not hide it')); }
    finally { setBusy(false); }
  };

  if (appearance === 'notice') return <>
    {createPortal(<button type="button" className="today-updates-float" aria-label={t('Open gym updates')} aria-haspopup="dialog" onClick={() => setOpen(true)}><Megaphone size={19} weight="duotone" /><span>{t('Gym updates')}</span>{(pin || nextEvent) && <b>{Number(!!pin) + Number(!!nextEvent)}</b>}</button>, document.getElementById('phone-overlay-root') ?? document.body)}
    <CenteredDialog open={open} onClose={() => setOpen(false)} title={t('From your gym')} subtitle={t('Announcements, events and notifications')}>
    {pin && <section className="today-pinned-notice" aria-label={t('Pinned by your gym')} data-pinned-announcement>
      <div className="today-pinned-notice-top">
        <span className="today-pinned-notice-emblem" aria-hidden="true"><Megaphone size={21} weight="duotone" /></span>
        <span className="today-pinned-notice-label">{t('From your gym')}</span>
        {pin.hideable && <button type="button" className="today-pinned-notice-dismiss" aria-label={t('Hide announcement')} title={t('Hide announcement')} disabled={busy} onClick={() => void hide()}><X size={17} aria-hidden="true" /></button>}
      </div>
      {pin.image_url && <img src={pin.image_url} alt="" className="today-pinned-notice-image" />}
      <h2>{pin.title}</h2>
      <p className="today-pinned-notice-message">{pin.message}</p>
      <footer>
        <span className="today-pinned-notice-pin"><PushPin size={13} weight="fill" aria-hidden="true" />{t('Pinned announcement')}</span>
        {openLinks && pin.action_url && <button type="button" className="today-pinned-notice-open" onClick={() => navigate(pin.action_url!)}>{t('View update')}<ArrowUpRight size={16} aria-hidden="true" /></button>}
      </footer>
    </section>}
    {nextEvent && <section className="today-event-notice"><span>{t('Coming up')}</span><h3>{nextEvent.title}</h3><p>{new Date(nextEvent.startsAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{nextEvent.location ? ` · ${nextEvent.location}` : ''}</p><NocButton variant="ghost" onClick={() => { setOpen(false); navigate('/member/events'); }}>{t('See event')}<ArrowUpRight size={16} /></NocButton></section>}
    {!pin && !nextEvent && <p className="today-updates-empty">{t('No announcements or upcoming events right now.')}</p>}
    <MemberHoursCard today />
    <PushPrompt quiet />
    </CenteredDialog>
  </>;

  if (!pin) return null;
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
