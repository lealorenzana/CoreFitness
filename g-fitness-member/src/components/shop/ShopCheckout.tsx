import { useEffect, useState } from 'react';
import { NocButton } from '../ui/noc';
import PayChooser from '../payments/PayChooser';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import { listGymPayMethods, type GymPayMethod } from '../../lib/api/renewalRequests';
import { placeShopOrder, type BasketLine, type ShopSettings } from '../../lib/api/shop';

export interface BasketItem extends BasketLine { name: string; price: number }
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;

/**
 * How to get the basket (0299), in place under its cards since 2026-12-06 (no sheet): reserve (the desk holds it, pay at pick up) or pay in the app (the gym's
 * PayMongo, or its own QR and a reference the desk confirms). The database prices it; the total here is a preview.
 */
export default function ShopCheckout({ basket, settings, onPlaced }: {
  basket: BasketItem[]; settings: ShopSettings; onPlaced: () => void;
}) {
  const [methods, setMethods] = useState<GymPayMethod[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (settings.mode !== 'pay' || !settings.transfer) return;
    let alive = true;
    void listGymPayMethods().then((m) => { if (alive) setMethods(m); }).catch(() => { if (alive) setMethods([]); });
    return () => { alive = false; };
  }, [settings.mode, settings.transfer]);

  const total = basket.reduce((s, b) => s + b.qty * b.price, 0);
  const lines = basket.map(({ product_id, qty }) => ({ product_id, qty }));

  const reserve = async () => {
    setBusy(true);
    try { await placeShopOrder(lines, null); toast.success('Reserved. The desk is keeping it for you.'); onPlaced(); }
    catch (e) { toast.error(errorMessage(e, 'That did not go through. Try again.')); }
    finally { setBusy(false); }
  };

  return (
      <div data-shop-checkout>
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
  );
}
