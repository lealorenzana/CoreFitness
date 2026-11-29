import { useCallback, useEffect, useState } from 'react';
import { Barbell, Drop, Minus, Plus, ShoppingBag, Storefront, TShirt, Ticket, type Icon } from '@phosphor-icons/react';

/** What a photo-less item is, from its category's words (2026-11-07: the old tile was a faint store icon). */
const kindIcon = (category: string): Icon => {
  const c = category.toLowerCase();
  if (/drink|water|beverage|juice|shake|supplement|protein/.test(c)) return Drop;
  if (/gear|apparel|shirt|merch|cloth|towel/.test(c)) return TShirt;
  if (/pass|ticket|visit|session/.test(c)) return Ticket;
  if (/equipment|strap|glove|belt/.test(c)) return Barbell;
  if (/snack|food/.test(c)) return ShoppingBag;
  return Storefront;
};
import { Page, PageTitle } from '../components/ui/page';
import { LineRow, NocButton, Panel, SectionHead, StatusPill } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { supabase } from '../lib/supabaseClient';
import { ZoomImg } from '../components/ui/PhotoViewer';
import { toast } from '../components/ui/Toast';
import ShopCheckout from '../components/shop/ShopCheckout';
import MyShopOrders from '../components/shop/MyShopOrders';
import { myCoachPicks, myShopOrders, shopSettings, type CoachPick, type ShopOrder, type ShopSettings } from '../lib/api/shop';
import { waitForPayment } from '../lib/api/paymongo';

interface Item { id: string; name: string; category: string; description: string | null; price: number; photoUrl: string | null; availability: 'in_stock' | 'low' | 'sold_out' }
const AVAIL = {
  in_stock: null,
  low: { label: 'Only a few left', tone: 'action' as const },
  sold_out: { label: 'Sold out', tone: 'muted' as const },
};
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;

/**
 * The gym's counter (0133), and since 0299 a place to order from when the owner allows it: showcase (the menu only,
 * pay at the desk, the default), reserve (the desk holds it, pay at pick up) or pay in the app (PayMongo, or the
 * gym's own QR and a reference). Never a stock count. Pick up is always at the desk. The owner can switch it off.
 */
