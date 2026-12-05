import { Fragment, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, Check, Clock, ListBullets, Plus } from '@phosphor-icons/react';
import { usePaged } from '../hooks/usePaging';
import Pager from '../components/ui/Pager';
import { Page, PageTitle } from '../components/ui/page';
import { SkeletonList } from '../components/ui/Skeleton';
import DayWorkoutsSheet from '../components/ui/DayWorkoutsSheet';
import { getCurrentMemberId } from '../services/bookingService';
import { progressService, type WorkoutLog } from '../services/progressService';
import { errorMessage } from '../utils/errorMessage';
import './sessions.css';
import './member-history-timeline.css';

const day = (l: WorkoutLog) => new Date(`${l.date}T00:00:00`);
const month = (l: WorkoutLog) => day(l).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

/**
 * Every workout you have logged (2026-09-19), drawn like Your sessions → Past
 * (owner, 2026-12-05): the same header with its action, one summary line, month
 * headings and the dated timeline. Each row says whether you checked in that day,
 * from the attendance log, and opens that day's sets.
 */
export default function WorkoutHistory() {
  const navigate = useNavigate();
  const [memberId, setMemberId] = useState('');
  const [logs, setLogs] = useState<WorkoutLog[] | null>(null);
  /** Days with a check-in; null when attendance could not be read, so rows say nothing rather than "no check-in". */
  const [visitDays, setVisitDays] = useState<Set<string> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openDay, setOpenDay] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Your session could not be verified.');
        const [rows, visits] = await Promise.all([progressService.getWorkoutLogs(id), progressService.getAttendance(id).catch(() => null)]);
        if (!alive) return;
        setMemberId(id);
        setLogs(rows);
        setVisitDays(visits ? new Set(visits.map((v) => v.date)) : null);
      } catch (err) {
        if (alive) setError(errorMessage(err, 'Could not load your workouts.'));
      }
    })();
    return () => { alive = false; };
  }, []);

  // Twenty to a page (2026-10-10).
  const paged = usePaged(logs);
  const all = logs ?? [];
  const minutes = all.reduce((n, l) => n + (l.duration ?? 0), 0);
  const time = minutes < 60 ? `${minutes}m` : `${(minutes / 60).toLocaleString('en-US', { maximumFractionDigits: 1 })}h`;
  const kinds = new Set(all.map((l) => l.type)).size;
  const dates = all.map((l) => l.date).sort();
  const period = dates.length
    ? [...new Set([dates[0], dates[dates.length - 1]].map((d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })))].join(' to ')
    : '';

  return (
    <Page className="sessions-page" dockClear={false}>
      <PageTitle back hub={false} fallback="/member/membership?tab=progress" title="Workout history"
        action={<button type="button" className="sessions-book-action" onClick={() => navigate('/member/track/log')}><Plus size={14} weight="bold" /> Log</button>} />
      {error ? (
        <p role="alert" style={{ fontSize: 13, color: 'var(--color-secondary)' }}>{error}</p>
      ) : logs == null ? <SkeletonList /> : (
        <section className="sessions-activity-panel" aria-label="Workout history">
          <div className="sessions-activity-heading">
            <h2>Logged workouts</h2>
            <span>{all.length} {all.length === 1 ? 'workout' : 'workouts'}</span>
          </div>
          {all.length > 0 && (
            <p className="sessions-activity-meta">
              {period} · {time} trained{minutes ? '' : ' (no times logged)'} · {kinds} {kinds === 1 ? 'kind of workout' : 'kinds of workout'}
            </p>
          )}

          {all.length === 0 ? (
            <div className="sessions-empty-state">
              <span className="sessions-empty-icon" aria-hidden="true"><Barbell size={30} weight="duotone" /></span>
              <h3>No workouts yet</h3>
              <p>Start one of your routines and every set you tick is kept here, day by day. Use Log above for one you did without the app.</p>
            </div>
          ) : (
            <section className="noc-rows">
              {paged.rows.map((l, i) => {
                const d = day(l);
                const checkedIn = visitDays?.has(l.date);
                return (
                  <Fragment key={l.id}>
                    {(i === 0 || month(paged.rows[i - 1]) !== month(l)) && <h3 className="sessions-month-heading">{month(l)}</h3>}
                    <article className="member-history-row">
                      <div className="member-history-date">
                        <time dateTime={l.date}>
                          <span className="member-history-day">{d.getDate()}</span>
                          <span>{d.toLocaleDateString('en-US', { month: 'short' })} · {d.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                        </time>
                      </div>
                      <div className="member-history-entry">
                        <div className="member-history-avatar" aria-hidden="true"><Barbell size={16} /></div>
                        <div className="member-history-copy">
                          <span className="member-history-title">{l.type}</span>
                          <span className="block" style={{ fontSize: 12, marginTop: 2, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>
                            {[l.duration != null ? `${l.duration} min` : 'No time logged', l.notes].filter(Boolean).join(' · ')}
                          </span>
                          <span className="flex items-center flex-wrap" style={{ marginTop: 8, gap: 10 }}>
                            {visitDays && (
                              <span className="inline-flex items-center" style={{ gap: 5, fontSize: 12.5, color: checkedIn ? 'var(--color-primary-300)' : 'var(--color-text-muted)' }}>
                                {checkedIn ? <Check size={13} weight="bold" /> : <Clock size={13} />}
                                {checkedIn ? 'You checked in that day' : 'No check-in that day'}
                              </span>
                            )}
                            <span className="sessions-entry-actions">
                              <button type="button" onClick={() => setOpenDay(l.date)}><ListBullets size={14} />See what you did</button>
                            </span>
                          </span>
                        </div>
                      </div>
                    </article>
                  </Fragment>
                );
              })}
              <Pager page={paged.page} pages={paged.pages} total={paged.total} noun={paged.total === 1 ? 'workout' : 'workouts'} onPage={paged.setPage} />
            </section>
          )}
        </section>
      )}
      <DayWorkoutsSheet memberId={memberId} day={openDay} onClose={() => setOpenDay(null)} />
    </Page>
  );
}
