import { useEffect, useState } from 'react';
import { Receipt } from '@phosphor-icons/react';
import { LineRow, NocButton, SectionHead, StatusPill } from '../ui/noc';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import { payOnline } from '../../lib/api/paymongo';
import { cancelShopOrder, type ShopOrder } from '../../lib/api/shop';
import { Deck, ProductArt, ShopCard } from './cards';
import { OPEN, SHOWN_AFTER_CLOSE_MS, orderItems as items, orderLabel as label, orderMethod, peso } from './orderWords';

/** The member's open orders, and orders that closed in the last few minutes (0299; older ones are in Order history). A paid order is cancelled only if the owner allows it. */
export default function MyShopOrders({ orders, cancelPaid, onChanged }: { orders: ShopOrder[]; cancelPaid: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  // A closed order shows here for a few minutes so the member sees how it ended, then leaves for the history page.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(t); }, []);
  const open = orders.filter((o) => OPEN.includes(o.status));
  const past = orders.filter((o) => !OPEN.includes(o.status) && now - new Date(o.closed_at ?? o.created_at).getTime() < SHOWN_AFTER_CLOSE_MS);
  if (open.length + past.length === 0) return null;

  const act = async (o: ShopOrder, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(o.id);
    try { await fn(); if (ok) toast.success(ok); onChanged(); }
    catch (e) { toast.error(errorMessage(e, 'That did not go through. Try again.')); }
    finally { setBusy(null); }
  };
  const canCancel = (o: ShopOrder) => o.status === 'reserved' || o.status === 'awaiting_payment' || (o.status === 'paid' && cancelPaid);
  const meta = (o: ShopOrder) => `${orderMethod(o)}${o.status === 'declined' && o.close_note ? ` · ${o.close_note}` : ''}`;
  const actions = (o: ShopOrder) => (canCancel(o) || o.status === 'awaiting_payment') && (
    <>
      {o.status === 'awaiting_payment' && (
        <NocButton variant="action" style={{ height: 36 }} disabled={busy === o.id}
          onClick={() => void act(o, () => payOnline('shop', { order_id: o.id }, '/member/shop'))}>Pay now</NocButton>
      )}
      {canCancel(o) && (
        <NocButton variant="ghost" style={{ height: 36 }} disabled={busy === o.id}
          onClick={() => void act(o, () => cancelShopOrder(o.id), o.status === 'paid' ? 'Refund asked. The desk will contact you.' : 'Order cancelled')}>
          {o.status === 'paid' ? 'Cancel and ask for a refund' : 'Cancel'}
        </NocButton>
      )}
    </>
  );
  // Open orders stack like the reference's wallet (2026-12-06): the newest in front, the rest peek above it.
  const card = (o: ShopOrder, k: number) => {
    const l = label(o); const first = o.items[0];
    return (
      <div data-shop-order={o.status}>
        <ShopCard figure={peso(Number(o.total))} name={items(o)} sub={<><StatusPill label={l.text} tone={l.tone} />{meta(o) && <span style={{ display: 'block', marginTop: 6 }}>{meta(o)}</span>}</>}
          foot={actions(o) || undefined}
          art={<ProductArt photo={first?.photo_url ?? null} category={first?.name ?? ''} name={first?.name ?? ''} k={k} size={32} />} />
      </div>
    );
  };
  // Closed orders: nothing left to do, so plain rows.
  const row = (o: ShopOrder, k: number, list: ShopOrder[]) => {
    const l = label(o);
    return (
      <div key={o.id} data-shop-order={o.status}>
        <LineRow icon={Receipt} tone="info" last={k === list.length - 1}
          title={items(o)} meta={`${peso(Number(o.total))}${meta(o) ? ` · ${meta(o)}` : ''}`}
          action={<StatusPill label={l.text} tone={l.tone} />} />
      </div>
    );
  };

  return (
    <>
      {open.length > 0 && (
        <section data-shop-orders className="shop-reveal">
          <SectionHead title="Your orders" />
          <Deck items={open.map((o, k) => ({ key: o.id, card: card(o, k) }))} labels={open.map(items)} />
          {open.length > 1 && <p className="shop-hint">Tap a card behind to bring it forward</p>}
        </section>
      )}
      {past.length > 0 && <section data-shop-just-closed><SectionHead title="Just now" />{past.map((o, k) => row(o, k, past))}</section>}
    </>
  );
}
