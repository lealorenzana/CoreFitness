import { useEffect, useState } from 'react';
import GlassSheet from '../ui/GlassSheet';
import { LineRow, NocButton } from '../ui/noc';
import PayChooser from '../payments/PayChooser';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import { listGymPayMethods, type GymPayMethod } from '../../lib/api/renewalRequests';
import { placeShopOrder, type BasketLine, type ShopSettings } from '../../lib/api/shop';

export interface BasketItem extends BasketLine { name: string; price: number }
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;

/**
 * The basket, then how to get it (0299): reserve (the desk holds it, pay at pick up) or pay in the app (the gym's
 * PayMongo, or its own QR and a reference the desk confirms). The database prices it; the total here is a preview.
 */
export default function ShopCheckout({ open, onClose, basket, settings, onPlaced }: {
  open: boolean; onClose: () => void; basket: BasketItem[]; settings: ShopSettings; onPlaced: () => void;
}) {
  const [methods, setMethods] = useState<GymPayMethod[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open || settings.mode !== 'pay' || !settings.transfer) return;
    let alive = true;
    void listGymPayMethods().then((m) => { if (alive) setMethods(m); }).catch(() => { if (alive) setMethods([]); });
    return () => { alive = false; };
  }, [open, settings.mode, settings.transfer]);

  const total = basket.reduce((s, b) => s + b.qty * b.price, 0);
  const lines = basket.map(({ product_id, qty }) => ({ product_id, qty }));

  const reserve = async () => {
    setBusy(true);
    try { await placeShopOrder(lines, null); toast.success('Reserved. The desk is keeping it for you.'); onPlaced(); }
    catch (e) { toast.error(errorMessage(e, 'That did not go through. Try again.')); }
    finally { setBusy(false); }
  };

  return (
    <GlassSheet open={open} onClose={onClose} title={settings.mode === 'reserve' ? 'Reserve' : 'Pay for your order'}
      subtitle="Pick it up at the front desk">
      <div data-shop-checkout>
        {basket.map((b, k) => (
          <LineRow key={b.product_id} title={`${b.qty} × ${b.name}`} last={k === basket.length - 1}
            action={<span style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-primary)' }}>{peso(b.qty * b.price)}</span>} />
        ))}
        <p className="flex justify-between" style={{ margin: '12px 0 16px', fontSize: 15, fontWeight: 700, color: 'var(--color-text-primary)' }}>
          <span>Total</span><span data-shop-total>{peso(total)}</span>
        </p>

        {settings.mode === 'reserve' && (
          <>
            <p style={{ fontSize: 13, lineHeight: 1.5, marginBottom: 14, color: 'var(--color-text-secondary)' }}>
              The desk keeps it for you for {settings.hold_hours} {settings.hold_hours === 1 ? 'hour' : 'hours'}. Pay when you pick it up.
              After that it goes back on the shelf.
            </p>
            <NocButton variant="fill" className="w-full" disabled={busy} onClick={() => void reserve()}>
              <span data-shop-reserve>{busy ? 'Reserving…' : `Reserve ${peso(total)}`}</span>
            </NocButton>
          </>
        )}

        {settings.mode === 'pay' && (
          settings.paymongo || methods.length > 0 ? (
            <PayChooser amount={peso(total)}
              online={settings.paymongo ? {
                purpose: 'shop', returnPath: '/member/shop',
                details: async () => ({ order_id: await placeShopOrder(lines, 'paymongo') }),
              } : null}
              transfer={methods.length > 0 ? {
                methods, whose: 'the gym’s', approver: 'the desk',
                send: async (methodId, reference, proof) => {
                  await placeShopOrder(lines, 'transfer', { methodId, reference, proof });
                  toast.success('Sent. The desk checks it, then you can pick it up.');
                  onPlaced();
                },
              } : null} />
          ) : (
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              This gym has no way to pay in the app set up yet. Ask at the front desk.
            </p>
          )
        )}
      </div>
    </GlassSheet>
  );
}
