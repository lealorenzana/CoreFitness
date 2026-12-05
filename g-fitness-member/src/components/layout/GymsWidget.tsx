import { useEffect, useState } from 'react';
import { ArrowsLeftRight } from '@phosphor-icons/react';
import GymMark from '../ui/GymMark';
import { getGymContext, type GymContext } from '../../lib/gymContext';
import { useT } from '../../lib/i18n';

/**
 * More's Gyms as a widget (owner, 2026-12-05): one solid tile in the gym's light colour, the gym's own logo and name
 * big, and how many gyms you belong to, with Switch when there is more than one. Read from `my_gym_context()`.
 */
/** compact: drawn as a box, to pair with a box whose partner the gym switched off. */
export default function GymsWidget({ onOpen, current, compact }: { onOpen: () => void; current: boolean; compact?: boolean }) {
  const t = useT();
  const [gym, setGym] = useState<GymContext | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void getGymContext().then((g) => { if (alive) setGym(g); }, () => { if (alive) setGym(null); });
    return () => { alive = false; };
  }, []);
  const name = gym ? gym.shortName?.trim() || gym.gymName || '' : '';
  const label = gym ? `${t('Gyms')}: ${name}, ${gym.gymCount} ${gym.gymCount === 1 ? t('gym') : t('gyms')}` : t('Gyms');
  if (compact) return (
    <button type="button" data-more-row className="mb-count mb-gyms-box" data-tone="soft" onClick={onOpen} aria-current={current ? 'page' : undefined} aria-label={label}>
      <span className="mb-gyms-box-mark" aria-hidden="true">{gym && <GymMark name={gym.gymName ?? ''} logoUrl={gym.logoUrl} size={40} />}</span>
      <strong className="mb-gyms-box-name">{gym ? name : gym === null ? t('Gyms') : '·'}</strong>
      <small>{gym ? (gym.gymCount > 1 ? `${gym.gymCount} ${t('gyms')} · ${t('Switch')}` : t('Your gym')) : t('Your gym')}</small>
    </button>
  );
  return (
    <button type="button" data-more-row className="mb-gyms" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={label}>
      <span className="mb-gyms-mark" aria-hidden="true">{gym && <GymMark name={gym.gymName ?? ''} logoUrl={gym.logoUrl} size={52} />}</span>
      <span className="mb-gyms-copy">
        <small>{t('Your gym')}</small>
        <strong>{gym ? name : gym === null ? t('Gyms') : '·'}</strong>
      </span>
      {gym && <span className="mb-gyms-count">
        <strong>{gym.gymCount}</strong>
        <small>{gym.gymCount > 1 ? <><ArrowsLeftRight size={12} weight="bold" aria-hidden="true" />{t('Switch')}</> : gym.gymCount === 1 ? t('gym') : t('gyms')}</small>
      </span>}
    </button>
  );
}
