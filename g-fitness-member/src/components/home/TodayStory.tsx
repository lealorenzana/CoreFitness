import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowDown, Barbell, Clock, Sparkle } from '@phosphor-icons/react';
import { useT } from '../../lib/i18n';
import './today-story.css';
import './today-backdrop.css';
import { useGymApp } from '../../hooks/useGymApp';
import GymMark from '../ui/GymMark';
import TodayHeroCoin from './TodayHeroCoin';

/** Motion belongs to the app's <main> scroller, never the document. All content
 * starts visible; an unavailable observer or reduced motion leaves it usable. */
export default function TodayStory({ children, primaryAction }: {
  children: ReactNode;
  primaryAction: 'none' | 'renew' | 'checkin' | 'workout';
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const screen = ref.current?.closest<HTMLElement>('#phone-screen');
    const header = screen?.querySelector<HTMLElement>(':scope > header');
    if (!screen || !header) return;
    const measure = () => screen.style.setProperty('--today-header-height', `${header.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => { observer.disconnect(); screen.style.removeProperty('--today-header-height'); };
  }, []);

  useEffect(() => {
    const story = ref.current;
    const scroller = story?.closest('main');
    if (!story || !scroller || !('IntersectionObserver' in window)) return;
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let dispose = () => {};

    const setup = () => {
      dispose();
      if (preference.matches) return;
      const hero = story.querySelector<HTMLElement>('[data-today-hero]');
      const reveals = story.querySelectorAll<HTMLElement>('[data-today-reveal]');
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          target.dataset.inView = String(entry.isIntersecting);
        }
      }, { root: scroller, threshold: 0, rootMargin: '0px 0px -24px 0px' });
      reveals.forEach((element) => observer.observe(element));
      if (hero) observer.observe(hero);
      story.dataset.motionReady = 'true';

      const update = () => {
        if (!hero) return;
        const distance = Math.max(0, Math.min(hero.offsetHeight,
          scroller.getBoundingClientRect().top - hero.getBoundingClientRect().top));
        // No React state, layout mutation, or scroll interception per frame.
        story.style.setProperty('--today-drift', `${distance * .32}px`);
        story.style.setProperty('--today-mascot-y', `${distance * .17}px`);
        story.style.setProperty('--today-mascot-turn', `${distance * .025}deg`);
        story.style.setProperty('--today-copy-y', `${distance * .07}px`);
      };
      const visibility = () => { story.dataset.paused = String(document.hidden); };
      scroller.addEventListener('scroll', update, { passive: true });
      window.addEventListener('resize', update);
      document.addEventListener('visibilitychange', visibility);
      update();
      visibility();
      dispose = () => {
        observer.disconnect();
        scroller.removeEventListener('scroll', update);
        window.removeEventListener('resize', update);
        document.removeEventListener('visibilitychange', visibility);
        delete story.dataset.motionReady;
        delete story.dataset.paused;
        ['--today-drift', '--today-mascot-y', '--today-mascot-turn', '--today-copy-y']
          .forEach((property) => story.style.removeProperty(property));
      };
    };
    setup();
    preference.addEventListener('change', setup);
    return () => { dispose(); preference.removeEventListener('change', setup); };
  }, []);

  return <div ref={ref} className="today-story" data-today-primary={primaryAction}>{children}</div>;
}

/** A layered, gym-colored kettlebell companion. Its face, wave and float are
 * separate CSS layers, so it stays crisp without video or animation downloads. */
export function TodayCompanion({ booking = false, dumbbell = false }: { booking?: boolean; dumbbell?: boolean }) {
  const gym = useGymApp();
  return <div className={`today-companion${booking ? ' today-clock-companion' : ''}${dumbbell ? ' today-dumbbell-companion' : ''}`} aria-hidden="true">
    <div className="today-companion-shadow" />
    <div className="today-companion-float">
      {dumbbell ? <><div className="today-dumbbell-plate is-left" /><div className="today-dumbbell-plate is-right" /></> : booking ? <><div className="today-clock-bell is-left" /><div className="today-clock-bell is-right" /></> : <div className="today-companion-handle" />}
      <div className="today-companion-arm is-left" />
      <div className="today-companion-arm is-wave" />
      <div className="today-companion-foot is-left" />
      <div className="today-companion-foot is-right" />
      <div className="today-companion-body">
        {booking && <div className="today-clock-dial"><i className="today-clock-hour" /><i className="today-clock-minute" /><i className="today-clock-pin" /></div>}
        <div className="today-companion-face">
          <i className="today-companion-eye is-left" /><i className="today-companion-eye is-right" />
          <i className="today-companion-cheek is-left" /><i className="today-companion-cheek is-right" />
          <i className="today-companion-smile" />
        </div>
        <span className="today-companion-emblem">{gym ? <GymMark name={gym.gymName} logoUrl={gym.logoUrl} size={25} /> : booking ? <Clock size={21} weight="bold" /> : <Barbell size={21} weight="bold" />}</span>
      </div>
    </div>
  </div>;
}

export function TodayHero({ checkedIn, unavailable, onContinue }: {
  checkedIn: boolean; unavailable: boolean; onContinue: () => void;
}) {
  const t = useT();
  // The gym's own words when the owner wrote them (0277, Your app → Words); the app's defaults otherwise.
  // A state line (checked in, paused or ended) always wins: it tells the member where they stand.
  const gym = useGymApp();
  const own = gym?.todayWords;
  return <section className="today-hero" data-today-hero aria-labelledby="today-hero-title">
    <div className="today-hero-atmosphere" aria-hidden="true" />
    <span className="today-hero-spark is-one" aria-hidden="true"><Sparkle weight="fill" /></span>
    <span className="today-hero-spark is-two" aria-hidden="true"><Sparkle weight="fill" /></span>
    <span className="today-hero-weight" aria-hidden="true"><Barbell size={27} weight="duotone" /></span>
    {/* The coin leads, centred; the words sit under it (owner, 2026-12-05). */}
    <TodayHeroCoin gym={gym} />
    <div className="today-hero-copy">
      <span className="today-hero-kicker">{own?.kicker ?? t('One step at a time')}</span>
      <h2 id="today-hero-title">{own?.lead ?? t('Make today')}<br /><em>{own?.accent ?? t('your day.')}</em></h2>
      <p>{unavailable ? t('Your next chapter starts here.') : checkedIn ? t('You showed up. Take it from here.') : own?.line ?? t('Show up. Find your rhythm. Keep going.')}</p>
    </div>
    <div className="today-hero-footer">
      <button type="button" className="today-hero-continue" onClick={onContinue}>
        {t('See your day')}<ArrowDown size={16} weight="bold" />
      </button>
      <span className="today-hero-scroll" aria-hidden="true"><i />{t('Scroll to explore')}</span>
    </div>
  </section>;
}


