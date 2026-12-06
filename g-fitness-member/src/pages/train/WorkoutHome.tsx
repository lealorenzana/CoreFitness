import WorkoutIgnition from '../../components/workout/WorkoutIgnition';
import './train.css';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, Books, CalendarCheck, CalendarDots, CaretRight, Flag, ListChecks, Lock, Play, type Icon } from '@phosphor-icons/react';
import { agoLabel as ago } from '../../utils/dates';
import { supabase } from '../../lib/supabaseClient';
import { NocButton, SectionHead } from '../../components/ui/noc';
import GlassSheet from '../../components/ui/GlassSheet';
import ProgramDayPreview from '../../components/workout/ProgramDayPreview';
import ProgramProgressCard from '../../components/workout/ProgramProgressCard';
import { RecordRow, RecordSection } from '../../components/account/record';
import '../program-detail.css';
import './program-sheet.css';
import { SkeletonList } from '../../components/ui/Skeleton';
import { toast } from '../../components/ui/Toast';
import { getCurrentMemberId } from '../../services/bookingService';
import { getTodayExtras } from '../../services/memberHomeService';
import { getOpenRoutineSession, getRoutine, listRoutines, type Routine } from '../../lib/api/routines';
import { DAY_LABELS, listMyPlan } from '../../lib/api/gymPlans';
import { programProgress, startProgramDay, type ProgressDay } from '../../lib/api/programs';
import { startPlannedRoutine } from '../../lib/startPlannedRoutine';
import { useGymApp } from '../../hooks/useGymApp';
import { useFeatures } from '../../hooks/useFeatures';
import { isEnabled } from '../../lib/api/planFeatures';
import { moduleOn } from '../../lib/gymApp';
import { errorMessage } from '../../utils/errorMessage';
import { useT } from '../../lib/i18n';

/** A program day's weekday, as the program page writes it (1 = Monday). */
const PROGRAM_DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface Plan {
  /** The weekdays the member trains (gym_plans), Monday first; empty when none are set. */
  days: number[];
  /** The gym program they follow (0122): its name, the next day not done, and how many weeks. */
  program: { id: string; name: string; next: ProgressDay | null; weeks: number; completed: number; total: number; list: ProgressDay[] } | null;
  /** Today's planned routine, read the same way Today reads it. */
  routine: Routine | null;
  /** A workout already under way — "Continue", not a second start. */
  openLogId: string | null;
  /** The last finished workout, for "last time …". */
  last: { at: string } | null;
  /** The member's own saved workouts; null when they could not be read. */
  saved: number | null;
}

/**
 * Train → Workout (simplify, 2026-10-28; the tab Train opens on). Five places
 * for "what do I do today" became two sections:
 *
 *   Your program  followed plan, progress and a sheet for the program's next day
 *   Your workout  today's routine or an empty session, independent of the program
 *   Library       free exercise learning and programs to explore
 *
 * Nothing new is read: the week is gym_plans, today's routine is the same
 * `getTodayExtras` Today uses, the program is `programProgress`.
 */
