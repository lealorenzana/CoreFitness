import { useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, CalendarBlank } from '@phosphor-icons/react';
import ProgramNext from '../workout/ProgramNext';
import { Eyebrow, NocButton } from '../ui/noc';
import type { CoachToday } from './coachToday';

/**
 * Today's workout card, with a tab per other thing to train from: your program (when you follow one) and what
 * your coach wrote you (owner, 2026-12-04: beside Your workout, never replacing it; only when the coach wrote one).
 */
export default function WorkoutSwitcher({ children, programs, primary, coach }: {
  children: (primary: boolean) => ReactNode;
  programs: boolean;
  primary: boolean;
  coach?: CoachToday['coach'];
}) {
  const navigate = useNavigate();
  const rail = useRef<HTMLDivElement>(null);
  const [programOn, setProgramOn] = useState(false);
  const [active, setActive] = useState(0);
  const plan = coach?.plans[0] ?? null;
  const tabs = ['workout', ...(programs && programOn ? ['program'] : []), ...(plan ? ['coach'] : [])];
  const at = (tab: string) => tabs.indexOf(tab);
  const many = tabs.length > 1;
  const select = (index: number) => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.current?.scrollTo({ left: index * rail.current.clientWidth, behavior: reduced ? 'instant' : 'smooth' });
  };
  const label = (tab: string) => tab === 'workout' ? 'Your workout' : tab === 'program' ? 'Your program' : `From ${coach?.first ?? 'your coach'}`;
  const isRoutine = plan?.kind === 'routine';
  return <div className="today-workout-switcher">
    {many && <div className="today-workout-switcher-tabs" role="group" aria-label="Choose your workout">
      {tabs.map((tab, i) => <button key={tab} type="button" aria-pressed={active === i} onClick={() => select(i)}>{label(tab)}</button>)}
    </div>}
    <div className="today-workout-switcher-rail" ref={rail} onScroll={event => {
      const el = event.currentTarget;
      setActive(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    }}>
      <div className="today-workout-slide" aria-label="Your workout">{children(primary && (!many || active === 0))}</div>
      {programs && <div className="today-workout-slide" style={{ display: programOn ? undefined : 'none' }} aria-label="Your program">
        <ProgramNext onAvailable={setProgramOn} primary={primary && programOn && active === at('program')} />
      </div>}
      {plan && coach && <div className="today-workout-slide" aria-label={label('coach')} data-today-coach-plan>
        <section style={{ padding: 14, borderRadius: 18, border: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
          <div className="flex items-center justify-between" style={{ gap: 10 }}>
            <Eyebrow mark>{isRoutine ? 'A routine for you' : 'A program for you'}</Eyebrow>
            {coach.plans.length > 1 && <button type="button" onClick={() => navigate(`/member/rooms/${coach.roomId}?tab=classwork`)}
              style={{ fontSize: 12.5, color: 'var(--color-primary-300)', whiteSpace: 'nowrap' }}>See all ({coach.plans.length})</button>}
          </div>
          <p style={{ marginTop: 6, fontSize: 16, fontWeight: 700, color: 'var(--color-text-primary)' }}>{plan.body.split('\n')[0] || (isRoutine ? 'Your routine' : 'Your program')}</p>
          <p style={{ marginTop: 4, fontSize: 12.5, color: 'var(--color-text-muted)' }}>
            {isRoutine ? 'Written for you' : 'Planned for you'} · {new Date(plan.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}
          </p>
          <span className="block" style={{ marginTop: 12 }}>
            <NocButton variant={primary && active === at('coach') ? 'fill' : 'ghost'}
              className={primary && active === at('coach') ? 'w-full' : 'w-full today-quiet-action'}
              icon={isRoutine ? <Barbell size={15} /> : <CalendarBlank size={15} />}
              onClick={() => navigate(isRoutine ? `/member/track/routine/${plan.refId}` : `/member/program/${plan.refId}`)}>
              {isRoutine ? 'Open routine' : 'Open program'}
            </NocButton>
          </span>
        </section>
      </div>}
    </div>
    {many && <div className="today-workout-pagination" aria-hidden="true">{tabs.map((tab, i) => <i key={tab} data-active={active === i} />)}</div>}
  </div>;
}
