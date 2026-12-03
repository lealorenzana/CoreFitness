import { useCallback, useEffect, useMemo, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import Avatar from '../components/ui/Avatar';
import Pager from '../components/ui/Pager';
import { SkeletonList } from '../components/ui/Skeleton';
import { NocButton, StatusPill } from '../components/ui/noc';
import { myCoachings, OPEN_STATUSES, STATUS_WORDS, monthsLabel, type Coaching } from '../lib/api/coaching';
import { usePaged } from '../hooks/usePaging';
import './package-coaches.css';

const date = (value: string | null) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set';

export default function CoachingHistory() {
  const [rows, setRows] = useState<Coaching[] | null | undefined>(undefined);
  const [query, setQuery] = useState('');
  const load = useCallback(async () => {
    try { const list = await myCoachings(); setRows(list ? list.filter(c => c.iAm === 'member' && !OPEN_STATUSES.includes(c.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : null); }
    catch { setRows(null); }
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);
  const filtered = useMemo(() => (rows ?? []).filter(c => c.trainerName.toLowerCase().includes(query.trim().toLowerCase())), [rows, query]);
  const paged = usePaged(filtered, 20, query);
  return <Page className="member-compact-page package-history-page">
    <PageTitle back hub={false} fallback="/member/book-class?tab=coach" title="Past packages" />
    <div className="package-history-intro"><p>Your coaching history</p><span>{rows?.length ?? '—'} previous {rows?.length === 1 ? 'package' : 'packages'}</span></div>
    {rows === undefined ? <SkeletonList count={4} /> : rows === null ? <div role="alert"><p>Your package history could not be loaded.</p><NocButton variant="ghost" onClick={() => { setRows(undefined); void load(); }}>Try again</NocButton></div> : rows.length === 0 ? <p className="package-directory-empty">No past packages yet. Previous coaching terms will appear here.</p> : <>
      <label className="package-coach-search"><MagnifyingGlass size={18} aria-hidden="true" /><input type="search" aria-label="Search package history" placeholder="Search by coach" value={query} onChange={event => setQuery(event.target.value)} /></label>
      <div className="package-history-list">{paged.rows.map(c => <article className="package-history-card" key={c.id}>
        <div className="package-history-coach"><Avatar name={c.trainerName} photoUrl={c.trainerPhoto} size={44} /><div className="package-history-copy"><h2>{c.trainerName}</h2><p>{monthsLabel(c.months)} coaching</p></div><StatusPill label={STATUS_WORDS[c.status]} tone="muted" /></div>
        {(c.startsOn || c.endsOn) && <p className="package-history-term"><span>Original term</span>{date(c.startsOn)} – {date(c.endsOn)}</p>}
      </article>)}</div>
      {filtered.length === 0 && <p className="package-directory-empty">No packages match that coach.</p>}
      <Pager page={paged.page} pages={paged.pages} total={paged.total} noun={paged.total === 1 ? 'package' : 'packages'} onPage={paged.setPage} />
    </>}
  </Page>;
}
