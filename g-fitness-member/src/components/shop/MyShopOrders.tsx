import { useState } from 'react';
import { Receipt } from '@phosphor-icons/react';
import { LineRow, NocButton, SectionHead, StatusPill } from '../ui/noc';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import { payOnline } from '../../lib/api/paymongo';
import { cancelShopOrder, type OrderStatus, type ShopOrder } from '../../lib/api/shop';

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-PH', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const OPEN: OrderStatus[] = ['reserved', 'awaiting_payment', 'pending_confirm', 'paid', 'refund_requested'];

function label(o: ShopOrder): { text: string; tone: 'action' | 'structure' | 'muted' } {
  switch (o.status) {
    case 'reserved': return { text: o.hold_until ? `Held until ${when(o.hold_until)}` : 'Held for you', tone: 'structure' };
    case 'awaiting_payment': return { text: 'Waiting for your payment', tone: 'action' };
    case 'pending_confirm': return { text: 'The desk is checking it', tone: 'structure' };
    case 'paid': return { text: 'Paid, pick it up', tone: 'structure' };
    case 'picked_up': return { text: 'Picked up', tone: 'muted' };
    case 'expired': return { text: 'The hold ran out', tone: 'muted' };
    case 'declined': return { text: 'Not taken', tone: 'muted' };
    case 'refund_requested': return { text: 'Refund asked', tone: 'action' };
    case 'refunded': return { text: 'Refunded', tone: 'muted' };
    default: return { text: 'Cancelled', tone: 'muted' };
  }
}

/** The member's open orders and the last few closed ones (0299). A paid order is cancelled only if the owner allows it. */
export default function MyShopOrders({ orders, cancelPaid, onChanged }: { orders: ShopOrder[]; cancelPaid: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const open = orders.filter((o) => OPEN.includes(o.status));
  const past = orders.filter((o) => !OPEN.includes(o.status)).slice(0, 3);
  if (open.length + past.length === 0) return null;

  const act = async (o: ShopOrder, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(o.id);
    try { await fn(); if (ok) toast.success(ok); onChanged(); }
    catch (e) { toast.error(errorMessage(e, 'That did not go through. Try again.')); }
    finally { setBusy(null); }
  };
  const row = (o: ShopOrder, k: number, list: ShopOrder[]) => {
    const l = label(o);
    const canCancel = o.status === 'reserved' || o.status === 'awaiting_payment' || (o.status === 'paid' && cancelPaid);
    return (
      <div key={o.id} data-shop-order={o.status}>
        <LineRow icon={Receipt} tone={OPEN.includes(o.status) ? 'mine' : 'info'} last={k === list.length - 1 && !canCancel && o.status !== 'awaiting_payment'}
          title={o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}
          meta={`${peso(Number(o.total))}${o.method_label ? ` · ${o.method_label}` : o.pay_via === 'paymongo' ? ' · PayMongo' : ''}${o.status === 'declined' && o.close_note ? ` · ${o.close_note}` : ''}`}
          action={<StatusPill label={l.text} tone={l.tone} />} />
        {(canCancel || o.status === 'awaiting_payment') && (
          <div className="flex" style={{ gap: 8, padding: '0 0 12px 52px' }}>
            {o.status === 'awaiting_payment' && (
              <NocButton variant="action" disabled={busy === o.id}
                onClick={() => void act(o, () => payOnline('shop', { order_id: o.id }, '/member/shop'))}>Pay now</NocButton>
            )}
            {canCancel && (
              <NocButton variant="ghost" disabled={busy === o.id}
                onClick={() => void act(o, () => cancelShopOrder(o.id), o.status === 'paid' ? 'Refund asked. The desk will contact you.' : 'Order cancelled')}>
                {o.status === 'paid' ? 'Cancel and ask for a refund' : 'Cancel'}
              </NocButton>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {open.length > 0 && <section data-shop-orders><SectionHead title="Your orders" />{open.map((o, k) => row(o, k, open))}</section>}
      {past.length > 0 && <section><SectionHead title="Earlier orders" />{past.map((o, k) => row(o, k, past))}</section>}
    </>
  );
}
