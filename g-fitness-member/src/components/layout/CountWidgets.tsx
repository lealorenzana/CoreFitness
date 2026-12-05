import { useEffect, useState } from 'react';
import { Storefront, Wrench, type Icon } from '@phosphor-icons/react';
import { supabase } from '../../lib/supabaseClient';
import { listEquipment } from '../../lib/api/equipment';
import { useT } from '../../lib/i18n';
import { useCycle } from './useCycle';

/**
 * More's half size widgets (owner, 2026-12-05, after phone widget references): one solid tile, the icon, one big
 * real number and one line under it. Shop is the light tile, Equipment the dark one. A failed read shows no number.
 */
function CountWidget({ icon: Glyph, label, count, line, tone, onOpen, current, wide }: {
  icon: Icon; label: string; count: number | null | undefined; line: string; tone: 'light' | 'dark'; onOpen: () => void; current: boolean; wide?: boolean;
}) {
  return (
    <button type="button" data-more-row className="mb-count" data-tone={tone} data-wide={wide || undefined} onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={`${label}${count != null ? `, ${count}` : ''}. ${line}`}>
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Glyph size={15} weight="bold" /></span>{label}</span>
      <strong>{count ?? '·'}</strong>
      <small>{line}</small>
    </button>
  );
}

type ShopItem = { id: string; name: string; price: number; photo: string | null };
const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;

/**
 * Shop shows the gym's own products, one at a time, changing every few seconds (owner, 2026-12-05: a bare "10" read
 * as nothing). Only what is in stock, from the same catalogue the Shop page reads; no photo gets the shop icon.
 */
export function ShopWidget({ onOpen, current, wide }: { onOpen: () => void; current: boolean; wide?: boolean }) {
  const t = useT();
  const [items, setItems] = useState<ShopItem[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data, error } = await supabase.rpc('shop_catalog');
      if (!alive) return;
      if (error) { setItems(null); return; }
      setItems(((data ?? []) as { id: string; name: string; price: number | string; photo_url: string | null; availability: string }[])
        .filter((i) => i.availability !== 'sold_out').slice(0, 8)
        .map((i) => ({ id: i.id, name: i.name, price: Number(i.price), photo: i.photo_url })));
    })();
    return () => { alive = false; };
  }, []);
  const at = useCycle(items?.length ?? 0, 6000);
  const item = items?.[at] ?? null;
  return (
    <button type="button" data-more-row className="mb-count mb-shop" data-tone="light" data-wide={wide || undefined} onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={`${t('Shop')}${items?.length ? `, ${items.length} ${t('in stock')}` : ''}. ${t('Pay at the front desk')}`}>
      <span className="mb-widget-head"><span className="mb-count-icon" aria-hidden="true"><Storefront size={15} weight="bold" /></span>{t('Shop')}</span>
      {item ? <span key={item.id} className="mb-shop-item" aria-hidden="true">
        <span className="mb-shop-photo">{item.photo ? <img src={item.photo} alt="" loading="lazy" /> : <Storefront size={22} weight="fill" />}</span>
        <span className="mb-shop-copy"><b>{item.name}</b><strong>{peso(item.price)}</strong></span>
      </span> : <strong>·</strong>}
      <small>{items === null ? t('Could not load') : items === undefined ? t('Loading') : items.length === 0 ? t('Nothing in stock yet') : t('Pay at the front desk')}</small>
    </button>
  );
}

export function EquipmentWidget({ onOpen, current, wide }: { onOpen: () => void; current: boolean; wide?: boolean }) {
  const t = useT();
  const [items, setItems] = useState<{ total: number; repair: number } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const list = await listEquipment();
      if (alive) setItems(list ? { total: list.reduce((n, i) => n + i.quantity, 0), repair: list.filter((i) => i.status === 'repair').length } : null);
    })();
    return () => { alive = false; };
  }, []);
  return <CountWidget icon={Wrench} label={t('Equipment')} count={items === undefined ? undefined : items?.total ?? null} tone="dark" onOpen={onOpen} current={current} wide={wide}
    line={items === null ? t('Could not load') : items === undefined ? t('Loading') : items.repair > 0 ? `${items.repair} ${t('under repair')}` : t('All working')} />;
}
