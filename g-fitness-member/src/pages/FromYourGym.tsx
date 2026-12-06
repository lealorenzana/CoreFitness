import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, Clock, EnvelopeSimple, MapPin, Megaphone, Phone, Play, Storefront, UsersThree } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import GymMark from '../components/ui/GymMark';
import GymLocationPreview from '../components/home/GymLocationPreview';
import { directionsUrl, gymFinder, type FinderGym } from '../lib/api/gyms';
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

const clock = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/** Optional sections disappear when their child has no records to show. */
function Chapter({ id, title, icon, action, children }: {
  id: string; title: string; icon: ReactNode; action?: ReactNode; children: ReactNode;
}) {
  return <section id={id} className="fyg-ch" aria-labelledby={`${id}-title`}>
    <div className="fyg-section-head"><h2 id={`${id}-title`} tabIndex={-1}><span aria-hidden="true">{icon}</span>{title}</h2>{action}</div>
    {children}
  </section>;
}

/** A gym's own identity, updates and useful details. All records and module gates stay server backed. */
export default function FromYourGym() {
  const t = useT();
  const navigate = useNavigate();
  const app = useGymApp();
  const [settings, setSettings] = useState<GymSettingsRow | null>(null);
  const [settingsState, setSettingsState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [pin, setPin] = useState<PinnedAnnouncement | null>(null);
  const [coaches, setCoaches] = useState<PublicTrainer[]>([]);
  const [reelCount, setReelCount] = useState<number | null>(null);
  const [covers, setCovers] = useState<{url: string; title: string}[]>([]);
  const [photo, setPhoto] = useState(0);
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  const [location, setLocation] = useState<FinderGym | null>(null);
  const heroRef = useRef<HTMLElement>(null);
  const coachingOn = app ? moduleOn(app, 'coaching') : false;
  const reelsOn = app ? moduleOn(app, 'reels') : false;
  const shopOn = app ? moduleOn(app, 'shop') : false;

  useEffect(() => {
    let alive = true;
    void getGymSettings().then(s => {
      if (alive) { setSettings(s); setSettingsState('ready'); }
    }, () => { if (alive) setSettingsState('failed'); });
    void myPinnedAnnouncement().then(p => { if (alive) setPin(p); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!coachingOn) return;
    let alive = true;
    void listPublicTrainers().then(c => { if (alive) setCoaches(c); }, () => undefined);
    return () => { alive = false; };
  }, [coachingOn]);
  useEffect(() => {
    if (!reelsOn) return;
    let alive = true;
    void listReels().then(r => { if (alive) { setReelCount(r.length); setCovers(r.filter(item => item.cover).map(item => ({url: item.cover!, title: item.title})).slice(0, 4)); } }, () => undefined);
    return () => { alive = false; };
  }, [reelsOn]);

  // Read the same published pin written by Settings > Where your gym is. Never geocode an approximate address.
  useEffect(() => {
    if (!app) return;
    let alive = true;
    void gymFinder(app.gymName).then(gyms => {
      if (alive) setLocation(gyms.find(g => g.id === app.gymId) ?? null);
    }, () => undefined);
    return () => { alive = false; };
  }, [app]);

  // Move only the cover layer. The page keeps its ordinary scroll, and no content waits for motion.
  useEffect(() => {
    const hero = heroRef.current, main = hero?.closest('main');
    if (!hero || !main) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const paint = () => {
      frame = 0;
      const distance = Math.max(-80, Math.min(110, (main.getBoundingClientRect().top - hero.getBoundingClientRect().top) * .22));
      hero.style.setProperty('--fyg-parallax', media.matches ? '0px' : `${distance}px`);
    };
    const scroll = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint(); main.addEventListener('scroll', scroll, {passive:true}); media.addEventListener('change', paint);
    return () => { main.removeEventListener('scroll', scroll); media.removeEventListener('change', paint); cancelAnimationFrame(frame); };
  }, []);

  const name = app?.gymName ?? settings?.gym_name ?? '';
  const hours = settings?.opening_time && settings.closing_time ? `${clock(settings.opening_time)} ${t('to')} ${clock(settings.closing_time)}` : null;
  // Preserve the gym's published opening window, including windows across midnight.
  const nowOpen = (() => {
    if (!settings?.opening_time || !settings.closing_time) return null;
    const d = new Date();
    const now = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const o = settings.opening_time.slice(0, 5), c = settings.closing_time.slice(0, 5);
    return c > o ? now >= o && now < c : now >= o || now < c;
  })();
  const hasPin = location?.latitude != null && location.longitude != null;
  const hasVisit = !!(hasPin || hours || settings?.address || settings?.phone || settings?.email);
  const photos = (pin?.image_url ? [{url:pin.image_url,title:pin.title}, ...covers.filter(c => c.url !== pin.image_url)] : covers)
    .filter(image => !failedPhotos.includes(image.url));
  const selectedPhoto = photos[Math.min(photo, Math.max(0,photos.length-1))];
  const mapUrl = location ? directionsUrl(location) : null;
  const jump = (id: string) => {
    const section = document.getElementById(id);
    section?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    section?.querySelector('h2')?.focus({ preventScroll: true });
  };
  const openPin = () => {
    if (!pin?.action_url) return;
    if (pin.action_url.startsWith('/')) navigate(pin.action_url);
    else window.open(pin.action_url, '_blank', 'noopener,noreferrer');
  };

  return <Page className="fyg member-compact-page">
    <PageTitle back title={t('From your gym')} hub={false} />
    <section ref={heroRef} className="fyg-destination" aria-label={name || t('Your gym')}>
      <div className={`fyg-cover${selectedPhoto ? ' has-photo' : ''}`}>
        <div className="fyg-parallax-layer">
          {selectedPhoto ? <img className="fyg-cover-photo" src={selectedPhoto.url} alt={selectedPhoto.title} onError={() => setFailedPhotos(old => old.includes(selectedPhoto.url) ? old : [...old,selectedPhoto.url])} />
            : hasPin ? <GymLocationPreview gym={location!} />
            : <div className="fyg-cover-monogram"><GymMark name={name} logoUrl={app?.logoUrl} size={96} /></div>}
        </div>
        {!selectedPhoto && hasPin && <a className="fyg-cover-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>}
        <span className="fyg-cover-label">{selectedPhoto ? t('From your gym') : hasPin ? t('Where your gym is') : t('Your gym')}</span>
        {nowOpen !== null && <span className="fyg-status" data-open={nowOpen}><i aria-hidden="true" />{nowOpen ? t('Open now') : t('Closed')}</span>}
        {photos.length > 1 && <div className="fyg-photo-tray" role="group" aria-label="Photos from your gym">{photos.map((image,i) => <button key={image.url} type="button" onClick={() => setPhoto(i)} aria-label={`Show ${image.title}`} aria-pressed={i===Math.min(photo,photos.length-1)}><img src={image.url} alt="" /></button>)}</div>}
      </div>
      {name && <div className="fyg-place-details">
        <div className="fyg-place-title"><div><p>{t('Your gym')}</p><h2>{app?.shortName?.trim() || name}</h2></div><GymMark name={name} logoUrl={app?.logoUrl} size={48} /></div>
        {settings?.address && <p className="fyg-place-address"><MapPin size={15} aria-hidden="true" />{settings.address}</p>}
        {app?.tagline && <p className="fyg-tagline">{app.tagline}</p>}
        {app?.welcomeMessage && <p className="fyg-welcome">{app.welcomeMessage}</p>}
        <div className="fyg-place-actions">{mapUrl && hasPin && <a href={mapUrl} target="_blank" rel="noopener noreferrer">{t('Get directions')}<ArrowUpRight size={17} aria-hidden="true" /></a>}{hasVisit && <button type="button" onClick={() => jump('gym-visit')}>{t('Visit')}<ArrowDown size={16} aria-hidden="true" /></button>}</div>
      </div>}
    </section>
    {settingsState === 'loading' && <div className="fyg-loading" role="status" aria-label={t('Loading…')}><span /><span /><span /></div>}
    {settingsState === 'failed' && <p className="fyg-note" role="status">{t('Gym details could not be loaded. Please try again later.')}</p>}
    <nav className="fyg-jumps" aria-label={t('Explore your gym')}>
      {hasVisit && <button type="button" onClick={() => jump('gym-visit')}><Clock size={16} aria-hidden="true" />{t('Visit')}</button>}
      {pin && <button type="button" onClick={() => jump('gym-news')}><Megaphone size={16} aria-hidden="true" />{t('News')}</button>}
      {coachingOn && coaches.length > 0 && <button type="button" onClick={() => jump('gym-coaches')}><UsersThree size={16} aria-hidden="true" />{t('Your coaches')}</button>}
      {reelsOn && !!reelCount && <button type="button" onClick={() => jump('gym-watch')}><Play size={16} aria-hidden="true" />{t('Watch')}</button>}
      {shopOn && <button type="button" onClick={() => jump('gym-desk')}><Storefront size={16} aria-hidden="true" />{t('Shop')}</button>}
    </nav>
    {pin && <Chapter id="gym-news" title={t('The latest')} icon={<Megaphone size={19} />}>
      <article className={`fyg-latest${pin.image_url ? ' has-image' : ''}`}>
        {pin.image_url && <img src={pin.image_url} alt="" loading="lazy" />}
        <div className="fyg-latest-copy">
          <p className="fyg-news-meta"><span>{t('Pinned')}</span><time dateTime={pin.pinned_at}>{new Date(pin.pinned_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}</time></p>
          <h3>{pin.title}</h3><p className="fyg-news-message">{pin.message}</p>
          {pin.action_url && <button type="button" className="fyg-news-action" onClick={openPin}>{t('Open')}<ArrowUpRight size={18} aria-hidden="true" /></button>}
        </div>
      </article>
    </Chapter>}
    <Chapter id="gym-visit" title={t('Visit')} icon={<MapPin size={19} />}>
      {hasPin && selectedPhoto && <div className="fyg-location-card"><GymLocationPreview gym={location!} /><div><span><strong>{name}</strong><small>{settings?.address || location?.address}</small></span><a href={mapUrl!} target="_blank" rel="noopener noreferrer" aria-label={t('Get directions')}><ArrowUpRight size={20} aria-hidden="true" /></a></div></div>}
      {hasVisit && <div className="fyg-visit-card"><dl className="fyg-facts">
        {hours && <div className="fyg-hours"><dt><Clock size={18} aria-hidden="true" />{t('Open')}</dt><dd>{hours}</dd>
          {settings?.opening_time && settings.closing_time && <dd className="fyg-hours-note">{nowOpen ? `${t('Open now')} · ${t('until')} ${clock(settings.closing_time)}` : `${t('Closed')} · ${t('opens')} ${clock(settings.opening_time)}`}</dd>}
        </div>}
        {settings?.address && <div className="fyg-address"><dt><MapPin size={18} aria-hidden="true" />{t('Find us')}</dt><dd>{settings.address}</dd></div>}
      </dl>
        {(settings?.phone || settings?.email) && <div className="fyg-contact">
          {settings.phone && <a href={`tel:${settings.phone.replace(/\s/g, '')}`}><Phone size={18} aria-hidden="true" /><span><small>{t('Call')}</small>{settings.phone}</span><ArrowUpRight size={16} aria-hidden="true" /></a>}
          {settings.email && <a href={`mailto:${settings.email}`}><EnvelopeSimple size={18} aria-hidden="true" /><span><small>{t('Email')}</small>{settings.email}</span><ArrowUpRight size={16} aria-hidden="true" /></a>}
        </div>}
      </div>}
      <MemberHoursCard />
    </Chapter>
    {coachingOn && <Chapter id="gym-coaches" title={t('Your coaches')} icon={<UsersThree size={19} />}
      action={coaches.length > 0 && <button type="button" className="fyg-link" onClick={() => navigate('/member/trainers')}>{t('Meet them all')}<ArrowUpRight size={16} aria-hidden="true" /></button>}>
      {coaches.length > 0 && <div className="fyg-coaches fyg-rail">{coaches.map(c => <button key={c.id} type="button" className="fyg-coach" onClick={() => navigate('/member/trainers')}>
        <span className="fyg-coach-photo">{c.photo_url ? <img src={c.photo_url} alt="" loading="lazy" /> : <span aria-hidden="true">{c.first_name[0]}{c.last_name[0]}</span>}<ArrowUpRight size={18} aria-hidden="true" /></span>
        <strong>{c.first_name} {c.last_name}</strong><small>{c.specialization || t('coach')}</small>
      </button>)}</div>}
    </Chapter>}
    <Chapter id="gym-watch" title={t('Watch')} icon={<Play size={19} />}><ReelsStrip /></Chapter>
    {shopOn && <Chapter id="gym-desk" title={t('At the front desk')} icon={<Storefront size={19} />}><TodayShopPreview /></Chapter>}
    {app && moduleOn(app, 'engagement') && <Chapter id="gym-together" title={t('Together')} icon={<UsersThree size={19} />}><GymGoalStrip /></Chapter>}
    {name && <div className="fyg-signoff"><span>{name}</span><button type="button" onClick={() => navigate('/member/home')}>{t('Today')}<ArrowRight size={16} aria-hidden="true" /></button></div>}
  </Page>;
}
