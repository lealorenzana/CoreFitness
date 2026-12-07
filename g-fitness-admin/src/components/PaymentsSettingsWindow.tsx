import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Banknote, Footprints, Settings2, Smartphone, Tag, Vault, type LucideIcon } from 'lucide-react';
import FloatingWindow from './ui/FloatingWindow';
import DrawerSettings from './DrawerSettings';
import OnlinePaymentsTab from './OnlinePaymentsTab';
import DayPassSettings from './DayPassSettings';
import { RefundPolicyTab } from '../pages/Settings';

const TABS: { id: 'drawer' | 'online' | 'refunds' | 'walkins'; label: string; blurb: string; icon: LucideIcon; settings: string }[] = [
  { id: 'drawer', label: 'Cash drawer', blurb: 'What stays after a close', icon: Vault, settings: 'drawer' },
  { id: 'online', label: 'Online payments', blurb: 'GCash, Maya, bank, paying in the app', icon: Smartphone, settings: 'payments' },
  { id: 'refunds', label: 'Refunds', blurb: 'The minimum and any fee', icon: Banknote, settings: 'refunds' },
  { id: 'walkins', label: 'Walk-ins', blurb: 'Day passes and visit packs', icon: Footprints, settings: 'walk-ins' },
];

/**
 * Payments' settings without leaving the page (owner, 2026-12-08), the same window as Personal training's: the parts
 * on a rail, each the very component Settings shows, so the two places cannot disagree. Plans keep their own page.
 */
export default function PaymentsSettingsWindow({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('drawer');
  const cur = TABS.find((t) => t.id === tab)!;
  return (
    <FloatingWindow open={open} onClose={onClose} title="Payment settings" icon={Settings2} width={1000} data-pay-settings>
      <div className="att pts">
        <nav className="pts-rail" aria-label="Settings parts">
          {TABS.map((t) => (
            <button key={t.id} type="button" className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)} data-pay-settings-tab={t.id}>
              <t.icon size={16} /><span><b>{t.label}</b><small>{t.blurb}</small></span>
            </button>
          ))}
          <Link to="/membership-plans" className="pts-plans" onClick={onClose} data-pay-settings-plans>
            <Tag size={16} /><span><b>Plans and prices</b><small>On their own page</small></span>
          </Link>
          <div className="pts-foot">
            <span>Changes save as you make them.</span>
            <Link to={`/settings?tab=${cur.settings}`} onClick={onClose}>Open in Settings</Link>
          </div>
        </nav>
        <div className="pts-body">
          {tab === 'drawer' && <DrawerSettings />}
          {tab === 'online' && <OnlinePaymentsTab />}
          {tab === 'refunds' && <RefundPolicyTab />}
          {tab === 'walkins' && <DayPassSettings />}
        </div>
      </div>
    </FloatingWindow>
  );
}
