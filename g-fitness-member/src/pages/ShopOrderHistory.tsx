import { Fragment, useEffect, useState } from 'react';
import { Check, Receipt, X } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { TextTabs } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import Pager from '../components/ui/Pager';
import { usePaged } from '../hooks/usePaging';
import { useUrlState } from '../hooks/useUrlState';
import { myShopOrders, type ShopOrder } from '../lib/api/shop';
import { OPEN, orderItems, orderLabel, orderMethod, peso } from '../components/shop/orderWords';
import './sessions.css';
import './member-history-timeline.css';

type Tab = 'all' | 'picked' | 'closed';
/** What the server sends: every open order and the latest 30 closed ones (0299 my_shop_orders). */
const SERVER_LIMIT = 30;

/**
 * Every earlier shop order (owner 2026-12-06), laid out like Your sessions → Past: tabs, a heading with the count,
 * month headings, and a row per order with its date on the left. The shop home keeps a closed order only for a few
 * minutes; this is where it lives after that.
 */
export default function ShopOrderHistory() {
  const [orders, setOrders] = useState<ShopOrder[] | null | undefined>(undefined);
  const [tab, setTab] = useUrlState<Tab>('show', 'all', ['all', 'picked', 'closed']);
  useEffect(() => { void myShopOrders().then(setOrders); }, []);

  const at = (o: ShopOrder) => new Date(o.closed_at ?? o.created_at);
  // Newest first by the date each row shows (the server sorts by when the order was placed).
  const past = (orders ?? []).filter((o) => !OPEN.includes(o.status)).sort((x, y) => at(y).getTime() - at(x).getTime());
  const picked = past.filter((o) => o.status === 'picked_up');
  const closed = past.filter((o) => o.status !== 'picked_up');
  const visible = tab === 'picked' ? picked : tab === 'closed' ? closed : past;
  const paged = usePaged(visible, undefined, tab);
  const month = (o: ShopOrder) => at(o).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'Asia/Manila' });
  const spent = visible.filter((o) => o.status === 'picked_up').reduce((s, o) => s + Number(o.total), 0);

  const row = (o: ShopOrder) => {
    const d = at(o); const l = orderLabel(o); const done = o.status === 'picked_up';
    const opts = { timeZone: 'Asia/Manila' } as const;
    return (
      <article key={o.id} className="member-history-row" data-shop-history-order={o.status}>
        <div className="member-history-date">
          <time dateTime={d.toISOString()}>
            <span className="member-history-day">{d.toLocaleDateString('en-US', { day: 'numeric', ...opts })}</span>
            <span>{d.toLocaleDateString('en-US', { month: 'short', ...opts })} · {d.toLocaleDateString('en-US', { weekday: 'short', ...opts })}</span>
            <span>{d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...opts })}</span>
          </time>
        </div>
        <div className="member-history-entry">
          <div className="member-history-avatar" aria-hidden="true"><Receipt size={16} /></div>
          <div className="member-history-copy">
            <span className="flex items-baseline justify-between" style={{ gap: 8 }}>
              <span className="member-history-title">{peso(Number(o.total))}</span>
            </span>
            <span className="block" style={{ fontSize: 12, marginTop: 2, lineHeight: 1.45, color: 'var(--color-text-secondary)' }}>
              {[orderItems(o), orderMethod(o)].filter(Boolean).join(' · ')}
            </span>
            <span className="inline-flex items-center" style={{ marginTop: 8, gap: 5, fontSize: 12.5, lineHeight: 1.45,
              color: done ? 'var(--color-primary-300)' : 'var(--color-text-muted)' }}>
              {done ? <Check size={13} weight="bold" /> : <X size={13} weight="bold" />}
              {l.text}{o.close_note ? ` · "${o.close_note}"` : ''}
            </span>
          </div>
        </div>
      </article>
    );
  };

  return (
    <Page className="sessions-page" dockClear={false}>
      <PageTitle back hub={false} fallback="/member/shop" title="Order history" />
      {orders === undefined ? <SkeletonList /> : orders === null ? (
        <p role="status" style={{ fontSize: 13.5, color: 'var(--color-secondary)' }}>Your orders could not be loaded. Try again in a moment.</p>
      ) : (
        <>
          <div className="sessions-filter-panel">
            <TextTabs<Tab> label="Your orders" active={tab} onChange={setTab}
              tabs={[{ id: 'all', label: 'All', count: past.length }, { id: 'picked', label: 'Picked up', count: picked.length }, { id: 'closed', label: 'Not completed', count: closed.length }]} />
          </div>
          <section className="sessions-activity-panel" aria-label="Order history" data-shop-history>
            <div className="sessions-activity-heading">
              <h2>{tab === 'picked' ? 'Picked up' : tab === 'closed' ? 'Not completed' : 'Earlier orders'}</h2>
              <span>{visible.length} {visible.length === 1 ? 'order' : 'orders'}</span>
            </div>
            {visible.length > 0 && (
              <p className="sessions-activity-meta">
                {spent > 0 ? `${peso(spent)} picked up` : 'Nothing picked up here'}
                {past.length >= SERVER_LIMIT ? ` · your latest ${SERVER_LIMIT} orders` : ''}
              </p>
            )}
            {visible.length === 0 ? (
              <div className="sessions-empty-state">
                <span className="sessions-empty-icon" aria-hidden="true"><Receipt size={30} weight="duotone" /></span>
                <h3>{tab === 'picked' ? 'Nothing picked up yet' : tab === 'closed' ? 'Nothing cancelled or declined' : 'No earlier orders yet'}</h3>
                <p>Orders move here once they are picked up, cancelled, declined or refunded.</p>
              </div>
            ) : (
              <section className="noc-rows">
                {paged.rows.map((o, i) => <Fragment key={o.id}>
                  {(i === 0 || month(paged.rows[i - 1]) !== month(o)) && <h3 className="sessions-month-heading">{month(o)}</h3>}
                  {row(o)}
                </Fragment>)}
                <Pager page={paged.page} pages={paged.pages} total={paged.total} noun={paged.total === 1 ? 'order' : 'orders'} onPage={paged.setPage} />
              </section>
            )}
          </section>
        </>
      )}
    </Page>
  );
}
