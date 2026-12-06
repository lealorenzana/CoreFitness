import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Barbell, Lightning, PencilSimple, Play, Trash } from '@phosphor-icons/react';
import './routines.css';
import './membership-page-theme.css';
import '../components/workout/program-progress.css';
import { RecordRow, RecordSection } from '../components/account/record';
import { supabase } from '../lib/supabaseClient';
import { agoLabel as ago } from '../utils/dates';
import { SkeletonList } from '../components/ui/Skeleton';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton } from '../components/ui/noc';
import FeatureLock from '../components/ui/FeatureLock';
import { toast } from '../components/ui/Toast';
import { getCurrentMemberId } from '../services/bookingService';
import {
  deleteRoutine, getOpenRoutineSession, getRoutine, routineSourceLabel, routineStats, startRoutineSession, type Routine, type RoutineExercise,
} from '../lib/api/routines';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import { errorMessage } from '../utils/errorMessage';

const rest = (s: number) => s <= 0 ? 'No rest between sets'
  : `${s < 60 ? `${s} sec` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} sec` : ''}`} rest between sets`;

const target = (e: RoutineExercise) => {
  const each = e.isTimed ? (e.targetSeconds != null ? `${e.targetSeconds} sec` : null) : (e.targetReps != null ? `${e.targetReps} reps` : null);
  return `${e.targetSets} ${e.targetSets === 1 ? 'set' : 'sets'}${each ? ` × ${each}` : ''}`
    + (!e.isTimed && e.targetWeightKg != null ? ` · ${e.targetWeightKg} kg` : '');
};

/**
 * One routine on its own page (2026-12-05): what the floating action sheet held,
 * full screen. Start, Edit, Delete (confirmed in place) and every exercise.
 */
