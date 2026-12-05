import { useLocation, useNavigate } from 'react-router-dom';
import { CaretRight } from '@phosphor-icons/react';
import { EVERYTHING, visibleDestinations, type Destination } from './memberNav';
import { useGymApp } from '../../hooks/useGymApp';
import { Page } from '../ui/page';
import GlobalMoreSearch from './GlobalMoreSearch';
import InboxWidget from './InboxWidget';
import VisitWidget from './VisitWidget';
import { EquipmentWidget, ShopWidget } from './CountWidgets';
import GymsWidget from './GymsWidget';
import { ChatWidget, InviteWidget, ReelWidget, RewardsWidget } from './CommunityWidgets';
import { AssistantWidget, HelpWidget, ProfileWidget, SettingsWidget } from './SupportWidgets';

/** More's rows drawn as full width widgets (owner, 2026-12-05); every other row stays a tile. */
const WIDGETS = [
  '/member/notifications',
  '/member/slots',
  '/choose-gym',
  '/member/rewards',
  '/member/refer',
  '/member/profile',
  '/member/help',
];
/** The slim full width widgets that can fold into a box, so a box whose partner the gym switched off still has a pair. */
const FOLDS = ['/choose-gym', '/member/refer', '/member/help'];
import { useT } from '../../lib/i18n';
import './more-bento.css';

/** More is a regular member route, rendered inside the shell's main scroller. */
export default function MorePage() {
  const gymApp = useGymApp();
  const t = useT();
  const location = useLocation();
  const navigate = useNavigate();
  const onGo = (path: string) => navigate(path, { state: { memberBackTo: '/member/more' } });
  const onBack = () => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate('/member/home', { replace: true });
  };
  const here = `${location.pathname}${location.search}`;
  const go = (item: Destination) => {
    if (item.path !== here) onGo(item.path);
  };
  // A group whose every item belongs to something this gym does not run
  // disappears with them, rather than leaving an empty heading.
  const groups = EVERYTHING.map(({ group, items }) => ({
    group,
    items: visibleDestinations(items, gymApp),
  })).filter(({ items }) => items.length > 0);
  const tones = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
  const glows = ['rim', 'fill', 'corner', 'top', 'fill'];
  const tile = (d: Destination, index: number, wide: boolean, compact: boolean) => {
    const Icon = d.icon;
    const current = d.path === here;
    if (d.path === '/member/notifications')
      return <InboxWidget key={d.path} onOpen={() => go(d)} current={current} />;
    if (d.path === '/member/slots')
      return <VisitWidget key={d.path} onOpen={() => go(d)} current={current} />;
    if (d.path === '/choose-gym')
      return <GymsWidget key={d.path} onOpen={() => go(d)} current={current} compact={compact} />;
    if (d.path === '/member/shop')
      return <ShopWidget key={d.path} onOpen={() => go(d)} current={current} wide={wide} />;
    if (d.path === '/member/equipment')
      return <EquipmentWidget key={d.path} onOpen={() => go(d)} current={current} wide={wide} />;
    if (d.path === '/member/rewards')
      return (
        <RewardsWidget
          key={d.path}
          onOpen={() => go(d)}
          onChallenges={() => onGo('/member/rewards?tab=challenges')}
          current={current}
        />
      );
    if (d.path === '/member/refer')
      return <InviteWidget key={d.path} onOpen={() => go(d)} current={current} compact={compact} />;
    if (d.path === '/member/reels')
      return <ReelWidget key={d.path} onOpen={() => go(d)} current={current} wide={wide} />;
    if (d.path === '/member/profile')
      return <ProfileWidget key={d.path} onOpen={() => go(d)} current={current} />;
    if (d.path === '/member/help')
      return <HelpWidget key={d.path} onOpen={() => go(d)} current={current} compact={compact} />;
    if (d.path === '/member/chatbot')
      return <AssistantWidget key={d.path} onOpen={() => go(d)} current={current} wide={wide} />;
    if (d.path === '/member/settings')
      return <SettingsWidget key={d.path} onOpen={() => go(d)} current={current} wide={wide} />;
    if (d.path === '/member/gym-chat')
      return <ChatWidget key={d.path} onOpen={() => go(d)} current={current} wide={wide} />;
    return (
      <button
        type="button"
        key={d.path}
        onClick={() => go(d)}
        aria-current={current ? 'page' : undefined}
        data-more-row
        data-tone={tones[index % tones.length]}
        data-glow={glows[index % glows.length]}
        data-wide={wide || undefined}
        className="mb-tile"
      >
        {Icon && (
          <span className="mb-icon" aria-hidden="true">
            <Icon size={18} weight="bold" />
          </span>
        )}
        <span className="min-w-0">
          <span className="mb-label">{t(d.label)}</span>
          {d.blurb && <span className="mb-blurb">{t(d.blurb)}</span>}
        </span>
        <CaretRight size={14} weight="bold" aria-hidden className="mb-arrow" />
      </button>
    );
  };

  return (
    <Page className="member-calm-more more-page">
      <GlobalMoreSearch
        key={gymApp?.gymId ?? 'loading'}
        gymApp={gymApp}
        onGo={onGo}
        heading={t('More')}
        onBack={onBack}
      >
        <div className="more-page-widgets">
          {groups.length === 0 && (
            <p style={{ color: 'var(--color-text-secondary)', fontSize: 13 }}>
              No matches. Try another word.
            </p>
          )}
          {groups.map(({ group, items }, groupIndex) => (
            <section key={group} aria-label={t(group)}>
              <h3 className="mb-group">{t(group)}</h3>
              <div className="mb-grid">
                {(() => {
                  // Widgets span the row and boxes pair up. A box left alone (its partner switched off, or a search) pairs
                  // with the group's slim widget folded into a box (owner, 2026-12-05); with none to fold, it goes wide.
                  const boxes = items.filter((d) => !WIDGETS.includes(d.path));
                  const odd = boxes.length % 2 === 1;
                  const fold = odd ? items.find((d) => FOLDS.includes(d.path)) : undefined;
                  const lone = odd && !fold ? boxes[boxes.length - 1] : undefined;
                  const before = groups
                    .slice(0, groupIndex)
                    .reduce((count, previous) => count + previous.items.length, 0);
                  return items.map((d, index) => tile(d, before + index, d === lone, d === fold));
                })()}
              </div>
            </section>
          ))}
        </div>
      </GlobalMoreSearch>
    </Page>
  );
}
