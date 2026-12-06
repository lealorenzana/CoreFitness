import { usePointsOn } from '../hooks/usePointsOn';
import { useEffect, useMemo, useState } from 'react';
import { usePaged } from '../hooks/usePaging';
import Pager from '../components/ui/Pager';
import { useSearchParams } from 'react-router-dom';
import { Page, PageTitle } from '../components/ui/page';
import { TextTabs } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { Coins, Gift, IdentificationCard, Receipt, Scroll } from '@phosphor-icons/react';
import { getCurrentMemberId } from '../services/bookingService';
import { getAccountActivity } from '../services/membershipHubService';
import type { ActivityRow } from '../services/membershipHubService';
import { matchesFilter, toLines, type Filter, type Line } from '../utils/activityLines';
import { errorMessage } from '../utils/errorMessage';
import './sessions.css';
import './member-history-timeline.css';
import './account-activity.css';
import { PaymentRecords } from './PaymentHistory';

const KIND_ICON = { earned: Coins, spent: Gift, paid: Receipt, membership: IdentificationCard } as const;

/** One statement line on the timeline the past sessions page uses (owner, 2026-12-04): date circle, kind tile, amount. */
function StatementRow({ l, onReceipt }: { l: Line; onReceipt: (paymentId:string)=>void }) {
  const when = new Date(l.at);
  const Icon = KIND_ICON[l.kind];
  return (
    <article className="member-history-row">
      <div className="member-history-date">
        <time dateTime={l.at}>
          <span className="member-history-day">{when.getDate()}</span>
          <span>{when.toLocaleDateString('en-US', { month: 'short' })} · {when.toLocaleDateString('en-US', { weekday: 'short' })}</span>
          {/* a payment carries its day (paid_on), never a time */}
          {l.kind !== 'paid' && <span>{when.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>}
        </time>
      </div>
      <div className="member-history-entry">
        <div className="member-history-avatar" aria-hidden="true"><Icon size={16} /></div>
        <div className="member-history-copy">
          <span className="member-history-title">{l.title}</span>
          {l.sub && <span className="block" style={{ fontSize: 12, marginTop: 2, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>{l.sub}</span>}
          {l.amount && <span className="activity-amount" style={{ color: l.tone }}>{l.amount}</span>}
          {l.paymentId && <button type="button" className="records-receipt-link" onClick={()=>onReceipt(l.paymentId!)} aria-label={`View receipt for ${l.amount}`}>View receipt</button>}
        </div>
      </div>
    </article>
  );
}

/**
 * Account activity — the whole statement (2026-09-19). The You tab shows six
 * lines and "See all"; this is where "all" lives, grouped by month, with the
 * same filters and the same folding of same-day repeats.
 */
export default function AccountActivity() {
  const pointsOn = usePointsOn();
  const [params, setParams] = useSearchParams();
  const raw = params.get('filter');
  const filter: Filter = params.has('receipt') ? 'payments' : raw === 'points' || raw === 'payments' || raw === 'membership' ? raw : 'all';
  const setFilter = (f: Filter) => setParams(f === 'all' ? {} : { filter: f }, { replace: true });
  const openReceipt = (paymentId:string) => setParams({filter:'payments',receipt:paymentId},{replace:true});

  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [gaps, setGaps] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Your session could not be verified.');
        const r = await getAccountActivity(id);
        if (!alive) return;
        setRows(r.activity);
        setGaps(r.gaps);
      } catch (err) {
        if (alive) setError(errorMessage(err, 'Could not load your activity.'));
      }
    })();
    return () => { alive = false; };
  }, []);

  // Twenty lines to a page (2026-10-10); the page's lines are grouped by month.
  const allLines = useMemo(() => toLines((rows ?? []).filter((a) => matchesFilter(a, filter))), [rows, filter]);
  // The filter sends the list back to page 1 through resetOn: a second write in the same tap wiped the filter (2026-11-25).
  const paged = usePaged(allLines, undefined, filter);
  const months = useMemo(() => {
    const out: [string, typeof allLines][] = [];
    for (const l of paged.rows) {
      const label = new Date(l.at).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
      const last = out[out.length - 1];
      if (last && last[0] === label) last[1].push(l);
      else out.push([label, [l]]);
    }
    return out;
  }, [paged.rows]);

  const counts = useMemo(() => {
    const all = rows ?? [];
    return { all: all.length, points: all.filter((a) => matchesFilter(a, 'points')).length, payments: all.filter((a) => matchesFilter(a, 'payments')).length, membership:all.filter(a=>a.kind==='membership').length };
  }, [rows]);

  return (
    <Page className="sessions-page activity-page" dockClear={false}>
      <PageTitle back hub={false} fallback="/member/membership" title="Records" />

      <div className="sessions-filter-panel">
        <TextTabs<Filter>
          label="Record filters"
          tabs={[
            { id: 'all' as const, label: 'All', count: rows ? counts.all : undefined },
            ...(pointsOn ? [{ id: 'points' as const, label: 'Points', count: rows ? counts.points : undefined }] : []),
            { id: 'payments' as const, label: 'Payments' },
            { id:'membership' as const, label:'Membership', count:rows?counts.membership:undefined },
          ]}
          active={filter}
          onChange={setFilter}
        />
      </div>

      {filter==='payments' ? <PaymentRecords /> : <section className="sessions-activity-panel" aria-label="Your statement">
        <div className="sessions-activity-heading">
          <h2>{filter === 'points' ? 'Points' : filter === 'membership' ? 'Membership history' : 'Your statement'}</h2>
          {rows && <span>{allLines.length} {allLines.length === 1 ? 'entry' : 'entries'}</span>}
        </div>
        <p className="sessions-activity-meta">
          {pointsOn ? 'Points earned and spent, payments, and changes to your membership.' : 'Payments and changes to your membership.'}
        </p>

        {error ? (
          <p style={{ fontSize: 13, marginTop: 12, color: 'var(--color-secondary)' }}>{error}</p>
        ) : rows == null ? (
          <SkeletonList />
        ) : months.length === 0 ? (
          <div className="sessions-empty-state">
            <span className="sessions-empty-icon" aria-hidden="true"><Scroll size={30} weight="duotone" /></span>
            <h3>{filter === 'membership' ? 'No membership changes yet' : 'Nothing here yet'}</h3>
            <p>
              {filter === 'membership' ? 'Pauses, restarts, transfers and cancellations appear here when recorded by the desk.'
                : pointsOn ? 'Check-ins and workouts earn points, and payments at the desk appear here.' : 'Payments at the desk appear here.'}
            </p>
          </div>
        ) : (
          <section className="noc-rows">
            {months.map(([label, lines]) => (
              <div key={label}>
                <h3 className="sessions-month-heading">{label}</h3>
                {lines.map((l, i) => <StatementRow key={`${l.key}:${i}`} l={l} onReceipt={openReceipt} />)}
              </div>
            ))}
            <Pager page={paged.page} pages={paged.pages} total={paged.total} noun={paged.total === 1 ? 'entry' : 'entries'} onPage={paged.setPage} />
          </section>
        )}

        {gaps.length > 0 && (
          <p style={{ fontSize: 12, marginTop: 12, color: 'var(--color-secondary)' }}>
            Could not load {gaps.join(' or ')}. This list may be missing entries.
          </p>
        )}
      </section>}
    </Page>
  );
}
