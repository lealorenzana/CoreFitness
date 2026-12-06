import { useEffect, useState } from 'react';
import './routines.css';
import { addDays, agoLabel as ago, localDateKey, todayKey } from '../utils/dates';
import { supabase } from '../lib/supabaseClient';
import { useNavigate } from 'react-router-dom';
import { Barbell, ClockCounterClockwise, Lightning, ListBullets, Plus } from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { Page, PageTitle } from '../components/ui/page';
import { RecordSection } from '../components/account/record';
import './membership-page-theme.css';
import '../components/workout/program-progress.css';
import FeatureLock from '../components/ui/FeatureLock';
import RoutineSwipeRow, { type RoutineSwipeSide } from './RoutineSwipeRow';
import { toast } from '../components/ui/Toast';
import { getCurrentMemberId } from '../services/bookingService';
import {
  discardSession, getOpenRoutineSession, listRoutines, routineSourceLabel, routineStats, startRoutineSession, type Routine,
} from '../lib/api/routines';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import { errorMessage } from '../utils/errorMessage';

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
  /** Local days a routine was finished, for the last-seven-days strip. */
  const [doneDays, setDoneDays] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  /** Discarding the open workout takes a second tap — its sets go with it. */
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [revealed, setRevealed] = useState<{ id: string; side: RoutineSwipeSide } | null>(null);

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
        const days = new Set<string>();
        for (const l of ((logs.error ? [] : logs.data) ?? []) as { routine_id: string; completed_at: string }[]) {
          if (!last.has(l.routine_id)) last.set(l.routine_id, l.completed_at);
          days.add(localDateKey(l.completed_at));
        }
        if (alive) { setLastDone(last); setDoneDays(days); }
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

  /** A routine opens on its own page; a swipe to Delete opens it asking. */
  const view = (routine: Routine, del = false) => navigate(`/member/track/routine/${routine.id}/view${del ? '?delete=1' : ''}`);

  const edit = (routine: Routine) => navigate(`/member/track/routine/${routine.id}`);

  const visibleRoutines = source === 'all' ? routines : routines.filter(routine => routine.source === source);

  const title = (
    <PageTitle back fallback="/member/book-class?tab=workout" title="Routines" />
  );

  const lastRoutine = routines.reduce<{ name: string; at: string } | null>((best, r) => {
    const at = lastDone.get(r.id);
    return at && (!best || at > best.at) ? { name: r.name, at } : best;
  }, null);
  const today = todayKey();
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const counts = { all: routines.length, member: 0, trainer: 0, coach: 0 } as Record<string, number>;
  for (const r of routines) counts[r.source] += 1;

  return (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
      <Page className="member-compact-page membership-themed-page profile-record-page member-routines rt2">
        {title}

        {error && <p role="alert" className="rt2-note">{error}</p>}

        {loading ? <SkeletonList count={3} /> : (
          <>
            {/* Settings' build (owner 2026-12-06): widgets on top, then a numbered record. */}
            {/* A workout already under way comes first: it is the one thing the member most likely came back for.
                Two actions, so a workout that cannot run (no exercises, routine deleted) can still be closed here. */}
            {open && (
              <section className="prg-hero" aria-label="Workout in progress">
                <span className="prg-hero-head"><Lightning size={16} weight="fill" aria-hidden />In progress</span>
                <div className="prg-hero-strip prg-hero-strip--stack" data-open-workout>
                  <span><strong>{open.activity ?? 'Workout'}</strong></span>
                  <button type="button" className="prg-strip-link" data-confirm={confirmDiscard || undefined} onClick={() => void discardOpen()}>
                    {confirmDiscard ? 'Tap again to discard' : 'Discard'}
                  </button>
                  <button type="button" className="prg-strip-btn" onClick={() => navigate(open.routineId || open.gymWorkoutId
                    ? `/member/track/session/${open.logId}` : '/member/track/log')}>Resume workout</button>
                </div>
              </section>
            )}
            {/* Square home screen widgets (owner 2026-12-06): an icon, one big value, a short label. */}
            <div className="prg-squares" data-routines-summary>
              <div className="prg-sq prg-sq--brand">
                <span className="prg-sq-top"><span className="prg-sq-icon"><Barbell size={16} aria-hidden /></span>{counts.member > 0 && <span className="prg-pill">{counts.member} yours</span>}</span>
                {routines.length > 0 && (
                  <span className="prg-sq-mid prg-sq-stack" aria-hidden>
                    {routines.slice(0, 12).map(r => <i key={r.id} data-mine={r.source === 'member' || undefined} />)}
                  </span>
                )}
                <strong>{routines.length}</strong>
                <small>{routines.length === 0 ? 'No routines yet.' : routines.length === 1 ? 'Routine saved' : 'Routines saved'}</small>
              </div>
              <div className="prg-sq prg-sq--dark">
                <span className="prg-sq-top"><span className="prg-sq-icon"><ClockCounterClockwise size={16} aria-hidden /></span></span>
                <span className="prg-sq-mid prg-sq-week" role="img" aria-label={`Routines finished on ${week.filter(d => doneDays.has(d)).length} of the last 7 days`}>
                  {week.map(d => <span key={d} data-on={doneDays.has(d) || undefined} data-today={d === today || undefined}>
                    <i />{'SMTWTFS'[new Date(`${d}T12:00:00`).getDay()]}</span>)}
                </span>
                <strong className="prg-sq-word">{lastRoutine ? ago(lastRoutine.at) : 'Not yet'}</strong>
                <small>{lastRoutine ? `Last done: ${lastRoutine.name}` : 'Finish a routine to see it here'}</small>
              </div>
            </div>
            <div className="prg-pills" data-routines-actions>
              <button type="button" className="prg-pill-btn prg-pill-btn--light" onClick={() => navigate('/member/track/routine/new')}>
                <Plus size={15} weight="bold" aria-hidden />New routine
              </button>
              <button type="button" className="prg-pill-btn prg-pill-btn--soft" onClick={() => navigate('/member/track/log')}>
                <ListBullets size={15} aria-hidden />Log a workout
              </button>
            </div>

            {routines.length === 0 ? (
              <article className="pr-document"><RecordSection id="routines" number="01" title="Saved routines">
                <p className="pr-section-note">Save the exercises, sets, reps and weight for a workout you want to repeat.</p>
              </RecordSection></article>
            ) : (
              <article className="pr-document"><RecordSection id="routines" number="01" title="Saved routines">
                <div className="pr-section-picker prg-weeks" role="group" aria-label="Routine categories">
                  {([['all', 'All'], ['member', 'Yours'], ['trainer', 'Coaches'], ['coach', 'Assistant']] as const).map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={source === key} aria-label={`${label}, ${counts[key]}`}
                      onClick={() => { setSource(key); setRevealed(null); }}>
                      {label}<small>{counts[key]}</small>
                    </button>
                  ))}
                </div>
                <ul className="routines-swipe-list" aria-label="Routines">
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
                        onMenu={() => view(routine)}
                        onEdit={() => edit(routine)}
                        onDelete={() => view(routine, true)}
                        onStart={routine.exercises.length ? () => void start(routine) : undefined}
                        starting={starting === routine.id} disabled={starting !== null || !!open}>
                        <span className="routine-swipe-icon" aria-hidden="true"><Barbell size={20} weight="duotone" /></span>
                        <span className="routine-swipe-copy">
                          <strong>{routine.name}</strong>
                          <span className="routine-swipe-meta">
                            {stats ? `${exerciseCount} ${exerciseCount === 1 ? 'exercise' : 'exercises'}, ${stats.sets} ${stats.sets === 1 ? 'set' : 'sets'}` : 'No exercises yet'}
                            {stats && completed && <> · last done {ago(completed)}</>}
                          </span>
                          <span className="routine-swipe-source">
                            <span className="rt2-tag" data-routine-source={routine.source}>{routineSourceLabel(routine, trainerWord)}</span>
                            {routine.editedByName && <span className="routine-swipe-editor">Edited by {trainerWord} {routine.editedByName}</span>}
                          </span>
                        </span>
                        {stats && <span className="rt2-min" aria-label={`About ${stats.minutes} minutes`}><b>{stats.minutes}</b>min</span>}
                      </RoutineSwipeRow>
                    );
                  })}
                </ul>
                {visibleRoutines.length === 0 && <p className="pr-section-note">No routines in this category yet.</p>}
              </RecordSection></article>
            )}
          </>
        )}
      </Page>
    </FeatureLock>
  );
}
