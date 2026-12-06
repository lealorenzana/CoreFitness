import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Barbell, CaretDown, DotsSixVertical, Plus, Trash } from '@phosphor-icons/react';
import RoutineWeightAdjuster from '../components/workout/RoutineWeightAdjuster';
import { SkeletonList } from '../components/ui/Skeleton';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton, SectionHead } from '../components/ui/noc';
import { Field, Select, TextInput } from '../components/ui/Field';
import ExercisePicker from '../components/ui/ExercisePicker';
import FeatureLock from '../components/ui/FeatureLock';
import Modal from '../components/ui/Modal';
import { toast } from '../components/ui/Toast';
import { getCurrentMemberId } from '../services/bookingService';
import { coachSaveRoutine, restoreRoutineVersion, routineVersions, type RoutineVersion } from '../lib/api/coachPlace';
import { listExercises, type Exercise } from '../lib/api/workoutSets';
import {
  deleteRoutine, getRoutine, saveRoutine, type RoutineExercise,
} from '../lib/api/routines';
import { errorMessage } from '../utils/errorMessage';

import './routine-editor.css';
import './routines.css';
import './membership-page-theme.css';
import '../components/workout/program-progress.css';
import { RecordRow, RecordSection } from '../components/account/record';

const REST_OPTIONS = [0, 30, 45, 60, 90, 120, 180, 240];

function restLabel(s: number): string {
  if (s === 0) return 'No rest';
  if (s < 60) return `${s} s rest`;
  return s % 60 === 0 ? `${s / 60} min rest` : `${Math.floor(s / 60)} min ${s % 60} s rest`;
}

/** Digits only, or '' — a phone keyboard happily types "1o". */
const num = (v: string) => v.replace(/[^\d.]/g, '');

