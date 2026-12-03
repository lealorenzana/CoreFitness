import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Coins, Crown, TrendUp, Trophy } from '@phosphor-icons/react';
import { NocButton } from '../ui/noc';
import { glassCard } from './workoutFx';
import { beatLast, describeSet, keyOf, setsFor } from './workoutResults';
import type { Routine, LastSet } from '../../lib/api/routines';
import type { WorkoutSet } from '../../lib/api/workoutSets';
import { useGymApp } from '../../hooks/useGymApp';
import { pointsWord } from '../../lib/gymApp';
import { on, useCountUp, useSteps } from '../moments/momentHooks';
import { buzz as momentBuzz, play, pointsFor, reducedMotion, workoutUnpaidReason } from '../../lib/moments';
import { checkForMoments } from '../../lib/momentWatch';
import { getProgression, levelLabel, type Progression } from '../../lib/api/achievements';

export interface WorkoutFinishSummary { minutes: number; sets: number; volume: number; beat: number; waiting?: boolean }

export default function WorkoutCompletion({
  routine, sets, last, done, logId, records, onAttendance, onRoutines, comparisonAvailable = true, durationKnown = true, performedOn,
}: {
  comparisonAvailable?: boolean;
  durationKnown?: boolean;
  performedOn?: string;
  routine: Routine;
  sets: WorkoutSet[];
  last: Map<string, LastSet[]>;
  done: WorkoutFinishSummary;
  logId: string | null;
  records: { name: string; line: string }[];
  onAttendance: () => void;
  onRoutines: () => void;
}) {
  // The big moment (wave 1, approved mock-up): trophy, title, the four stats
  // counting up one after another, the beat tile, a record, the points the
  // ledger paid for this workout, the earned level. Steps are CSS classes on a
  // timer, so the screen always ends finished; reduced motion starts there.
  const [still] = useState(reducedMotion);
  const gymApp = useGymApp();
  const step = useSteps([250, 350, 180, 520, 520, 520, 650, 900, 400], still, (n) => {
    if (n === 1) { play('chime'); momentBuzz(30); }
    if (n === 7 && records.length) { play('record'); momentBuzz([40, 60, 40, 60, 120]); }
    if (n === 8) play('pop');
  });
  const tick = useCallback(() => play('tick'), []);
  const minutes = useCountUp(done.minutes, step >= 3, still, { ms: 500, onTick: tick });
  const setsN = useCountUp(done.sets, step >= 4, still, { ms: 500, onTick: tick });
  const kg = useCountUp(Math.round(done.volume), step >= 5, still, { ms: 500 });
  const beat = useCountUp(done.beat, step >= 6, still, { ms: 500, onTick: tick });
  const [points, setPoints] = useState<number | null>(null);
  const [prog, setProg] = useState<Progression | null>(null);
  const [unpaid, setUnpaid] = useState<'short' | 'today' | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      // Kept on the phone (offline): the points come when it goes, and the screen says so.
      if (done.waiting || !logId) return;
      const [p, g] = await Promise.all([pointsFor('workout_logs', logId), getProgression().catch(() => null)]);
      if (alive) { setPoints(p); setProg(g); }
      // Nothing paid: say why when the database can tell us (0219), never a guess.
      if (p == null) {
        const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
        const why = await workoutUnpaidReason(logId, midnight.toISOString());
        if (alive) setUnpaid(why);
      }
    })();
    // A badge, a level or a target this workout earned plays after the finish screen has had its turn.
    const t = window.setTimeout(() => { if (!done.waiting) void checkForMoments(true); }, 4200);
    return () => { alive = false; clearTimeout(t); };
  }, [done.waiting, logId]);
  const moreDays = prog?.nextDays != null ? Math.max(0, prog.nextDays - prog.trainingDays) : null;
  const fraction = prog?.nextDays ? Math.min(1, prog.trainingDays / prog.nextDays) : null;
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto scrollbar-hide" style={{ padding: '28px var(--gutter) 20px' }}>
      <div className="flex flex-col items-center text-center">
        <div className="relative grid place-items-center" style={{ width: 132, height: 132 }}>
          <span aria-hidden className="absolute rounded-full noc-gw-burst" style={{ inset: 18, border: '2px solid color-mix(in srgb, var(--color-primary-300) 60%, transparent)' }} />
          <span aria-hidden className="absolute rounded-full noc-gw-burst noc-gw-burst--late" style={{ inset: 18, border: '2px solid color-mix(in srgb, var(--color-secondary) 50%, transparent)' }} />
          <span className={`grid place-items-center ${on(step, 1, 'mo-trophy-drop')}`} style={{
            width: 96, height: 96, borderRadius: 999, color: '#fff',
            background: 'radial-gradient(120% 120% at 30% 20%, var(--color-primary-400) 0%, var(--color-primary) 55%, var(--color-primary-900) 100%)',
            boxShadow: '0 0 60px -8px color-mix(in srgb, var(--color-primary) 90%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
          }}>
            <Trophy size={46} weight="fill" />
          </span>
        </div>
        <p className="noc-rise" style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', marginTop: 14, color: 'var(--color-primary-300)' }}>
          Workout complete
        </p>
        <h1 className="noc-rise" style={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.03em', marginTop: 6, color: 'var(--color-text-primary)' }}>
          {routine.name}
        </h1>
        <p className="noc-rise" style={{ fontSize: 13, marginTop: 6, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
          {done.waiting
            ? 'Saved on this phone. It goes to your Attendance calendar — with its points — when you are back online.'
            : performedOn
              ? `Saved for ${new Date(`${performedOn}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}. Open that date in Attendance to see every set.`
              : 'Saved to today. Tap today in your Attendance calendar to see every set.'}
        </p>
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, marginTop: 22 }} data-finish-stats>
        <div className={on(step, 3, 'mo-tile-dim')}><BigStat value={durationKnown ? minutes : '—'} label="minutes" /></div>
        <div className={on(step, 4, 'mo-tile-dim')}><BigStat value={setsN} label="sets" /></div>
        <div className={on(step, 5, 'mo-tile-dim')}><BigStat value={kg.toLocaleString()} label="kg lifted" /></div>
        <div className={`${on(step, 6, 'mo-tile-dim')}${step >= 7 && done.beat > 0 ? ' mo-flash-beat' : ''}`} style={{ borderRadius: 18 }}>
          <BigStat value={comparisonAvailable ? beat : routine.exercises.length} label={comparisonAvailable ? (done.beat === 1 ? 'set beat last time' : 'sets beat last time') : 'exercises'} highlight={comparisonAvailable && done.beat > 0} />
        </div>
      </div>

      {/* A record the database confirmed during this workout (0123) — the first one, named. */}
      {records.length > 0 && (
        <div className={on(step, 7, 'mo-record')} style={{ marginTop: 14 }} data-finish-record>
          <Crown size={28} weight="fill" style={{ color: 'var(--color-primary-300)', flex: 'none' }} />
          <span className="min-w-0">
            <b style={{ display: 'block', fontSize: 15, color: 'var(--color-text-primary)' }}>New record · {records[0].name}</b>
            <small style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
              {records[0].line}{records.length > 1 ? ` · and ${records.length - 1} more` : ''}
            </small>
          </span>
        </div>
      )}

      {points != null && points > 0 && (
        <div className="flex justify-center">
          <div className={on(step, 8, 'mo-points mo-in')} data-finish-points><Coins size={16} weight="fill" /> +{points} {pointsWord(gymApp, true)} for the workout</div>
        </div>
      )}
      {points == null && unpaid && (
        <p className={on(step, 8)} style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.5, textAlign: 'center', color: 'var(--color-text-secondary)' }} data-finish-unpaid>
          {unpaid === 'short'
            ? `No ${pointsWord(gymApp, true)} for this one — a workout earns them with 3 or more sets and at least 10 minutes.`
            : `No ${pointsWord(gymApp, true)} for this one — workouts earn them once a day, and today's are already in.`}
        </p>
      )}
      {prog && (
        <div className={on(step, 9)} style={{ marginTop: 14 }} data-finish-level>
          <div className="flex justify-between" style={{ gap: 10, fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
            <span>Earned level: {levelLabel(prog.level)}</span>
            <span className="tabular-nums">{prog.nextLevel && prog.nextDays ? `${prog.trainingDays} / ${prog.nextDays} training days` : 'The top level'}</span>
          </div>
          {fraction != null && <div className="mo-bar" style={{ height: 10, marginTop: 6 }}><i style={{ width: step >= 9 ? `${Math.round(fraction * 100)}%` : '0%' }} /></div>}
          {prog.nextLevel && moreDays ? (
            <p style={{ fontSize: 12, marginTop: 5, color: 'var(--color-text-muted)' }}>
              {levelLabel(prog.nextLevel)} needs {moreDays} more training {moreDays === 1 ? 'day' : 'days'}{prog.nextWeeks && prog.nextWeeks > prog.consistentWeeks ? ` and ${prog.nextWeeks - prog.consistentWeeks} more consistent ${prog.nextWeeks - prog.consistentWeeks === 1 ? 'week' : 'weeks'}` : ''}.
            </p>
          ) : null}
        </div>
      )}

      <div className="noc-rise" style={{ ...glassCard, padding: '6px 16px', marginTop: 14 }}>
        {routine.exercises.map((e, i) => {
          const mine = setsFor(sets, e);
          const prev = e.exerciseId ? last.get(e.exerciseId) ?? [] : [];
          const beat = mine.filter((s) => beatLast(s, prev.find((l) => l.setNumber === s.setNumber))).length;
          return (
            <div key={keyOf(e) + i} className="flex items-start" style={{ gap: 10, padding: '11px 0', borderTop: i ? '1px solid rgb(var(--hair-rgb, 233 233 237) / 0.07)' : undefined }}>
              <div className="flex-1 min-w-0">
                <p className="truncate" style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--color-text-primary)' }}>{e.name}</p>
                <p style={{ fontSize: 12.5, marginTop: 2, lineHeight: 1.45, color: 'var(--color-text-muted)' }}>
                  {mine.length ? mine.map(describeSet).join(' · ') : 'Skipped'}
                </p>
              </div>
              {beat > 0 && (
                <span className="inline-flex items-center" style={{ gap: 3, fontSize: 11.5, fontWeight: 700, flex: 'none', color: 'var(--color-primary-300)' }}>
                  <TrendUp size={12} weight="bold" /> {beat}
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-col" style={{ gap: 10, marginTop: 18 }}>
        <NocButton variant="action" className="w-full" onClick={onAttendance}>See it in Attendance</NocButton>
        <NocButton variant="ghost" className="w-full" onClick={onRoutines}>Back to My routines</NocButton>
      </div>
    </div>
  );
}

function BigStat({ value, label, highlight = false }: { value: ReactNode; label: string; highlight?: boolean }) {
  return (
    <div style={{ ...glassCard, padding: '14px 16px', border: `1px solid ${highlight ? 'color-mix(in srgb, var(--color-primary-300) 40%, transparent)' : 'rgb(var(--hair-rgb, 233 233 237) / 0.10)'}` }}>
      <p className="tabular-nums" style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em', color: highlight ? 'var(--color-primary-300)' : 'var(--color-text-primary)' }}>
        {value}
      </p>
      <p style={{ fontSize: 12, marginTop: 2, color: 'var(--color-text-muted)' }}>{label}</p>
    </div>
  );
}
