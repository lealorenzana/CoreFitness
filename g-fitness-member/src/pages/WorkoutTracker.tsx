import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, CaretDown, CaretLeft, CaretRight, Check, ClockCounterClockwise, ListBullets, Play, Plus, Timer, Trash, Trophy } from '@phosphor-icons/react';
import './workout-tracker.css';
import './routines.css';
import './membership-page-theme.css';
import '../components/workout/program-progress.css';
import { SkeletonList } from '../components/ui/Skeleton';
import { Field, TextInput } from '../components/ui/Field';
import ExercisePicker from '../components/ui/ExercisePicker';
import QuickWorkoutList from '../components/workout/QuickWorkoutList';
import { quickSets, type QuickRow } from '../components/workout/quickWorkout';
import { RecordSection } from '../components/account/record';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton, SectionHead } from '../components/ui/noc';
import WorkoutCompletion, { type WorkoutFinishSummary } from '../components/workout/WorkoutCompletion';
import WorkoutRest from '../components/workout/WorkoutRest';
import { beatLast } from '../components/workout/workoutResults';
import { discardSession, getSession, lastSetsFor, type LastSet, type Routine } from '../lib/api/routines';
import { setWasRecord } from '../lib/api/records';
import { dropManualWorkoutDraft, manualExerciseKey, readManualWorkoutDraft, saveManualWorkoutDraft, type ManualExerciseChoice, type ManualSetDraft } from '../lib/manualWorkoutDraft';
import { Confetti, WorkoutBackdrop } from '../components/workout/WorkoutParts';
import { glassCard, iconFor } from '../components/workout/workoutFx';
import Modal from '../components/ui/Modal';
import { toast } from '../components/ui/Toast';
import FeatureLock from '../components/ui/FeatureLock';
import { getCurrentMemberId } from '../services/bookingService';
import {
  listExercises, getOpenSession, startSession, completeSession,
  listSets, addSet, deleteSet,
  type Exercise, type WorkoutSet,
} from '../lib/api/workoutSets';
import { errorMessage } from '../utils/errorMessage';

