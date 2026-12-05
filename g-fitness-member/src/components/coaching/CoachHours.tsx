import { useEffect, useState } from 'react';
import { SectionHead } from '../ui/noc';
import { listTrainerAvailability, type TrainerAvailabilityRow } from '../../lib/api/trainerAvailability';
import { useT } from '../../lib/i18n';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];   // Monday first
const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};

/**
 * A coach's weekly hours on their profile, view only (gym styles phase 2, 2026-11-14 — the owner: "schedule is
 * just for viewing coaches to pick"). The hours the coach keeps (`trainer_availability`), Monday first; days with
 * none are left out. Nothing here books — picking the coach is the button above; booking is its own page, when
 * the gym books in the app. Says so when the coach has set no hours, and when they could not be read.
 */
/** Minutes since midnight, for drawing a span on the day's track. */
const mins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
/** A span short enough to sit inside its bar: "7 to 11 AM", "11 AM to 3 PM", "7:30 to 9 AM". */
const short = (a: string, b: string) => {
  const part = (t: string) => { const m = mins(t); const h = Math.floor(m / 60) % 12 || 12; return m % 60 ? `${h}:${String(m % 60).padStart(2, '0')}` : String(h); };
  const ap = (t: string) => (mins(t) < 720 ? 'AM' : 'PM');
  return ap(a) === ap(b) ? `${part(a)} to ${part(b)} ${ap(b)}` : `${part(a)} ${ap(a)} to ${part(b)} ${ap(b)}`;
};
/** Below this share of the day's track a bar is too narrow for its words, which then go under the track. */
const ROOMY = 0.3;

export default function CoachHours({ trainerId, firstName, onRows }: {
  trainerId: string; firstName: string;
  /** The rows once read (null when they could not be), so the profile can count hours a week from the same read. */
  onRows?: (rows: TrainerAvailabilityRow[] | null) => void;
}) {
  const t = useT();
  const [rows, setRows] = useState<TrainerAvailabilityRow[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void listTrainerAvailability(trainerId).then((r) => { if (alive) { setRows(r); onRows?.(r); } }).catch(() => { if (alive) { setRows(null); onRows?.(null); } });
    return () => { alive = false; };
    // onRows is a state setter: it never changes, and must not refetch if it did.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trainerId]);
  if (rows === undefined) return null;
  const byDay = ORDER.map((d) => ({ d, spans: (rows ?? []).filter((r) => r.day_of_week === d) })).filter((x) => x.spans.length > 0);
  // The week as a timeline (owner, 2026-12-04): every day on one track from the earliest start to the latest end,
  // each shift a bar, today marked; the times stay written under each track. A day with no hours says Off.
  const all = rows ?? [];
  const from = all.length ? Math.floor(Math.min(...all.map((r) => mins(r.start_time))) / 60) * 60 : 0;
  const to = all.length ? Math.ceil(Math.max(...all.map((r) => mins(r.end_time))) / 60) * 60 : 0;
  const pct = (m: number) => `${((m - from) / Math.max(1, to - from)) * 100}%`;
  const today = new Date().getDay();
  const label = (m: number) => clock(`${Math.floor(m / 60)}:00`);
  return (
    <section data-coach-hours className="cw-week">
      <SectionHead title={t('Weekly hours')} />
      {rows === null ? (
        <p style={{ fontSize: 13, color: 'var(--color-secondary)' }}>{t('Their hours could not be loaded.')}</p>
      ) : byDay.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{firstName} {t('has not set weekly hours yet.')}</p>
      ) : (
        <div className="cw-week-card">
          <div className="cw-week-axis" aria-hidden><span>{label(from)}</span><span>{label(Math.round((from + to) / 120) * 60)}</span><span>{label(to)}</span></div>
          {ORDER.map((d) => {
            const spans = all.filter((r) => r.day_of_week === d);
            return (
              <div key={d} className="cw-day" data-hours-day={spans.length ? d : undefined} data-today={d === today ? '' : undefined} data-off={spans.length ? undefined : ''}>
                <span className="cw-day-name">{t(DAYS[d])}{d === today && <em>{t('Today')}</em>}</span>
                {/* Each shift's hours are written on its own bar (owner, 2026-12-04: the bars and a list under them did
                    not read as one); a shift too short for its words keeps them under the track, in full. */}
                <span className="cw-track">
                  {spans.map((s) => {
                    const roomy = (mins(s.end_time) - mins(s.start_time)) / Math.max(1, to - from) >= ROOMY;
                    return (
                      <i key={s.start_time} style={{ left: pct(mins(s.start_time)), width: `calc(${pct(mins(s.end_time))} - ${pct(mins(s.start_time))})` }}
                        aria-label={`${clock(s.start_time)} to ${clock(s.end_time)}`}>
                        {roomy && <span aria-hidden>{short(s.start_time, s.end_time)}</span>}
                      </i>
                    );
                  })}
                  {!spans.length && <span className="cw-off">{t('Off')}</span>}
                </span>
                {spans.some((s) => (mins(s.end_time) - mins(s.start_time)) / Math.max(1, to - from) < ROOMY) && (
                  <span className="cw-day-times" aria-hidden>
                    {spans.filter((s) => (mins(s.end_time) - mins(s.start_time)) / Math.max(1, to - from) < ROOMY)
                      .map((s) => <span key={s.start_time}>{`${clock(s.start_time)} to ${clock(s.end_time)}`}</span>)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