export default function ShopMenu() {
  const [items, setItems] = useState<Item[] | null | undefined>(null);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [orders, setOrders] = useState<ShopOrder[] | null>([]);
  const [picks, setPicks] = useState<CoachPick[]>([]);
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [checkout, setCheckout] = useState(false);

  const load = useCallback(async () => {
    const [{ data, error }, s, o, p] = await Promise.all([supabase.rpc('shop_catalog'), shopSettings(), myShopOrders(), myCoachPicks()]);
    setItems(error ? undefined : ((data ?? []) as Record<string, unknown>[]).map((r) => ({
      id: r.id as string, name: r.name as string, category: r.category as string, description: r.description as string | null,
      price: Number(r.price), photoUrl: r.photo_url as string | null, availability: r.availability as Item['availability'],
    })));
    setSettings(s); setOrders(o); setPicks(p);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  // Back from PayMongo: wait for the signed confirmation, then show the order as paid.
  useEffect(() => waitForPayment((state) => {
    if (state === 'paid') { toast.success('Paid. Pick it up at the front desk.'); void load(); }
    if (state === 'slow') toast.error('PayMongo has not confirmed it yet. Your order updates once it does.');
  }), [load]);

  if (items === null) return <Page><PageTitle back title="Shop" /><SkeletonList /></Page>;
  if (items === undefined) {
    return <Page><PageTitle back title="Shop" /><p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>The shop is not switched on at your gym yet.</p></Page>;
  }
  if (settings && !settings.on) {
    return <Page><PageTitle back title="Shop" /><p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Your gym does not show its shop in the app. Ask at the front desk.</p></Page>;
  }
  const cats = [...new Set(items.map((i) => i.category))];
  const mode = settings?.mode ?? 'showcase';
  const ordering = mode !== 'showcase';
  const lines = items.filter((i) => (basket[i.id] ?? 0) > 0).map((i) => ({ product_id: i.id, qty: basket[i.id], name: i.name, price: i.price }));
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + l.qty * l.price, 0);
  const setQty = (id: string, q: number) => setBasket((b) => ({ ...b, [id]: Math.max(0, Math.min(20, q)) }));
  const subtitle = mode === 'reserve' ? 'Reserve here, pay when you pick it up at the desk'
    : mode === 'pay' ? 'Pay in the app, pick it up at the desk' : 'Pay at the front desk, cash';
  const picked = picks.flatMap((p) => { const item = items.find((i) => i.id === p.product_id); return item ? [{ pick: p, item }] : []; });

  const addControl = (i: Item) => {
    if (!ordering || i.availability === 'sold_out') return null;
    const q = basket[i.id] ?? 0;
    if (q === 0) return <NocButton variant="action" onClick={() => setQty(i.id, 1)}><span data-shop-add={i.name}>Add</span></NocButton>;
    return (
      <span className="inline-flex items-center" style={{ gap: 10 }} data-shop-qty={i.name}>
        <button type="button" aria-label={`One less ${i.name}`} onClick={() => setQty(i.id, q - 1)} className="noc-press grid place-items-center"
          style={{ width: 32, height: 32, borderRadius: 999, border: '1px solid var(--color-hairline)', color: 'var(--color-text-primary)' }}>
          <Minus size={14} weight="bold" />
        </button>
        <span style={{ minWidth: 16, textAlign: 'center', fontSize: 14, fontWeight: 700, color: 'var(--color-text-primary)' }}>{q}</span>
        <button type="button" aria-label={`One more ${i.name}`} onClick={() => setQty(i.id, q + 1)} className="noc-press grid place-items-center"
          style={{ width: 32, height: 32, borderRadius: 999, border: '1px solid var(--color-secondary)', color: 'var(--color-secondary)' }}>
          <Plus size={14} weight="bold" />
        </button>
      </span>
    );
  };
  const tile = (i: Item, k: number) => i.photoUrl
    ? <span data-product-photo><ZoomImg src={i.photoUrl} alt="" label={i.name} loading="lazy"
        style={{ width: 56, height: 56, borderRadius: 12, objectFit: 'cover', display: 'block' }} /></span>
    : (() => { const KindIcon = kindIcon(i.category); return (
      // No photo: an icon for what it is, on a tile in the gym's colours (like More's tiles).
      <span aria-hidden className="more-tile shop-tile grid place-items-center" data-product-tile
        style={{ width: 56, height: 56, borderRadius: 14, ['--k' as string]: `${(k * 37) % 100}%`, animation: 'none' }}>
        <KindIcon size={24} weight="duotone" />
      </span>); })();

  return (
    <Page>
      <PageTitle back title="Shop" subtitle={subtitle} />
      {orders === null && <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Your orders could not be loaded. Try again later.</p>}
      {orders && settings && <MyShopOrders orders={orders} cancelPaid={settings.cancel_paid} onChanged={() => void load()} />}
      {picked.length > 0 && (
        <section data-coach-picks>
          <SectionHead title="Your coach recommends" />
          {picked.map(({ pick, item }, k) => (
            <LineRow key={pick.product_id} title={item.name} last={k === picked.length - 1} gutterWidth={64} gutter={tile(item, k)}
              meta={`${peso(item.price)}${pick.coach ? ` · ${pick.coach}` : ''}${pick.note ? `: ${pick.note}` : ''}`}
              action={addControl(item) ?? undefined} />
          ))}
        </section>
      )}
      {items.length === 0 && (
        <Panel>
          <p className="flex items-center" style={{ gap: 8, fontSize: 14, fontWeight: 700, color: 'var(--color-text-primary)' }}>
            <Storefront size={20} aria-hidden /> Nothing listed yet
          </p>
          <p style={{ fontSize: 13, marginTop: 6, color: 'var(--color-text-secondary)' }}>Ask at the front desk what they have today.</p>
        </Panel>
      )}
      {cats.map((c) => {
        const list = items.filter((i) => i.category === c);
        return (
          <section key={c}>
            <SectionHead title={c} />
            {list.map((i, k) => {
              const a = AVAIL[i.availability];
              return (
                <LineRow key={i.id} title={i.name} last={k === list.length - 1} dim={i.availability === 'sold_out'}
                  // The product's own photo (2026-10-10); a quiet tile when there is none.
                  gutterWidth={64} gutter={tile(i, k)}
                  meta={`${peso(i.price)}${i.description ? ` · ${i.description}` : ''}${ordering && a ? ` · ${a.label}` : ''}`}
                  action={addControl(i) ?? (a ? <StatusPill label={a.label} tone={a.tone} /> : undefined)} />
              );
            })}
          </section>
        );
      })}
      {ordering && count > 0 && (
        <div className="flex items-center" data-shop-basket
          style={{ position: 'sticky', bottom: 8, gap: 12, marginTop: 16, padding: '10px 12px 10px 16px', borderRadius: 18,
            background: 'var(--color-surface-raised, var(--color-surface))', border: '1px solid var(--color-hairline)',
            boxShadow: '0 12px 30px -12px rgb(0 0 0 / 0.45)' }}>
          <span className="min-w-0 flex-1" style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-primary)' }}>
            {count} {count === 1 ? 'item' : 'items'} · {peso(total)}
          </span>
          <NocButton variant="fill" onClick={() => setCheckout(true)}>{mode === 'reserve' ? 'Reserve' : 'Checkout'}</NocButton>
        </div>
      )}
      {settings && ordering && (
        <ShopCheckout open={checkout} onClose={() => setCheckout(false)} basket={lines} settings={settings}
          onPlaced={() => { setCheckout(false); setBasket({}); void load(); }} />
      )}
    </Page>
  );
}
