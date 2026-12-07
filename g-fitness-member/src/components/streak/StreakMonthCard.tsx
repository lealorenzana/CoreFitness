import { useEffect, useState } from 'react';
import { Barbell, CaretRight, Check, Flame, NotePencil } from '@phosphor-icons/react';
import StreakSheet from './StreakSheet';
import { toast } from '../ui/Toast';
import { myStreak, myStreakMonth, restoreMyStreak, setStreakTarget, type StreakCard, type StreakMonth } from '../../lib/api/streak';
import { addDays, dateKey, todayKey } from '../../utils/dates';
import './streak-month-card.css';

const DAY = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * The gym streak as this month's calendar (owner, 2026-12-07): a check-in day wears a barbell, a
 * logged workout a pencil, and each week row ends in its streak state, the flame on the current week.
 * Days and week states come from `my_streak_month()` (0272), never counted here.
 */
export default function StreakMonthCard({ card: initial }: { card: StreakCard }) {
  const [card, setCard] = useState(initial);
  const [month, setMonth] = useState<StreakMonth | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const today = todayKey();

  useEffect(() => { void myStreakMonth(today).then(setMonth); }, [today]);

  const save = async (target: number, nudges: boolean) => {
    try {
      await setStreakTarget(target, nudges);
      const c = await myStreak();
      if (c) setCard(c);
      setOpen(false);
      toast.success(`Your target is ${target} days a week.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save that.'); }
  };
  const restore = async () => {
    try {
      const c = await restoreMyStreak();
      setCard(c);
      toast.success(`Restored. Your streak is ${c.current} ${c.current === 1 ? 'week' : 'weeks'}.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not restore it.'); }
  };

  // Rows of Monday to Sunday covering the month; days outside it stay blank.
  const first = new Date(`${today.slice(0, 8)}01T00:00:00`);
  const start = addDays(dateKey(first), -((first.getDay() + 6) % 7));
  const inMonth = (k: string) => k.slice(0, 7) === today.slice(0, 7);
  const rows: string[][] = [];
  const last = dateKey(new Date(first.getFullYear(), first.getMonth() + 1, 0));
  for (let k = start; k <= last; k = addDays(k, 7)) {
    rows.push(Array.from({ length: 7 }, (_, i) => addDays(k, i)));
  }
  const byDay = new Map(month?.days.map((d) => [String(d.d).slice(0, 10), d]) ?? []);
  const byWeek = new Map(month?.weeks.map((w) => [String(w.week).slice(0, 10), w]) ?? []);

  return (
    <div className="scal">
      <div className="scal-head">
        <div><small>Your streak</small><b>{card.current} {card.current === 1 ? 'week' : 'weeks'}</b></div>
        <div><small>Best</small><b>{Math.max(card.best, card.current)} {Math.max(card.best, card.current) === 1 ? 'week' : 'weeks'}</b></div>
        <div><small>This week</small><b>{card.daysThisWeek} of {card.target}</b></div>
      </div>

      {month === null ? (
        <p className="scal-note">This month could not be loaded.</p>
      ) : (
        <div className="scal-grid" aria-label="This month's training days">
          {DAY.map((d, i) => <span key={i} className="scal-dow" aria-hidden>{d}</span>)}
          <span className="scal-dow" aria-hidden />
          {rows.map((row) => {
            const w = byWeek.get(row[0]);
            const current = w?.state === 'current';
            return [
              ...row.map((k) => {
                if (!inMonth(k)) return <span key={k} className="scal-day" data-out aria-hidden />;
                const d = byDay.get(k);
                const n = Number(k.slice(8));
                const label = d?.checkin ? `${n}, checked in` : d?.logged ? `${n}, workout logged` : String(n);
                return (
                  <span key={k} className="scal-day" data-on={d?.checkin || d?.logged || undefined}
                    data-today={k === today || undefined} data-future={k > today || undefined} aria-label={label}>
                    {d?.checkin ? <Barbell size={18} weight="bold" aria-hidden /> : d?.logged ? <NotePencil size={17} weight="bold" aria-hidden /> : n}
                  </span>
                );
              }),
              <span key={`${row[0]}-w`} className="scal-week" data-state={w?.state ?? 'future'}
                aria-label={w ? `Week of ${row[0]}: ${w.state}` : undefined}>
                {current ? <><Flame size={20} weight="fill" aria-hidden /><b>{card.current}</b></>
                  : w && ['hit', 'restored', 'frozen'].includes(w.state) ? <Check size={14} weight="bold" aria-hidden /> : null}
              </span>,
            ];
          })}
        </div>
      )}

      <p className="scal-key"><span><Barbell size={13} weight="bold" aria-hidden /> Checked in</span><span><NotePencil size={13} weight="bold" aria-hidden /> Workout logged</span></p>

      <button type="button" className="scal-open" onClick={() => setOpen(true)}>
        <Flame size={18} weight="fill" aria-hidden /><span>Your gym streak</span><CaretRight size={16} weight="bold" aria-hidden />
      </button>
      <StreakSheet open={open} onClose={() => setOpen(false)} card={card} onSave={save} onRestore={restore} />
    </div>
  );
}
