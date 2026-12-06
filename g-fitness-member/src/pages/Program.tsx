import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarCheck, CheckCircle, Play, User } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { useFeatures } from '../hooks/useFeatures';
import { findFeature, isEnabled } from '../lib/api/planFeatures';
import { getCurrentMemberId } from '../services/bookingService';
import { getOpenRoutineSession } from '../lib/api/routines';
import {
  getProgram, leaveProgram, programProgress, programSourceLabel, startProgram, startProgramDay,
  type ProgramDayRow, type ProgramSummary, type ProgressDay,
} from '../lib/api/programs';

import ProgramDayPreview from '../components/workout/ProgramDayPreview';
import ProgramProgressCard from '../components/workout/ProgramProgressCard';
import { RecordRow, RecordSection } from '../components/account/record';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import './programs.css';
import './membership-page-theme.css';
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
  const coachWord = word(useGymApp(), 'trainer', true);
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

  const doneInWeek = inWeek.filter(day => doneIds.has(day.id)).length;
  const madeBy = program.source === 'gym' ? 'Your gym' : programSourceLabel(program, coachWord);
  const back = program.source === 'ai' ? '/member/programs?source=assistant' : '/member/programs';

  // Settings' build (owner 2026-12-06): widgets on top, then a numbered record.
  return <Page className={`member-compact-page membership-themed-page profile-record-page member-program-detail${program.source === 'ai' ? ' programs-collection-assistant' : ''}`}>
    <PageTitle back fallback={back} title={program.name} subtitle="Program overview" />
    <div className="prg-widgets">
      <ProgramProgressCard completed={completed} total={locked ? 0 : days.length} weeks={program.weeks} strip={
        locked ? <span><small>Part of Premium</small><strong>Not on your plan yet</strong></span>
        : following && next ? <><span><small>Up next · Week {next.week}, {DAY[next.day]}</small><strong>{next.workoutName}</strong></span>
            <button type="button" className="prg-strip-btn" disabled={busy} onClick={() => void startDay(next.dayId)}><Play size={13} weight="fill" aria-hidden />{busy ? 'Starting…' : 'Start'}</button></>
        : following ? <span><small>Finished</small><strong>Every workout complete. Well trained.</strong></span>
        : <><span><small>{days.length} {days.length === 1 ? 'workout' : 'workouts'} over {program.weeks} {program.weeks === 1 ? 'week' : 'weeks'}</small><strong>Not started yet</strong></span>
            <button type="button" className="prg-strip-btn" disabled={busy || days.length === 0} onClick={() => void begin()}>{busy ? 'Starting…' : 'Start this program'}</button></>} />
      <div className="prg-tile prg-tile--light" data-program-week>
        <span className="prg-tile-head"><span><CalendarCheck size={13} aria-hidden /></span>Week {activeWeek} of {program.weeks}</span>
        <strong>{doneInWeek}<span> / {inWeek.length}</span></strong>
        {inWeek.length > 0 && <span className="prg-meter" aria-hidden>{inWeek.map(day => <i key={day.id} data-on={doneIds.has(day.id)} />)}</span>}
        <small>{following ? 'Done this week' : 'Workouts this week'}</small>
      </div>
      <div className="prg-tile prg-tile--dark">
        <span className="prg-tile-head"><span><User size={13} aria-hidden /></span>Level</span>
        <strong>{level}</strong>
        <small>{madeBy}{program.premium ? ' · Premium' : ''}</small>
      </div>
    </div>

    <article className="pr-document" aria-label={program.name}>
      <RecordSection id="about" number="01" title="About this program">
        {program.coverUrl && <img className="prg-cover" src={program.coverUrl} alt="" />}
        <dl className="pr-fields">
          <RecordRow label="Length" value={`${program.weeks} ${program.weeks === 1 ? 'week' : 'weeks'}`} note={locked ? undefined : `${days.length} ${days.length === 1 ? 'workout' : 'workouts'} in all`} />
          <RecordRow label="Level" value={level} />
          <RecordRow label="Made by" value={madeBy} />
          {program.premium && <RecordRow label="Plan" value="Premium" note={locked ? 'Your plan does not include it yet.' : 'Included in your plan.'} />}
          {program.description && <RecordRow label="How it works" value={program.description} />}
        </dl>
      </RecordSection>
      {locked ? (
        <RecordSection id="premium" number="02" title="Part of Premium">
          <p className="pr-section-note">{feature ? `${feature.description} ` : ''}Your plan does not include this program yet. Ask the desk about upgrading. Exercise guides remain available to everyone.</p>
          <NocButton variant="structure" className="w-full" onClick={() => navigate('/member/membership')}>See membership options</NocButton>
        </RecordSection>
      ) : <>
        <RecordSection id="weeks" number="02" title="Your training weeks">
          <div className="pr-section-picker prg-weeks" role="group" aria-label="Choose a training week">{weeks.map(week => <button key={week} type="button" aria-pressed={week === activeWeek} onClick={() => { setSelectedWeek(week); setExpanded(undefined); }}>Week {week}{following && days.filter(day => day.week === week).length > 0 && days.filter(day => day.week === week).every(day => doneIds.has(day.id)) && <CheckCircle size={13} weight="fill" aria-label="Completed" />}</button>)}</div>
          <div className="program-week-caption"><strong>Week {activeWeek}</strong><span>{inWeek.length} {inWeek.length === 1 ? 'workout' : 'workouts'}{following ? ` · ${doneInWeek} done` : ' · preview'}</span></div>
          <div className="program-days">{inWeek.map(day => <ProgramDayPreview key={day.id} day={day} open={expandedId === day.id} done={doneIds.has(day.id)} next={next?.dayId === day.id} following={following} busy={busy} onToggle={() => setExpanded(expandedId === day.id ? null : day.id)} onStart={() => void startDay(day.id)} />)}</div>
          {inWeek.length === 0 && <p className="program-day-message">No workouts have been published for this week yet.</p>}
          {!following && days.length > 0 && <p className="program-schedule-note">Tap any workout to see its exercises. Start the program when you are ready to follow it.</p>}
        </RecordSection>
        {following && (
          <RecordSection id="leave" number="03" title="Leave this program">
            <div className="pr-end">
              <p>Your finished workouts stay in your history.</p>
              <NocButton variant="ghost" disabled={busy} onClick={() => void leave()}>Leave this program</NocButton>
            </div>
          </RecordSection>
        )}
      </>}
    </article>
  </Page>;
}
