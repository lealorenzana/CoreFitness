import type { OrderStatus, ShopOrder } from '../../lib/api/shop';

/** How a shop order is worded, shared by the shop home and the order history (2026-12-06). */
export const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-PH', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
export const OPEN: OrderStatus[] = ['reserved', 'awaiting_payment', 'pending_confirm', 'paid', 'refund_requested'];
/** A closed order stays on the shop home this long, so the member sees how it ended; then it lives in the history. */
export const SHOWN_AFTER_CLOSE_MS = 15 * 60 * 1000;

export function orderLabel(o: ShopOrder): { text: string; tone: 'action' | 'structure' | 'muted' } {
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

export const orderItems = (o: ShopOrder) => o.items.map((i) => `${i.qty} × ${i.name}`).join(', ');
export const orderMethod = (o: ShopOrder) => o.method_label ?? (o.pay_via === 'paymongo' ? 'PayMongo' : o.pay_via === 'desk' ? 'At the desk' : '');
