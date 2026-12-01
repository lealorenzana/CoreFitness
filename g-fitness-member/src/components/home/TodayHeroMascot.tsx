import { useEffect, useRef } from 'react';
import GymMark from '../ui/GymMark';
import { installTodayMascotMotion } from './todayMascotMotion';
import './today-hero-mascot.css';

export default function TodayHeroMascot({ gym }: {
  gym: { gymName: string; logoUrl?: string | null } | null;
}) {
  const sprite = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sprite.current) return installTodayMascotMotion(sprite.current);
  }, []);

  return (
    <div ref={sprite} className="today-mascot-sprite today-hero-mascot" data-today-mascot aria-hidden="true">
      {gym && (
        <span className="today-mascot-flag">
          <span className="today-mascot-flag-cloth">
            <GymMark name={gym.gymName} logoUrl={gym.logoUrl} size={26} />
          </span>
        </span>
      )}
    </div>
  );
}
