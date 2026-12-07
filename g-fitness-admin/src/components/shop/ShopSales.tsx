import { useCallback, useEffect, useMemo, useState } from 'react';
import { Banknote, CalendarDays, Calculator, ChevronRight, Package, PieChart, Receipt, ShoppingBag, Trophy, Undo2, Users } from 'lucide-react';
import { RdCard, RdButton, StatTile, FilterChips, EmptyBlock, TableFooter, Pill } from '../ui/rd';
import FloatingWindow from '../ui/FloatingWindow';
import { usePaged } from '../../hooks/usePaged';
import { formatCurrency } from '../../utils/formatters';
import { todayKey as manilaToday, addDays } from '../../utils/dates';
import DatePicker from '../ui/DatePicker';
import { useGymFirstDay } from '../../hooks/useGymFirstDay';
import { salesBetween, shopReport, type Product, type ReportRow, type Sale } from '../../lib/api/shop';
import { ProductThumb } from './ShopSell';
import SkelRows from '../ui/SkelRows';

const MUTED = 'var(--color-text-muted)';
const INK = 'var(--color-text-primary)';
const LINE = '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.06)';
const ROW_LINE = '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.045)';
const WHO: Record<NonNullable<Sale['buyerKind']> | 'walkin', string> = { member: 'Members', team: 'Coaches and desk', guest: 'Guests by name', walkin: 'Walk ins, no name' };

type Preset = 'today' | 'week' | 'month' | 'last' | 'custom';
function rangeFor(p: Preset): { from: string; to: string } {
  const today = manilaToday();
  if (p === 'today') return { from: today, to: today };
  if (p === 'week') return { from: addDays(today, -6), to: today };
  if (p === 'last') {
    const first = `${today.slice(0, 8)}01`;
    const end = addDays(first, -1);
    return { from: `${end.slice(0, 8)}01`, to: end };
  }
  return { from: `${today.slice(0, 8)}01`, to: today };
}
const stamp = (iso: string) => new Date(iso).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
const whoLine = (s: Sale) => s.buyerName ? `${s.buyerName}${s.buyerKind === 'guest' ? ' (guest)' : s.buyerKind === 'team' ? ' (team)' : ''}` : 'Walk in';

