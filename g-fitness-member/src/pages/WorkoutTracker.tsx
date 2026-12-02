import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Play, Plus, Trash } from '@phosphor-icons/react';
import './workout-tracker.css';
import { SkeletonList } from '../components/ui/Skeleton';
import { Field, TextInput } from '../components/ui/Field';
import ExercisePicker from '../components/ui/ExercisePicker';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton, SectionHead } from '../components/ui/noc';
import FeatureLock from '../components/ui/FeatureLock';
import { getCurrentMemberId } from '../services/bookingService';
import {
  listExercises, getOpenSession, startSession, completeSession,
  listSets, addSet, deleteSet,
  type Exercise, type WorkoutSet,
} from '../lib/api/workoutSets';
import { errorMessage } from '../utils/errorMessage';

/**
 * Recording a workout while you are doing it (migration 0050) — Nocturne redesign.
 *
 * ## One open session, resumed
 *
 * `workout_logs.completed_at IS NULL` is the session in progress. A member sets
 * their phone down between sets and comes back to a locked screen — without
 * resuming, that second visit would start a second session and split one
 * workout into two, wrecking both the count and the history.
 *
 * ## Every set is written when it is entered
 *
 * Not batched into a save at the end. A gym phone runs out of battery, drops
 * off wifi and gets locked constantly; a "Save workout" button at the end is a
 * button that eventually loses an hour of someone's training.
 *
 * ## The set form knows what it is measuring
 *
 * `exercises.is_timed` switches reps+weight for time — asking a member how much
 * weight they used on a plank is how a form teaches people it was not written
 * for them.
 */

