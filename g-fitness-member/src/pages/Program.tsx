import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarBlank, CheckCircle, Lock, Play } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton, Panel, ProgressBar } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { useFeatures } from '../hooks/useFeatures';
import { findFeature, isEnabled } from '../lib/api/planFeatures';
import { getCurrentMemberId } from '../services/bookingService';
import { getOpenRoutineSession } from '../lib/api/routines';
import {
  getProgram, leaveProgram, programProgress, startProgram, startProgramDay,
  type ProgramDayRow, type ProgramSummary, type ProgressDay,
} from '../lib/api/programs';

import ProgramDayPreview from '../components/workout/ProgramDayPreview';
import './programs.css';
import './program-detail.css';

const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * One of the gym's programs (0122): what it is, its weeks, and today's workout.
 *
 * Three states, each said plainly:
 *   - **Locked** (Premium, not on the member's plan): the name and description,
 *     a lock, and what unlocks it. Never hidden (0049). No Start — the database
 *     would refuse it anyway, and a button that fails is worse than none.
 *   - **Not following**: the weeks, and Start.
 *   - **Following**: each day ticked when a finished workout points at it, and
 *     the next undone day has the Start button. A day runs in the ordinary
 *     workout player, so it earns what any workout earns.
 */
export default function Program() {
  const { programId } = useParams();
  const navigate = useNavigate();
  const { features } = useFeatures();
  const [program, setProgram] = useState<ProgramSummary | null | undefined>(undefined);
  const [days, setDays] = useState<ProgramDayRow[]>([]);
  const [progress, setProgress] = useState<ProgressDay[]>([]);
  const [busy, setBusy] = useState(false);
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<string | null | undefined>(undefined);

  const load = useCallback(async () => {
    if (!programId) return;
    try {
      const me = await getCurrentMemberId();
      const [p, g] = await Promise.all([getProgram(programId), me ? programProgress(me) : Promise.resolve([])]);
      setProgram(p?.program ?? null);
      setDays(p?.days ?? []);
      setProgress(g.length && g[0].programId === programId ? g : []);
    } catch (e) {
      toast.error(errorMessage(e, 'That program could not be loaded'));
      setProgram(null);
    }
  }, [programId]);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  if (program === undefined) return <Page><SkeletonList /></Page>;
  if (program === null) {
    return (
      <Page>
        <PageTitle back fallback="/member/programs" title="Program" />
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>This program is not available any more.</p>
      </Page>
    );
  }

  const locked = program.premium && !isEnabled(features, 'premium_programs');
  const following = progress.length > 0;
  const doneIds = new Set(progress.filter((d) => d.done).map((d) => d.dayId));
  const next = following ? progress.find((d) => !d.done) ?? null : null;
  const weeks = Array.from({ length: program.weeks }, (_, i) => i + 1);
  const feature = findFeature(features, 'premium_programs');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error(errorMessage(e, 'That did not work')); } finally { setBusy(false); }
  };

  const begin = () => run(async () => {
    await startProgram(program.id);
    toast.success(`You are on ${program.name}. Week 1 is below.`);
    await load();
  });

  const startDay = (dayId: string) => run(async () => {
    // One workout at a time: finish the one under way first.
    const me = await getCurrentMemberId();
    const open = me ? await getOpenRoutineSession(me) : null;
    if (open) { navigate(`/member/track/session/${open.logId}`); return; }
    navigate(`/member/track/session/${await startProgramDay(dayId)}`);
  });

  const leave = () => run(async () => {
    await leaveProgram(program.id);
    toast.success('You have left this program. Your finished workouts stay in your history.');
    await load();
  });

  const activeWeek = selectedWeek ?? next?.week ?? 1;
  const inWeek = days.filter(day => day.week === activeWeek);
  const expandedId = expanded === undefined ? (inWeek.find(day => !doneIds.has(day.id)) ?? inWeek[0])?.id : expanded;
  const completed = doneIds.size;
  const level = program.level === 'all_levels' ? 'All levels' : program.level[0].toUpperCase() + program.level.slice(1);

  return <Page className={`member-program-detail${program.source === 'ai' ? ' programs-collection-assistant' : ''}`}>
    <header className="program-detail-header"><button type="button" aria-label="Back to Programs" onClick={() => navigate(program.source === 'ai' ? '/member/programs?source=assistant' : '/member/programs')}><ArrowLeft size={19} /></button><span>Program overview</span><CalendarBlank size={21} weight="duotone" aria-hidden="true" /></header>
    <section className="program-detail-hero">
      {program.coverUrl && <img className="program-detail-cover" src={program.coverUrl} alt="" />}
      <div className="program-detail-tags"><span>{program.weeks} {program.weeks === 1 ? 'week' : 'weeks'}</span><span>{level}</span>{program.premium && <span><Lock size={11} />Premium</span>}</div>
      <h1>{program.name}</h1>
      {program.description && <p className="program-detail-description">{program.description}</p>}
      <div className="program-detail-stats"><div><strong>{program.weeks}</strong><span>weeks</span></div>{!locked && <div><strong>{days.length}</strong><span>workouts</span></div>}{following && <div><strong>{completed}</strong><span>completed</span></div>}</div>
      {following && <div className="program-detail-progress"><span><strong>{completed} / {days.length}</strong> workouts done</span><ProgressBar fraction={days.length ? completed / days.length : 0} /></div>}
    </section>
    {locked ? <Panel className="program-premium-panel"><h2><Lock size={18} />Part of Premium</h2><p>{feature ? `${feature.description} ` : ''}Your plan does not include this program yet. Ask the desk about upgrading. Exercise guides remain available to everyone.</p><NocButton variant="structure" className="w-full" onClick={() => navigate('/member/membership')}>See membership options</NocButton></Panel> : <>
      {!following && <NocButton variant="fill" className="program-enrol-button w-full" disabled={busy || days.length === 0} icon={<ArrowRight size={17} />} onClick={() => void begin()}>{busy ? 'Starting…' : 'Start this program'}</NocButton>}
      {following && next && <div className="program-next-day"><div><span>Up next · Week {next.week}, {DAY[next.day]}</span><strong>{next.workoutName}</strong></div><NocButton variant="fill" disabled={busy} icon={<Play size={14} weight="fill" />} onClick={() => void startDay(next.dayId)}>{busy ? 'Starting…' : 'Start'}</NocButton></div>}
      {following && !next && <p className="program-all-done"><CheckCircle size={21} weight="fill" />Every workout complete. Well trained.</p>}
      <section className="program-schedule" aria-label="Program schedule">
        <div className="program-schedule-heading"><h2>Your training weeks</h2><span>{following ? 'Following' : 'Preview the plan'}</span></div>
        <div className="program-week-picker" role="group" aria-label="Choose a training week">{weeks.map(week => <button key={week} type="button" aria-pressed={week === activeWeek} onClick={() => { setSelectedWeek(week); setExpanded(undefined); }}><span>Week</span><strong>{String(week).padStart(2, '0')}</strong>{following && days.filter(day => day.week === week).length > 0 && days.filter(day => day.week === week).every(day => doneIds.has(day.id)) && <CheckCircle size={12} weight="fill" aria-label="Completed" />}</button>)}</div>
        <div className="program-week-caption"><strong>Week {activeWeek}</strong><span>{inWeek.length} {inWeek.length === 1 ? 'workout' : 'workouts'}{following ? ` · ${inWeek.filter(day => doneIds.has(day.id)).length} done` : ''}</span></div>
        <div className="program-days">{inWeek.map(day => <ProgramDayPreview key={day.id} day={day} open={expandedId === day.id} done={doneIds.has(day.id)} next={next?.dayId === day.id} following={following} busy={busy} onToggle={() => setExpanded(expandedId === day.id ? null : day.id)} onStart={() => void startDay(day.id)} />)}</div>
        {inWeek.length === 0 && <p className="program-day-message">No workouts have been published for this week yet.</p>}
        {!following && days.length > 0 && <p className="program-schedule-note">Tap any workout to see its exercises. Start the program when you are ready to follow it.</p>}
      </section>
      {following && <NocButton variant="ghost" className="w-full" disabled={busy} onClick={() => void leave()}>Leave this program</NocButton>}
    </>}
  </Page>;
}
