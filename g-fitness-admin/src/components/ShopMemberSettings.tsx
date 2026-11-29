import { useCallback, useEffect, useState } from 'react';
import { SettingRow } from './DropInSettings';
import { supabase } from '../lib/supabaseClient';
import { showToast } from '../utils/toast';

type Mode = 'showcase' | 'reserve' | 'pay';
interface S { on: boolean; mode: Mode; hold_hours: number; cancel_paid: boolean; coach_picks: boolean; paymongo: boolean; transfer: boolean }
const HOURS = [2, 6, 12, 24, 48, 72];

/**
 * Settings → Shop for members (0299): how members buy from the app. The switch itself is What you run (Shop in the
 * member app, under The shop). Renders nothing before 0299. The owner saves; the desk reads (the server refuses).
 */
export default function ShopMemberSettings() {
  const [s, setS] = useState<S | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('shop_settings');
    setS(error ? null : (data as S | null));
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (!s) return null;

  const save = async (patch: Partial<S>, said: string) => {
    const n = { ...s, ...patch };
    setBusy(true);
    const { error } = await supabase.rpc('set_shop_settings', { p_mode: n.mode, p_hold_hours: n.hold_hours, p_cancel_paid: n.cancel_paid, p_coach_picks: n.coach_picks });
    setBusy(false);
    if (error) { showToast(error.message, 'error'); return; }
    showToast(said, 'success'); await load();
  };
  const chip = <T,>(cur: T, v: T, label: string, said: string, patch: Partial<S>, key: string) => (
    <button key={label} type="button" className={`a-chip${cur === v ? ' v' : ''}`} aria-pressed={cur === v} disabled={busy} data-shop-setting={key}
      onClick={() => void save(patch, said)}>{label}</button>
  );
  const noWayToPay = s.mode === 'pay' && !s.paymongo && !s.transfer;

  return (
    <div data-shop-member-settings>
      <p className="a-sub" style={{ marginBottom: 8 }}>
        {s.on ? 'Members see your shop in the app. Pick up is always at the desk, and stock and sales change only once a payment is confirmed.'
          : 'Members do not see your shop. Turn on “Shop in the member app” in Your app → What you run.'}
      </p>
      <SettingRow title="How members buy" hint="menu only: they see products and pay at the desk; reserve: the desk holds it and they pay at pick up; pay in the app: PayMongo or your own QR, then pick up">
        {chip(s.mode, 'showcase', 'Menu only', 'Members see the menu and pay at the desk', { mode: 'showcase' }, 'mode-showcase')}
        {chip(s.mode, 'reserve', 'Reserve', 'Members can reserve, the desk holds it', { mode: 'reserve' }, 'mode-reserve')}
        {chip(s.mode, 'pay', 'Pay in the app', 'Members can pay in the app', { mode: 'pay' }, 'mode-pay')}
      </SettingRow>
      {noWayToPay && (
        <p className="a-sub" style={{ color: 'var(--amber-text, #FBBF24)', margin: '4px 0 8px' }} data-shop-no-pay>
          No way to pay in the app is set up yet. Connect PayMongo in Your app, or add your GCash, Maya or bank QR in Online payments.
        </p>
      )}
      {s.mode !== 'showcase' && (
        <SettingRow title="Hold an order for" hint="a reserved order, or one not yet paid by PayMongo, goes back on the shelf after this">
          {HOURS.map((h) => chip(s.hold_hours, h, h < 24 || h % 24 ? `${h} hours` : h === 24 ? '1 day' : `${h / 24} days`,
            `Orders are held for ${h} hours`, { hold_hours: h }, `hold-${h}`))}
        </SettingRow>
      )}
      {s.mode === 'pay' && (
        <SettingRow title="A member cancels a paid order" hint="before pick up; when allowed, the member asks and the desk refunds it in Shop → Orders">
          {chip(s.cancel_paid, false, 'Only at the desk', 'Paid orders are cancelled at the desk', { cancel_paid: false }, 'cancel-no')}
          {chip(s.cancel_paid, true, 'Allowed', 'Members can cancel a paid order', { cancel_paid: true }, 'cancel-yes')}
        </SettingRow>
      )}
      <SettingRow title="Your coach recommends" hint="a member's package coach can pick products for them; no commission is paid">
        {chip(s.coach_picks, false, 'Off', 'Coaches do not recommend products', { coach_picks: false }, 'picks-off')}
        {chip(s.coach_picks, true, 'On', 'Package coaches can recommend products', { coach_picks: true }, 'picks-on')}
      </SettingRow>
    </div>
  );
}
