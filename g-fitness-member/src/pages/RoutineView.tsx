import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Barbell, Lightning, PencilSimple, Play, Trash } from '@phosphor-icons/react';
import './routines.css';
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

  const title = <PageTitle back fallback="/member/track" title="Routine" />;
  const stats = routine && routine.exercises.length ? routineStats(routine) : null;

  return (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
      <Page className="member-routines rt2 rv2">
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
            <section className="rv2-hero" aria-labelledby="rv2-name">
              <span className="rv2-dots" aria-hidden="true" />
              <span className="rv2-icon" aria-hidden="true"><Barbell size={22} weight="duotone" /></span>
              <p className="rv2-kicker">{routineSourceLabel(routine, trainerWord)}</p>
              <h2 id="rv2-name">{routine.name}</h2>
              <ul className="rv2-facts" aria-label="About this routine">
                {stats ? <>
                  <li>{routine.exercises.length} {routine.exercises.length === 1 ? 'exercise' : 'exercises'}</li>
                  <li>{stats.sets} {stats.sets === 1 ? 'set' : 'sets'}</li>
                  <li>About {stats.minutes} min</li>
                </> : <li>No exercises yet</li>}
                {lastDone && <li>Last done {ago(lastDone)}</li>}
              </ul>
              {routine.editedByName && <p className="rv2-edited">Edited by {trainerWord} {routine.editedByName}</p>}
              {stats && (
                <button type="button" className="rv2-start" disabled={!!open || starting} onClick={() => void start()}>
                  <Play size={17} weight="fill" aria-hidden="true" />{starting ? 'Starting…' : 'Start workout'}
                </button>
              )}
            </section>

            {open && (
              <section className="rt2-card rv2-open">
                <Lightning size={18} weight="fill" aria-hidden="true" />
                <p><strong>{open.activity ?? 'A workout'} is still open.</strong> Finish or discard it before you start another.</p>
                <NocButton variant="ghost" onClick={() => navigate(open.routineId || open.gymWorkoutId ? `/member/track/session/${open.logId}` : '/member/track/log')}>Resume it</NocButton>
              </section>
            )}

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
              <div className="rv2-pair" role="group" aria-label="Routine actions">
                <button type="button" className="rt2-pill" onClick={() => navigate(`/member/track/routine/${routine.id}`)}>
                  <PencilSimple size={17} aria-hidden="true" />Edit
                </button>
                <button type="button" className="rt2-pill rt2-pill--quiet" onClick={() => setConfirm(true)}>
                  <Trash size={17} aria-hidden="true" />Delete
                </button>
              </div>
            )}

            <section className="rv2-ex" aria-labelledby="rv2-ex-h">
              <h3 id="rv2-ex-h" className="rt2-head">Exercises <span>{routine.exercises.length}</span></h3>
              {routine.exercises.length === 0 ? <p className="rt2-note">No exercises yet. Add your first one in Edit.</p> : (
                <ol className="rt2-card">
                  {routine.exercises.map((e, i) => (
                    <li key={e.id ?? `${e.exerciseId}:${i}`}>
                      <span className="rv2-num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                      <div>
                        <strong>{e.name}</strong>
                        <p>{target(e)}</p>
                        <small>{rest(e.restSeconds)}</small>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {routine.notes && <p className="rt2-card rv2-notes">{routine.notes}</p>}
            </section>
          </>
        )}
      </Page>
    </FeatureLock>
  );
}