/**
 * Manual training or quick entry for a completed workout (migration 0050).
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
  const [mode, setMode] = useState<'live' | 'quick'>('live');
  const date = new Date();
  const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const [performedOn, setPerformedOn] = useState(today);
  const [duration, setDuration] = useState('');
  const [batchCount, setBatchCount] = useState('1');
  /** Already finished: the list being filled in, saved in one go (owner 2026-12-06). */
  const [quickRows, setQuickRows] = useState<QuickRow[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(60);
  const [restMin, setRestMin] = useState(false);
  const [overview, setOverview] = useState(false);
  const [choices, setChoices] = useState<ManualExerciseChoice[]>([]);
  const [drafts, setDrafts] = useState<Record<string, ManualSetDraft>>({});
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [records, setRecords] = useState<{ name: string; line: string }[]>([]);
  const [completion, setCompletion] = useState<{ summary: WorkoutFinishSummary; routine: Routine; last: Map<string, LastSet[]>; compared: boolean; durationKnown: boolean } | null>(null);

  // The set being entered.
  const [exerciseId, setExerciseId] = useState('');
  const [customName, setCustomName] = useState<string | null>(null);
  const [customDraft, setCustomDraft] = useState('');
  const [addingCustom, setAddingCustom] = useState(false);
  const [entryOpen, setEntryOpen] = useState(true);
  const [reps, setReps] = useState('');
  const [weight, setWeight] = useState('');
  const [seconds, setSeconds] = useState('');
  const [minutes, setMinutes] = useState('');

  const chosen = exercises.find((e) => e.id === exerciseId) ?? null;
  const exerciseName = chosen?.name ?? customName ?? (exerciseId ? 'Unavailable exercise' : null);
  const isTimed = chosen?.isTimed ?? false;
  const activeKey = exerciseId || (customName ? `custom:${customName}` : '');
  useEffect(() => {
    if (!logId || mode !== 'live' || completion) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [logId, mode, completion]);
  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const clock = (value: number) => `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
  const restLeft = restUntil ? Math.max(0, Math.ceil((restUntil - now) / 1000)) : 0;
  const startRest = (at: number) => { setNow(at); setRestUntil(at + 60000); setRestTotal(60); setRestMin(false); };
  const skipRest = () => { setRestUntil(null); setRestMin(false); };
  const adjustRest = (delta: number) => {
    const applied = Math.max(0, restLeft + delta) - restLeft;
    setRestUntil(value => value === null ? null : value + applied * 1000);
    setRestTotal(value => Math.max(1, value + applied));
  };

  useEffect(() => {
    if (loading || !memberId || !logId || completion) return;
    saveManualWorkoutDraft(memberId, logId, { choices, drafts: activeKey ? { ...drafts, [activeKey]: { reps, weight, minutes, seconds, entryOpen, count: batchCount } } : drafts, active: activeKey || null, mode, duration });
  }, [loading, memberId, logId, completion, choices, drafts, activeKey, reps, weight, minutes, seconds, entryOpen, mode, duration, batchCount]);

  const refreshSets = useCallback(async (id: string, owner: string) => {
    const recorded = await listSets(id);
    setSets(recorded);
    const saved = readManualWorkoutDraft(owner, id);
    setMode(saved?.mode ?? 'live'); setDuration(saved?.duration ?? '');
    const merged = [...(saved?.choices ?? [])];
    for (const set of recorded) {
      const item = { exerciseId: set.exerciseId, customName: set.customName };
      if (!merged.some(choice => manualExerciseKey(choice) === manualExerciseKey(item))) merged.push(item);
    }
    setChoices(merged); setDrafts(saved?.drafts ?? {});
    const active = merged.find(choice => manualExerciseKey(choice) === saved?.active) ?? merged[merged.length - 1];
    if (active) {
      const key = manualExerciseKey(active); const draft = saved?.drafts[key];
      const rows = recorded.filter(set => (set.exerciseId ?? `custom:${set.customName}`) === key);
      const previous = rows[rows.length - 1];
      setExerciseId(active.exerciseId ?? ''); setCustomName(active.customName);
      setReps(draft?.reps ?? ''); setWeight(draft?.weight ?? (previous?.weightKg == null ? '' : String(previous.weightKg)));
      setMinutes(draft?.minutes ?? ''); setSeconds(draft?.seconds ?? ''); setEntryOpen(draft?.entryOpen ?? rows.length === 0);
      setBatchCount(typeof draft?.count === 'string' ? draft.count : '1');
    }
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
          if (open.performedOn) setPerformedOn(open.performedOn);
          setStartedAt(open.startedAt && Number.isFinite(Date.parse(open.startedAt)) ? Date.parse(open.startedAt) : null);
          await refreshSets(open.id, id);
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
      const id = await startSession(memberId, null, mode === 'quick' ? performedOn : undefined);
      setLogId(id); setStartedAt(Date.now());
      setSets([]); setChoices([]); setDrafts({});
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
    !!exerciseName && (!exerciseId || !!chosen) && !addingCustom &&
    (isTimed ? /^\d*$/.test(minutes) && /^\d*$/.test(seconds) && Number(minutes || 0) * 60 + Number(seconds || 0) > 0 : /^\d+$/.test(reps) && Number(reps) > 0 && (weight.trim() === '' || Number.isFinite(Number(weight)) && Number(weight) >= 0)) &&
    (mode === 'live' || /^\d+$/.test(batchCount) && Number(batchCount) >= 1 && Number(batchCount) <= 20);

  const record = async (recordedAt: number) => {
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
      const count = mode === 'quick' ? Number(batchCount) : 1;
      for (let index = 0; index < count; index++) {
        const row = { ...entry, setNumber: nextSetNumber + index };
        const id = await addSet(logId, row);
        setSets(current => [...current, { id, ...row, distanceM: null }]);
        // If a later row fails, retry only the remaining sets.
        if (mode === 'quick') setBatchCount(String(count - index - 1 || 1));
        void setWasRecord(id).then(isRecord => { if (isRecord) setRecords(current => [...current, { name: exerciseName!, line: isTimed ? `${entry.durationSeconds} s` : `${entry.weightKg != null ? `${entry.weightKg} kg × ` : ''}${entry.reps} reps` }]); }).catch(() => undefined);
      }
      // Weight is kept between sets — it usually stays the same or moves a
      // little, and retyping 62.5 for every set is how a tracker stops being
      // used. Reps and time clear, because those are what change.
      setReps('');
      setSeconds('');
      setMinutes('');
      setEntryOpen(false);
      setDrafts(current => ({ ...current, [activeKey]: { reps: '', weight, minutes: '', seconds: '', entryOpen: false } }));
      if (mode === 'live') startRest(recordedAt);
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

  const completeWorkout = async (finishedAt: number, given?: { id: string; rows: WorkoutSet[] }) => {
    const logIdNow = given?.id ?? logId; const setsNow = given?.rows ?? sets;
    if (!logIdNow || !setsNow.length || (busy && !given)) return;
    setBusy(true); setError(null);
    try {
      // Read previous completed-session results before closing this one.
      let compared = true;
      const last = await lastSetsFor([...new Set(setsNow.map(set => set.exerciseId).filter((id): id is string => !!id))]).catch(() => { compared = false; return new Map<string, LastSet[]>(); });
      let start = startedAt;
      if (start === null) {
        const session = await getSession(logIdNow).catch(() => null);
        if (session?.startedAt && Number.isFinite(Date.parse(session.startedAt))) start = Date.parse(session.startedAt);
      }
      const workoutMinutes = mode === 'quick' ? (duration.trim() ? Number(duration) : null) : start === null ? null : Math.max(1, Math.round((finishedAt - start) / 60000));
      if (workoutMinutes !== null && (!Number.isFinite(workoutMinutes) || workoutMinutes <= 0 || workoutMinutes > 1440)) throw new Error('Enter a workout duration between 1 and 1440 minutes.');
      const how = await completeSession(logIdNow, workoutMinutes);
      const now = new Date().toISOString();
      const groups = given ? groupRows([], given.rows) : grouped;
      const summaryRoutine: Routine = { id: logIdNow, name: 'Your workout', notes: null, position: 0, updatedAt: now, source: 'member', authorName: null, editedByName: null, editedAt: null,
        exercises: [...groups].filter(([, group]) => group.rows.length > 0).map(([key, group]) => { const recent = group.rows[group.rows.length - 1]; const known = exercises.find(ex => ex.id === recent.exerciseId); return {
          exerciseId: recent.exerciseId, customName: recent.customName, name: group.name, isTimed: recent.durationSeconds !== null,
          targetSets: group.rows.length, targetReps: recent.reps, targetWeightKg: recent.weightKg, targetSeconds: recent.durationSeconds,
          restSeconds: 0, muscleGroup: known?.muscleGroup, equipment: known?.equipment, id: key,
        }; }) };
      const beat = setsNow.filter(set => set.exerciseId && beatLast(set, last.get(set.exerciseId)?.find(previous => previous.setNumber === set.setNumber))).length;
      setCompletion({ routine: summaryRoutine, last, compared, durationKnown: workoutMinutes !== null, summary: { minutes: workoutMinutes ?? 0, sets: setsNow.length, volume: setsNow.reduce((sum, set) => sum + (set.weightKg ?? 0) * (set.reps ?? 0), 0), beat, waiting: how === 'queued' } });
      if (memberId) dropManualWorkoutDraft(memberId, logIdNow);
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  const quickReady = quickSets(quickRows);
  const saveQuick = async () => {
    if (!memberId || busy || quickReady.length === 0) return;
    setBusy(true); setError(null);
    try {
      const id = await startSession(memberId, null, performedOn);
      const saved: WorkoutSet[] = [];
      for (const row of quickReady) saved.push({ id: await addSet(id, row), ...row, exerciseId: row.exerciseId ?? null, customName: row.customName ?? null,
        reps: row.reps ?? null, weightKg: row.weightKg ?? null, durationSeconds: row.durationSeconds ?? null, distanceM: null });
      setLogId(id); setSets(saved);
      setBusy(false);
      // An already finished workout's length is the Duration field, never the clock, so the finish time is unused.
      await completeWorkout(0, { id, rows: saved });
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };

  /** Discard (owner 2026-12-06): throw the open workout away, its sets with it, and go back to Routines. */
  const discard = async () => {
    if (!logId || busy) return;
    setBusy(true); setError(null);
    try {
      await discardSession(logId);
      if (memberId) dropManualWorkoutDraft(memberId, logId);
      toast.success('Workout discarded.');
      navigate('/member/track', { replace: true });
    } catch (err) { setError(errorMessage(err)); setBusy(false); }
  };

  const finish = (finishedAt: number) => {
    const pending = { ...drafts, ...(activeKey ? { [activeKey]: { reps, weight, minutes, seconds, entryOpen } } : {}) };
    const hasUnlogged = Object.values(pending).some(draft => draft.entryOpen && !!(draft.reps.trim() || draft.minutes.trim() || draft.seconds.trim()));
    if (hasUnlogged) { setConfirmFinish(true); return; }
    void completeWorkout(finishedAt);
  };

  const groupRows = (picked: ManualExerciseChoice[], rows: WorkoutSet[]) => {
    const out = new Map<string, { name: string; rows: WorkoutSet[] }>();
    for (const choice of picked) {
      out.set(manualExerciseKey(choice), { name: exercises.find(ex => ex.id === choice.exerciseId)?.name ?? choice.customName ?? 'Unavailable exercise', rows: [] });
    }
    for (const set of rows) {
      const key = set.exerciseId ?? `custom:${set.customName}`;
      const group = out.get(key);
      if (group) group.rows.push(set);
      else out.set(key, {
        name: exercises.find(exercise => exercise.id === set.exerciseId)?.name ?? set.customName ?? 'Exercise',
        rows: [set],
      });
    }
    return out;
  };
  const grouped = groupRows(choices, sets);

  const activeRows = grouped.get(activeKey)?.rows ?? [];
  const exerciseOrder = [...grouped.keys()];
  const activeIndex = exerciseOrder.indexOf(activeKey);
  const selectExercise = (id: string, name: string | null, previousWeight: number | null = null) => {
    if (activeKey) setDrafts(current => ({ ...current, [activeKey]: { reps, weight, minutes, seconds, entryOpen, count: batchCount } }));
    const nextKey = id || (name ? `custom:${name}` : '');
    if (nextKey) setChoices(current => current.some(choice => manualExerciseKey(choice) === nextKey) ? current : [...current, { exerciseId: id || null, customName: name }]);
    const draft = drafts[nextKey];
    setExerciseId(id); setCustomName(name); setAddingCustom(false); setError(null);
    setReps(draft?.reps ?? ''); setSeconds(draft?.seconds ?? ''); setMinutes(draft?.minutes ?? '');
    setWeight(draft?.weight ?? (previousWeight == null ? '' : String(previousWeight))); setEntryOpen(draft?.entryOpen ?? true);
    setBatchCount(typeof draft?.count === 'string' ? draft.count : '1');
  };
  const focusExercise = (key: string) => {
    if (key === activeKey || busy) return;
    const choice = choices.find(item => manualExerciseKey(item) === key);
    const rows = grouped.get(key)?.rows; const previous = rows?.[rows.length - 1];
    if (!choice && !previous) return;
    selectExercise(choice?.exerciseId ?? previous?.exerciseId ?? '', choice?.customName ?? previous?.customName ?? null, previous?.weightKg);
    if (!drafts[key]) setEntryOpen(!rows?.length);
  };
  const addExercise = () => { selectExercise('', null); setCustomDraft(''); };

  const title = (
    <PageTitle back fallback="/member/track" title="Track a workout"
      subtitle={logId
        ? `${grouped.size} exercise${grouped.size === 1 ? '' : 's'} · ${sets.length} set${sets.length === 1 ? '' : 's'} so far`
        : 'Record what you lift, set by set'} />
  );

  if (loading) {
    return (
      <Page className={`workout-log${logId ? ' is-manual-active' : ''}`}>
        {!logId && title}
        <SkeletonList count={2} />
      </Page>
    );
  }

  if (completion) return <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
    <section className="manual-completion"><WorkoutBackdrop icon={Trophy} cue="manual-complete" /><Confetti />
      <WorkoutCompletion routine={completion.routine} sets={sets} last={completion.last} done={completion.summary} logId={logId} records={records}
        comparisonAvailable={completion.compared} durationKnown={completion.durationKnown}
        performedOn={mode === 'quick' ? performedOn : undefined}
        onAttendance={() => navigate('/member/attendance-history')} onRoutines={() => navigate('/member/track', { replace: true })} />
    </section>
  </FeatureLock>;

  const Err = error && (
    <p role="alert" style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-secondary)' }}>{error}</p>
  );

  return (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
      <div inert={mode === 'live' && restLeft > 0 && !restMin ? true : undefined} className="manual-page-frame">
      <Page className={`workout-log${logId ? ' is-manual-active' : ' member-compact-page membership-themed-page profile-record-page member-routines rt2 wl3-page'}`}>
        {!logId && title}
        {Err}

        {!logId ? (
          <section className="wl3" aria-label="Log a workout">
            {/* Routines' build (owner 2026-12-06): the two ways to log as square widgets, no picture. */}
            <div className="prg-squares wl3-modes" role="group" aria-label="Logging mode">
              <button type="button" className={`prg-sq ${mode === 'live' ? 'prg-sq--brand' : 'prg-sq--dark'}`} aria-pressed={mode === 'live'} onClick={() => setMode('live')}>
                <span className="prg-sq-top"><span className="prg-sq-icon"><Play size={16} weight="fill" aria-hidden /></span>{mode === 'live' && <Check size={16} weight="bold" aria-hidden />}</span>
                <strong className="prg-sq-word">Train now</strong>
                <small>Log each set as you go</small>
              </button>
              <button type="button" className={`prg-sq ${mode === 'quick' ? 'prg-sq--brand' : 'prg-sq--dark'}`} aria-pressed={mode === 'quick'} onClick={() => setMode('quick')}>
                <span className="prg-sq-top"><span className="prg-sq-icon"><ClockCounterClockwise size={16} aria-hidden /></span>{mode === 'quick' && <Check size={16} weight="bold" aria-hidden />}</span>
                <strong className="prg-sq-word">Already finished</strong>
                <small>Record it in a few taps</small>
              </button>
            </div>
            <p className="wl3-note">{mode === 'live' ? 'Train one exercise at a time. No routine needed.' : 'Already trained? Record what you did in a few taps.'}</p>
            {mode === 'quick' && <div className="manual-quick-details wl3-quick">
              <Field label="Workout date"><TextInput type="date" value={performedOn} max={today} onChange={event => setPerformedOn(event.target.value)} /></Field>
              <Field label="Duration (min)"><TextInput inputMode="numeric" placeholder="Optional" value={duration} onChange={event => setDuration(event.target.value)} /></Field>
            </div>}
            {mode === 'quick' ? <>
              {/* Already finished (owner 2026-12-06): a list to fill in, saved in one go. No player, no timer. */}
              <article className="pr-document" aria-label="What you did">
                <RecordSection id="quick" number="01" title="What you did">
                  <QuickWorkoutList exercises={exercises} rows={quickRows} onChange={setQuickRows} />
                </RecordSection>
              </article>
              <NocButton variant="fill" icon={<Check size={15} weight="bold" aria-hidden="true" />} onClick={() => void saveQuick()} disabled={busy || !memberId || quickReady.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(performedOn) || performedOn > today || !!duration && (!/^\d+$/.test(duration) || Number(duration) < 1 || Number(duration) > 1440)} className="w-full">
                {busy ? 'Saving…' : quickReady.length ? `Save workout · ${quickReady.length} ${quickReady.length === 1 ? 'set' : 'sets'}` : 'Save workout'}
              </NocButton>
              <p className="wl3-note wl3-autosave"><Check size={15} weight="bold" aria-hidden="true" />Empty sets are skipped. Nothing is saved until you tap Save workout.</p>
            </> : <>
              <NocButton variant="fill" icon={<Play size={15} weight="fill" aria-hidden="true" />} onClick={() => void begin()} disabled={busy || !memberId} className="w-full">
                {busy ? 'Starting…' : 'Start workout'}
              </NocButton>
              <p className="wl3-note wl3-autosave"><Check size={15} weight="bold" aria-hidden="true" />Each set saves as you go, so you can pick up where you left off.</p>
            </>}
          </section>
        ) : (
          <section className={`manual-workout${exerciseName ? ' has-exercise' : ''}`} aria-label="Manual workout session">
            {exerciseName && <WorkoutBackdrop icon={iconFor({ name: exerciseName, muscleGroup: chosen?.muscleGroup, equipment: chosen?.equipment, isTimed })} cue={activeKey} />}
            <div className="manual-workout-content">
            <header className="manual-player-bar">
              <button type="button" aria-label="Leave workout and resume later" onClick={() => navigate('/member/track')}><CaretDown size={19} /></button>
              <div><span>{mode === 'quick' ? 'Quick workout entry' : 'Manual workout'}</span><strong>{mode === 'quick' ? `${sets.length} sets saved` : clock(elapsed)}{mode === 'live' && <Timer size={14} />}</strong></div>
              <button type="button" aria-label="Exercises in this session" aria-expanded={overview} onClick={() => setOverview(value => !value)}><ListBullets size={20} /></button>
            </header>
            {exerciseOrder.length > 0 && <div className="manual-progress" aria-label="Session exercises">{exerciseOrder.map(key => <button key={key} type="button" aria-label={`View ${grouped.get(key)?.name}`} aria-current={key === activeKey ? 'step' : undefined} data-recorded={!!grouped.get(key)?.rows.length} onClick={() => focusExercise(key)} />)}</div>}
            {overview && <section className="manual-previous" aria-label="Session overview">{[...grouped].map(([key, group]) => <button type="button" key={key} onClick={() => { focusExercise(key); setOverview(false); }}><span><strong>{group.name}</strong><small>{group.rows.length} sets recorded</small></span><CaretRight size={17} /></button>)}{!grouped.size && <p>Choose your first exercise below.</p>}</section>}
            {!exerciseName ? <>
              <div className="manual-selection-head"><span className="manual-kicker">Build your session</span><h2>Add an exercise</h2><p>Choose what you are training next.</p></div>
              <div className="manual-choice-art" aria-hidden="true"><Barbell size={70} weight="duotone" /></div>
              <section className="manual-choice-panel">
                <Field label="Browse exercises" as="div">
                  <ExercisePicker autoOpen={!addingCustom} exercises={exercises} value="" onChange={id => selectExercise(id, null)} />
                </Field>
                {addingCustom ? <form className="workout-log-custom" onSubmit={event => {
                  event.preventDefault(); const name = customDraft.trim(); if (name) selectExercise('', name);
                }}>
                  <Field label="Exercise name"><TextInput value={customDraft} onChange={event => setCustomDraft(event.target.value)} maxLength={80} required autoFocus /></Field>
                  <div className="workout-log-custom-actions"><NocButton variant="ghost" onClick={() => setAddingCustom(false)}>Cancel</NocButton><NocButton type="submit" variant="structure" disabled={!customDraft.trim()}>Use exercise</NocButton></div>
                </form> : <button type="button" className="workout-log-custom-link" onClick={() => { setCustomDraft(''); setAddingCustom(true); }}><Plus size={15} />Add your own exercise</button>}
              </section>
              {grouped.size > 0 && <section className="manual-previous"><SectionHead title="In this session" />{[...grouped].map(([key, group]) => <button key={key} type="button" onClick={() => focusExercise(key)}><span><strong>{group.name}</strong><small>{group.rows.length} sets recorded</small></span><CaretRight size={17} /></button>)}</section>}
            </> : <>
              <header className="manual-exercise-header">
                <div className="manual-exercise-top"><span className="manual-kicker manual-status">{mode === 'quick' ? 'Quick entry' : entryOpen ? 'Logging set' : 'Set complete'}</span><div className="manual-exercise-nav">
                  <button type="button" disabled={activeIndex <= 0 || busy} aria-label="Previous exercise" onClick={() => focusExercise(exerciseOrder[activeIndex - 1])}><CaretLeft size={16} /></button>
                  <span>{activeIndex + 1} / {exerciseOrder.length}</span>
                  <button type="button" disabled={activeIndex >= exerciseOrder.length - 1 || busy} aria-label="Next exercise" onClick={() => focusExercise(exerciseOrder[activeIndex + 1])}><CaretRight size={16} /></button>
                </div></div>
                <h2>{exerciseName}</h2>
                <p>{chosen ? [chosen.muscleGroup.replace(/_/g, ' '), chosen.equipment].filter(Boolean).join(' · ') : exerciseId ? 'No longer in the catalogue' : 'Your own exercise'} · {activeRows.length} {activeRows.length === 1 ? 'set' : 'sets'} recorded</p>
              </header>
              <div className="manual-set-heading"><span>Sets</span>{!entryOpen && <button type="button" disabled={busy} onClick={() => setEntryOpen(true)}><Plus size={15} />Add set</button>}</div>
              <div className="manual-set-list">
                {activeRows.map(set => <div key={set.id} className="manual-set-row" style={glassCard}>
                  <span className="manual-set-number">{set.setNumber}</span>
                  <span className="manual-set-copy"><strong>{set.durationSeconds != null ? `${Math.floor(set.durationSeconds / 60)}m ${set.durationSeconds % 60}s` : `${set.weightKg != null ? `${set.weightKg} kg × ` : ''}${set.reps} reps`}</strong><small><Check size={12} />Recorded</small></span>
                  <button type="button" onClick={() => void remove(set.id)} disabled={busy} aria-label={`Remove set ${set.setNumber} of ${exerciseName}`}><Trash size={16} /></button>
                </div>)}
              </div>
              {entryOpen && <form className="manual-set-entry" style={glassCard} onSubmit={event => { event.preventDefault(); void record(Date.now()); }}>
                <SectionHead title={mode === 'quick' ? 'What did you do?' : `Set ${nextSetNumber}`} meta={mode === 'quick' ? 'Enter your results' : 'Record your result'} />
                <div className="manual-set-fields">
                {isTimed ? <>
                  <Field label="Minutes"><TextInput inputMode="numeric" value={minutes} onFocus={event => event.currentTarget.select()} onChange={event => setMinutes(event.target.value)} placeholder="0" /></Field>
                  <Field label="Seconds"><TextInput inputMode="numeric" value={seconds} onFocus={event => event.currentTarget.select()} onChange={event => setSeconds(event.target.value)} placeholder="0" /></Field>
                </> : <>
                  <Field label="Reps"><TextInput inputMode="numeric" value={reps} onFocus={event => event.currentTarget.select()} onChange={event => setReps(event.target.value)} placeholder="8" /></Field>
                  <Field label="Weight (kg)"><TextInput inputMode="decimal" value={weight} onFocus={event => event.currentTarget.select()} onChange={event => setWeight(event.target.value)} placeholder="Optional" /></Field>
                </>}
                </div>
                {mode === 'quick' && <Field label="Number of identical sets" hint="1–20 sets with these results. Add different results separately."><TextInput inputMode="numeric" value={batchCount} onChange={event => setBatchCount(event.target.value)} onFocus={event => event.currentTarget.select()} /></Field>}
                <NocButton type="submit" variant="fill" disabled={!canAdd || busy} icon={<Check size={16} />} className="w-full">{busy ? 'Saving…' : mode === 'quick' ? `Save ${batchCount || '0'} ${batchCount === '1' ? 'set' : 'sets'}` : `Log set ${nextSetNumber}`}</NocButton>
              </form>}
              {!entryOpen && activeRows.length > 0 && <p className="manual-saved-note"><Check size={15} />{activeRows.length} {activeRows.length === 1 ? 'set saved' : 'sets saved'}. Add another set or move to a new exercise.</p>}
              {mode === 'live' && activeRows.length > 0 && <div className="manual-rest"><button type="button" onClick={() => restLeft ? setRestMin(false) : startRest(Date.now())}>
                <Timer size={18} /><span><strong>{restLeft ? clock(restLeft) : 'Rest between sets'}</strong><small>{restLeft ? 'Rest timer · Tap to expand' : 'Start a 60-second rest'}</small></span>
                {restLeft > 0 && <span className="manual-rest-track" aria-hidden="true"><span style={{ width: `${Math.min(100, restLeft / restTotal * 100)}%` }} /></span>}<CaretRight size={17} />
              </button></div>}
            </>}
            <footer className="manual-session-actions">
              {mode === 'quick' && sets.length > 0 && <Field label="Workout duration (min)"><TextInput inputMode="numeric" placeholder="Optional" value={duration} onChange={event => setDuration(event.target.value)} /></Field>}
              {exerciseName && <NocButton variant={entryOpen ? "ghost" : "fill"} className="w-full" icon={<Plus size={17} />} disabled={busy} onClick={addExercise}>Add exercise</NocButton>}
              {sets.length > 0 && <NocButton variant="structure" className="w-full" disabled={busy} onClick={() => finish(Date.now())} icon={<Check size={16} />}>{busy ? 'Finishing…' : 'Finish workout'}</NocButton>}
              <button type="button" className="manual-discard" disabled={busy} onClick={() => setConfirmDiscard(true)}><Trash size={15} aria-hidden="true" />Discard workout</button>
            </footer>
            </div>
          </section>
        )}
        <Modal isOpen={confirmFinish} onClose={() => setConfirmFinish(false)} title="Finish with your saved sets?"
          subtitle="You have unlogged set entries. Return to log them, or finish with the sets already saved."
          confirmLabel="Finish workout" cancelLabel="Keep logging" onConfirm={() => { setConfirmFinish(false); void completeWorkout(Date.now()); }}><span /></Modal>
        <Modal isOpen={confirmDiscard} onClose={() => setConfirmDiscard(false)} title="Discard this workout"
          subtitle={sets.length ? `The ${sets.length} ${sets.length === 1 ? 'set' : 'sets'} you logged go with it. This cannot be undone.` : 'Nothing has been logged yet.'}
          confirmLabel="Discard" cancelLabel="Keep training" onConfirm={() => { setConfirmDiscard(false); void discard(); }}><span /></Modal>
      </Page>
      </div>
      {mode === 'live' && restLeft > 0 && !restMin && <WorkoutRest left={restLeft} total={restTotal}
        upNext={{ title: `${exerciseName ?? 'Your exercise'} · set ${nextSetNumber}`, detail: 'Continue with another set, or add your next exercise.' }}
        onAdjust={adjustRest} onHide={() => setRestMin(true)} onSkip={skipRest} />}
    </FeatureLock>
  );
}
