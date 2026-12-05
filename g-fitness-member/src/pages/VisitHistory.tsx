import { useCallback, useMemo } from 'react';
import { Page, PageTitle } from '../components/ui/page';
import { Barbell, DoorOpen, QrCode } from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { getCurrentMemberId } from '../services/bookingService';
import { listMemberAttendancePage } from '../lib/api/attendance';
import { usePagedQuery } from '../hooks/usePaging';
import Pager from '../components/ui/Pager';
import type { AttendanceRow } from '../types/db';
import { errorMessage } from '../utils/errorMessage';
import './sessions.css';
import './member-history-timeline.css';

/** One check-in on the timeline the past sessions page uses (owner, 2026-12-04): date circle, how it was recorded. */
function VisitRow({ r }: { r: AttendanceRow }) {
  const at = new Date(r.check_in_time);
  const Icon = r.method === 'qr' ? QrCode : DoorOpen;
  return (
    <article className="member-history-row">
      <div className="member-history-date">
        <time dateTime={r.check_in_time}>
          <span className="member-history-day">{at.getDate()}</span>
          <span>{at.toLocaleDateString('en-US', { month: 'short' })} · {at.toLocaleDateString('en-US', { weekday: 'short' })}</span>
          <span>{at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
        </time>
      </div>
      <div className="member-history-entry">
        <div className="member-history-avatar" aria-hidden="true"><Icon size={16} /></div>
        <div className="member-history-copy">
          <span className="member-history-title">{r.activity ?? 'Gym floor'}</span>
          <span className="block" style={{ fontSize: 12, marginTop: 2, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>
            {r.method === 'qr' ? 'Checked in with your QR code' : 'Recorded by the desk'}
          </span>
        </div>
      </div>
    </article>
  );
}

/**
 * Every check-in, by month (2026-09-19). Attendance shows the latest five and
 * "See all"; this is "all". Newest first, each with the time, what was trained
 * (0018, when recorded) and how it was recorded.
 *
 * Twenty to a page, fetched a page at a time (2026-10-10): 321 check-ins were
 * one endless scroll.
 */
export default function VisitHistory() {
  const fetchPage = useCallback(async (from: number, to: number) => {
    const id = await getCurrentMemberId();
    if (!id) throw new Error('Your session could not be verified.');
    return listMemberAttendancePage(id, from, to);
  }, []);
  const { rows, total, error: failed, page, pages, setPage } = usePagedQuery(fetchPage);
  const error = failed ? errorMessage(failed, 'Could not load your visits.') : null;

  const months = useMemo(() => {
    const sorted = [...(rows ?? [])].sort((a, b) => b.check_in_time.localeCompare(a.check_in_time));
    const out: [string, AttendanceRow[]][] = [];
    for (const r of sorted) {
      const label = new Date(r.check_in_time).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const last = out[out.length - 1];
      if (last && last[0] === label) last[1].push(r);
      else out.push([label, [r]]);
    }
    return out;
  }, [rows]);

  return (
    <Page className="sessions-page" dockClear={false}>
      <PageTitle back hub={false} fallback="/member/attendance-history" title="All visits" />
      <section className="sessions-activity-panel" aria-label="Visit history">
        <div className="sessions-activity-heading">
          <h2>Visit history</h2>
          {rows && <span>{total} {total === 1 ? 'check-in' : 'check-ins'} in all</span>}
        </div>
        <p className="sessions-activity-meta">Every check-in, newest first, with what you trained when it was recorded.</p>

        {error ? (
          <p style={{ fontSize: 13, marginTop: 12, color: 'var(--color-secondary)' }}>{error}</p>
        ) : rows == null ? (
          <SkeletonList />
        ) : rows.length === 0 ? (
          <div className="sessions-empty-state">
            <span className="sessions-empty-icon" aria-hidden="true"><Barbell size={30} weight="duotone" /></span>
            <h3>No check-ins yet</h3>
            <p>They appear here once you scan in at the desk.</p>
          </div>
        ) : (
          <section className="noc-rows">
            {months.map(([label, list]) => (
              <div key={label}>
                <h3 className="sessions-month-heading">{label} · {list.length}</h3>
                {list.map((r) => <VisitRow key={r.id} r={r} />)}
              </div>
            ))}
            <Pager page={page} pages={pages} total={total} noun={total === 1 ? 'visit' : 'visits'} onPage={setPage} />
          </section>
        )}
      </section>
    </Page>
  );
}
