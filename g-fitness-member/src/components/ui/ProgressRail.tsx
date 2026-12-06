import type { Progression } from '../../lib/api/achievements';
import { TIER_LABEL, flameTier, type StreakCard } from '../../lib/api/streak';
import { CalendarBlank, Flame, Trophy } from '@phosphor-icons/react';
import '../streak/streak-settings.css';
import './progress-streak-card.css';

/**
 * The week streak and the counts behind it, drawn as lab instruments (2026-12-05):
 * a flask filled to the streak against your best, this week's days as vials, and
 * the three counts as gauges.
 *
 * ## The unit is weeks, and it says so
 *
 * `member_progression()` counts **consecutive weeks reaching the member's own
 * target of training days** (0151, default 2), and there is no day-level streak
 * in the schema. Printing "6 DAYS" over a week count would be a flattering lie.
 *
 * Nothing depends on an animation having run: the liquid sits at its level
 * before anything moves, and reduced motion keeps it still.
 */

function plural(n: number, one: string, many: string): string {
  return n === 1 ? one : many;
}

/** Whole days since the join date, or null. Parsed as local midnight, never UTC. */
function daysSince(isoDate: string | null): number | null {
  if (!isoDate) return null;
  const then = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(then.getTime())) return null;
  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((midnight.getTime() - then.getTime()) / 86_400_000);
  return days < 0 ? null : days;
}

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const LEVEL = (l: string | null) => (l ? l[0].toUpperCase() + l.slice(1) : '');


export default function ProgressRail({ prog, streak, streaksOn }: { prog: Progression; streak: StreakCard | null; streaksOn: boolean }) {
  const current = prog.currentWeekStreak;
  const best = Math.max(prog.bestWeekStreak, current);
  const target = streak?.target ?? 2;
  const member = daysSince(prog.memberSince);
  const gauges = [
    { value: prog.trainingDays, label: `training days, ${prog.verifiedDays} checked in`,
      of: prog.nextLevel && prog.nextDays ? { n: prog.nextDays, to: LEVEL(prog.nextLevel) } : null },
    { value: prog.consistentWeeks, label: 'weeks with two or more',
      of: prog.nextLevel && prog.nextWeeks ? { n: prog.nextWeeks, to: LEVEL(prog.nextLevel) } : null },
    { value: member, label: 'days as a member', of: null },
  ];

  // The three counts are one strip of readouts, not a card each: inside the streak panel when streaks are on.
  const readouts = (
    <div className={streaksOn ? 'plab-gauges' : 'plab-card plab-gauges'} data-plab="counts">
      {gauges.map((g) => (
        <div key={g.label} className="plab-gauge">
          <b>{g.value ?? 'n/a'}</b>
          <span>{g.label}</span>
          {g.of && g.value != null && (
            <>
              <i className="plab-meter" aria-hidden="true"><i style={{ width: `${Math.min(100, (g.value / g.of.n) * 100)}%` }} /></i>
              <small>{Math.min(g.value, g.of.n)} of {g.of.n} for {g.of.to}</small>
            </>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <div className="plab-rail">
      {streaksOn ? (
        <section className="plab-streak plab-streak-open" data-plab="streak" aria-labelledby="plab-streak-h">
          {/* The streak page's own hero (owner, 2026-12-06), set open on the page like Attendance. */}
          <header className="plab-band"><h3 id="plab-streak-h">Gym streak</h3></header>
          <div className="streak-settings-content">
          <div className="streak-summary-widget">
            <div className="streak-summary-heading"><Flame size={15} weight="fill" aria-hidden />YOUR CONSISTENCY<span>{streak?.frozen ? 'Paused' : TIER_LABEL[flameTier(current)]}</span></div>
            <div className="streak-summary-main">
              <div><strong className="streak-summary-number">{current}</strong><span>{plural(current, 'week in a row', 'weeks in a row')}</span></div>
              <span className="streak-story-art" data-state={streak?.frozen ? 'frozen' : current > 0 || (streak && streak.daysThisWeek >= target) ? 'lit' : 'resting'} aria-hidden>
                <picture><source media="(prefers-reduced-motion: reduce)" srcSet="/images/streak-flame-companion.png" /><img src="/images/streak-flame-idle.gif" alt="" /></picture>
              </span>
            </div>
            <p className="streak-summary-caption">{streak?.frozen ? 'Your progress is safe while your membership is frozen.' : current === 0 ? `Train ${target} days in a week to start a streak.` : `${target} or more training days, check-ins or logged workouts, in each of those weeks.`}</p>
            <div className="streak-summary-stats">
              <div><Trophy size={14} aria-hidden /><span>Best streak</span><strong>{best} {plural(best, 'week', 'weeks')}</strong></div>
              <div><CalendarBlank size={14} aria-hidden /><span>Target</span><strong>{target} days</strong></div>
            </div>
          </div>
          </div>
          <div className="plab-streak-body">
          {streak && (
            <div className="plab-vials" aria-label={`This week: ${streak.daysThisWeek} of ${target} days`}>
              <p className="plab-small">This week <b>{streak.daysThisWeek} of {target} days</b></p>
              <ol>
                {streak.week.map((on, i) => (
                  <li key={i} data-on={on || undefined} data-today={i === streak.todayIndex || undefined} aria-hidden="true">
                    <span /><small>{DAY[i]}</small>
                  </li>
                ))}
              </ol>
            </div>
          )}
          {readouts}
          </div>
        </section>
      ) : readouts}
    </div>
  );
}
