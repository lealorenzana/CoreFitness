import { useEffect, useRef, useState } from 'react';
import './routines.css';
import '../components/ui/page-hero.css';
import { agoLabel as ago } from '../utils/dates';
import { supabase } from '../lib/supabaseClient';
import { useNavigate } from 'react-router-dom';
import { Barbell, CaretRight, Lightning, ListBullets, PencilSimple, Play, Plus, Trash } from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { Page, PageTitle } from '../components/ui/page';
import { Eyebrow, LineRow, NocButton, Panel, SectionHead, StatusPill } from '../components/ui/noc';
import FeatureLock from '../components/ui/FeatureLock';
import GlassSheet from '../components/ui/GlassSheet';
import RoutineSwipeRow, { type RoutineSwipeSide } from './RoutineSwipeRow';
import { toast } from '../components/ui/Toast';
import { getCurrentMemberId } from '../services/bookingService';
import {
  deleteRoutine, discardSession, getOpenRoutineSession, listRoutines, routineSourceLabel, routineStats, routineSummary, startRoutineSession, type Routine,
} from '../lib/api/routines';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import { errorMessage } from '../utils/errorMessage';

function focusFirstRoutineAction(container: HTMLDivElement | null) {
  container?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
}

/**
 * My routines — the tracker's front door (0086).
 *
 * The blank "add a set" form this replaced made a member retype the same leg
 * day every week. Now a routine is built once and run as a guided workout; the
 * old free-form log stays one tap away for a session that follows no routine.
 */
