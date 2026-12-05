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
  const label = `${t('Switch gym')}${name ? ` · ${name}` : ''}`;
  if (compact) return (
    <button type="button" data-more-row className="mb-count mb-gyms-box" data-tone="soft" onClick={onOpen} aria-current={current ? 'page' : undefined} aria-label={label}>
      <span className="mb-gyms-box-mark" aria-hidden="true">{gym && <GymMark name={gym.gymName ?? ''} logoUrl={gym.logoUrl} size={40} />}</span>
      <strong className="mb-gyms-box-name">{gym ? name : gym === null ? t('Gyms') : '·'}</strong>
      <small>{t('Switch gym')}</small>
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
      <span className="mb-gyms-count mb-gyms-switch"><ArrowsLeftRight size={20} weight="bold" aria-hidden="true" /><small>{t('Switch gym')}</small></span>
    </button>
  );
}
