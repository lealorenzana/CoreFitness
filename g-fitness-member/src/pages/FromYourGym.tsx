import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaretRight, Clock, EnvelopeSimple, MapPin, Megaphone, Phone } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import GymMark from '../components/ui/GymMark';
import ReelsStrip from '../components/home/ReelsStrip';
import MemberHoursCard from '../components/home/MemberHoursCard';
import { TodayShopPreview } from '../components/home/TodayExtrasCards';
import GymGoalStrip from '../components/workout/GymGoalStrip';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn } from '../lib/gymApp';
import { getGymSettings, type GymSettingsRow } from '../lib/api/settings';
import { myPinnedAnnouncement, type PinnedAnnouncement } from '../lib/api/announcements';
import { listPublicTrainers, type PublicTrainer } from '../lib/api/directory';
import { listReels } from '../lib/api/reels';
import { useT } from '../lib/i18n';
import './from-your-gym.css';

const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

/** A chapter of the story: its kicker, then its content. A chapter whose content renders nothing hides (CSS :has). */
function Chapter({ kicker, scene, children }: { kicker: string; scene: Scene; children: React.ReactNode }) {
  return <section className="fyg-ch" data-scene={scene}><p className="fyg-kicker">{kicker}</p>{children}</section>;
}

type Scene = 'gym' | 'visit' | 'latest' | 'coaches' | 'watch' | 'desk' | 'together';

/**
 * From your gym (owner, 2026-12-05): the gym told as a story you scroll. Who they are, when and where, the latest
 * word, the coaches, the reels, the front desk and the shared goal. Every line is read from the gym's own records;
 * a part with nothing on record renders nothing. The scroll motion is CSS (`animation-timeline`), and without it, or
 * with reduced motion, every chapter simply shows.
 */