export default function Routines() {
  const navigate = useNavigate();
  const trainerWord = word(useGymApp(), 'trainer', true);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [routines, setRoutines] = useState<Routine[]>([]);
  const [source, setSource] = useState<'all' | Routine['source']>('all');
  const [open, setOpen] = useState<Awaited<ReturnType<typeof getOpenRoutineSession>>>(null);
  const [loading, setLoading] = useState(true);
  /** When each routine was last finished (wave 2): routine id → ISO time. */
  const [lastDone, setLastDone] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  /** Discarding the open workout takes a second tap — its sets go with it. */
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [revealed, setRevealed] = useState<{ id: string; side: RoutineSwipeSide } | null>(null);
  const [sheet, setSheet] = useState<{ routine: Routine; confirm: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const sheetTrigger = useRef<HTMLButtonElement>(null);
  const newRoutineButton = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!revealed) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('.routine-swipe-row[data-reveal]:not([data-reveal="closed"])')) {
        setRevealed(null);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [revealed]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Could not identify your account.');
        const [list, session, logs] = await Promise.all([listRoutines(id), getOpenRoutineSession(id),
          supabase.from('workout_logs').select('routine_id, completed_at').eq('member_id', id)
            .not('routine_id', 'is', null).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(200)]);
        const last = new Map<string, string>();
        for (const l of ((logs.error ? [] : logs.data) ?? []) as { routine_id: string; completed_at: string }[]) {
          if (!last.has(l.routine_id)) last.set(l.routine_id, l.completed_at);
        }
        if (alive) setLastDone(last);
        if (!alive) return;
        setMemberId(id);
        setRoutines(list);
        setOpen(session);
      } catch (err) {
        if (alive) setError(errorMessage(err, 'Could not load your routines'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const start = async (r: Routine) => {
    if (!memberId || starting) return;
    if (open) {
      // One workout at a time — the same rule the tracker has always kept.
      toast.error('Finish or discard the workout you already started first.');
      return;
    }
    setStarting(r.id);
    try {
      const logId = await startRoutineSession(memberId, r);
      navigate(`/member/track/session/${logId}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not start that workout'));
      setStarting(null);
    }
  };

  const discardOpen = async () => {
    if (!open) return;
    if (!confirmDiscard) { setConfirmDiscard(true); return; }
    try {
      await discardSession(open.logId);
      setOpen(null);
      setConfirmDiscard(false);
      toast.success('Workout discarded.');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not discard the workout'));
    }
  };

  const showActions = (routine: Routine, button: HTMLButtonElement, confirm = false) => {
    sheetTrigger.current = button;
    setRevealed(null);
    setSheet({ routine, confirm });
  };

  const closeSheet = () => {
    if (deletingRef.current) return;
    setSheet(null);
    sheetTrigger.current?.focus();
  };

  const removeRoutine = async (routine: Routine) => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await deleteRoutine(routine.id);
      setRoutines(current => current.filter(item => item.id !== routine.id));
      setSheet(null);
      newRoutineButton.current?.querySelector('button')?.focus();
      toast.success('Routine deleted. Workouts you already did with it are kept.');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete that routine'));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const edit = (routine: Routine) => navigate(`/member/track/routine/${routine.id}`);

  const visibleRoutines = source === 'all' ? routines : routines.filter(routine => routine.source === source);

  const title = (
    <PageTitle back fallback="/member/book-class?tab=workout" title="Routines" />
  );

  return (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
      <Page className="member-routines has-page-hero">
        {title}

        {error && <p role="alert" style={{ fontSize: 13, color: 'var(--color-secondary)' }}>{error}</p>}

        {loading ? <SkeletonList count={3} /> : (
          <>
            {/* A workout already under way comes first — it is the one thing
                the member most likely came back for. */}
            {open && (
              <Panel glow="action" className="routines-active-session">
                <Eyebrow tone="action">In progress</Eyebrow>
                <p className="flex items-center" style={{ gap: 8, marginTop: 6, fontSize: 18, fontWeight: 700, color: 'var(--color-text-primary)' }}>
                  <Lightning size={18} weight="fill" style={{ color: 'var(--color-secondary)' }} />
                  {open.activity ?? 'Workout'}
                </p>
                {/* Two actions, so the card is not one button: a workout that cannot
                    run (no exercises, routine deleted) must still be closable here. */}
                <div className="flex items-center" style={{ gap: 18, marginTop: 8 }} data-open-workout>
                  <NocButton variant="fill" onClick={() => navigate(open.routineId || open.gymWorkoutId
                    ? `/member/track/session/${open.logId}` : '/member/track/log')}>
                    Resume workout
                  </NocButton>
                  <button type="button" onClick={() => void discardOpen()}
                    style={{ fontSize: 13, color: confirmDiscard ? 'var(--color-secondary)' : 'var(--color-text-muted)' }}>
                    {confirmDiscard ? 'Tap again to discard' : 'Discard'}
                  </button>
                </div>
              </Panel>
            )}

            <div ref={newRoutineButton} className="routines-quick-actions" role="group" aria-label="Workout actions">
              <NocButton variant={open ? 'action' : 'fill'} icon={<Plus size={16} weight="bold" aria-hidden="true" />}
                onClick={() => navigate('/member/track/routine/new')}>New routine</NocButton>
              <NocButton variant="ghost" icon={<ListBullets size={17} aria-hidden="true" />}
                onClick={() => navigate('/member/track/log')}>Log a workout</NocButton>
            </div>

            <section className="routines-list-section">
              <SectionHead title="Your routines" />
              <div className="routine-source-filters" role="group" aria-label="Routine categories">
                {([['all', 'All'], ['member', 'Yours'], ['trainer', 'Coaches'], ['coach', 'Assistant']] as const).map(([key, label]) => <button key={key} type="button" aria-label={label} aria-pressed={source === key} onClick={() => { setSource(key); setRevealed(null); }}>
                  <span>{label}</span><small>{key === 'all' ? routines.length : routines.filter(routine => routine.source === key).length}</small>
                </button>)}
              </div>
              {routines.length === 0 ? (
                <div style={{ padding: '14px 0 4px' }}>
                  <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--color-text-primary)' }}>No routines yet</p>
                  <p style={{ fontSize: 12.5, marginTop: 4, lineHeight: 1.55, color: 'var(--color-text-muted)' }}>
                    Save the exercises, sets, reps, and weight for a workout you want to repeat.
                  </p>
                </div>
              ) : (
                <>
                  <ul className="routines-swipe-list" aria-label="Saved routines">
                    {visibleRoutines.map(routine => {
                      const completed = lastDone.get(routine.id);
                      const exerciseCount = routine.exercises.length;
                      const stats = exerciseCount > 0 ? routineStats(routine) : null;
                      return (
                        <RoutineSwipeRow key={routine.id}
                          name={routine.name}
                          side={revealed?.id === routine.id ? revealed.side : null}
                          onReveal={side => setRevealed(side ? { id: routine.id, side } : null)}
                          onDrag={() => setRevealed(current => current?.id === routine.id ? current : null)}
                          onMenu={button => showActions(routine, button)}
                          onEdit={() => edit(routine)}
                          onDelete={button => showActions(routine, button, true)}
                          onStart={routine.exercises.length ? () => void start(routine) : undefined}
                          starting={starting === routine.id} disabled={starting !== null || !!open}>
                          <span className="routine-swipe-icon" aria-hidden="true"><Barbell size={19} weight="duotone" /></span>
                          <span className="routine-swipe-copy">
                            <span className="routine-swipe-title">
                              <strong>{routine.name}</strong>
                              {stats && <span className="routine-swipe-duration" aria-label={`About ${stats.minutes} minutes`}>~{stats.minutes} min</span>}
                            </span>
                            <span className="routine-swipe-meta">
                              {stats ? `${exerciseCount} ${exerciseCount === 1 ? 'exercise' : 'exercises'} · ${stats.sets} ${stats.sets === 1 ? 'set' : 'sets'}` : 'No exercises yet'}
                            </span>
                            <span className="routine-swipe-source" data-routine-source={routine.source}>
                              {stats && completed && <span>Last done {ago(completed)}</span>}
                              <span className="routine-swipe-badge">
                                <StatusPill label={routineSourceLabel(routine, trainerWord)} tone={routine.source === 'member' ? 'muted' : 'structure'} />
                              </span>
                              {routine.editedByName && <span className="routine-swipe-editor">Edited by {trainerWord} {routine.editedByName}</span>}
                            </span>
                          </span>
                        </RoutineSwipeRow>
                      );
                    })}
                  </ul>
                  {visibleRoutines.length === 0 && <p className="routine-category-empty">No routines in this category yet.</p>}
                </>
              )}
            </section>

            {sheet && (
              <GlassSheet open onClose={closeSheet} className="routine-action-sheet"
                title={sheet.confirm ? `Delete ${sheet.routine.name}?` : sheet.routine.name}
                subtitle={sheet.confirm ? undefined : sheet.routine.exercises.length ? routineSummary(sheet.routine) : 'No exercises yet'}
                leading={sheet.confirm ? undefined : <span className="routine-sheet-heading-icon"><Barbell size={21} weight="duotone" aria-hidden="true" /></span>}
                footer={sheet.confirm && (
                  <div className="routine-sheet-footer" ref={focusFirstRoutineAction}>
                    <NocButton variant="ghost" disabled={deleting} onClick={closeSheet}>Cancel</NocButton>
                    <NocButton disabled={deleting} onClick={() => void removeRoutine(sheet.routine)}>
                      {deleting ? 'Deleting…' : 'Delete routine'}
                    </NocButton>
                  </div>
                )}>
                {sheet.confirm ? (
                  <p className="routine-sheet-note">Workouts you already did with this routine are kept.</p>
                ) : (
                  <div className="routine-sheet-actions" ref={focusFirstRoutineAction}>
                    {sheet.routine.exercises.length > 0 && (
                      <div className="routine-sheet-start">
                        <NocButton variant="fill" className="workout-start-charge w-full" disabled={!!open || starting !== null}
                          icon={<Play size={16} weight="fill" aria-hidden="true" />}
                          onClick={() => { closeSheet(); void start(sheet.routine); }}>Start workout</NocButton>
                        {open && <p className="routine-sheet-note">Finish or discard your open workout first.</p>}
                      </div>
                    )}
                    <div className="routine-sheet-options">
                      <LineRow title="Edit" icon={PencilSimple} action={<CaretRight size={14} aria-hidden="true" />} actionTone="muted"
                        onClick={() => edit(sheet.routine)} />
                      <LineRow title="Delete" icon={Trash} tone="act" action={<CaretRight size={14} aria-hidden="true" />} actionTone="muted"
                        onClick={() => setSheet({ routine: sheet.routine, confirm: true })} last />
                    </div>
                    <section className="routine-sheet-exercises" aria-label="Exercises in this routine">
                      <h3>Exercises <span>{sheet.routine.exercises.length}</span></h3>
                      {sheet.routine.exercises.length === 0 ? <p className="routine-sheet-note">No exercises yet. Add your first one in Edit.</p> : <ol>
                        {sheet.routine.exercises.map((exercise, index) => <li key={exercise.id ?? `${exercise.exerciseId}:${index}`}>
                          <span className="routine-sheet-exercise-number" aria-hidden="true">{index + 1}</span>
                          <div><strong>{exercise.name}</strong>
                            <p>{exercise.targetSets} {exercise.targetSets === 1 ? 'set' : 'sets'} × {exercise.isTimed ? `${exercise.targetSeconds ?? '—'} sec` : `${exercise.targetReps ?? '—'} reps`}{!exercise.isTimed && exercise.targetWeightKg != null ? ` · ${exercise.targetWeightKg} kg` : ''}</p>
                            <small>{exercise.restSeconds > 0 ? `${exercise.restSeconds < 60 ? `${exercise.restSeconds} sec` : `${Math.floor(exercise.restSeconds / 60)} min${exercise.restSeconds % 60 ? ` ${exercise.restSeconds % 60} sec` : ''}`} rest between sets` : 'No rest between sets'}</small>
                          </div>
                        </li>)}
                      </ol>}
                      {sheet.routine.notes && <p className="routine-sheet-note">{sheet.routine.notes}</p>}
                    </section>
                  </div>
                )}
              </GlassSheet>
            )}
          </>
        )}
      </Page>
    </FeatureLock>
  );
}