export default function WorkoutTracker() {
  const navigate = useNavigate();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [logId, setLogId] = useState<string | null>(null);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // The set being entered.
  const [exerciseId, setExerciseId] = useState('');
  const [customName, setCustomName] = useState<string | null>(null);
  const [customDraft, setCustomDraft] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);
  const [reps, setReps] = useState('');
  const [weight, setWeight] = useState('');
  const [seconds, setSeconds] = useState('');
  const [minutes, setMinutes] = useState('');

  const chosen = exercises.find((e) => e.id === exerciseId) ?? null;
  const exerciseName = chosen?.name ?? customName;
  const isTimed = chosen?.isTimed ?? false;

  const refreshSets = useCallback(async (id: string) => {
    setSets(await listSets(id));
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Could not identify your account.');
        const [ex, open] = await Promise.all([listExercises(), getOpenSession(id)]);
        if (!alive) return;
        setMemberId(id);
        setExercises(ex);
        if (open) {
          setLogId(open.id);
          await refreshSets(open.id);
        }
      } catch (err) {
        if (alive) setError(errorMessage(err));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [refreshSets]);

  const begin = async () => {
    if (!memberId) return;
    setBusy(true);
    setError(null);
    try {
      const id = await startSession(memberId);
      setLogId(id);
      setSets([]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  /** Next set number for this exercise — so three sets of squats read 1, 2, 3. */
  const nextSetNumber = sets.reduce((last, set) => {
    const sameExercise = chosen ? set.exerciseId === chosen.id : !set.exerciseId && set.customName === customName;
    return sameExercise ? Math.max(last, set.setNumber) : last;
  }, 0) + 1;

  const canAdd =
    !!exerciseName && !addingCustom &&
    (isTimed ? seconds.trim() !== '' || minutes.trim() !== '' : reps.trim() !== '');

  const record = async () => {
    if (!logId || !canAdd || busy) return;
    setBusy(true);
    setError(null);
    try {
      const entry = {
        exerciseId: chosen?.id ?? null,
        customName: chosen ? null : customName,
        setNumber: nextSetNumber,
        reps: isTimed ? null : Number(reps),
        weightKg: isTimed || weight.trim() === '' ? null : Number(weight),
        durationSeconds: isTimed ? (Number(minutes || 0) * 60) + Number(seconds || 0) : null,
      };
      const id = await addSet(logId, entry);
      setSets(current => [...current, { id, ...entry, distanceM: null }]);
      // Weight is kept between sets — it usually stays the same or moves a
      // little, and retyping 62.5 for every set is how a tracker stops being
      // used. Reps and time clear, because those are what change.
      setReps('');
      setSeconds('');
      setMinutes('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    if (!logId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteSet(id);
      setSets(current => current.filter(set => set.id !== id));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    if (!logId) return;
    setBusy(true);
    try {
      await completeSession(logId, null);
      navigate('/member/membership?tab=progress');
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const grouped = new Map<string, { name: string; rows: WorkoutSet[] }>();
  for (const set of sets) {
    const key = set.exerciseId ?? `custom:${set.customName}`;
    const group = grouped.get(key);
    if (group) group.rows.push(set);
    else grouped.set(key, {
      name: exercises.find(exercise => exercise.id === set.exerciseId)?.name ?? set.customName ?? 'Exercise',
      rows: [set],
    });
  }

  const title = (
    <PageTitle back fallback="/member/track" title="Track a workout"
      subtitle={logId
        ? `${grouped.size} exercise${grouped.size === 1 ? '' : 's'} · ${sets.length} set${sets.length === 1 ? '' : 's'} so far`
        : 'Record what you lift, set by set'} />
  );

  if (loading) {
    return (
      <Page className="workout-log">
        {title}
        <SkeletonList count={2} />
      </Page>
    );
  }

  const Err = error && (
    <p role="alert" style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-secondary)' }}>{error}</p>
  );

  return (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
      <Page className="workout-log">
        {title}
        {Err}

        {!logId ? (
          <>
            <section className="workout-log-panel">
              <div className="workout-log-start">
                <div><h2>Start a session</h2><p>Choose an exercise and log each set as you finish it.</p></div>
                <div className="workout-log-art" aria-hidden="true"><span /></div>
              </div>
              <div className="workout-log-start-action">
                <NocButton variant="fill" icon={<Play size={15} weight="fill" aria-hidden="true" />} onClick={begin} disabled={busy || !memberId} className="w-full">
                  {busy ? 'Starting…' : 'Start workout'}
                </NocButton>
              </div>
            </section>
            <p className="workout-log-autosave"><Check size={16} weight="bold" aria-hidden="true" />Each set saves as you go, so you can pick up where you left off.</p>
          </>
        ) : (
          <>
            {/* ── The set entry form ── */}
            <section className="workout-log-panel workout-log-entry">
              <SectionHead title="Add a set"
                meta={exerciseName ? `Set ${nextSetNumber}` : undefined} />

              {/* A searchable glass sheet, not a native <select> — the open list of
                  a native select is browser chrome and rendered white-on-blue. */}
              <Field label="Exercise" as="div">
                <ExercisePicker exercises={exercises} value={exerciseId} customName={customName} onChange={id => {
                  setExerciseId(id);
                  setCustomName(null);
                  setAddingCustom(false);
                }} />
              </Field>
              {addingCustom ? (
                <form className="workout-log-custom" onSubmit={event => {
                  event.preventDefault();
                  const name = customDraft.trim();
                  if (!name) return;
                  setExerciseId('');
                  setCustomName(name);
                  setAddingCustom(false);
                }}>
                  <Field label="Exercise name">
                    <TextInput value={customDraft} onChange={event => setCustomDraft(event.target.value)} maxLength={80} required autoFocus />
                  </Field>
                  <div className="workout-log-custom-actions">
                    <NocButton variant="ghost" onClick={() => setAddingCustom(false)}>Cancel</NocButton>
                    <NocButton type="submit" variant="structure" disabled={!customDraft.trim()}>Use exercise</NocButton>
                  </div>
                </form>
              ) : (
                <button type="button" className="workout-log-custom-link" onClick={() => {
                  setCustomDraft(customName ?? '');
                  setAddingCustom(true);
                }}><Plus size={15} aria-hidden="true" /> Add your own exercise</button>
              )}

              {exerciseName && !addingCustom && (isTimed ? (
                <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                  <Field label="Minutes">
                    <TextInput inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="0" />
                  </Field>
                  <Field label="Seconds">
                    <TextInput inputMode="numeric" value={seconds} onChange={(e) => setSeconds(e.target.value)} placeholder="0" />
                  </Field>
                </div>
              ) : (
                <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                  <Field label="Reps">
                    <TextInput inputMode="numeric" value={reps} onChange={(e) => setReps(e.target.value)} placeholder="8" />
                  </Field>
                  <Field label="Weight (kg)">
                    <TextInput inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Optional" />
                  </Field>
                </div>
              ))}

              <NocButton variant="fill" onClick={record} disabled={!canAdd || busy} icon={<Plus size={15} aria-hidden="true" />} className="w-full">
                Add set
              </NocButton>
            </section>

            {/* ── What has been recorded ── */}
            {[...grouped].map(([key, { name, rows }]) => (
              <section key={key}>
                <SectionHead title={name} meta={`${rows.length} set${rows.length === 1 ? '' : 's'}`} />
                <div style={{ marginTop: 2 }}>
                  {rows.map((s, i) => (
                    <div key={s.id}>
                      <div className="flex items-center" style={{ gap: 12, minHeight: 44 }}>
                        <span className="flex-none" style={{ width: 48, fontSize: 13, color: 'var(--color-text-muted)' }}>
                          Set {s.setNumber}
                        </span>
                        <span className="flex-1" style={{ fontSize: 14, color: 'var(--color-text-primary)' }}>
                          {s.durationSeconds != null
                            ? `${Math.floor(s.durationSeconds / 60)}m ${s.durationSeconds % 60}s`
                            : `${s.reps} reps${s.weightKg != null ? ` × ${s.weightKg} kg` : ''}`}
                        </span>
                        <button onClick={() => remove(s.id)} disabled={busy} aria-label={`Remove set ${s.setNumber} of ${name}`}
                          className="grid place-items-center flex-none"
                          style={{ width: 44, height: 44, marginRight: -12, color: 'var(--color-text-muted)' }}>
                          <Trash size={15} />
                        </button>
                      </div>
                      {i < rows.length - 1 && <div className="hair" />}
                    </div>
                  ))}
                </div>
              </section>
            ))}

            {/* Finishing is the member saying the session is over — structure,
                not the next action, which is still "Add set" until it is. */}
            {sets.length > 0 && (
              <NocButton variant="structure" onClick={finish} disabled={busy} icon={<Check size={15} />} className="w-full">
                {busy ? 'Finishing…' : 'Finish workout'}
              </NocButton>
            )}
          </>
        )}
      </Page>
    </FeatureLock>
  );
}
