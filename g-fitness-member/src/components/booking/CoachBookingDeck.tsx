import { useEffect, useMemo, useRef, useState } from 'react';
import { Barbell, CaretLeft, CaretRight, Target } from '@phosphor-icons/react';
import { GOALS, goalScore } from '../../lib/coachGoals';
import { trainerName, type PublicTrainer } from '../../lib/api/directory';
import { getRatingSummaries, type TrainerRatingSummary } from '../../lib/api/trainerRatings';
import { useGymApp } from '../../hooks/useGymApp';
import { listOpenPtSlots } from '../../services/bookingService';
import { Chip } from '../ui/noc';
import { WarpCarousel } from '../ui/warp-carousel';
import { bookingWarpCards } from './bookingWarp';

export default function CoachBookingDeck({ trainers, memberId, initialTrainerId, onPick }: {
  trainers: PublicTrainer[];
  memberId: string | null;
  initialTrainerId?: string | null;
  onPick: (trainer: PublicTrainer) => void;
}) {
  const [goalId, setGoalId] = useState<string | null>(null);
  const goal = GOALS.find(item => item.id === goalId);
  const ranked = useMemo(() => goal
    ? trainers.map(trainer => ({ trainer, score: goalScore(trainer, goal) }))
      .filter(item => item.score > 0).sort((a, b) => b.score - a.score).map(item => item.trainer)
    : trainers, [trainers, goal]);
  const [frontId, setFrontId] = useState(initialTrainerId);
  const current = Math.max(0, ranked.findIndex(trainer => trainer.id === frontId));
  const activeCoach = ranked[current];
  const [touched, setTouched] = useState(false);
  const [ratings, setRatings] = useState<Map<string, TrainerRatingSummary> | null>();
  const [preview, setPreview] = useState<{ id: string; startsAt: string | null } | null>(null);
  const [stageHeight, setStageHeight] = useState(0);
  const picker = useRef<HTMLElement>(null);
  const logo = useGymApp()?.logoUrl ?? null;
  const hasCoaches = trainers.length > 0;
  const { cards, stage } = useMemo(() => bookingWarpCards(ranked.map(trainer => ({
    name: trainerName(trainer),
    trainer,
    ordinal: trainers.indexOf(trainer),
    rating: ratings?.get(trainer.id) ?? null,
  })), logo, ratings === undefined ? 'Loading ratings…' : ratings === null ? 'Ratings unavailable' : undefined), [ranked, trainers, ratings, logo]);

  useEffect(() => {
    let alive = true;
    void getRatingSummaries().then(result => {
      if (alive) setRatings(result);
    }, () => { if (alive) setRatings(null); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!activeCoach || !memberId) return;
    let alive = true;
    void listOpenPtSlots(activeCoach.id, 14, memberId).then(slots => {
      if (alive) setPreview({ id: activeCoach.id, startsAt: slots.find(slot => !slot.conflict)?.startsAt ?? null });
    }, () => { if (alive) setPreview(null); });
    return () => { alive = false; };
  }, [activeCoach, memberId]);

  useEffect(() => {
    const element = picker.current;
    const main = element?.closest('main');
    if (!element || !main) return;
    const fit = () => {
      const top = element.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      // Match the Trainers stage. The reserved 76px fits the controls and page padding.
      setStageHeight(Math.max(0, Math.floor(main.clientHeight - top - 76)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(main);
    return () => observer.disconnect();
  }, [hasCoaches]);

  if (!hasCoaches) return <div className="pt-tarot-empty"><Barbell size={32} /><h2>No coaches available</h2><p>Your gym has not published coaches for booking yet.</p></div>;
  const selectGoal = (id: string) => setGoalId(id === goalId ? null : id);
  const go = (delta: number) => setFrontId(ranked[(current + delta + ranked.length) % ranked.length].id);
  const nextTime = preview?.id === activeCoach?.id ? preview?.startsAt : null;

  return <section ref={picker} className="pt-booking-picker" aria-label="Pick a coach"
    onPointerDownCapture={() => setTouched(true)} onFocusCapture={() => setTouched(true)}>
    <div className="pt-booking-goals" role="group" aria-label="What do you want to work on?">
      <span><Target size={14} weight="bold" aria-hidden /> Find your coach</span>
      {GOALS.map(item => <Chip key={item.id} label={item.label} on={goalId === item.id} onClick={() => selectGoal(item.id)} />)}
    </div>
    {activeCoach ? <>
      <WarpCarousel key={goalId ?? 'all'} cards={cards} index={current}
        onIndexChange={index => setFrontId(ranked[index].id)} onSelect={index => onPick(ranked[index])}
        background={stage} autoplay={!touched && ranked.length > 1} step={1} interval={4.5} zoom={1.7} glowAtEdges
        ariaLabel="Gym coaches. Use the arrow keys to browse and Enter to choose a coach."
        className="pt-booking-stage" style={{ height: stageHeight, minHeight: 0, aspectRatio: 'auto' }} />
      <div className="pt-tarot-controls">
        <button type="button" aria-label="Previous coach" disabled={ranked.length < 2} onClick={() => go(-1)}><CaretLeft size={19} /></button>
        <p><strong>{current + 1}</strong> / {ranked.length}
          {nextTime && <span>Next available · {new Date(nextTime).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>}
          {preview?.id === activeCoach.id && !nextTime && <span>No open times in the next 14 days</span>}
        </p>
        <button type="button" aria-label="Next coach" disabled={ranked.length < 2} onClick={() => go(1)}><CaretRight size={19} /></button>
      </div>
    </> : <div className="pt-booking-stage pt-booking-stage-empty" style={{ background: stage, height: stageHeight }}>
      <p>No coaches match this focus.</p>
      <button type="button" onClick={() => setGoalId(null)}>Show all coaches</button>
    </div>}
  </section>;
}
