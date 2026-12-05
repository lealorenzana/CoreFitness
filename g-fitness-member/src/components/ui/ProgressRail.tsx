import type { Progression } from '../../lib/api/achievements';
import type { StreakCard } from '../../lib/api/streak';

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
  // The flask fills to the streak against your best; an empty record is an empty flask.
  const fill = best > 0 ? current / best : 0;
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
        <section className="plab-card plab-streak" data-plab="streak" aria-labelledby="plab-streak-h">
          <header className="plab-band"><h3 id="plab-streak-h">Gym streak</h3>{best > 0 && <span>Best {best}</span>}</header>
          <div className="plab-streak-body">
          <div className="plab-streak-copy">
            <p className="plab-streak-num"><b>{current}</b> {plural(current, 'week', 'weeks')} in a row</p>
            <p className="plab-small">
              {current === 0
                ? `Train ${target} days in a week to start a streak.`
                : `${target} or more training days, check-ins or logged workouts, in each of those weeks.`}
              {prog.bestWeekStreak > current && ` Your best is ${prog.bestWeekStreak}.`}
            </p>
          </div>
          <svg className="plab-flask" viewBox="0 0 120 150" role="img"
            aria-label={best > 0 ? `${current} of your best ${best} weeks` : 'No streak yet'}>
            <defs>
              <clipPath id="plab-flask-clip"><path d="M46 10h28v38l34 74a14 14 0 0 1-13 20H25a14 14 0 0 1-13-20l34-74z" /></clipPath>
            </defs>
            <g clipPath="url(#plab-flask-clip)">
              <rect className="plab-flask-glass" x="0" y="0" width="120" height="150" />
              <g className="plab-liquid" style={{ transform: `translateY(${142 - fill * 110}px)` }}>
                <path className="plab-wave" d="M-120 6 Q-105 0 -90 6 T-60 6 T-30 6 T0 6 T30 6 T60 6 T90 6 T120 6 T150 6 T180 6 T210 6 T240 6 V160 H-120Z" />
                {fill > 0 && <><circle className="plab-bubble" cx="48" cy="40" r="3" /><circle className="plab-bubble b2" cx="68" cy="56" r="2.2" /><circle className="plab-bubble b3" cx="58" cy="30" r="1.8" /></>}
              </g>
            </g>
            <path className="plab-flask-line" d="M46 10h28v38l34 74a14 14 0 0 1-13 20H25a14 14 0 0 1-13-20l34-74z" />
            <path className="plab-flask-line" d="M40 10h40" />
            {[0.25, 0.5, 0.75].map((f) => <line key={f} className="plab-tick" x1="78" x2="86" y1={142 - f * 110} y2={142 - f * 110} />)}
            {best > 0 && <text className="plab-flask-best" x="60" y="27" textAnchor="middle">best {best}</text>}
          </svg>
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
