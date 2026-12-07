import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Megaphone, Storefront, UsersThree } from '@phosphor-icons/react';
import { ReelWidget } from '../layout/CommunityWidgets';
import { myPinnedAnnouncement, type PinnedAnnouncement } from '../../lib/api/announcements';
import { currentGymGoal, GOAL_UNIT, settleGymGoals, type GymGoal } from '../../lib/api/gymGoal';
import { useGymApp } from '../../hooks/useGymApp';
import { moduleOn } from '../../lib/gymApp';
import { useT } from '../../lib/i18n';
import '../layout/more-bento.css';

/**
 * From your gym on Today as widgets (owner, 2026-12-05): the heading opens the page, then the newest reel, the pinned
 * announcement and the gym goal, each opening its own place. A widget shows only when there is something real in it
 * (a switched off feature, no pin or no goal running hides it), and a lone half widget spans the row.
 */
export default function GymUpdatesPanel() {
  const t = useT();
  const navigate = useNavigate();
  const app = useGymApp();
  const reelsOn = app ? moduleOn(app, 'reels') : false;
  const goalOn = app ? moduleOn(app, 'engagement') : false;
  const [pin, setPin] = useState<PinnedAnnouncement | null>(null);
  const [goal, setGoal] = useState<GymGoal | null>(null);

  useEffect(() => {
    let alive = true;
    void myPinnedAnnouncement().then((p) => { if (alive) setPin(p); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!goalOn) return;
    let alive = true;
    void (async () => {
      await settleGymGoals();
      const g = await currentGymGoal();
      if (alive) setGoal(g);
    })();
    return () => { alive = false; };
  }, [goalOn]);

  const page = () => navigate('/member/from-your-gym');
  const fill = goal ? Math.min(100, Math.round((goal.progress / Math.max(1, goal.target)) * 100)) : 0;
  const unit = goal ? GOAL_UNIT[goal.metric] : '';
  return (
    <section className="today-gym-widgets" data-today-reveal aria-labelledby="today-gym-widgets-title">
      <div className="today-gym-widgets-head">
        <h2 id="today-gym-widgets-title">{t('From your gym')}</h2>
        <button type="button" onClick={page}>{t('Explore')}<ArrowRight size={15} weight="bold" aria-hidden="true" /></button>
      </div>
      <div className="mb-grid">
        {reelsOn && <ReelWidget onOpen={() => navigate('/member/reels')} current={false} wide={!pin} shelf={!pin} onExplore={page} />}
        {pin && (
          <button type="button" className="mb-count mb-news" data-tone="light" data-alone={!reelsOn || undefined}
            onClick={() => (pin.action_url ? navigate(pin.action_url) : page())} aria-label={`${t('News')}: ${pin.title}`}>
            <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Megaphone size={15} weight="bold" /></span>{t('News')}</span>
            <strong>{pin.title}</strong>
            <small>{t('Pinned')} {new Date(pin.pinned_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</small>
          </button>
        )}
        {goal && (
          <button type="button" className="mb-rewards" onClick={page}
            aria-label={`${t('Gym goal')}: ${goal.title}, ${goal.progress} of ${goal.target} ${unit}`}>
            <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><UsersThree size={15} weight="bold" /></span>{t('Gym goal')}</span>
            <b className="mb-goal-title">{goal.title}</b>
            <span className="mb-rewards-row">
              <strong>{goal.progress.toLocaleString('en-PH')}<span>{unit}</span></strong>
              <span className="mb-rewards-goal"><small>{t('Members in')}</small><b>{goal.contributors.toLocaleString('en-PH')}</b></span>
            </span>
            <span className="mb-rewards-bar">
              <i style={{ ['--fill' as string]: `${fill}%` }} aria-hidden="true" />
              {goal.reached ? t('Reached') : `${t('of')} ${goal.target.toLocaleString('en-PH')}`}
            </span>
          </button>
        )}
        {!reelsOn && !pin && !goal && (
          <button type="button" className="mb-count mb-news" data-tone="dark" data-alone="" onClick={page}>
            <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Storefront size={15} weight="bold" /></span>{t('Your gym')}</span>
            <strong>{t('Hours, coaches, and the front desk')}</strong>
            <small>{t('Explore')}</small>
          </button>
        )}
      </div>
    </section>
  );
}
