import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import Avatar from '../components/ui/Avatar';
import Pager from '../components/ui/Pager';
import { SkeletonList } from '../components/ui/Skeleton';
import { NocButton, StatusPill } from '../components/ui/noc';
import { myCoachings, OPEN_STATUSES, STATUS_WORDS, monthsLabel, type Coaching } from '../lib/api/coaching';
import { usePaged } from '../hooks/usePaging';
import { supabase } from '../lib/supabaseClient';
import './member-history-timeline.css';
import './coaching-history.css';

const date = (value: string | null) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set';

export default function CoachingHistory() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Coaching[] | null | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try { const list = await myCoachings(); setRows(list ? list.filter(c => c.iAm === 'member' && !OPEN_STATUSES.includes(c.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : null); }
    catch { setRows(null); }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const filtered = useMemo(() => (rows ?? []).filter(c => c.trainerName.toLowerCase().includes(query.trim().toLowerCase())), [rows, query]);
  const paged = usePaged(filtered, 20, query);
  const pageIds = paged.rows.map(row => row.id).join(',');
  useEffect(() => {
    if (!pageIds) return;
    let live = true;
    void (async () => {
      const { data } = await supabase.from('coachings').select('id,end_reason').in('id', pageIds.split(','));
      if (live && data) {
        setReasons(previous => ({
          ...previous,
          ...Object.fromEntries(data.map(row => [row.id, row.end_reason ?? ''])),
        }));
      }
    })();
    return () => { live = false; };
  }, [pageIds]);
  return <Page className="member-compact-page package-history-page">
    <PageTitle back hub={false} fallback="/member/book-class?tab=coach" title="Past packages" />
    {rows === undefined ? <SkeletonList count={4} /> : rows === null ? <div role="alert"><p>Your package history could not be loaded.</p><NocButton variant="ghost" onClick={() => { setRows(undefined); void load(); }}>Try again</NocButton></div> : rows.length === 0 ? <p className="package-history-empty">No past packages yet.</p> : <>
      <label className="package-history-search">
        <MagnifyingGlass size={17} aria-hidden="true" />
        <input type="search" aria-label="Search package history" placeholder="Search by coach" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <section aria-label="Package history">
        <div className="package-history-count">{filtered.length} {filtered.length === 1 ? 'package' : 'packages'}</div>
        {paged.rows.map(c => {
          const when = c.startsOn ? new Date(`${c.startsOn}T00:00:00`) : new Date(c.createdAt);
          return <article className="member-history-row" key={c.id}>
            <div className="member-history-date">
              <time dateTime={c.startsOn ?? c.createdAt}>
                <span className="member-history-day">{when.getDate()}</span>
                <span>{when.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</span>
                <span>{c.startsOn ? 'Start date' : 'Created'}</span>
              </time>
            </div>
            <div className="member-history-entry">
              <div className="member-history-avatar"><Avatar name={c.trainerName} photoUrl={c.trainerPhoto} size={32} /></div>
              <div className="member-history-copy">
                <h2 className="member-history-title">{c.trainerName}</h2>
                <div className="package-history-status"><span>{monthsLabel(c.months)} coaching</span><StatusPill label={STATUS_WORDS[c.status]} tone="muted" /></div>
                {(c.startsOn || c.endsOn) && <p className="package-history-dates">Original term <span>{date(c.startsOn)} – {date(c.endsOn)}</span></p>}
                {reasons[c.id] && <p className="package-history-reason"><span>{c.status === 'cancelled' ? 'Cancellation reason' : 'Reason'}</span>{reasons[c.id]}</p>}
                {/* 0312: an ended or cancelled package opens read only; a declined one never started anything to show. */}
                {(c.status === 'ended' || c.status === 'cancelled') && (
                  <NocButton variant="ghost" data-open-past onClick={() => navigate(`/member/coaching-history/${c.id}`)}>Open package</NocButton>
                )}
              </div>
            </div>
          </article>;
        })}
        {filtered.length === 0 && <p className="package-history-empty">No packages match that coach.</p>}
      </section>
      {paged.pages > 1 && <Pager page={paged.page} pages={paged.pages} total={paged.total} noun={paged.total === 1 ? 'package' : 'packages'} onPage={paged.setPage} />}
    </>}
  </Page>;
}