export default function RoutineView() {
  const { routineId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const trainerWord = word(useGymApp(), 'trainer', true);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [open, setOpen] = useState<Awaited<ReturnType<typeof getOpenRoutineSession>>>(null);
  const [lastDone, setLastDone] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [confirm, setConfirm] = useState(params.get('delete') === '1');
  const [deleting, setDeleting] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Could not identify your account.');
        const [r, session, logs] = await Promise.all([getRoutine(routineId), getOpenRoutineSession(id),
          supabase.from('workout_logs').select('completed_at').eq('member_id', id).eq('routine_id', routineId)
            .not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(1)]);
        if (!alive) return;
        setMemberId(id);
        setRoutine(r);
        setOpen(session);
        setLastDone((logs.error ? null : (logs.data?.[0] as { completed_at: string } | undefined)?.completed_at) ?? null);
      } catch (err) {
        if (alive) setError(errorMessage(err, 'Could not load this routine'));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [routineId]);

  useEffect(() => {
    if (confirm && !loading) confirmRef.current?.querySelector('button')?.focus({ preventScroll: false });
  }, [confirm, loading]);

  const start = async () => {
    if (!memberId || !routine || starting) return;
    if (open) { toast.error('Finish or discard the workout you already started first.'); return; }
    setStarting(true);
    try {
      navigate(`/member/track/session/${await startRoutineSession(memberId, routine)}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not start that workout'));
      setStarting(false);
    }
  };

  const remove = async () => {
    if (!routine || deleting) return;
    setDeleting(true);
    try {
      await deleteRoutine(routine.id);
      toast.success('Routine deleted. Workouts you already did with it are kept.');
      navigate('/member/track', { replace: true });
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete that routine'));
      setDeleting(false);
    }
  };

  const title = <PageTitle back fallback="/member/track" title={routine?.name ?? 'Routine'} subtitle={routine ? routineSourceLabel(routine, trainerWord) : undefined} />;
  const stats = routine && routine.exercises.length ? routineStats(routine) : null;

  return (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
      <Page className="member-compact-page membership-themed-page profile-record-page member-routines rt2 rv3">
        {title}
        {error && <p role="alert" className="rt2-note">{error}</p>}
        {loading ? <SkeletonList count={3} /> : !routine ? (!error && (
          <section className="rt2-card rt2-empty">
            <h2>This routine is gone.</h2>
            <p>It may have been deleted. Workouts you did with it are kept in your history.</p>
            <NocButton variant="fill" onClick={() => navigate('/member/track', { replace: true })}>Back to routines</NocButton>
          </section>
        )) : (
          <>
            {/* The Routines page's build (owner 2026-12-06): square widgets, pill actions, then the record. */}
            {open && (
              <section className="prg-hero" aria-label="Workout in progress">
                <span className="prg-hero-head"><Lightning size={16} weight="fill" aria-hidden />In progress</span>
                <div className="prg-hero-strip">
                  <span><small>Finish or discard it before you start another</small><strong>{open.activity ?? 'A workout'}</strong></span>
                  <button type="button" className="prg-strip-btn" onClick={() => navigate(open.routineId || open.gymWorkoutId ? `/member/track/session/${open.logId}` : '/member/track/log')}>Resume</button>
                </div>
              </section>
            )}
            {/* One wide card, like the program page's Progress (owner 2026-12-06): what it holds, then when it was last done and Start. */}
            <section className="prg-hero" data-routine-summary aria-label="About this routine">
              <span className="prg-hero-head"><Barbell size={16} aria-hidden />This routine{stats && <span className="prg-pill">About {stats.minutes} min</span>}</span>
              <span className="prg-hero-summary">
                <strong>{routine.exercises.length}<span> {routine.exercises.length === 1 ? 'exercise' : 'exercises'}</span></strong>
                <span className="prg-hero-caption">
                  <span>{stats ? `${stats.sets} ${stats.sets === 1 ? 'set' : 'sets'} in all` : 'Nothing to run yet'}</span>
                  {stats && routine.exercises.length <= 16 && <span className="prg-meter" aria-hidden>{routine.exercises.map((e, i) => <i key={e.id ?? i} data-on />)}</span>}
                </span>
              </span>
              <div className="prg-hero-strip">
                <span><small>Last done</small><strong>{lastDone ? ago(lastDone) : stats ? 'Not yet' : 'Add exercises in Edit'}</strong></span>
                {stats && (
                  <button type="button" className="prg-strip-btn" disabled={!!open || starting} onClick={() => void start()}>
                    <Play size={13} weight="fill" aria-hidden />{starting ? 'Starting…' : 'Start'}
                  </button>
                )}
              </div>
            </section>

            {confirm ? (
              <div ref={confirmRef} className="rt2-card rv2-confirm" role="group" aria-labelledby="rv2-del">
                <h3 id="rv2-del">Delete {routine.name}?</h3>
                <p>Workouts you already did with this routine are kept.</p>
                <div className="rv2-pair">
                  <NocButton variant="ghost" disabled={deleting} onClick={() => setConfirm(false)}>Keep it</NocButton>
                  <NocButton disabled={deleting} onClick={() => void remove()}>{deleting ? 'Deleting…' : 'Delete routine'}</NocButton>
                </div>
              </div>
            ) : (
              <div className="prg-pills" role="group" aria-label="Routine actions">
                <button type="button" className="prg-pill-btn prg-pill-btn--light" onClick={() => navigate(`/member/track/routine/${routine.id}`)}>
                  <PencilSimple size={15} aria-hidden />Edit
                </button>
                <button type="button" className="prg-pill-btn prg-pill-btn--quiet" onClick={() => setConfirm(true)}>
                  <Trash size={15} aria-hidden />Delete
                </button>
              </div>
            )}

            <article className="pr-document" aria-label={routine.name}>
              <RecordSection id="exercises" number="01" title="Exercises">
                {routine.exercises.length === 0 ? <p className="pr-section-note">No exercises yet. Add your first one in Edit.</p> : (
                  <ol className="rv3-list">
                    {routine.exercises.map((e, i) => (
                      <li key={e.id ?? `${e.exerciseId}:${i}`}>
                        <span className="rv3-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                        <div>
                          <strong>{e.name}</strong>
                          <p>{target(e)}</p>
                          <small>{rest(e.restSeconds)}</small>
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </RecordSection>
              <RecordSection id="about" number="02" title="About this routine">
                <dl className="pr-fields">
                  <RecordRow label="Made by" value={routineSourceLabel(routine, trainerWord)} note={routine.editedByName ? `Edited by ${trainerWord} ${routine.editedByName}` : undefined} />
                  {routine.notes && <RecordRow label="Notes" value={routine.notes} />}
                </dl>
              </RecordSection>
            </article>
          </>
        )}
      </Page>
    </FeatureLock>
  );
}
