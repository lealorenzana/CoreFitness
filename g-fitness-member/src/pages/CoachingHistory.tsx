import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarBlank, MagnifyingGlass } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import Avatar from '../components/ui/Avatar';
import Pager from '../components/ui/Pager';
import { SkeletonList } from '../components/ui/Skeleton';
import { NocButton, StatusPill } from '../components/ui/noc';
import { myCoachings, OPEN_STATUSES, STATUS_WORDS, monthsLabel, type Coaching } from '../lib/api/coaching';
import { usePaged } from '../hooks/usePaging';
import { supabase } from '../lib/supabaseClient';
import './package-coaches.css';

const date = (value: string | null) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set';

export default function CoachingHistory() {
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
    <section className="package-archive-intro"><span className="package-archive-mark"><CalendarBlank size={26} weight="duotone" /></span><div><span>Your coaching archive</span><h2>{rows?.length ?? '—'} <small>{rows?.length === 1 ? 'past package' : 'past packages'}</small></h2><p>Previous terms and requests, kept together.</p></div></section>
    {rows === undefined ? <SkeletonList count={4} /> : rows === null ? <div role="alert"><p>Your package history could not be loaded.</p><NocButton variant="ghost" onClick={() => { setRows(undefined); void load(); }}>Try again</NocButton></div> : rows.length === 0 ? <p className="package-directory-empty">No past packages yet. Previous coaching terms will appear here.</p> : <>
      <label className="package-coach-search"><MagnifyingGlass size={18} aria-hidden="true" /><input type="search" aria-label="Search package history" placeholder="Search by coach" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="package-history-list">{paged.rows.map((c, index) => <article className="package-history-card" key={c.id}>
        <div className="package-history-ticket-top"><span>Package {String((paged.page - 1) * 20 + index + 1).padStart(2, '0')}</span><StatusPill label={STATUS_WORDS[c.status]} tone="muted" /></div><div className="package-history-coach"><Avatar name={c.trainerName} photoUrl={c.trainerPhoto} size={44} /><div className="package-history-copy"><h2>{c.trainerName}</h2><p>{monthsLabel(c.months)} coaching</p></div></div>
        {(c.startsOn || c.endsOn) && <div className="package-history-term"><span>Original term</span><div><p><small>From</small>{date(c.startsOn)}</p><p><small>Until</small>{date(c.endsOn)}</p></div></div>}
        {reasons[c.id] && <div className="package-history-term"><span>{c.status === 'cancelled' ? 'Cancellation reason' : 'Reason'}</span><p style={{ overflowWrap: 'anywhere' }}>{reasons[c.id]}</p></div>}
      </article>)}</div>
      {filtered.length === 0 && <p className="package-directory-empty">No packages match that coach.</p>}
      <Pager page={paged.page} pages={paged.pages} total={paged.total} noun={paged.total === 1 ? 'package' : 'packages'} onPage={paged.setPage} />
    </>}
  </Page>;
}