export default function FromYourGym() {
  const t = useT();
  const navigate = useNavigate();
  const app = useGymApp();
  const [settings, setSettings] = useState<GymSettingsRow | null>(null);
  const [pin, setPin] = useState<PinnedAnnouncement | null>(null);
  const [coaches, setCoaches] = useState<PublicTrainer[]>([]);
  const [reelCount, setReelCount] = useState<number | null>(null);
  const [scene, setScene] = useState<Scene>('gym');
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const [s, p, c] = await Promise.all([
        getGymSettings().catch(() => null), myPinnedAnnouncement(), listPublicTrainers().catch(() => []),
      ]);
      if (!alive) return;
      setSettings(s); setPin(p); setCoaches(c);
      if (app && moduleOn(app, 'reels')) { const r = await listReels().catch(() => null); if (alive) setReelCount(r ? r.length : null); }
    })();
    return () => { alive = false; };
  }, [app]);

  // The chapter across the middle of the screen gives the whole screen its colour (the gym plan's recipe, GymPlan.tsx).
  useEffect(() => {
    const main = rootRef.current?.closest('main');
    if (!main) return;
    const onScroll = () => {
      const vp = main.getBoundingClientRect();
      const mid = vp.top + vp.height * 0.45;
      // Chapters are short here, so: the last one whose top has passed the line, and the last of all at the bottom.
      const shown = [...main.querySelectorAll<HTMLElement>('[data-scene]')].filter((el) => el.offsetHeight > 0);
      const atEnd = main.scrollTop + main.clientHeight >= main.scrollHeight - 4;
      const current = atEnd ? shown[shown.length - 1] : shown.filter((el) => el.getBoundingClientRect().top <= mid).pop() ?? shown[0];
      if (current) setScene(current.dataset.scene as Scene);
    };
    onScroll();
    main.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { main.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); };
  }, [settings, pin, coaches]);

  const name = app?.gymName ?? settings?.gym_name ?? '';
  // Open right now, by the gym's own hours (a closing time before the opening one runs past midnight).
  const nowOpen = (() => {
    if (!settings?.opening_time || !settings.closing_time) return null;
    const d = new Date(); const now = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const o = settings.opening_time.slice(0, 5), c = settings.closing_time.slice(0, 5);
    return c > o ? now >= o && now < c : now >= o || now < c;
  })();
  const hours = settings?.opening_time && settings.closing_time ? `${clock(settings.opening_time)} to ${clock(settings.closing_time)}` : null;
  const coachingOn = app ? moduleOn(app, 'coaching') : false;

  return (
    <Page className={`fyg fyg--${scene} member-compact-page`}>
      <PageTitle back title={t('From your gym')} />
      <div className="fyg-progress" aria-hidden="true" ref={rootRef} />

      {name && <section className="fyg-hero" aria-label={name} data-scene="gym">
        <GymMark name={name} logoUrl={app?.logoUrl} size={64} />
        <h2>{app?.shortName?.trim() || name}</h2>
        {app?.tagline && <p className="fyg-tagline">{app.tagline}</p>}
        {app?.welcomeMessage && <p className="fyg-welcome">{app.welcomeMessage}</p>}
        <ul className="fyg-chips">
          {nowOpen != null && settings?.opening_time && settings.closing_time && <li data-on={nowOpen ? '' : undefined}>
            <i aria-hidden="true" />{nowOpen ? `${t('Open now')} · ${t('until')} ${clock(settings.closing_time)}` : `${t('Closed')} · ${t('opens')} ${clock(settings.opening_time)}`}</li>}
          {coachingOn && coaches.length > 0 && <li>{coaches.length} {coaches.length === 1 ? t('coach') : t('coaches')}</li>}
          {reelCount != null && reelCount > 0 && <li>{reelCount} {reelCount === 1 ? t('reel') : t('reels')}</li>}
        </ul>
      </section>}

      <Chapter kicker={t('Visit')} scene="visit">
        {(hours || settings?.address || settings?.phone || settings?.email) && <dl className="fyg-facts">
          {hours && <div><dt><Clock size={18} weight="bold" aria-hidden="true" />{t('Open')}</dt><dd>{hours}</dd></div>}
          {settings?.address && <div><dt><MapPin size={18} weight="bold" aria-hidden="true" />{t('Find us')}</dt><dd>{settings.address}</dd></div>}
          {settings?.phone && <div><dt><Phone size={18} weight="bold" aria-hidden="true" />{t('Call')}</dt><dd><a href={`tel:${settings.phone.replace(/\s/g, '')}`}>{settings.phone}</a></dd></div>}
          {settings?.email && <div><dt><EnvelopeSimple size={18} weight="bold" aria-hidden="true" />{t('Email')}</dt><dd><a href={`mailto:${settings.email}`}>{settings.email}</a></dd></div>}
        </dl>}
        <MemberHoursCard />
      </Chapter>

      <Chapter kicker={t('The latest')} scene="latest">
        {pin && <article className="fyg-latest">
          {pin.image_url && <img src={pin.image_url} alt="" loading="lazy" />}
          <div>
            <h3><Megaphone size={18} weight="bold" aria-hidden="true" />{pin.title}</h3>
            <p>{pin.message}</p>
            {pin.action_url && <button type="button" className="fyg-link" onClick={() => {
              if (pin.action_url!.startsWith('/')) navigate(pin.action_url!); else window.open(pin.action_url!, '_blank', 'noopener');
            }}>{t('Open')}<CaretRight size={13} weight="bold" aria-hidden="true" /></button>}
          </div>
        </article>}
      </Chapter>

      {coachingOn && <Chapter kicker={t('Your coaches')} scene="coaches">
        {coaches.length > 0 && <div className="fyg-coaches">
          <div className="fyg-rail">
            {coaches.map((c) => (
              <button key={c.id} type="button" className="fyg-coach" onClick={() => navigate('/member/trainers')}>
                <span className="fyg-coach-photo">{c.photo_url ? <img src={c.photo_url} alt="" loading="lazy" /> : <span>{c.first_name[0]}</span>}</span>
                <strong>{c.first_name}</strong>
                {c.specialization && <small>{c.specialization}</small>}
              </button>
            ))}
          </div>
          <button type="button" className="fyg-link" onClick={() => navigate('/member/trainers')}>
            {t('Meet them all')}<CaretRight size={13} weight="bold" aria-hidden="true" /></button>
        </div>}
      </Chapter>}

      <Chapter kicker={t('Watch')} scene="watch"><ReelsStrip /></Chapter>
      {app && moduleOn(app, 'shop') && <Chapter kicker={t('At the front desk')} scene="desk"><TodayShopPreview /></Chapter>}
      {app && moduleOn(app, 'engagement') && <Chapter kicker={t('Together')} scene="together"><GymGoalStrip /></Chapter>}
    </Page>
  );
}
