import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Image as ImageIcon } from 'lucide-react';
import { RdCard, RdButton, Pill, EmptyBlock, FilterChips } from '../ui/rd';
import Modal from '../ui/Modal';
import { RD_INPUT, RD_INPUT_STYLE } from '../ui/rdTokens';
import { supabase } from '../../lib/supabaseClient';
import { formatCurrency } from '../../utils/formatters';
import { showToast } from '../../utils/toast';
import SkelRows from '../ui/SkelRows';

type Status = 'reserved' | 'awaiting_payment' | 'pending_confirm' | 'paid' | 'picked_up' | 'cancelled' | 'expired' | 'declined' | 'refund_requested' | 'refunded';
export interface DeskOrder {
  id: string; status: Status; pay_via: 'desk' | 'paymongo' | 'transfer' | null; method_label: string | null; reference: string | null;
  total: number | string; hold_until: string | null; created_at: string; closed_at: string | null; close_note: string | null;
  member_id: string | null; member: string | null; has_proof: boolean;
  items: { product_id: string; name: string; qty: number; unit_price: number | string }[];
}
const MUTED = 'var(--color-text-muted)';
const LINE = '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.06)';
const when = (iso: string) => new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const STATUS: Record<Status, { label: string; tone: 'violet' | 'amber' | 'gray' }> = {
  reserved: { label: 'Hold for pick up', tone: 'violet' }, awaiting_payment: { label: 'Waiting for PayMongo', tone: 'gray' },
  pending_confirm: { label: 'Check the payment', tone: 'amber' }, paid: { label: 'Paid, ready', tone: 'violet' },
  picked_up: { label: 'Picked up', tone: 'gray' }, cancelled: { label: 'Cancelled', tone: 'gray' }, expired: { label: 'Hold ran out', tone: 'gray' },
  declined: { label: 'Declined', tone: 'gray' }, refund_requested: { label: 'Refund asked', tone: 'amber' }, refunded: { label: 'Refunded', tone: 'gray' },
};

/**
 * Shop → Orders (0299): what members reserved or paid for in the app. Hold it, confirm a reference, hand it over
 * (a held order is paid in cash then, and joins the drawer), decline, or refund a paid order not yet picked up.
 * Stock and sales change only when a payment is confirmed; the server checks every step.
 */