/** A small − value + control: faster than a keyboard for a number that moves by one. */
function Stepper({
  label, value, onChange, min, max,
}: { label: string; value: number; onChange: (n: number) => void; min: number; max: number }) {
  const btn = {
    width: 34, height: 38, fontSize: 18, lineHeight: 1, color: 'var(--color-text-secondary)',
  } as const;
  return (
    <div className="routine-stepper">
      <p style={{ fontSize: 12, marginBottom: 6, color: 'var(--color-text-muted)' }}>{label}</p>
      <div className="flex items-center justify-between" style={{
        height: 40, borderRadius: 'var(--radius-btn)', border: '1px solid var(--color-hairline)', background: 'var(--color-surface)',
      }}>
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Fewer ${label.toLowerCase()}`} style={btn}>−</button>
        <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text-primary)' }}>{value}</span>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`More ${label.toLowerCase()}`} style={btn}>+</button>
      </div>
    </div>
  );
}

/** Easy mode (owner 2026-12-06): one plain line per setting, its name on the left, a small typeable − number + on the right. */
function EasyStepper({
  label, hint, unit, value, step, min, max, blank = '0', decimal = false, onChange,
}: { label: string; hint?: string; unit?: string; value: number | null; step: number; min: number; max: number; blank?: string; decimal?: boolean; onChange: (n: number | null) => void }) {
  const clamp = (n: number) => Math.min(max, Math.max(min, decimal ? Math.round(n * 100) / 100 : Math.round(n)));
  return (
    <div className="re3-line">
      <span className="re3-tile-label">{label}{hint && <small>{hint}</small>}</span>
      <div className="re3-tile-row">
        <button type="button" aria-label={`Less ${label.toLowerCase()}`} disabled={value == null || value <= min}
          onClick={() => onChange(value == null ? null : blank !== '0' && clamp(value - step) <= 0 ? null : clamp(value - step))}>−</button>
        <label className="re3-tile-value">
          {/* size= sizes the box to its digits, so the unit sits right after the number in every browser. */}
          <input aria-label={label} inputMode={decimal ? 'decimal' : 'numeric'} value={value ?? ''} placeholder={blank} size={Math.max(1, String(value ?? blank).length)}
            onChange={(ev) => { const v = (decimal ? num(ev.target.value) : ev.target.value.replace(/\D/g, '')); onChange(v ? clamp(Number(v)) : null); }} />
          {unit && value != null && <span aria-hidden>{unit}</span>}
        </label>
        <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value != null && value >= max}
          onClick={() => onChange(clamp((value ?? 0) + step))}>+</button>
      </div>
    </div>
  );
}

// A stable key per exercise, so a row keeps its place in the DOM while it is dragged; a patch carries it over.
const ROW_KEYS = new WeakMap<RoutineExercise, string>();
let rowSeq = 0;
const keyOf = (e: RoutineExercise) => {
  let k = ROW_KEYS.get(e);
  if (!k) { k = `ex${rowSeq++}`; ROW_KEYS.set(e, k); }
  return k;
};

const summary = (e: RoutineExercise) => [
  `${e.targetSets} ${e.targetSets === 1 ? 'set' : 'sets'}`,
  e.isTimed ? `${e.targetSeconds ?? '?'} sec` : `${e.targetReps ?? '?'} reps`,
  !e.isTimed && e.targetWeightKg != null ? `${e.targetWeightKg} kg` : null,
].filter(Boolean).join(' · ');

/**
 * Build or change a routine (0086): its name, then its exercises in order, each
 * with the sets, reps and weight you aim for (or time, for a timed exercise)
 * and the rest between sets. Saved whole; the guided workout reads it back.
 */
export default function RoutineEditor() {
  const navigate = useNavigate();
  const { routineId, memberId: traineeId } = useParams();
  // A coach writing or editing their trainee's routine (0174): the same editor,
  // saved through coach_save_routine, which checks the coach may.
  const coachMode = !!traineeId;
  const memberEditor = !coachMode;
  // Back to that trainee's About → Training, where their routines are listed (simplify, 2026-10-28).
  const doneTo = coachMode ? `/trainer/pt/${traineeId}?tab=about` : '/member/track';
  // "Add to a routine" from the exercise library hands its exercise over here.
  const addExerciseId = (useLocation().state as { addExerciseId?: string } | null)?.addExerciseId ?? null;
  const isNew = !routineId || routineId === 'new';
  const [memberId, setMemberId] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState<Exercise[]>([]);
  const [name, setName] = useState('');
  const [items, setItems] = useState<RoutineExercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Earlier versions (0174): a coach's edit keeps the one before, and the member can put it back.
  const [versions, setVersions] = useState<RoutineVersion[]>([]);
  const [reload, setReload] = useState(0);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [weightEdit, setWeightEdit] = useState<{ index: number | null } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const id = coachMode ? traineeId! : await getCurrentMemberId();
        if (!id) throw new Error('Could not identify your account.');
        const [ex, existing] = await Promise.all([
          listExercises(),
          isNew ? Promise.resolve(null) : getRoutine(routineId as string),
        ]);
        if (!alive) return;
        setMemberId(id);
        setCatalogue(ex);
        const handed = addExerciseId ? ex.find((e) => e.id === addExerciseId) : undefined;
        const extra: RoutineExercise[] = handed ? [{
          exerciseId: handed.id, customName: null, name: handed.name, isTimed: handed.isTimed,
          targetSets: 3, targetReps: handed.isTimed ? null : 10, targetWeightKg: null,
          targetSeconds: handed.isTimed ? 30 : null, restSeconds: 90,
        }] : [];
        if (existing && !coachMode) setVersions(await routineVersions(existing.id));
        if (existing) {
          setName(existing.name);
          setItems([...existing.exercises, ...extra]);
        } else if (!isNew) {
          setError('That routine could not be found.');
        } else {
          setItems(extra);
        }
      } catch (err) {
        if (alive) setError(errorMessage(err, 'Could not load the routine'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [isNew, routineId, addExerciseId, coachMode, traineeId, reload]);

  const putBack = async (v: RoutineVersion) => {
    try {
      await restoreRoutineVersion(v.id);
      toast.success('The earlier version is back. This one is kept too, if you change your mind.');
      setReload((n) => n + 1);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not put that version back'));
    }
  };

  const fresh = (ex: Exercise): RoutineExercise => ({
    exerciseId: ex.id, customName: null, name: ex.name, isTimed: ex.isTimed,
    targetSets: 3, targetReps: ex.isTimed ? null : 10, targetWeightKg: null,
    targetSeconds: ex.isTimed ? 30 : null, restSeconds: 90,
  });
  const add = (exerciseId: string) => {
    const ex = catalogue.find((e) => e.id === exerciseId);
    if (!ex) return;
    setExpanded(items.length);
    setItems((prev) => [...prev, fresh(ex)]);
  };
  /** Several from the picker at once (owner 2026-12-06), in the order tapped; none opens, so the list stays readable. */
  const addMany = (ids: string[]) => {
    const picked = ids.map((id) => catalogue.find((e) => e.id === id)).filter((e): e is Exercise => !!e);
    setExpanded(null);
    setItems((prev) => [...prev, ...picked.map(fresh)]);
  };

  /** One the catalogue lacks: saved by name (custom_name), untimed, opened so its sets can be set. */
  const addCustom = (name: string) => {
    setExpanded(items.length);
    setItems((prev) => [...prev, {
      exerciseId: null, customName: name, name, isTimed: false,
      targetSets: 3, targetReps: 10, targetWeightKg: null, targetSeconds: null, restSeconds: 90,
    }]);
  };

  const patch = (i: number, p: Partial<RoutineExercise>) =>
    setItems((prev) => prev.map((e, j) => {
      if (j !== i) return e;
      const next = { ...e, ...p };
      ROW_KEYS.set(next, keyOf(e));
      return next;
    }));
  const swap = (i: number, d: -1 | 1) => setItems((prev) => {
    const j = i + d;
    if (j < 0 || j >= prev.length) return prev;
    const next = [...prev];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });

  // Drag to reorder (owner 2026-12-06): hold the grip and move. The row follows the finger and trades places with a
  // neighbour once it passes that neighbour's middle. The grip also answers the up and down arrow keys.
  const listRef = useRef<HTMLOListElement>(null);
  const drag = useRef<{ i: number; y0: number } | null>(null);
  const [dragging, setDragging] = useState<{ i: number; dy: number } | null>(null);
  // Listened for on the window: React moves the row's node as it trades places, and a moved node loses pointer capture.
  const dragMove = (ev: PointerEvent) => {
    const d = drag.current; const rows = listRef.current?.children;
    if (!d || !rows) return;
    const dy = ev.clientY - d.y0;
    const below = rows[d.i + 1] as HTMLElement | undefined;
    const above = rows[d.i - 1] as HTMLElement | undefined;
    if (dy > 0 && below && dy > below.offsetHeight / 2) { swap(d.i, 1); d.y0 += below.offsetHeight; d.i += 1; }
    else if (dy < 0 && above && -dy > above.offsetHeight / 2) { swap(d.i, -1); d.y0 -= above.offsetHeight; d.i -= 1; }
    setDragging({ i: d.i, dy: ev.clientY - d.y0 });
  };
  const dragEnd = () => {
    drag.current = null; setDragging(null);
    window.removeEventListener('pointermove', dragMove);
    window.removeEventListener('pointerup', dragEnd);
    window.removeEventListener('pointercancel', dragEnd);
  };
  const dragStart = (i: number, ev: ReactPointerEvent<HTMLButtonElement>) => {
    ev.preventDefault();
    drag.current = { i, y0: ev.clientY };
    setExpanded(null);
    setDragging({ i, dy: 0 });
    window.addEventListener('pointermove', dragMove);
    window.addEventListener('pointerup', dragEnd);
    window.addEventListener('pointercancel', dragEnd);
  };
  const move = (i: number, d: -1 | 1) => {
    setExpanded(i + d);
    setItems((prev) => {
      const next = [...prev];
      const j = i + d;
      if (j < 0 || j >= next.length) return prev;
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };
  const remove = (i: number) => { setExpanded(null); setItems((prev) => prev.filter((_, j) => j !== i)); };

  const valid = name.trim().length > 0 && items.length > 0
    && items.every((e) => (e.isTimed ? (e.targetSeconds ?? 0) > 0 : (e.targetReps ?? 0) > 0));

  const save = async () => {
    if (!memberId || !valid || saving) return;
    setSaving(true);
    try {
      if (coachMode) {
        await coachSaveRoutine(memberId, isNew ? null : routineId as string, name.trim(), null, items.map((e) => ({
          exercise_id: e.exerciseId, custom_name: e.customName, target_sets: e.targetSets, target_reps: e.targetReps,
          target_weight_kg: e.targetWeightKg, target_seconds: e.targetSeconds, rest_seconds: e.restSeconds,
        })));
        toast.success(isNew ? `${name.trim()} is in their routines — they've been told.` : `${name.trim()} updated — they've been told, and can put the earlier version back.`);
      } else {
        await saveRoutine(memberId, { id: isNew ? undefined : routineId, name, notes: null, exercises: items });
        toast.success(`${name.trim()} saved.`);
      }
      navigate(doneTo, { replace: true });
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save that routine'));
      setSaving(false);
    }
  };

  const destroy = async () => {
    if (isNew) return;
    try {
      await deleteRoutine(routineId as string);
      toast.success('Routine deleted. Workouts you already did with it are kept.');
      navigate('/member/track', { replace: true });
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete that routine'));
    }
  };

  const title = (
    <PageTitle back fallback={doneTo} title={coachMode ? (isNew ? 'New routine for your trainee' : 'Edit their routine') : isNew ? 'New routine' : 'Edit routine'}
      subtitle={coachMode ? 'They are told when you save, and can go back to the version before' : isNew ? 'Build a workout you can come back to' : 'The exercises, in order, and what you aim for on each'} />
  );

  const picker = <Field label={memberEditor && items.length === 0 ? "Add your first exercise" : "Add an exercise"} as="div">
    <ExercisePicker exercises={catalogue} value="" onChange={add} />
  </Field>;

  const body = (
      <Page className={memberEditor ? "member-routine-editor" : undefined}>
        {title}
        {error && <p role="alert" style={{ fontSize: 13, color: 'var(--color-secondary)' }}>{error}</p>}

        {loading ? <SkeletonList count={3} /> : (
          <>
            <div className={memberEditor ? "routine-edit-details" : undefined}>
              <Field label="Routine name" hint="What kind of day it is — Leg day, Push day, Back and arms">
                <TextInput value={name} maxLength={40} placeholder="e.g. Leg day" onChange={(e) => setName(e.target.value)} />
              </Field>
            </div>

            <section className={memberEditor ? "routine-edit-exercises" : undefined}>
              <SectionHead title="Exercises" meta={memberEditor ? `${items.length} added` : items.length > 0 ? `${items.length}` : undefined} />
              {items.length === 0 && (memberEditor ? <div className="routine-edit-empty">
                <span aria-hidden="true"><Barbell size={32} weight="duotone" /></span>
                <h3>Build your exercise list</h3>
                <p>Choose a movement, then set your sets, reps or time. You can change the order any time.</p>
              </div> : <p style={{ fontSize: 12.5, marginTop: 8, color: 'var(--color-text-muted)' }}>
                Add the first exercise below. You can reorder them any time.
              </p>)}
              <div className="flex flex-col noc-rows routine-exercise-collection" style={{ gap: 12, marginTop: 12 }}>
                {items.map((e, i) => (
                  <div key={`${e.exerciseId ?? e.customName}-${i}`} className="orb-cell routine-edit-card"
                    data-expanded={memberEditor ? expanded === i : undefined}
                    style={{ borderRadius: 14, padding: 14 }}>
                    <div className="flex items-center routine-edit-card-head" style={{ gap: 10 }}>
                      <span className="flex-none grid place-items-center routine-edit-order" style={{
                        width: 26, height: 26, borderRadius: 8, fontSize: 12.5, fontWeight: 700,
                        color: 'var(--color-primary-300)', background: 'color-mix(in srgb, var(--color-primary) 18%, transparent)',
                      }}>{i + 1}</span>
                      <p className="flex-1 min-w-0 truncate routine-edit-name" style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)' }}>{e.name}</p>
                      <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${e.name} up`}
                        className="grid place-items-center disabled:opacity-25" style={{ width: 32, height: 32, color: 'var(--color-text-secondary)' }}>
                        <ArrowUp size={15} />
                      </button>
                      <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`Move ${e.name} down`}
                        className="grid place-items-center disabled:opacity-25" style={{ width: 32, height: 32, color: 'var(--color-text-secondary)' }}>
                        <ArrowDown size={15} />
                      </button>
                      <button type="button" onClick={() => remove(i)} aria-label={`Remove ${e.name}`}
                        className="grid place-items-center" style={{ width: 32, height: 32, color: 'var(--color-text-muted)' }}>
                        <Trash size={15} />
                      </button>
                    </div>

                    {memberEditor && <>
                      <p className="routine-target-summary">{e.targetSets} sets · {e.isTimed ? `${e.targetSeconds ?? '—'} sec` : `${e.targetReps ?? '—'} reps`}{!e.isTimed && e.targetWeightKg != null ? ` · ${e.targetWeightKg} kg` : ''}<small>{restLabel(e.restSeconds)}</small></p>
                      <div className="routine-card-actions">
                        {!e.isTimed && <button type="button" aria-label={`Add weight to ${e.name}`} onClick={() => setWeightEdit({ index: i })}>+ Weight</button>}
                        <button type="button" aria-label={`${expanded === i ? 'Collapse' : 'Edit'} targets for ${e.name}`} aria-expanded={expanded === i} onClick={() => setExpanded(expanded === i ? null : i)}>Targets <CaretDown size={14} /></button>
                      </div>
                    </>}

                    <div className={`grid routine-edit-fields${e.isTimed ? " is-timed" : ""}`} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10, marginTop: 12 }}>
                      <Stepper label="Sets" value={e.targetSets} min={1} max={20} onChange={(n) => patch(i, { targetSets: n })} />
                      {e.isTimed ? (
                        <Field label="Seconds">
                          <TextInput inputMode="numeric" value={e.targetSeconds ?? ''} style={{ minHeight: 40 }}
                            onChange={(ev) => patch(i, { targetSeconds: ev.target.value ? Number(num(ev.target.value)) : null })} />
                        </Field>
                      ) : (
                        <>
                          <Field label="Reps">
                            <TextInput inputMode="numeric" value={e.targetReps ?? ''} style={{ minHeight: 40 }}
                              onChange={(ev) => patch(i, { targetReps: ev.target.value ? Number(num(ev.target.value)) : null })} />
                          </Field>
                          <Field label={memberEditor ? "Weight · kg" : "kg"}>
                            <TextInput inputMode="decimal" value={e.targetWeightKg ?? ''} placeholder="—" style={{ minHeight: 40 }}
                              onChange={(ev) => patch(i, { targetWeightKg: ev.target.value ? Number(num(ev.target.value)) : null })} />
                          </Field>
                        </>
                      )}
                    </div>

                    <div className="routine-edit-rest" style={{ marginTop: 10 }}>
                      {memberEditor && <p className="routine-edit-rest-label">Recovery between sets</p>}
                      <Select value={String(e.restSeconds)} aria-label={`Rest after each set of ${e.name}`}
                        onChange={(ev) => patch(i, { restSeconds: Number(ev.target.value) })}>
                        {REST_OPTIONS.map((s) => <option key={s} value={s}>{restLabel(s)} between sets</option>)}
                      </Select>
                    </div>
                  </div>
                ))}
              </div>
              {memberEditor && <div className="routine-edit-picker">{picker}</div>}
            </section>

            {!memberEditor && picker}

            <div className="flex flex-col" style={{ gap: 10 }}>
              <div className={memberEditor ? "routine-edit-save" : undefined}>
                {memberEditor && <span>{items.length} {items.length === 1 ? 'exercise' : 'exercises'}<small>{items.reduce((total, item) => total + item.targetSets, 0)} sets total</small></span>}
                <NocButton variant="fill" className="w-full" onClick={save} disabled={!valid || saving}>
                  {saving ? 'Saving…' : 'Save routine'}
                </NocButton>
              </div>
              {versions.length > 0 && (
                <div data-routine-versions style={{ marginTop: 6 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text-primary)' }}>Earlier versions</p>
                  {versions.slice(0, 5).map((v) => (
                    <div key={v.id} className="flex items-center justify-between" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--color-separator)' }}>
                      <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
                        {v.name ?? 'This routine'} · before {new Date(v.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </span>
                      <button type="button" onClick={() => void putBack(v)} style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-secondary)' }}>
                        Put this back
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {/* Deleting stays the member's alone — a coach edits, never removes. */}
              {!isNew && !coachMode && (
                <NocButton variant="ghost" className="w-full" onClick={() => setConfirmDelete(true)}>
                  Delete routine
                </NocButton>
              )}
            </div>
          </>
        )}

        {memberEditor && weightEdit && <RoutineWeightAdjuster items={items} initialIndex={weightEdit.index} onClose={() => setWeightEdit(null)} onApply={(indices, amount) => {
          setItems(prev => prev.map((e, i) => indices.includes(i) && !e.isTimed ? { ...e, targetWeightKg: Math.round(((e.targetWeightKg ?? 0) + amount) * 1000) / 1000 } : e));
        }} />}
        <Modal
          isOpen={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title="Delete this routine"
          subtitle="Workouts you already did with it stay in your history."
          confirmLabel="Delete"
          cancelLabel="Keep"
          onConfirm={() => { setConfirmDelete(false); void destroy(); }}
        >
          <span />
        </Modal>
      </Page>
  );
  // Easy mode for members (owner 2026-12-06): the Routines page's build. A card with the name, pills, then the
  // exercises as rows that open into big steppers and rest chips. A coach keeps the screen above.
  const totalSets = items.reduce((total, item) => total + item.targetSets, 0);
  const memberBody = (
    <Page className="member-compact-page membership-themed-page profile-record-page member-routines rt2 re3">
      {title}
      {error && <p role="alert" className="rt2-note">{error}</p>}
      {loading ? <SkeletonList count={3} /> : (
        <>
          <section className="prg-hero re3-hero" aria-label="Routine name">
            <span className="prg-hero-head"><Barbell size={16} aria-hidden />Routine name</span>
            <input className="re3-name" aria-label="Routine name" value={name} maxLength={40} placeholder="e.g. Leg day" onChange={(e) => setName(e.target.value)} />
            <div className="prg-hero-strip">
              <span><small>{items.length} {items.length === 1 ? 'exercise' : 'exercises'}</small><strong>{totalSets} {totalSets === 1 ? 'set' : 'sets'} in all</strong></span>
            </div>
          </section>

          <div className="prg-pills">
            <div className="re3-add">
              <ExercisePicker exercises={catalogue} value="" onChange={add} onChangeMany={addMany} onCustom={addCustom} />
              <span className="prg-pill-btn prg-pill-btn--soft" aria-hidden><Plus size={15} weight="bold" />Add exercise</span>
            </div>
            <button type="button" className="prg-pill-btn prg-pill-btn--light" disabled={!items.some(e => !e.isTimed)} onClick={() => setWeightEdit({ index: null })}>
              <Barbell size={15} aria-hidden />Weight for all
            </button>
          </div>

          <article className="pr-document" aria-label="Routine">
            <RecordSection id="exercises" number="01" title="Exercises">
              {items.length === 0 ? (
                <p className="pr-section-note">Tap Add exercise to choose a movement, then set your sets, reps or time. You can change the order any time.</p>
              ) : <>
                <p className="pr-section-note">Tap an exercise to change it. Hold the dots to drag it into place.</p>
              </>}
              <ol className="re3-list" ref={listRef}>
                {items.map((e, i) => (
                  <li key={keyOf(e)} className="re3-item" data-open={expanded === i || undefined} data-dragging={dragging?.i === i || undefined}
                    style={dragging?.i === i ? { transform: `translateY(${dragging.dy}px)` } : undefined}>
                    <div className="re3-head">
                    <button type="button" className="re3-grip" aria-label={`Reorder ${e.name}: drag, or use the up and down arrow keys`}
                      onPointerDown={(ev) => dragStart(i, ev)}
                      onKeyDown={(ev) => { if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); setExpanded(null); swap(i, ev.key === 'ArrowUp' ? -1 : 1); } }}>
                      <DotsSixVertical size={18} weight="bold" aria-hidden />
                    </button>
                    <button type="button" className="re3-row" aria-expanded={expanded === i} aria-label={`${expanded === i ? 'Close' : 'Change'} ${e.name}`} onClick={() => setExpanded(expanded === i ? null : i)}>
                      <span className="rv3-num" aria-hidden>{String(i + 1).padStart(2, '0')}</span>
                      <span className="re3-row-text"><strong>{e.name}</strong><small>{summary(e)}</small><small>{restLabel(e.restSeconds)}</small></span>
                      <CaretDown size={15} aria-hidden className="re3-caret" />
                    </button>
                    </div>
                    {expanded === i && (
                      <div className="re3-edit">
                        <div className="re3-lines">
                          <EasyStepper label="Sets" value={e.targetSets} step={1} min={1} max={20} onChange={(n) => patch(i, { targetSets: n ?? 1 })} />
                          {e.isTimed
                            ? <EasyStepper label="Time" unit="s" value={e.targetSeconds} step={5} min={0} max={3600} onChange={(n) => patch(i, { targetSeconds: n })} />
                            : <>
                                <EasyStepper label="Reps" value={e.targetReps} step={1} min={0} max={200} onChange={(n) => patch(i, { targetReps: n })} />
                                <EasyStepper label="Weight" unit="kg" value={e.targetWeightKg} step={2.5} min={0} max={500} blank="None" decimal onChange={(n) => patch(i, { targetWeightKg: n })} />
                              </>}
                          {/* Any number of seconds, up to the 10 minutes the database allows (0086). */}
                          <EasyStepper label="Rest" hint={restLabel(e.restSeconds)} unit="s" value={e.restSeconds} step={15} min={0} max={600} onChange={(n) => patch(i, { restSeconds: n ?? 0 })} />
                        </div>
                        <div className="re3-tools">
                          <button type="button" className="re3-remove" onClick={() => remove(i)}><Trash size={15} aria-hidden />Remove</button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            </RecordSection>

            {versions.length > 0 && (
              <RecordSection id="versions" number="02" title="Earlier versions">
                <dl className="pr-fields" data-routine-versions>
                  {versions.slice(0, 5).map((v) => (
                    <RecordRow key={v.id} label={new Date(v.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      value={`${v.name ?? 'This routine'}, before that day`} actions={[{ label: 'Put this back', onClick: () => void putBack(v) }]} />
                  ))}
                </dl>
              </RecordSection>
            )}

            {!isNew && (
              <RecordSection id="delete" number={versions.length > 0 ? '03' : '02'} title="Delete this routine">
                <div className="pr-end">
                  <p>Workouts you already did with it stay in your history.</p>
                  <NocButton variant="ghost" onClick={() => setConfirmDelete(true)}>Delete routine</NocButton>
                </div>
              </RecordSection>
            )}
          </article>

          <div className="re3-save">
            <NocButton variant="fill" className="w-full" onClick={save} disabled={!valid || saving}>{saving ? 'Saving…' : 'Save routine'}</NocButton>
          </div>
        </>
      )}

      {weightEdit && <RoutineWeightAdjuster items={items} initialIndex={weightEdit.index} onClose={() => setWeightEdit(null)} onApply={(indices, amount) => {
        setItems(prev => prev.map((e, i) => indices.includes(i) && !e.isTimed ? { ...e, targetWeightKg: Math.round(((e.targetWeightKg ?? 0) + amount) * 1000) / 1000 } : e));
      }} />}
      <Modal isOpen={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this routine"
        subtitle="Workouts you already did with it stay in your history." confirmLabel="Delete" cancelLabel="Keep"
        onConfirm={() => { setConfirmDelete(false); void destroy(); }}>
        <span />
      </Modal>
    </Page>
  );

  // The member's plan gates their own tracker (0049). A coach writing for their
  // trainee has no member plan of their own — the database checks them instead.
  return coachMode ? body : (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>{memberBody}</FeatureLock>
  );
}
