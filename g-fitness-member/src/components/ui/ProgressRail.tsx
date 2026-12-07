import type { Progression } from '../../lib/api/achievements';
import type { StreakCard } from '../../lib/api/streak';
import StreakMonthCard from '../streak/StreakMonthCard';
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

const LEVEL = (l: string | null) => (l ? l[0].toUpperCase() + l.slice(1) : '');


export default function ProgressRail({ prog, streak, streaksOn }: { prog: Progression; streak: StreakCard | null; streaksOn: boolean }) {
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
          {streak && <StreakMonthCard card={streak} />}
          <div className="plab-streak-body">
          {readouts}
          </div>
        </section>
      ) : readouts}
    </div>
  );
}
