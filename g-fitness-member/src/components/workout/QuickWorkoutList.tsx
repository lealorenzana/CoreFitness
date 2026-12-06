import { Plus, Trash, X } from '@phosphor-icons/react';
import ExercisePicker from '../ui/ExercisePicker';
import type { Exercise } from '../../lib/api/workoutSets';
import { blankSet, type QuickRow as Row } from './quickWorkout';

const digits = (v: string) => v.replace(/\D/g, '');
const decimal = (v: string) => v.replace(/[^\d.]/g, '');
import './program-progress.css';

/**
 * Already finished (owner 2026-12-06): no player, just a list. Add each exercise, fill in its sets, save once.
 * The parent saves the whole workout through the same calls the player uses, so points, records and the finish screen
 * stay the same.
 */
export default function QuickWorkoutList({ exercises, rows, onChange }: {
  exercises: Exercise[]; rows: Row[]; onChange: (rows: Row[]) => void;
}) {
  const set = onChange;
  const addMany = (ids: string[]) => set([...rows, ...ids
    .map((id) => exercises.find((e) => e.id === id)).filter((e): e is Exercise => !!e)
    .map((ex) => ({ exerciseId: ex.id, name: ex.name, isTimed: ex.isTimed, sets: [{ ...blankSet }] }))]);
  const addCustom = (name: string) => set([...rows, { exerciseId: '', name, isTimed: false, sets: [{ ...blankSet }] }]);
  const patchSet = (ri: number, si: number, p: Partial<Row['sets'][number]>) =>
    set(rows.map((r, i) => i !== ri ? r : { ...r, sets: r.sets.map((s, j) => j === si ? { ...s, ...p } : s) }));
  // A new set copies the one above: the same weight and reps is the common case.
  const addSet = (ri: number) => set(rows.map((r, i) => i !== ri ? r : { ...r, sets: [...r.sets, { ...(r.sets[r.sets.length - 1] ?? blankSet) }] }));
  const dropSet = (ri: number, si: number) => set(rows.map((r, i) => i !== ri ? r : { ...r, sets: r.sets.filter((_, j) => j !== si) }));
  const dropRow = (ri: number) => set(rows.filter((_, i) => i !== ri));

  return (
    <div className="qw">
      {rows.length === 0 && <p className="qw-empty">Add the exercises you did, then fill in each set.</p>}
      <ol className="qw-list">
        {rows.map((r, ri) => (
          <li key={`${r.exerciseId}-${ri}`} className="qw-item">
            <div className="qw-item-head">
              <span className="rv3-num" aria-hidden>{String(ri + 1).padStart(2, '0')}</span>
              <strong>{r.name}</strong>
              <button type="button" className="qw-icon" aria-label={`Remove ${r.name}`} onClick={() => dropRow(ri)}><Trash size={15} /></button>
            </div>
            <div className="qw-sets" role="table" aria-label={`${r.name} sets`}>
              <div className="qw-set qw-set--head" role="row">
                <span role="columnheader">Set</span>
                {r.isTimed ? <><span role="columnheader">Min</span><span role="columnheader">Sec</span></> : <><span role="columnheader">Reps</span><span role="columnheader">kg</span></>}
                <span />
              </div>
              {r.sets.map((s, si) => (
                <div key={si} className="qw-set" role="row">
                  <span className="qw-set-no" role="cell">{si + 1}</span>
                  {r.isTimed ? <>
                    <input role="cell" aria-label={`${r.name} set ${si + 1} minutes`} inputMode="numeric" placeholder="0" value={s.min} onChange={(e) => patchSet(ri, si, { min: digits(e.target.value) })} />
                    <input role="cell" aria-label={`${r.name} set ${si + 1} seconds`} inputMode="numeric" placeholder="0" value={s.sec} onChange={(e) => patchSet(ri, si, { sec: digits(e.target.value) })} />
                  </> : <>
                    <input role="cell" aria-label={`${r.name} set ${si + 1} reps`} inputMode="numeric" placeholder="0" value={s.reps} onChange={(e) => patchSet(ri, si, { reps: digits(e.target.value) })} />
                    <input role="cell" aria-label={`${r.name} set ${si + 1} weight in kg`} inputMode="decimal" placeholder="None" value={s.weight} onChange={(e) => patchSet(ri, si, { weight: decimal(e.target.value) })} />
                  </>}
                  <button type="button" className="qw-icon" role="cell" aria-label={`Remove set ${si + 1} of ${r.name}`} disabled={r.sets.length === 1} onClick={() => dropSet(ri, si)}><X size={14} /></button>
                </div>
              ))}
            </div>
            <button type="button" className="qw-addset" disabled={r.sets.length >= 20} onClick={() => addSet(ri)}><Plus size={14} weight="bold" aria-hidden />Add set</button>
          </li>
        ))}
      </ol>
      <div className="qw-addex">
        <ExercisePicker exercises={exercises} value="" onChange={(id) => addMany([id])} onChangeMany={addMany} onCustom={addCustom} />
        <span className="prg-pill-btn prg-pill-btn--light" aria-hidden><Plus size={15} weight="bold" />{rows.length ? 'Add another exercise' : 'Add an exercise'}</span>
      </div>
    </div>
  );
}

