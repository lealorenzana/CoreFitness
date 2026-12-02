import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PushPin } from '@phosphor-icons/react';
import { NocButton } from '../ui/noc';
import { hidePinnedAnnouncement, myPinnedAnnouncement, type PinnedAnnouncement } from '../../lib/api/announcements';
import { useT } from '../../lib/i18n';
import { toast } from '../ui/Toast';

/**
 * The gym's one pinned announcement, at the top of Today (0294), for members and coaches it was
 * sent to. Renders nothing with no pin. Hide is on this account only, offered when the owner allows.
 * `openLinks` is false in the coach's app: the links point at member screens.
 */
export default function PinnedAnnouncementCard({ openLinks = true }: { openLinks?: boolean }) {
  const t = useT();
  const navigate = useNavigate();
  const [pin, setPin] = useState<PinnedAnnouncement | null>(null);
  const [busy, setBusy] = useState(false);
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