/** As many rows as a scroll box holds (rows of a known height, not a table), at least `min`. */
function useBoxRows(rowH: number, fallback: number, min = 3) {
  const [per, setPer] = useState(fallback);
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const measure = () => {
      if (window.innerWidth < 1280) { setPer(fallback); return; }
      setPer(Math.max(min, Math.floor(el.clientHeight / rowH)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rowH, fallback, min]);
  return { ref, per };
}

/**
 * Billing → Shop → Sales: what sold for any dates (owner's layout, 2026-12-08). Five totals across the top; best
 * sellers on the left, every sale in the middle, both paged to fit; on the right, sales by day, who buys and each
 * category's share. A sale or a product opens its own window. Voids are shown, never counted.
 */
export default function ShopSales({ refresh, products, onReceipt }: { refresh: number; products: Product[]; onReceipt: (s: Sale) => void }) {
  const [preset, setPreset] = useState<Preset>('month');
  const [range, setRange] = useState(rangeFor('month'));
  const firstDay = useGymFirstDay();
  const [report, setReport] = useState<ReportRow[] | null>(null);
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [openSale, setOpenSale] = useState<Sale | null>(null);
  const [openProduct, setOpenProduct] = useState<ReportRow | null>(null);
  const { ref: bestRef, per: bestPer } = useBoxRows(54, 8);
  const { ref: saleRef, per: salePer } = useBoxRows(52, 20);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [r, s] = await Promise.all([shopReport(range.from, range.to), salesBetween(range.from, range.to)]);
      if (alive) { setReport(r); setSales(s); }
    })();
    return () => { alive = false; };
  }, [range, refresh]);

  const live = useMemo(() => (sales ?? []).filter((s) => !s.voidedAt), [sales]);
  const voided = (sales ?? []).length - live.length;
  const revenue = (report ?? []).reduce((s, r) => s + r.revenue, 0);
  const items = (report ?? []).reduce((s, r) => s + r.qty, 0);
  const top = useMemo(() => [...(report ?? [])].sort((a, b) => b.revenue - a.revenue), [report]);
  const max = top[0]?.revenue || 1;
  const best = usePaged(top, bestPer);
  const paged = usePaged(sales ?? [], salePer);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // The right column: every number below is a sum of the sales above, never a guess.
  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of live) m.set(s.saleDay, (m.get(s.saleDay) ?? 0) + s.total);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [live]);
  const dayMax = Math.max(1, ...byDay.map(([, v]) => v));
  const byWho = useMemo(() => {
    const m = new Map<keyof typeof WHO, { n: number; total: number }>();
    for (const s of live) {
      const k = s.buyerKind ?? 'walkin';
      const cur = m.get(k) ?? { n: 0, total: 0 };
      m.set(k, { n: cur.n + 1, total: cur.total + s.total });
    }
    return (Object.keys(WHO) as (keyof typeof WHO)[]).filter((k) => m.has(k)).map((k) => ({ k, ...m.get(k)! }));
  }, [live]);
  const byCat = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of top) { const c = byId.get(r.productId)?.category ?? 'Other'; m.set(c, (m.get(c) ?? 0) + r.revenue); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [top, byId]);
  const productSales = openProduct ? live.filter((s) => s.items.some((i) => i.productId === openProduct.productId)) : [];

  const head = (icon: React.ReactNode, title: string, extra?: React.ReactNode) => (
    <div className="flex items-center gap-2.5 px-4 py-3" style={{ borderBottom: LINE }}>
      {icon}<p className="text-[15px] font-semibold flex-1" style={{ color: INK }}>{title}</p>{extra}
    </div>
  );

  return (
    <div className="rd-fit-fill flex flex-col gap-4 min-h-0" data-sales>
      <div className="flex items-center gap-2 flex-wrap">
        <FilterChips<Preset> compact value={preset} onChange={(k) => { setPreset(k); if (k !== 'custom') setRange(rangeFor(k)); }} items={[
          { key: 'today', label: 'Today' }, { key: 'week', label: 'Last 7 days' }, { key: 'month', label: 'This month' },
          { key: 'last', label: 'Last month' }, { key: 'custom', label: 'Pick dates' },
        ]} />
        {preset === 'custom' && (
          <span className="flex items-center gap-2">
            <span className="w-40" aria-label="From"><DatePicker mode="history" bounds={{ earliest: firstDay }} max={range.to || undefined} value={range.from} onChange={(v) => v && setRange({ ...range, from: v })} /></span>
            <span className="text-[13px]" style={{ color: MUTED }}>to</span>
            <span className="w-40" aria-label="To"><DatePicker mode="history" bounds={{ earliest: firstDay }} min={range.from || undefined} value={range.to} onChange={(v) => v && setRange({ ...range, to: v })} /></span>
          </span>
        )}
      </div>

      <div className="grid gap-3 rd-sales-stats" data-sales-stats>
        <StatTile compact icon={Banknote} label="Shop revenue" value={sales === null ? '…' : formatCurrency(revenue)} sub="voids never counted" />
        <StatTile compact icon={ShoppingBag} label="Sales" value={sales === null ? '…' : live.length} sub="in these dates" />
        <StatTile compact icon={Package} label="Items sold" value={sales === null ? '…' : items} sub={live.length ? `${(items / live.length).toFixed(1)} a sale` : undefined} />
        <StatTile compact icon={Calculator} label="Average sale" value={sales === null ? '…' : live.length ? formatCurrency(revenue / live.length) : formatCurrency(0)} sub={byDay.length ? `${formatCurrency(revenue / byDay.length)} a selling day` : undefined} />
        <StatTile compact icon={Undo2} tone={voided ? 'amber' : 'violet'} label="Voided" value={sales === null ? '…' : voided} sub="listed, not counted" />
      </div>

      <div className="rd-sales-grid">
        {/* ── Best sellers ── */}
        <RdCard className="flex flex-col min-h-0 overflow-hidden" data-best-sellers>
          {head(<Trophy size={18} style={{ color: '#FBBF24' }} />, 'Best sellers')}
          <div ref={bestRef} className="flex-1 min-h-0 overflow-hidden px-3">
            {report === null ? <SkelRows label="Loading…" /> : top.length === 0 ? (
              <EmptyBlock compact icon={Trophy} title="No sales in these dates" />
            ) : best.visible.map((r) => {
              const i = top.indexOf(r);
              const p = byId.get(r.productId);
              return (
                <button key={r.productId} type="button" onClick={() => setOpenProduct(r)} data-best-row
                  className="w-full flex items-center gap-3 px-1.5 text-left rounded-lg hover:bg-white/[0.04]" style={{ height: 54, borderBottom: ROW_LINE }}>
                  <span className="w-6 text-[12.5px] font-bold tabular-nums text-center flex-none" style={{ color: i === 0 ? '#FBBF24' : MUTED }}>{i + 1}</span>
                  <ProductThumb p={{ name: r.name, photoUrl: p?.photoUrl ?? null }} size={34} />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="truncate" style={{ color: INK }}>{r.name}</span>
                      <span className="font-semibold tabular-nums flex-none" style={{ color: INK }}>{formatCurrency(r.revenue)}</span>
                    </span>
                    <span className="flex items-center gap-2 mt-1">
                      <span className="h-1.5 rounded-full flex-1" style={{ background: 'rgb(var(--hair-rgb, 255 255 255) / 0.06)' }}>
                        <span className="block h-full rounded-full" style={{ width: `${Math.max(3, (r.revenue / max) * 100)}%`, background: 'var(--color-primary)' }} />
                      </span>
                      <span className="text-[11.5px] tabular-nums flex-none" style={{ color: MUTED }}>{r.qty} sold</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          {top.length > 0 && <div style={{ borderTop: LINE }}><TableFooter page={best.page} perPage={best.perPage} total={best.total} noun="products" onPage={best.setPage} /></div>}
        </RdCard>

        {/* ── Every sale ── */}
        <RdCard className="flex flex-col min-h-0 overflow-hidden" data-every-sale>
          {head(<Receipt size={18} style={{ color: 'var(--color-primary-300, #C4B5FD)' }} />, 'Every sale')}
          <div ref={saleRef} className="flex-1 min-h-0 overflow-hidden px-3">
            {sales === null ? <SkelRows label="Loading…" /> : sales.length === 0 ? (
              <EmptyBlock compact icon={Receipt} title="No sales in these dates" />
            ) : paged.visible.map((s) => (
              <button key={s.id} type="button" onClick={() => setOpenSale(s)} data-sale-row
                className="w-full flex items-center gap-3 px-1.5 text-left text-[13px] rounded-lg hover:bg-white/[0.04]" style={{ height: 52, borderBottom: ROW_LINE, opacity: s.voidedAt ? 0.55 : 1 }}>
                <span className="w-[104px] flex-none tabular-nums text-[12.5px]" style={{ color: MUTED }}>{stamp(s.createdAt)}</span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate" style={{ color: INK }}>{s.items.map((i) => `${i.qty}× ${i.name}`).join(', ')}</span>
                  <span className="block truncate text-[12px]" style={{ color: s.voidedAt ? '#FBBF24' : MUTED }}>{s.voidedAt ? 'Voided' : whoLine(s)}</span>
                </span>
                <span className="tabular-nums font-semibold flex-none" style={{ color: INK }}>{formatCurrency(s.total)}</span>
                <ChevronRight size={15} style={{ color: MUTED }} className="flex-none" />
              </button>
            ))}
          </div>
          {sales && sales.length > 0 && <div style={{ borderTop: LINE }}><TableFooter page={paged.page} perPage={paged.perPage} total={paged.total} noun="sales" onPage={paged.setPage} /></div>}
        </RdCard>

        {/* ── The right column: by day, who buys, by category ── */}
        <RdCard className="flex flex-col min-h-0 overflow-hidden" data-sales-side>
          {head(<CalendarDays size={18} style={{ color: 'var(--color-primary-300, #C4B5FD)' }} />, 'Sales by day', <span className="text-[12px]" style={{ color: MUTED }}>{byDay.length} {byDay.length === 1 ? 'day' : 'days'}</span>)}
          <div className="rd-fit-scroll px-4 py-3 flex flex-col gap-5">
            {sales === null ? <SkelRows label="Loading…" /> : live.length === 0 ? (
              <p className="text-[13px]" style={{ color: MUTED }}>Nothing sold in these dates.</p>
            ) : (
              <>
                <div className="flex flex-col gap-2" data-sales-by-day>
                  {byDay.map(([d, v]) => (
                    <div key={d} className="flex items-center gap-2.5 text-[12.5px]">
                      <span className="w-14 flex-none tabular-nums" style={{ color: MUTED }}>{dayLabel(d)}</span>
                      <span className="h-2 rounded-full flex-1" style={{ background: 'rgb(var(--hair-rgb, 255 255 255) / 0.06)' }}>
                        <span className="block h-full rounded-full" style={{ width: `${Math.max(3, (v / dayMax) * 100)}%`, background: 'var(--color-primary)' }} />
                      </span>
                      <span className="w-20 text-right tabular-nums flex-none" style={{ color: INK }}>{formatCurrency(v)}</span>
                    </div>
                  ))}
                </div>
                <div data-sales-by-who>
                  <p className="text-[13px] font-semibold flex items-center gap-2 mb-2" style={{ color: INK }}><Users size={15} /> Who buys</p>
                  {byWho.map((w) => (
                    <div key={w.k} className="flex items-baseline justify-between gap-2 py-1.5 text-[12.5px]" style={{ borderBottom: ROW_LINE }}>
                      <span style={{ color: 'var(--color-text-secondary)' }}>{WHO[w.k]} <span style={{ color: MUTED }}>· {w.n} {w.n === 1 ? 'sale' : 'sales'}</span></span>
                      <span className="tabular-nums" style={{ color: INK }}>{formatCurrency(w.total)}</span>
                    </div>
                  ))}
                </div>
                <div data-sales-by-category>
                  <p className="text-[13px] font-semibold flex items-center gap-2 mb-2" style={{ color: INK }}><PieChart size={15} /> By category</p>
                  {byCat.map(([c, v]) => (
                    <div key={c} className="py-1.5 text-[12.5px]">
                      <div className="flex items-baseline justify-between gap-2">
                        <span style={{ color: 'var(--color-text-secondary)' }}>{c}</span>
                        <span className="tabular-nums" style={{ color: INK }}>{formatCurrency(v)} <span style={{ color: MUTED }}>· {revenue ? Math.round((v / revenue) * 100) : 0}%</span></span>
                      </div>
                      <span className="block h-1.5 rounded-full mt-1" style={{ background: 'rgb(var(--hair-rgb, 255 255 255) / 0.06)' }}>
                        <span className="block h-full rounded-full" style={{ width: `${revenue ? Math.max(3, (v / revenue) * 100) : 0}%`, background: 'var(--amber-solid, #F59E0B)' }} />
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </RdCard>
      </div>
      <p className="text-[12px]" style={{ color: MUTED }}>Voided sales are listed but never counted. Cash sales are part of each day&rsquo;s drawer count under Payments, and of Revenue under Reports.</p>

      {/* ── One sale ── */}
      <FloatingWindow open={!!openSale} onClose={() => setOpenSale(null)} title="Sale" icon={Receipt} width={560} data-sale-window>
        {openSale && (
          <div className="att flex flex-col gap-4">
            <div className="flex items-center gap-3 flex-wrap">
              <b className="text-[22px] tabular-nums" style={{ color: INK }}>{formatCurrency(openSale.total)}</b>
              <Pill tone={openSale.voidedAt ? 'amber' : 'violet'}>{openSale.voidedAt ? 'Voided' : 'Paid in cash'}</Pill>
            </div>
            <div className="grid gap-x-6 gap-y-2 text-[13px]" style={{ gridTemplateColumns: 'max-content minmax(0, 1fr)' }}>
              <span style={{ color: MUTED }}>When</span><span style={{ color: INK }}>{stamp(openSale.createdAt)}</span>
              <span style={{ color: MUTED }}>Bought by</span><span style={{ color: INK }}>{whoLine(openSale)}</span>
              <span style={{ color: MUTED }}>Served by</span><span style={{ color: INK }}>{openSale.soldByName ?? 'Not recorded'}</span>
              {openSale.voidedAt && <><span style={{ color: MUTED }}>Voided because</span><span style={{ color: '#FBBF24' }}>{openSale.voidReason}</span></>}
            </div>
            <div className="flex flex-col gap-2.5" style={{ borderTop: LINE, paddingTop: 12 }}>
              {openSale.items.map((i, n) => (
                <div key={n} className="flex items-center gap-3">
                  <ProductThumb p={{ name: i.name, photoUrl: i.photoUrl }} size={42} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] truncate" style={{ color: INK }}>{i.name}</span>
                    <span className="block text-[12px] tabular-nums" style={{ color: MUTED }}>{i.qty} × {formatCurrency(i.unitPrice)}</span>
                  </span>
                  <span className="text-[13.5px] font-semibold tabular-nums" style={{ color: INK }}>{formatCurrency(i.qty * i.unitPrice)}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <RdButton variant="primary" icon={Receipt} onClick={() => { const s = openSale; setOpenSale(null); onReceipt(s); }}>Receipt</RdButton>
            </div>
          </div>
        )}
      </FloatingWindow>

      {/* ── One product ── */}
      <FloatingWindow open={!!openProduct} onClose={() => setOpenProduct(null)} title={openProduct?.name ?? 'Product'} icon={Package} width={620} data-product-window>
        {openProduct && (() => {
          const p = byId.get(openProduct.productId);
          return (
            <div className="att flex flex-col gap-4">
              <div className="flex items-center gap-4">
                <ProductThumb p={{ name: openProduct.name, photoUrl: p?.photoUrl ?? null }} size={72} />
                <div className="min-w-0">
                  <b className="block text-[17px]" style={{ color: INK }}>{openProduct.name}</b>
                  <span className="block text-[12.5px]" style={{ color: MUTED }}>{p ? `${p.category} · ${formatCurrency(p.price)} now${p.trackStock ? ` · ${p.stock} on the shelf` : ''}${p.active ? '' : ' · retired'}` : 'No longer in the product list'}</span>
                </div>
              </div>
              <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                <StatTile compact icon={Package} label="Sold" value={openProduct.qty} />
                <StatTile compact icon={Banknote} label="Revenue" value={formatCurrency(openProduct.revenue)} />
                <StatTile compact icon={PieChart} label="Share" value={`${revenue ? Math.round((openProduct.revenue / revenue) * 100) : 0}%`} sub="of shop revenue" />
              </div>
              <div>
                <p className="text-[13px] font-semibold mb-1.5" style={{ color: INK }}>Sales with it <span className="font-normal" style={{ color: MUTED }}>· {productSales.length}</span></p>
                <div className="flex flex-col" style={{ maxHeight: 300, overflowY: 'auto' }}>
                  {productSales.map((s) => {
                    const line = s.items.find((i) => i.productId === openProduct.productId)!;
                    return (
                      <button key={s.id} type="button" onClick={() => { setOpenProduct(null); setOpenSale(s); }}
                        className="flex items-center gap-3 py-2 px-1 text-left text-[13px] rounded-lg hover:bg-white/[0.04]" style={{ borderBottom: ROW_LINE }}>
                        <span className="w-[104px] flex-none tabular-nums text-[12.5px]" style={{ color: MUTED }}>{stamp(s.createdAt)}</span>
                        <span className="flex-1 min-w-0 truncate" style={{ color: 'var(--color-text-secondary)' }}>{whoLine(s)}</span>
                        <span className="tabular-nums" style={{ color: INK }}>{line.qty} × {formatCurrency(line.unitPrice)}</span>
                        <ChevronRight size={15} style={{ color: MUTED }} />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}
      </FloatingWindow>
    </div>
  );
}
