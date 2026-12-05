import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { GearSix, LockSimple, PencilSimple, Question, Sparkle } from '@phosphor-icons/react';
import { disablePush, enablePush, isPushEnabled, pushSupport } from '../../lib/api/push';
import { onColorMode, resolvedMode, setColorMode } from '../../lib/colorMode';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import { getMyProfile } from '../../lib/api/profiles';
import { myLogin } from '../../lib/api/logins';
import { coachReady, getCoachStatus, type CoachStatus } from '../../lib/api/aiCoach';
import { getGymSettings } from '../../lib/api/settings';
import { useT } from '../../lib/i18n';

/** wide: the half widget left alone in its row (its partner switched off, or a search), drawn full width. */
type Props = { onOpen: () => void; current: boolean; wide?: boolean };
/** compact: a slim full width widget drawn as a box, to pair with a box whose partner the gym switched off. */
type SlimProps = { onOpen: () => void; current: boolean; compact?: boolean };

/**
 * More's last group as widgets (owner, 2026-12-05, after phone widget references). Profile and Help span the row,
 * Assistant and Settings pair up. Read, never typed: your own profile row and username, the assistant's own limits
 * (only when the AI coach is really running, as ChatbotPage decides), this phone's look and alerts, the gym's phone.
 */
export function ProfileWidget({ onOpen, current }: Props) {
  const t = useT();
  const [me, setMe] = useState<{ name: string; photo: string | null; username: string | null } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [p, login] = await Promise.all([getMyProfile(), myLogin()]);
        if (!alive) return;
        setMe(p ? { name: `${p.first_name ?? ''} ${p.last_name ?? ''}`.trim(), photo: p.photo_url ?? null, username: login?.username ?? null } : null);
      } catch { if (alive) setMe(null); }
    })();
    return () => { alive = false; };
  }, []);
  return (
    <div data-more-row className="mb-profile">
      <button type="button" className="mb-profile-open" onClick={onOpen} aria-current={current ? 'page' : undefined} aria-label={`${t('Profile')}${me?.name ? `: ${me.name}` : ''}`} />
      <span className="mb-profile-photo" aria-hidden="true">
        {me?.photo ? <img src={me.photo} alt="" loading="lazy" /> : <span>{me?.name?.[0] ?? ''}</span>}
      </span>
      <span className="mb-profile-copy">
        <small>{t('Profile')}</small>
        <strong>{me ? me.name || t('Your profile') : me === null ? t('Your profile') : '·'}</strong>
        {me?.username && <em>@{me.username}</em>}
      </span>
      <Link className="mb-profile-edit" to="/member/profile/edit" state={{memberBackTo:'/member/more'}} aria-label={t('Edit profile')}><PencilSimple size={18} weight="bold" aria-hidden /></Link>
    </div>
  );
}

const LOCK_WORDS: Record<NonNullable<CoachStatus['reason']>, string> = {
  not_member: 'For members', no_plan: 'Needs a paid plan', switched_off: 'Off at your gym',
  daily_limit: 'Back tomorrow', monthly_limit: 'Back next month',
};

export function AssistantWidget({ onOpen, current, wide }: Props) {
  const t = useT();
  // undefined loading, null when the AI coach is not running here (the rules assistant answers instead).
  const [coach, setCoach] = useState<CoachStatus | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void Promise.all([getCoachStatus().catch(() => null), coachReady()])
      .then(([s, ready]) => { if (alive) setCoach(ready ? s : null); });
    return () => { alive = false; };
  }, []);
  const left = coach?.allowed ? Math.max(0, coach.daily_limit - coach.used_today) : null;
  const locked = coach && !coach.allowed && coach.reason ? coach.reason : null;
  return (
    <button type="button" data-more-row className="mb-count mb-assistant" data-wide={wide || undefined} data-tone="light" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={`${t('Assistant')}${left != null ? `, ${left} ${t('left today')}` : locked ? `, ${t(LOCK_WORDS[locked])}` : ''}`}>
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Sparkle size={15} weight="fill" /></span>{t('Assistant')}</span>
      {left != null ? <strong>{left}</strong>
        : <span className="mb-big-icon" aria-hidden="true">{locked ? <LockSimple size={40} weight="bold" /> : <Sparkle size={40} weight="fill" />}</span>}
      <small>{left != null ? t('left today') : locked ? t(LOCK_WORDS[locked]) : coach === undefined ? t('Loading') : t('Ask about training')}</small>
    </button>
  );
}

