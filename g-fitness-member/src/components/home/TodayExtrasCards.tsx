import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Coins, CaretRight, Storefront } from '@phosphor-icons/react';
import { getBalance } from '../../lib/api/points';
import { getCurrentMemberId } from '../../services/bookingService';
import { useLiveData } from '../../hooks/useLiveData';
import { supabase } from '../../lib/supabaseClient';
import { dateLocale, useLanguage } from '../../lib/i18n';

export function TodayDateLine({ showPoints }: { showPoints: boolean }) {
  const lang = useLanguage();
  const now = new Date();
  return <div className="today-date-line" data-today-date>
    <h1><strong>{now.toLocaleDateString(dateLocale(lang), { weekday: 'long' })}</strong><span>{now.toLocaleDateString(lang === 'fil' ? 'fil-PH' : 'en-GB', { day: 'numeric', month: 'long' })}</span></h1>
    {showPoints && <TodayPoints />}
  </div>;
}

export function TodayPoints() {
  const navigate = useNavigate();
  const [balance, setBalance] = useState<number | null | undefined>(undefined);
  const load = useCallback(async () => {
    try { const id = await getCurrentMemberId(); setBalance(id ? await getBalance(id) : null); }
    catch { setBalance(null); }
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  useLiveData(load);
  return <button type="button" className="member-header-points" aria-label={`${balance == null ? 'Points unavailable' : `${balance.toLocaleString()} points`}. Open Rewards`} onClick={() => navigate('/member/rewards')}>
    <Coins size={16} weight="duotone" aria-hidden="true" />
    <strong>{balance == null ? '—' : balance.toLocaleString()}</strong>
  </button>;
}

interface ShopItem { id: string; name: string; price: number; photo_url: string | null; availability: string }
export function TodayShopPreview() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ShopItem[] | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data, error } = await supabase.rpc('shop_catalog');
      if (alive) setItems(error ? null : (data ?? []) as ShopItem[]);
    })();
    return () => { alive = false; };
  }, []);
  // From your gym (owner, 2026-12-05): the front desk counter, a row per item with its price at the end.
  const peso = (n: number) => `₱${n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0 })}`;
  return <div className="fyg-shop" aria-label="Gym shop">
    {items === undefined ? <p className="fyg-note">Loading the shop…</p> : items === null ? <p className="fyg-note">The shop could not be loaded. Open the shop to try again.</p> : !items.length ? <p className="fyg-note">Nothing listed yet. Ask at the front desk what is available.</p> : <ul>{items.slice(0, 4).map(item => <li key={item.id}><button type="button" onClick={() => navigate('/member/shop')}>
      <span className="fyg-shop-photo">{item.photo_url ? <img src={item.photo_url} alt="" loading="lazy" /> : <Storefront size={22} weight="duotone" />}</span>
      <span className="fyg-shop-name"><strong>{item.name}</strong>{item.availability === 'sold_out' && <small>Sold out</small>}</span>
      <span className="fyg-shop-price">{peso(Number(item.price))}</span>
    </button></li>)}</ul>}
    <div className="fyg-shop-foot"><p className="fyg-note">Pay at the front desk.</p><button type="button" className="fyg-link" onClick={() => navigate('/member/shop')}>View shop<CaretRight size={13} weight="bold" aria-hidden="true" /></button></div>
  </div>;
}
