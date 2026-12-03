import { useEffect, useId, useState } from 'react';
import { Barbell, CaretDown, CheckCircle, Play, Timer } from '@phosphor-icons/react';
import { NocButton } from '../ui/noc';
import { getProgramDayRoutine, type ProgramDayRow } from '../../lib/api/programs';
import type { Routine } from '../../lib/api/routines';

const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const time = (seconds: number) => seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m${seconds % 60 ? ` ${seconds % 60}s` : ''}`;

export default function ProgramDayPreview({ day, open, done, next, busy, following, onToggle, onStart }: {
  day: ProgramDayRow; open: boolean; done: boolean; next: boolean; busy: boolean; following: boolean;
  onToggle: () => void; onStart: () => void;
}) {
  const id = useId();
  const [routine, setRoutine] = useState<Routine | null | undefined>(undefined);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open || routine !== undefined) return;
    let alive = true;
    void getProgramDayRoutine(day.id, day.workoutId, day.workoutName).then(value => {
      if (alive) { setRoutine(value); setError(false); }
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [open, routine, day.id, day.workoutId, day.workoutName, attempt]);
  return <article className="program-day-card" data-open={open} data-next={next}>
    <button type="button" className="program-day-trigger" aria-expanded={open} aria-controls={id} onClick={onToggle}>
      <span className="program-day-mark">{done ? <CheckCircle size={23} weight="fill" aria-label="Completed" /> : DAY[day.day] || `Day ${day.day}`}</span>
      <span className="program-day-heading"><strong>{day.workoutName}</strong><small>{next ? 'Up next · ' : ''}{routine ? `${routine.exercises.length} ${routine.exercises.length === 1 ? 'exercise' : 'exercises'} · ${routine.exercises.reduce((sum, ex) => sum + ex.targetSets, 0)} sets` : 'See exercises & targets'}</small></span>
      <CaretDown size={17} className="program-day-chevron" aria-hidden="true" />
    </button>
    {open && <div id={id} className="program-day-content">
      {error ? <div className="program-day-message" role="alert"><p>Could not load these exercises.</p><button type="button" onClick={() => { setError(false); setAttempt(value => value + 1); }}>Try again</button></div> : routine === undefined ? <p className="program-day-message" role="status">Loading exercises…</p> : !routine?.exercises.length ? <p className="program-day-message">The exercises for this workout have not been published yet.</p> : <>
        <div className="program-exercise-label"><span>Exercises & targets</span><span>{routine.exercises.length} total</span></div>
        <ol className="program-exercise-list">{routine.exercises.map((ex, index) => <li key={ex.id ?? `${ex.exerciseId}:${index}`}>
          <span className="program-exercise-icon" aria-hidden="true">{ex.isTimed ? <Timer size={17} /> : <Barbell size={17} />}</span>
          <div><strong>{ex.name}</strong><p>{ex.targetSets} {ex.targetSets === 1 ? 'set' : 'sets'} × {ex.isTimed ? ex.targetSeconds == null ? 'timed' : time(ex.targetSeconds) : ex.targetReps == null ? 'prescribed reps' : `${ex.targetReps} reps`}{ex.targetWeightKg != null ? ` · ${ex.targetWeightKg} kg` : ''}</p><small>{ex.restSeconds > 0 ? `${time(ex.restSeconds)} rest` : 'No rest prescribed'}{ex.lastWeek ? ` · ${ex.lastWeek}` : ''}</small></div>
          <span className="program-exercise-order" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
        </li>)}</ol>
        {routine.notes && <p className="program-day-notes">{routine.notes}</p>}
      </>}
      {following && !done && <NocButton className="w-full" variant="fill" disabled={busy} icon={<Play size={14} weight="fill" />} onClick={onStart}>{busy ? 'Starting…' : 'Start workout'}</NocButton>}
    </div>}
  </article>;
}