export default function ShopOrders({ onChanged }: { onChanged: () => void }) {
  const [view, setView] = useState<'open' | 'all'>('open');
  const [orders, setOrders] = useState<DeskOrder[] | null | undefined>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ o: DeskOrder; kind: 'decline' | 'refund'; note: string } | null>(null);
  const [proof, setProof] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('shop_orders_desk', { p_open_only: view === 'open' });
    setOrders(error ? undefined : ((data ?? []) as DeskOrder[]));
  }, [view]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const run = async (o: DeskOrder, fn: string, args: Record<string, unknown>, said: string) => {
    setBusy(o.id);
    const { error } = await supabase.rpc(fn, { p_order: o.id, ...args });
    setBusy(null);
    if (error) { showToast(error.message, 'error'); return false; }
    showToast(said, 'success'); await load(); onChanged(); return true;
  };
  const showProof = async (o: DeskOrder) => {
    const { data, error } = await supabase.rpc('shop_order_proof', { p_order: o.id });
    if (error || !data) { showToast('The screenshot could not be opened.', 'error'); return; }
    setProof(data as string);
  };

  if (orders === null) return <SkelRows shape="rows" label="Loading orders…" />;
  if (orders === undefined) {
    return <RdCard className="p-5"><p className="text-[13px]" style={{ color: MUTED }}>Orders from the app could not be loaded. Try again in a moment.</p></RdCard>;
  }

  return (
    <div className="rd-fit-fill flex flex-col gap-3 min-h-0" data-shop-orders>
      <FilterChips<'open' | 'all'> compact value={view} onChange={setView} items={[
        { key: 'open', label: 'To do', count: view === 'open' ? orders.length : undefined }, { key: 'all', label: 'Last 100' },
      ]} />
      <RdCard className="flex-1 min-h-0 overflow-auto">
        {orders.length === 0 ? (
          <EmptyBlock icon={ClipboardList} title={view === 'open' ? 'Nothing to do' : 'No orders yet'}
            body="Orders members reserve or pay for in the app show here. How they buy is set in Settings → Shop for members." />
        ) : orders.map((o) => {
          const st = STATUS[o.status];
          const b = busy === o.id;
          return (
            <div key={o.id} className="flex items-start gap-4 px-5 py-4" style={{ borderBottom: LINE }} data-desk-order={o.status}>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-3 flex-wrap">
                  <b className="text-[14px]" style={{ color: 'var(--color-text-primary)' }}>{o.member ?? 'A former member'}</b>
                  <Pill tone={st.tone}>{st.label}</Pill>
                  <span className="text-[12.5px]" style={{ color: MUTED }}>{when(o.created_at)}</span>
                </div>
                <p className="text-[13px] mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                  {o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}
                </p>
                <p className="text-[12.5px] mt-1" style={{ color: MUTED }}>
                  <b style={{ color: 'var(--color-text-primary)' }}>{formatCurrency(Number(o.total))}</b>
                  {o.pay_via === 'desk' && ' · pays at the desk'}
                  {o.pay_via === 'paymongo' && ' · PayMongo'}
                  {o.pay_via === 'transfer' && ` · ${o.method_label ?? 'Transfer'}, ref ${o.reference ?? ''}`}
                  {o.status === 'reserved' && o.hold_until && ` · held until ${when(o.hold_until)}`}
                  {o.close_note && ` · ${o.close_note}`}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {o.has_proof && <RdButton size="sm" variant="ghost" icon={ImageIcon} onClick={() => void showProof(o)}>Screenshot</RdButton>}
                {o.status === 'pending_confirm' && (
                  <RdButton size="sm" variant="primary" disabled={b} data-order-confirm
                    onClick={() => void run(o, 'shop_order_confirm', {}, 'Payment confirmed. The sale is recorded.')}>Payment received</RdButton>
                )}
                {(o.status === 'reserved' || o.status === 'paid' || o.status === 'refund_requested') && (
                  <RdButton size="sm" variant={o.status === 'reserved' ? 'primary' : 'secondary'} disabled={b} data-order-hand-over
                    onClick={() => void run(o, 'shop_order_hand_over', {},
                      o.status === 'reserved' ? 'Paid in cash and handed over' : 'Handed over')}>
                    {o.status === 'reserved' ? `Paid ${formatCurrency(Number(o.total))} cash, hand over` : 'Hand over'}
                  </RdButton>
                )}
                {(o.status === 'reserved' || o.status === 'pending_confirm' || o.status === 'awaiting_payment') && (
                  <RdButton size="sm" variant="ghost" disabled={b} data-order-decline onClick={() => setAsk({ o, kind: 'decline', note: '' })}>
                    {o.status === 'pending_confirm' ? 'Decline' : 'Release'}
                  </RdButton>
                )}
                {(o.status === 'paid' || o.status === 'refund_requested') && (
                  <RdButton size="sm" variant={o.status === 'refund_requested' ? 'amber' : 'ghost'} disabled={b} data-order-refund
                    onClick={() => setAsk({ o, kind: 'refund', note: '' })}>Refund</RdButton>
                )}
              </div>
            </div>
          );
        })}
      </RdCard>

      <Modal isOpen={!!ask} onClose={() => setAsk(null)}
        title={ask?.kind === 'refund' ? 'Refund this order' : 'Decline or release this order'}
        subtitle={ask?.kind === 'refund' ? 'The sale is voided and the stock comes back. Give the money back yourself, then say how.' : 'The member is told why.'}
        confirmLabel={ask?.kind === 'refund' ? 'Refund' : 'Send'} confirmDisabled={!ask?.note.trim() || !!busy}
        onConfirm={() => { if (ask) void run(ask.o, ask.kind === 'refund' ? 'shop_order_refund' : 'shop_order_decline',
          ask.kind === 'refund' ? { p_note: ask.note.trim() } : { p_reason: ask.note.trim() },
          ask.kind === 'refund' ? 'Refunded. The stock is back.' : 'The member has been told').then((ok) => { if (ok) setAsk(null); }); }}>
        <label className="block text-[12.5px] font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }} htmlFor="order-note">
          {ask?.kind === 'refund' ? 'How the money went back' : 'Reason'}
        </label>
        <input id="order-note" className={RD_INPUT} style={RD_INPUT_STYLE} value={ask?.note ?? ''} maxLength={200}
          placeholder={ask?.kind === 'refund' ? 'e.g. Cash at the desk, or refunded in PayMongo' : 'e.g. No payment with that reference'}
          onChange={(e) => ask && setAsk({ ...ask, note: e.target.value })} />
      </Modal>
      <Modal isOpen={!!proof} onClose={() => setProof(null)} title="Payment screenshot" hideFooter>
        {proof && <img src={proof} alt="The member's payment screenshot" style={{ maxWidth: '100%', maxHeight: '70vh', margin: '0 auto', display: 'block', borderRadius: 8 }} />}
      </Modal>
    </div>
  );
}