/**
 * Settings with two quick switches (owner, 2026-12-05): dark mode and push notifications, flipped right here. The whole
 * tile still opens Settings: a full size button sits under the switches, so no button is ever inside another.
 * Dark mode saves to the account like Settings → Language and look; push asks the phone, as Settings does.
 */
export function SettingsWidget({ onOpen, current, wide }: Props) {
  const t = useT();
  const [dark, setDark] = useState(() => resolvedMode() === 'dark');
  useEffect(() => onColorMode(() => setDark(resolvedMode() === 'dark')), []);
  const support = pushSupport();
  // undefined while reading; push is per phone, so it is read here, never stored.
  const [push, setPush] = useState<boolean | undefined>(undefined);
  const [busy, setBusy] = useState<'dark' | 'push' | null>(null);
  useEffect(() => {
    let alive = true;
    void isPushEnabled().then((on) => { if (alive) setPush(on); }, () => { if (alive) setPush(false); });
    return () => { alive = false; };
  }, []);

  const flipDark = async () => {
    setBusy('dark');
    const err = await setColorMode(dark ? 'light' : 'dark');
    if (err) toast.error(t('Could not save the look to your account'));
    setBusy(null);
  };
  const flipPush = async () => {
    setBusy('push');
    try {
      if (push) await disablePush(); else await enablePush();
      setPush(!push);
    } catch (err) {
      toast.error(errorMessage(err, t('Could not change notifications')));
      setPush(await isPushEnabled().catch(() => false));
    } finally { setBusy(null); }
  };

  return (
    <div data-more-row className="mb-count mb-settings" data-tone="dark" data-wide={wide || undefined}>
      <button type="button" className="mb-settings-open" onClick={onOpen} aria-current={current ? 'page' : undefined} aria-label={t('Open Settings')} />
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><GearSix size={15} weight="bold" /></span>{t('Settings')}</span>
      <span className="mb-settings-switches">
        <button type="button" role="switch" aria-checked={dark} disabled={busy === 'dark'} className="mb-switch" onClick={() => void flipDark()}>
          <span>{t('Dark mode')}</span><i aria-hidden="true" />
        </button>
        <button type="button" role="switch" aria-checked={!!push} disabled={!support.supported || push === undefined || busy === 'push'} className="mb-switch"
          onClick={() => void flipPush()} title={support.supported ? undefined : support.reason}>
          <span>{t('Notifications')}</span><i aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}

export function HelpWidget({ onOpen, current, compact }: SlimProps) {
  const t = useT();
  const [phone, setPhone] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void getGymSettings().then((s) => { if (alive) setPhone(s?.phone ?? null); }, () => {});
    return () => { alive = false; };
  }, []);
  if (compact) return (
    <button type="button" data-more-row className="mb-count" data-tone="soft" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={t('Help')}>
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Question size={15} weight="bold" /></span>{t('Help')}</span>
      <span className="mb-big-icon" aria-hidden="true"><Question size={40} weight="bold" /></span>
      <small>{phone ? `${t('Front desk')} ${phone}` : t('Tours, terms and privacy')}</small>
    </button>
  );
  return (
    <button type="button" data-more-row className="mb-help" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={t('Help')}>
      <span className="mb-help-icon" aria-hidden="true"><Question size={22} weight="bold" /></span>
      <span className="mb-help-copy">
        <strong>{t('Help')}</strong>
        <small>{t('Tours, terms and privacy')}</small>
      </span>
      {phone && <span className="mb-help-phone"><small>{t('Front desk')}</small><b>{phone}</b></span>}
    </button>
  );
}