export default function WorkoutHome() {
  const navigate = useNavigate();
  const t = useT();
  const app = useGymApp();
  const { features } = useFeatures();
  const locked = features != null && !isEnabled(features, 'workout_tracker');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [programOpen, setProgramOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const programsOn = moduleOn(app, 'programs');
  const progressOn = moduleOn(app, 'progress');

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) return;
        const [extras, open, week, prog, routines, lastLog] = await Promise.all([
          getTodayExtras(id), getOpenRoutineSession(id).catch(() => null), listMyPlan(id).catch(() => []),
          programProgress(id).catch(() => [] as ProgressDay[]), listRoutines(id).catch(() => null),
          supabase.from('workout_logs').select('completed_at').eq('member_id', id)
            .not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(1).maybeSingle(),
        ]);
        const routine = extras.todayRoutine ? await getRoutine(extras.todayRoutine.id) : null;
        const last = (lastLog.error ? null : lastLog.data) as { completed_at: string } | null;
        if (!alive) return;
        setMemberId(id);
        setPlan({
          days: week.filter(d => d.active).map((d) => d.day_of_week).sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)),
          program: prog.length > 0 ? {
            id: prog[0].programId, name: prog[0].programName, next: prog.find((d) => !d.done) ?? null,
            weeks: Math.max(...prog.map((d) => d.week)),
            completed: prog.filter(d => d.done).length,
            total: prog.length,
            list: prog,
          } : null,
          routine, openLogId: open?.logId ?? null, last: last ? { at: last.completed_at } : null,
          saved: routines ? routines.length : null,
        });
      } catch {
        if (alive) setPlan({ days: [], program: null, routine: null, openLogId: null, last: null, saved: null });
      }
    })();
    return () => { alive = false; };
  }, []);

  const r = plan?.routine ?? null;
  const program = programsOn ? plan?.program ?? null : null;
  const next = program?.next ?? null;

  const start = async () => {
    if (locked || !memberId || !plan) { navigate('/member/track'); return; }
    if (plan.openLogId) { navigate(`/member/track/session/${plan.openLogId}`); return; }
    setBusy(true);
    try {
      if (r) navigate(await startPlannedRoutine(memberId, r.id));
      else navigate('/member/track');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not start that workout'));
      if (err instanceof Error && /routine is gone/.test(err.message)) navigate('/member/gym-plan');
    } finally {
      setBusy(false);
    }
  };

  const startProgramWorkout = async () => {
    if (!plan || !memberId || busy) return;
    setBusy(true);
    try {
      // Re-read before starting: the member may have opened a session elsewhere.
      const open = await getOpenRoutineSession(memberId);
      if (open) { navigate(`/member/track/session/${open.logId}`); return; }
      if (next) navigate(`/member/track/session/${await startProgramDay(next.dayId)}`);
      else if (program) navigate(`/member/program/${program.id}`);
    } catch (err) { toast.error(errorMessage(err, 'Could not start the program workout')); }
    finally { setBusy(false); }
  };

  const weekTitle = plan && plan.days.length > 0 ? plan.days.map((d) => t(DAY_LABELS[d])).join(' · ') : t('Plan your week');
  const sheetWeek = next?.week ?? program?.weeks ?? 1;
  const weekDays = program?.list.filter(d => d.week === sheetWeek) ?? [];
  const weekMeta = program
    ? program.next ? `${t('Week')} ${program.next.week} ${t('of')} ${program.weeks}` : t('every day done')
    : plan && plan.days.length > 0 ? t('Your training days and reminders') : t('Pick your training days and get a reminder');

  const todayTitle = plan?.openLogId ? t('A workout is under way')
    : r ? `${t('Today')}: ${r.name}`
    : t('Start a workout');
  const todayMeta = plan?.openLogId ? t('Pick up where you left off') : [
    r ? `${r.exercises.length} ${r.exercises.length === 1 ? t('exercise') : t('exercises')}`
      : t('Choose a routine, or log your own session'),
    plan?.last ? `${t('last time')} ${ago(plan.last.at)}` : null,
  ].filter(Boolean).join(' · ');
  const startLabel = locked ? t('See workouts') : plan?.openLogId ? t('Continue') : r ? t('Start') : t('Start one');

  const library: { label: string; blurb: string; path: string; icon: Icon; on: boolean }[] = [
    { label: 'Exercise library', blurb: 'Guides, videos & resources', path: '/member/workouts', icon: Books, on: true },
    { label: 'Programs', blurb: 'Multi-week plans to follow', path: '/member/programs', icon: CalendarDots, on: programsOn },
  ];

  return (
    <div className="train-workout">
      <section aria-label={t('Your training')} data-your-plan>
        {programsOn && <button type="button" className="train-workout-hero train-program-trigger" aria-haspopup="dialog" aria-label={program ? `Your program: ${program.name}. View details and start` : 'Choose a program'} disabled={plan === null} onClick={() => { setPreviewOpen(true); setProgramOpen(true); }}>
          <div className="train-workout-hero-main">
            <div className="train-workout-hero-copy">
              <div className="train-hero-label train-program-label">{t('Your program')}<CaretRight size={15} aria-hidden="true" /></div>
              <h2>{program?.name ?? t('Find your next program')}</h2>
              {!program && <p>{t('Choose a multi-week plan to follow.')}</p>}
            </div>
            <div className="train-workout-hero-art" aria-hidden="true">
              <span className="noc-train-workout-mascot" />
            </div>
          </div>
          {program && (
            <div className="train-workout-progress" role="progressbar"
              aria-label={t('Your program')} aria-valuemin={0} aria-valuemax={program.total} aria-valuenow={program.completed}
              aria-valuetext={`${program.completed} ${t('of')} ${program.total} ${t('days done')}`}>
              <span className="train-workout-progress-count" aria-hidden="true">
                <strong>{program.completed}</strong><span>/{program.total}</span>
              </span>
              <div className="train-workout-progress-detail" aria-hidden="true">
                <span>{t('days done')}</span>
                <div className="train-progress-ticks">
                  {Array.from({ length: Math.min(program.total, 24) }, (_, index) => (
                    <i key={index} data-done={index < Math.round(program.completed / program.total * Math.min(program.total, 24))} />
                  ))}
                </div>
              </div>
            </div>
          )}
        </button>}
        {plan == null ? <SkeletonList count={3} /> : (
          <>
            <div data-train-today>
              <div className="train-next-workout-heading">
                <span className="train-next-workout-icon" aria-hidden="true">
                  {locked ? <Lock size={20} /> : <Barbell size={20} />}
                </span>
                <div>
                  <h3>{todayTitle}</h3>
                  <p>{todayMeta}</p>
                </div>
              </div>
              <WorkoutIgnition active={!locked && !plan.openLogId && !busy}>
              <NocButton variant="fill"
                className={!locked && !plan.openLogId ? 'workout-start-charge' : undefined}
                icon={<Play size={14} weight="fill" aria-hidden="true" />} disabled={busy} onClick={() => void start()}>
                {busy ? t('Starting…') : startLabel}
              </NocButton>
              </WorkoutIgnition>
            </div>
            {progressOn && (
              <div className="train-plan-tools">
                <button type="button" className="noc-press-soft" onClick={() => navigate('/member/gym-plan')}>
                  <span><CalendarCheck size={19} aria-hidden="true" /><CaretRight size={14} aria-hidden="true" /></span>
                  <strong>{weekTitle}</strong><small>{weekMeta}</small>
                </button>
                <button type="button" className="noc-press-soft" onClick={() => navigate('/member/track')}>
                  <span><ListChecks size={19} aria-hidden="true" /><CaretRight size={14} aria-hidden="true" /></span>
                  <strong>{t('Your workouts')}</strong>
                  <small>{plan.saved == null ? t('Your saved workouts') : `${plan.saved} ${t('saved')} · ${t('make your own')}`}</small>
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <section aria-label={t('Library')} data-library>
        <SectionHead title={t('Library')} />
        <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8, marginTop: 8 }}>
          {library.filter((d) => d.on).map((d) => {
            const art = d.path === '/member/programs' ? 'programs' : 'workouts';
            return (
              <button key={d.path} type="button" onClick={() => navigate(d.path)} data-library-tile className="noc-press flex flex-col text-left"
                style={{ gap: 4, alignItems: 'flex-start', padding: 14, borderRadius: 14, border: '1px solid var(--color-hairline)', background: 'var(--color-surface)' }}>
                <span className={`train-library-art train-library-art--${art}`} aria-hidden="true">
                  <span className={`train-power-stamp train-power-stamp--${art}`} />
                  <span className="train-library-badge"><d.icon size={15} weight="duotone" /></span>
                </span>
                <span style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--color-text-primary)' }}>{t(d.label)}</span>
                <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t(d.blurb)}</span>
              </button>
            );
          })}
        </div>
      </section>
      <GlassSheet open={programOpen} onClose={() => setProgramOpen(false)} title={program?.name ?? 'Your next program'} subtitle={program ? 'Your program · one workout at a time' : 'Build a routine over several weeks'} className="train-program-sheet"
        footer={<NocButton variant="fill" className="w-full" disabled={busy} icon={program && (next || plan?.openLogId) ? <Play size={15} weight="fill" /> : <CalendarDots size={16} />} onClick={() => {
          if (program && (next || plan?.openLogId)) void startProgramWorkout(); else navigate('/member/programs');
        }}>{busy ? 'Starting…' : program && plan?.openLogId ? 'Continue current workout' : next ? 'Start next workout' : program ? 'Explore other programs' : 'Find a program'}</NocButton>}>
        {program ? <div className="prg-sheet">
          {/* The program page's build (owner 2026-12-06): the progress widget, then a numbered record. */}
          {/* The program page's build (owner 2026-12-06): its widgets on the page's own ground, then the record. */}
          <div className="prg-widgets">
            <ProgramProgressCard completed={program.completed} total={program.total} weeks={program.weeks} strip={next
              ? <span><small>Up next · Week {next.week}, {PROGRAM_DAY[next.day]}</small><strong>{next.workoutName}</strong></span>
              : <span><small>Finished</small><strong>Every workout complete. Well trained.</strong></span>} />
            <div className="prg-tile prg-tile--light" data-program-week>
              <span className="prg-tile-head"><span><CalendarCheck size={13} aria-hidden /></span>Week {sheetWeek} of {program.weeks}</span>
              <strong>{weekDays.filter(d => d.done).length}<span> / {weekDays.length}</span></strong>
              {weekDays.length > 0 && <span className="prg-meter" aria-hidden>{weekDays.map(d => <i key={d.dayId} data-on={d.done} />)}</span>}
              <small>Done this week</small>
            </div>
            <div className="prg-tile prg-tile--dark">
              <span className="prg-tile-head"><span><Flag size={13} aria-hidden /></span>To go</span>
              <strong>{program.total - program.completed}</strong>
              <small>{program.total - program.completed === 1 ? 'workout left' : 'workouts left'}</small>
            </div>
          </div>
          {plan?.openLogId && <p className="train-program-note">A workout is already in progress. Continue it before starting your next program day.</p>}
          {next && (
            <RecordSection id="sheet-next" number="01" title="Next in your program">
              <ProgramDayPreview key={next.dayId} day={{ id: next.dayId, week: next.week, day: next.day, workoutId: next.workoutId, workoutName: next.workoutName }} open={previewOpen} onToggle={() => setPreviewOpen(value => !value)} done={false} next following={false} busy={busy} onStart={() => void startProgramWorkout()} />
            </RecordSection>
          )}
          <RecordSection id="sheet-all" number={next ? '02' : '01'} title="The whole program">
            <dl className="pr-fields"><RecordRow label="Details" value="All weeks, exercises and your progress" actions={[{ label: 'View program details', onClick: () => navigate(`/member/program/${program.id}`) }]} /></dl>
          </RecordSection>
        </div> : <div className="train-program-empty"><CalendarDots size={38} weight="duotone" /><h3>A plan to keep you moving</h3><p>A program connects several weeks of workouts. Choose one to see your next session and track progress across the whole plan.</p></div>}
      </GlassSheet>
    </div>
  );
}
