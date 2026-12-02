import { useEffect, useRef, useState } from 'react';
import './routines.css';
import '../components/ui/page-hero.css';
import { agoLabel as ago } from '../utils/dates';
import { supabase } from '../lib/supabaseClient';
import { useNavigate } from 'react-router-dom';
import { Barbell, CaretRight, Lightning, ListBullets, PencilSimple, Play, Plus, Trash } from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { Page, PageTitle } from '../components/ui/page';
import { Eyebrow, NocButton, Panel, SectionHead, StatusPill } from '../components/ui/noc';
import FeatureLock from '../components/ui/FeatureLock';
import GlassSheet from '../components/ui/GlassSheet';
import RoutineSwipeRow, { type RoutineSwipeSide } from './RoutineSwipeRow';
import { toast } from '../components/ui/Toast';
import { getCurrentMemberId } from '../services/bookingService';
import {
  deleteRoutine, discardSession, getOpenRoutineSession, listRoutines, routineSourceLabel, routineSummary, startRoutineSession, type Routine,
} from '../lib/api/routines';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import { errorMessage } from '../utils/errorMessage';

function focusDeleteCancel(footer: HTMLDivElement | null) {
  footer?.querySelector('button')?.focus({ preventScroll: true });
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
  const listSection = useRef<HTMLElement>(null);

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
      listSection.current?.querySelector<HTMLButtonElement>('.routines-create')?.focus();
      toast.success('Routine deleted. Workouts you already did with it are kept.');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete that routine'));
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const edit = (routine: Routine) => navigate(`/member/track/routine/${routine.id}`);

  const title = (
    <PageTitle back fallback="/member/book-class?tab=workout" title="Routines" />
  );

  return (
    <FeatureLock feature="workout_tracker" context={<Page>{title}</Page>}>
      <Page className="member-routines has-page-hero">
        {title}
        <section className="routines-intro" aria-label="Your workout library">
          <div>
            <h2>Your workout library</h2>
            <p>Pick a saved workout or build one for next time.</p>
          </div>
          <div className="routines-intro-art-panel" aria-hidden="true"><span className="routines-intro-art" /></div>
        </section>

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
                  <button type="button" onClick={() => navigate(open.routineId || open.gymWorkoutId
                    ? `/member/track/session/${open.logId}` : '/member/track/log')}
                    style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-secondary)' }}>
                    Resume workout
                  </button>
                  <button type="button" onClick={() => void discardOpen()}
                    style={{ fontSize: 13, color: confirmDiscard ? 'var(--color-secondary)' : 'var(--color-text-muted)' }}>
                    {confirmDiscard ? 'Tap again to discard' : 'Discard'}
                  </button>
                </div>
              </Panel>
            )}

            <section className="routines-list-section" ref={listSection}>
              <div className="routines-list-heading">
                <div>
                  <SectionHead title="Your routines" />
                  <p aria-live="polite">{routines.length} saved</p>
                </div>
                <NocButton variant="ghost" className="routines-create" icon={<Plus size={16} weight="bold" />}
                  style={{
                    color: 'var(--color-secondary-300)',
                    borderColor: 'var(--color-secondary)',
                    background: 'var(--noc-action-surface)',
                  }} onClick={() => navigate('/member/track/routine/new')}>New routine</NocButton>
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
                  <p className="routines-swipe-hint">Swipe left to edit or right for Delete and Start.</p>
                  <ul className="routines-swipe-list" aria-label="Saved routines">
                    {routines.map(routine => {
                      const completed = lastDone.get(routine.id);
                      return (
                        <RoutineSwipeRow key={routine.id}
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
                            <strong>{routine.name}</strong>
                            <span className="routine-swipe-meta">
                              {routine.exercises.length ? routineSummary(routine) : 'No exercises yet'}
                              {routine.exercises.length > 0 && completed && <> · last done {ago(completed)}</>}
                            </span>
                            <span className="routine-swipe-source" data-routine-source={routine.source}>
                              <StatusPill label={routineSourceLabel(routine, trainerWord)} tone={routine.source === 'member' ? 'muted' : 'structure'} />
                              {routine.editedByName && <span>Edited by {trainerWord} {routine.editedByName}</span>}
                            </span>
                          </span>
                        </RoutineSwipeRow>
                      );
                    })}
                  </ul>
                </>
              )}
            </section>

            {/* The free-form log, kept for a session that follows no routine. */}
            <button onClick={() => navigate('/member/track/log')}
              className="w-full flex items-center justify-between text-left noc-row routines-free-log"
              style={{ padding: '12px 0', fontSize: 13, color: 'var(--color-text-secondary)' }}>
              <ListBullets size={18} aria-hidden="true" />
              <span><strong>Log a workout</strong><small>Train without a saved routine</small></span>
              <CaretRight size={14} aria-hidden="true" />
            </button>
            {sheet && (
              <GlassSheet open onClose={closeSheet}
                title={sheet.confirm ? `Delete ${sheet.routine.name}?` : sheet.routine.name}
                footer={sheet.confirm && (
                  <div className="routine-sheet-footer" ref={focusDeleteCancel}>
                    <NocButton variant="ghost" disabled={deleting} onClick={closeSheet}>Cancel</NocButton>
                    <NocButton disabled={deleting} onClick={() => void removeRoutine(sheet.routine)}>
                      {deleting ? 'Deleting…' : 'Delete routine'}
                    </NocButton>
                  </div>
                )}>
                {sheet.confirm ? (
                  <p className="routine-sheet-note">Workouts you already did with this routine are kept.</p>
                ) : (
                  <div className="routine-sheet-actions">
                    <button type="button" autoFocus onClick={() => edit(sheet.routine)}><PencilSimple size={18} />Edit</button>
                    {sheet.routine.exercises.length > 0 && (
                      <button type="button" disabled={!!open || starting !== null}
                        onClick={() => { closeSheet(); void start(sheet.routine); }}><Play size={18} weight="fill" />Start</button>
                    )}
                    <button type="button" onClick={() => setSheet({ routine: sheet.routine, confirm: true })}>
                      <Trash size={18} />Delete
                    </button>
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
