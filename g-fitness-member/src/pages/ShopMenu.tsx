import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CaretRight, Minus, Plus, Storefront } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { Chip, NocButton, Panel, StatusPill } from '../components/ui/noc';
import { CountNumber } from '../components/ui/lively';
import { SkeletonList } from '../components/ui/Skeleton';
import { supabase } from '../lib/supabaseClient';
import { toast } from '../components/ui/Toast';
import ShopCheckout from '../components/shop/ShopCheckout';
import MyShopOrders from '../components/shop/MyShopOrders';
import { CounterShelves, Deck, GridShelf, ListShelf, ProductArt, ShopCard, Spotlight, SwipeRow, type Shelved } from '../components/shop/cards';
import { tint } from '../components/shop/shopArt';
import { OPEN } from '../components/shop/orderWords';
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
 *
 * Laid out from the owner's reference (2026-12-06): when the gym takes orders there are three screens, the basket and
 * your orders (home), the shelves (`?view=browse`, swipe rows per category) and the basket's review (`?view=basket`).
 * A showcase gym takes no orders, so it gets the shelves alone.
 */
export default function ShopMenu() {
  const [items, setItems] = useState<Item[] | null | undefined>(null);
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [orders, setOrders] = useState<ShopOrder[] | null>([]);
  const [picks, setPicks] = useState<CoachPick[]>([]);
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [params, setParams] = useSearchParams();
  // Each screen of the shop opens at its top, also on Back: the page scroller would keep the last screen's place.
  // A shelf tile on home opens the shelves at that category (`cat`).
  const screen = params.get('view');
  const shelfAt = params.get('cat');
  useEffect(() => {
    const at = shelfAt === null ? null : document.getElementById(`shop-cat-${shelfAt}`);
    if (at) at.scrollIntoView({ block: 'start' }); else document.querySelector('main')?.scrollTo(0, 0);
  }, [screen, shelfAt]);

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

  if (items === null) return <Page className="shop-page"><PageTitle back title="Shop" /><SkeletonList /></Page>;
  if (items === undefined) {
    return <Page className="shop-page"><PageTitle back title="Shop" /><p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>The shop is not switched on at your gym yet.</p></Page>;
  }
  if (settings && !settings.on) {
    return <Page className="shop-page"><PageTitle back title="Shop" /><p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Your gym does not show its shop in the app. Ask at the front desk.</p></Page>;
  }
  const cats = [...new Set(items.map((i) => i.category))];
  const mode = settings?.mode ?? 'showcase';
  const ordering = mode !== 'showcase';
  const view = !ordering ? 'browse' : (params.get('view') ?? 'home');
  const go = (v: 'browse' | 'basket', cat?: number) => setParams(cat === undefined ? { view: v } : { view: v, cat: String(cat) });
  const lines = items.filter((i) => (basket[i.id] ?? 0) > 0).map((i) => ({ product_id: i.id, qty: basket[i.id], name: i.name, price: i.price }));
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + l.qty * l.price, 0);
  const setQty = (id: string, q: number) => setBasket((b) => ({ ...b, [id]: Math.max(0, Math.min(20, q)) }));
  const subtitle = mode === 'reserve' ? 'Reserve here, pay when you pick it up at the desk'
    : mode === 'pay' ? 'Pay in the app, pick it up at the desk' : 'Pay at the front desk, cash';
  const picked = picks.flatMap((p) => { const item = items.find((i) => i.id === p.product_id); return item ? [{ pick: p, item }] : []; });
  const index = (i: Item) => items.indexOf(i);

  // The band heads every screen of the shop: a drawn counter, two shelves in the gym's colours, behind a big title.
  const decor = <span aria-hidden className="shop-head__decor"><CounterShelves /></span>;
  const jump = (c: string) => document.getElementById(`shop-cat-${cats.indexOf(c)}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const qtyControl = (i: Item) => {
    const q = basket[i.id] ?? 0;
    if (q === 0) return <button type="button" className="shop-add noc-press" onClick={() => setQty(i.id, 1)}><span data-shop-add={i.name}>Add</span></button>;
    return (
      <span className="shop-qty" data-shop-qty={i.name}>
        <button type="button" aria-label={`One less ${i.name}`} onClick={() => setQty(i.id, q - 1)} className="noc-press"><Minus size={14} weight="bold" /></button>
        <span key={q} className="shop-bump">{q}</span>
        <button type="button" aria-label={`One more ${i.name}`} data-more onClick={() => setQty(i.id, q + 1)} className="noc-press"><Plus size={14} weight="bold" /></button>
      </span>
    );
  };
  // A product on the shelves: Add when the gym takes orders, the reference's colour bar when it does not.
  const productCard = (i: Item) => {
    const a = AVAIL[i.availability];
    return (
      <ShopCard key={i.id} square figure={peso(i.price)} name={i.name} dim={i.availability === 'sold_out'}
        sub={i.description ?? undefined}
        tag={a ? <StatusPill label={a.label} tone={a.tone} /> : undefined}
        foot={ordering && i.availability !== 'sold_out' ? qtyControl(i) : <span className="shop-bar" style={{ ['--k' as string]: tint(index(i)) }} />}
        art={<ProductArt photo={i.photoUrl} category={i.category} name={i.name} k={index(i)} size={40} />} />
    );
  };
  // The same product for the spotlight, grid and list shelves.
  const shelved = (i: Item): Shelved => {
    const a = AVAIL[i.availability];
    return {
      key: i.id, name: i.name, price: peso(i.price), sub: i.description ?? undefined, dim: i.availability === 'sold_out',
      tag: a ? <StatusPill label={a.label} tone={a.tone} /> : undefined,
      action: ordering && i.availability !== 'sold_out' ? qtyControl(i) : undefined,
      art: <ProductArt photo={i.photoUrl} category={i.category} name={i.name} k={index(i)} size={40} />,
    };
  };
  const spots = picked.map(({ pick, item }) => <Spotlight key={item.id} p={shelved(item)} note={pick.note} coach={pick.coach} />);
  // Shelves take turns so the page is not all cards (owner 2026-12-06): a swipe row, then a grid; a long shelf is a list.
  const shelf = (list: Item[], n: number) => list.length > 6 ? <ListShelf items={list.map(shelved)} />
    : n % 2 ? <GridShelf items={list.map(shelved)} /> : <SwipeRow>{list.map((i) => productCard(i))}</SwipeRow>;
  const basketBar = ordering && count > 0 && (
    <div className="shop-basketbar" data-shop-basket>
      <span className="min-w-0 flex-1" style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text-primary)' }}>
        {count} {count === 1 ? 'item' : 'items'} · {peso(total)}
      </span>
      <NocButton variant="fill" onClick={() => go('basket')}>{mode === 'reserve' ? 'Reserve' : 'Checkout'}</NocButton>
    </div>
  );

  if (view === 'browse') {
    return (
      <Page className="shop-page">
        <PageTitle back title="Shop" subtitle={subtitle} className="shop-head" decor={decor} />
        {cats.length > 1 && (
          <div className="shop-chips" role="group" aria-label="Jump to a category">
            {cats.map((c) => <Chip key={c} label={c} onClick={() => jump(c)} />)}
          </div>
        )}
        {picked.length > 0 && (
          <section data-coach-picks className="shop-reveal">
            <p className="shop-h">Your coach recommends</p>
            {spots.length === 1 ? spots[0] : <SwipeRow>{spots}</SwipeRow>}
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
        {cats.map((c, n) => (
          <section key={c} id={`shop-cat-${n}`} className="shop-reveal shop-anchor">
            <p className="shop-h">{c}</p>
            {shelf(items.filter((i) => i.category === c), n)}
          </section>
        ))}
        {basketBar}
      </Page>
    );
  }

  if (view === 'basket') {
    const basketItems = items.filter((i) => (basket[i.id] ?? 0) > 0);
    return (
      <Page className="shop-page">
        <PageTitle back title={mode === 'reserve' ? 'Reserve' : 'Your basket'} subtitle="Pick it up at the front desk" className="shop-head shop-head--small" decor={decor} />
        {basketItems.length === 0 ? (
          <Panel>
            <p style={{ fontSize: 14, fontWeight: 700, color: 'var(--color-text-primary)' }}>Your basket is empty</p>
            <NocButton variant="action" className="w-full" style={{ marginTop: 12 }} onClick={() => go('browse')}>Browse the shop</NocButton>
          </Panel>
        ) : (
          <>
            <div>
              <Deck labels={basketItems.map((i) => i.name)} items={basketItems.map((i) => ({
                key: i.id,
                card: <ShopCard square figure={peso(i.price * basket[i.id])} name={i.name} sub={`${peso(i.price)} each`} foot={qtyControl(i)}
                  art={<ProductArt photo={i.photoUrl} category={i.category} name={i.name} k={index(i)} size={40} />} />,
              }))} />
              {basketItems.length > 1 && <p className="shop-hint">Tap a card behind to bring it forward</p>}
            </div>
            <div className="shop-reveal">
              <p className="shop-eyebrow">Total</p>
              <p className="shop-big" data-shop-total>{peso(total)}</p>
            </div>
            {settings && (
              <ShopCheckout basket={lines} settings={settings}
                onPlaced={() => { setBasket({}); setParams({}, { replace: true }); void load(); }} />
            )}
          </>
        )}
      </Page>
    );
  }

  return (
    <Page className="shop-page">
      <PageTitle back title="Shop" subtitle={subtitle} className="shop-head shop-head--small" decor={decor} />
      <div className="shop-hero shop-reveal">
        <div className="min-w-0">
          <p className="shop-eyebrow">In your basket</p>
          <p className="shop-big">₱<CountNumber value={total} /></p>
          {count === 0 && <p className="shop-card__sub" style={{ marginTop: 4 }}>Nothing yet. Pick a shelf below.</p>}
        </div>
        {count > 0 && <NocButton variant="fill" onClick={() => go('basket')}>{mode === 'reserve' ? 'Reserve' : 'Checkout'}</NocButton>}
      </div>
      {orders === null && <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Your orders could not be loaded. Try again later.</p>}
      {orders && settings && <MyShopOrders orders={orders} cancelPaid={settings.cancel_paid} onChanged={() => void load()} />}
      {/* One way in, by shelf (owner 2026-12-06: the Browse button and the banner did the same thing). */}
      <section className="shop-reveal">
        <p className="shop-h">Shop by shelf</p>
        <div className="shop-cats">
          {picked.length > 0 && (
            <button type="button" className="shop-cat noc-press" data-shop-cat="picks" onClick={() => go('browse')}
              aria-label={`Your coach's picks, ${picked.length} ${picked.length === 1 ? 'item' : 'items'}`}>
              <span className="shop-cat__art">
                <ProductArt photo={picked[0].item.photoUrl} category={picked[0].item.category} name={picked[0].item.name} k={0} size={30} />
              </span>
              <span className="shop-cat__name">Your coach’s picks</span>
              <span className="shop-cat__count">{picked.length} {picked.length === 1 ? 'item' : 'items'}</span>
            </button>
          )}
          {cats.map((c, n) => {
            const list = items.filter((i) => i.category === c);
            const cover = list.find((i) => i.photoUrl) ?? list[0];
            return (
              <button key={c} type="button" className="shop-cat noc-press" data-shop-cat={c} onClick={() => go('browse', n)}
                aria-label={`${c}, ${list.length} ${list.length === 1 ? 'item' : 'items'}`}>
                <span className="shop-cat__art"><ProductArt photo={cover.photoUrl} category={c} name={cover.name} k={n + 1} size={30} /></span>
                <span className="shop-cat__name">{c}</span>
                <span className="shop-cat__count">{list.length} {list.length === 1 ? 'item' : 'items'}</span>
              </button>
            );
          })}
        </div>
      </section>
      {/* Every earlier order on its own page (owner 2026-12-06); the home keeps a closed order only for a few minutes. */}
      {orders && orders.some((o) => !OPEN.includes(o.status)) && (
        <Link to="/member/shop/orders" className="shop-history-link" data-shop-history-link>
          <span><strong>Order history</strong><small>{orders.filter((o) => !OPEN.includes(o.status)).length} earlier {orders.filter((o) => !OPEN.includes(o.status)).length === 1 ? 'order' : 'orders'}</small></span>
          <CaretRight size={16} aria-hidden="true" />
        </Link>
      )}
    </Page>
  );
}

