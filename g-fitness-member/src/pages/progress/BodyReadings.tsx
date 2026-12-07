import { Fragment, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Plus, Scales, TrendDown, TrendUp } from '@phosphor-icons/react';
import { Page, PageTitle } from '../../components/ui/page';
import { SkeletonList } from '../../components/ui/Skeleton';
import Pager from '../../components/ui/Pager';
import { usePaged } from '../../hooks/usePaging';
import { getCurrentMemberId } from '../../services/bookingService';
import { progressService, type BodyProgressEntry } from '../../services/progressService';
import { errorMessage } from '../../utils/errorMessage';
import { deleteMeasurement } from '../../lib/api/progress';
import { toast } from '../../components/ui/Toast';
import '../profile-record.css';
import { FIELDS } from './bodyFields';
import '../sessions.css';
import '../member-history-timeline.css';
import './body-record.css';

/**
 * Every body reading, newest first, twenty to a page: "See all" from
 * Progress → Body, which shows the latest five. Since 2026-12-05 it wears the
 * Your sessions timeline: a date column, month headings, and how the weight
 * moved since the reading before (worked out from saved readings only).
 */
export default function BodyReadings() {
  const [entries, setEntries] = useState<BodyProgressEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Your session could not be verified.');
        const rows = await progressService.getBodyProgress(id);
        if (alive) setEntries(rows);
      } catch (err) {
        if (alive) setError(errorMessage(err, 'Could not load your readings.'));
      }
    })();
    return () => { alive = false; };
  }, []);
  const navigate = useNavigate();
  /** The reading waiting on "Delete it?", asked in the row (owner, 2026-12-06). */
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const remove = async (id: string) => {
    try {
      await deleteMeasurement(id);
      setEntries((list) => (list ?? []).filter((x) => x.id !== id));
      setConfirmDel(null);
      toast.success('Reading deleted');
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete that reading'));
    }
  };
  const newestFirst = useMemo(() => [...(entries ?? [])].reverse(), [entries]);
  const paged = usePaged(newestFirst);
  const kg = (n: number) => `${Number(n.toFixed(1)).toLocaleString('en-US')} kg`;
  const day = (d: string) => new Date(`${d}T00:00:00`);
  const short = (d: string) => day(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const month = (d: string) => day(d).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  /** The weight reading before each one, from the whole list, not just this page. */
  const previousWeight = useMemo(() => {
    const prev = new Map<string, BodyProgressEntry>();
    newestFirst.forEach((e, i) => {
      const older = newestFirst.slice(i + 1).find((o) => o.weight != null);
      if (older) prev.set(e.id, older);
    });
    return prev;
  }, [newestFirst]);
  const weighed = newestFirst.filter((e) => e.weight != null);
  const overall = weighed.length > 1 ? weighed[0].weight! - weighed[weighed.length - 1].weight! : null;
  const span = newestFirst.length
    ? [...new Set([newestFirst[newestFirst.length - 1].date, newestFirst[0].date].map((d) => day(d).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })))].join(' to ')
    : '';
  const change = (e: BodyProgressEntry) => {
    const older = previousWeight.get(e.id);
    if (e.weight == null || !older) return null;
    const diff = e.weight - older.weight!;
    return Math.abs(diff) < 0.05 ? `Same as ${short(older.date)}` : `${kg(Math.abs(diff))} ${diff < 0 ? 'less' : 'more'} than ${short(older.date)}`;
  };

  return (
    <Page className="sessions-page" dockClear={false}>
      <PageTitle back hub={false} fallback="/member/body" title="Body readings"
        action={<button onClick={() => navigate('/member/body?log=1')} className="sessions-book-action"><Plus size={14} weight="bold" /> Log</button>} />
      {error ? <p role="alert" style={{ fontSize: 13, color: 'var(--color-secondary)' }}>{error}</p>
        : entries == null ? <SkeletonList />
        : (
          <section className="sessions-activity-panel" aria-label="Reading history">
            <div className="sessions-activity-heading">
              <h2>Reading history</h2>
              <span>{newestFirst.length} {newestFirst.length === 1 ? 'reading' : 'readings'}</span>
            </div>
            {newestFirst.length > 0 && (
              <p className="sessions-activity-meta">
                {span}{overall != null ? ` · ${Math.abs(overall) < 0.05 ? 'weight unchanged overall' : `${kg(Math.abs(overall))} ${overall < 0 ? 'down' : 'up'} overall`}` : ''}
              </p>
            )}
            {newestFirst.length === 0 ? (
              <div className="sessions-empty-state">
                <span className="sessions-empty-icon" aria-hidden="true"><Scales size={30} weight="duotone" /></span>
                <h3>No readings yet</h3>
                <p>Use Log above to save your first measurement.</p>
              </div>
            ) : (
              <section className="noc-rows">
                {paged.rows.map((e, i) => {
                  const values = FIELDS.filter((f) => f.key !== 'weight' && e[f.key] != null)
                    .map((f) => `${f.label} ${e[f.key]}${f.unit === '%' ? '%' : ` ${f.unit}`}`);
                  const when = day(e.date);
                  const moved = change(e);
                  return (
                    <Fragment key={e.id}>
                      {(i === 0 || month(paged.rows[i - 1].date) !== month(e.date)) && <h3 className="sessions-month-heading">{month(e.date)}</h3>}
                      <article className="member-history-row" data-reading-id={e.id}>
                        <div className="member-history-date">
                          <time dateTime={e.date}>
                            <span className="member-history-day">{when.getDate()}</span>
                            <span>{when.toLocaleDateString('en-US', { month: 'short' })} · {when.toLocaleDateString('en-US', { weekday: 'short' })}</span>
                          </time>
                        </div>
                        <div className="member-history-entry">
                          <div className="member-history-avatar" aria-hidden="true"><Scales size={16} /></div>
                          <div className="member-history-copy">
                            <span className="member-history-title">{e.weight != null ? kg(e.weight) : 'No weight'}</span>
                            {values.length > 0 && (
                              <span className="block" style={{ fontSize: 12, marginTop: 2, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>
                                {values.join(' · ')}
                              </span>
                            )}
                            {moved && (
                              <span className="inline-flex items-center" style={{ gap: 5, marginTop: 8, fontSize: 12.5, color: 'var(--color-primary-300)' }}>
                                <TrendIcon diff={e.weight! - previousWeight.get(e.id)!.weight!} /> {moved}
                              </span>
                            )}
                            {confirmDel === e.id ? (
                              <span className="reading-confirm">
                                <span>Delete this reading? Every number from this day goes. This cannot be undone.</span>
                                <span className="pr-actions">
                                  <button type="button" onClick={() => void remove(e.id)}>Delete it</button>
                                  <button type="button" onClick={() => setConfirmDel(null)}>Keep it</button>
                                </span>
                              </span>
                            ) : (
                              <span className="pr-actions reading-actions">
                                <button type="button" onClick={() => navigate(`/member/body?edit=${e.id}`)}>Edit</button>
                                <button type="button" onClick={() => setConfirmDel(e.id)}>Delete</button>
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    </Fragment>
                  );
                })}
                <Pager page={paged.page} pages={paged.pages} total={paged.total}
                  noun={paged.total === 1 ? 'reading' : 'readings'} onPage={paged.setPage} />
              </section>
            )}
          </section>
        )}
    </Page>
  );
}

function TrendIcon({ diff }: { diff: number }) {
  const Icon = Math.abs(diff) < 0.05 ? Minus : diff < 0 ? TrendDown : TrendUp;
  return <Icon size={13} weight="bold" aria-hidden />;
}
