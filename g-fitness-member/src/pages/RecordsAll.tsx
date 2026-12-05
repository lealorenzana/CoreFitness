import { Fragment, useEffect, useState } from 'react';
import { Dumbbell, Timer } from 'lucide-react';
import { Page, PageTitle } from '../components/ui/page';
import { SkeletonList } from '../components/ui/Skeleton';
import Pager from '../components/ui/Pager';
import { usePaged } from '../hooks/usePaging';
import { useUrlState } from '../hooks/useUrlState';
import { getCurrentMemberId } from '../services/bookingService';
import { personalRecords, recordValue, type Record_ } from '../lib/api/records';
import './member-history-timeline.css';
import '../components/you/reward-theme.css';
import './records-all.css';

const FILTERS = { all: 'All', weight: 'Weight', duration: 'Duration' } as const;
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const DAY_LABEL = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const LATEST = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

export default function RecordsAll() {
  /** undefined while loading; null when they could not be read. */
  const [records, setRecords] = useState<Record_[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const id = await getCurrentMemberId().catch(() => null);
      const r = id ? await personalRecords(id).catch(() => null) : null;
      if (alive) setRecords(r);
    })();
    return () => { alive = false; };
  }, []);
  const [filter, setFilter] = useUrlState<keyof typeof FILTERS>('kind', 'all', ['all', 'weight', 'duration']);
  const visible = filter === 'all' ? records : records?.filter(record => record.kind === filter);
  const paged = usePaged(visible, undefined, filter);

  return (
    <Page className="member-compact-page records-history-page">
      <PageTitle back hub={false} fallback="/member/records" title="Personal records" />
      {records === undefined ? <SkeletonList />
        : records === null ? <p className="records-history-empty">Your records could not be loaded just now.</p>
        : (
          <>
            <section className="records-history-summary" aria-labelledby="records-summary-title">
              <div>
                <h2 id="records-summary-title">Records logged</h2>
                <b>{records.length}</b>
              </div>
              <dl>
                <div><dt>Exercises</dt><dd>{new Set(records.map(record => record.exerciseName)).size}</dd></div>
                {records[0] && <div><dt>Latest record</dt><dd>{LATEST.format(new Date(records[0].achievedAt))}</dd></div>}
              </dl>
            </section>
            <section aria-labelledby="record-history-title">
              <div className="records-history-history-head">
                <h2 id="record-history-title">Record history</h2>
                {records.length > 0 && <div className="records-history-filters" role="group" aria-label="Record type">
                  {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map(kind => (
                    <button key={kind} type="button" aria-pressed={filter === kind} onClick={() => setFilter(kind)}>{FILTERS[kind]}</button>
                  ))}
                </div>}
              </div>
              {paged.rows.length === 0 && <p className="records-history-empty">
                {records.length ? `No ${FILTERS[filter].toLowerCase()} records yet.` : 'Your personal bests will appear here as you log workouts.'}
              </p>}
              {paged.rows.map((record, index) => {
                const date = new Date(record.achievedAt);
                const month = MONTH.format(date);
                const previous = paged.rows[index - 1];
                return (
                  <Fragment key={record.id}>
                    {(!previous || MONTH.format(new Date(previous.achievedAt)) !== month) && (
                      <h3 className="records-history-month">{month}</h3>
                    )}
                    <article className="member-history-row records-history-row" data-kind={record.kind}>
                      <div className="member-history-date">
                        <time dateTime={record.achievedAt}>
                          <span className="member-history-day">{date.getDate()}</span>
                          <span>{DAY_LABEL.format(date)}</span>
                        </time>
                      </div>
                      <div className="member-history-entry">
                        <span className="records-history-token" aria-hidden="true">
                          {record.kind === 'weight' ? <Dumbbell size={17} /> : <Timer size={17} />}
                        </span>
                        <div className="member-history-copy">
                          <h4 className="member-history-title">{record.exerciseName}</h4>
                          <p className="records-history-value">{recordValue(record.kind, record.value)}</p>
                          <p className="records-history-prior">Previous best · {recordValue(record.kind, record.previous)}</p>
                        </div>
                      </div>
                    </article>
                  </Fragment>
                );
              })}
              <Pager page={paged.page} pages={paged.pages} total={paged.total}
                noun={paged.total === 1 ? 'record' : 'records'} onPage={paged.setPage} />
            </section>
          </>
        )}
    </Page>
  );
}
