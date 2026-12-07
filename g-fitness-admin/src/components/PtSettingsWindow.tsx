import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Handshake, Settings2, Soup, Users, type LucideIcon } from 'lucide-react';
import FloatingWindow from './ui/FloatingWindow';
import CoachingSettings from './CoachingSettings';
import SmallGroupSettings from './SmallGroupSettings';
import MealSettings from './MealSettings';
import BookingApproval from './BookingApproval';
import BookingRulesSettings from './BookingRulesSettings';

const TABS: { id: 'coaching' | 'groups' | 'meals' | 'bookings'; label: string; blurb: string; icon: LucideIcon; settings: string }[] = [
  { id: 'coaching', label: 'Coaching', blurb: 'Lengths, who is paid, freezes', icon: Handshake, settings: 'coaching' },
  { id: 'groups', label: 'Small groups', blurb: '2 to 4 people in a session', icon: Users, settings: 'coaching' },
  { id: 'meals', label: 'Meal plans', blurb: 'What coaches may write', icon: Soup, settings: 'coaching' },
  { id: 'bookings', label: 'Approval and marking', blurb: 'Who decides, who marks', icon: CalendarCheck, settings: 'bookings' },
];

/**
 * Personal training's settings without leaving the page (owner, 2026-12-08): the parts on a rail, one at a time.
 * The same parts as Settings (each saves the moment it changes), so the two places cannot disagree. `.att` gives
 * the window the page's tokens, since it portals outside the page.
 */
export default function PtSettingsWindow({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('coaching');
  const cur = TABS.find((t) => t.id === tab)!;
  return (
    <FloatingWindow open={open} onClose={onClose} title="Personal training settings" icon={Settings2} width={1000} data-pt-settings>
      <div className="att pts">
        <nav className="pts-rail" aria-label="Settings parts">
          {TABS.map((t) => (
            <button key={t.id} type="button" className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)} data-pt-settings-tab={t.id}>
              <t.icon size={16} /><span><b>{t.label}</b><small>{t.blurb}</small></span>
            </button>
          ))}
          <div className="pts-foot">
            <span>Changes save as you make them and apply to the next booking.</span>
            <Link to={`/settings?tab=${cur.settings}`} onClick={onClose}>Open in Settings</Link>
          </div>
        </nav>
        <div className="pts-body">
          {tab === 'coaching' && <CoachingSettings />}
          {tab === 'groups' && <SmallGroupSettings />}
          {tab === 'meals' && <MealSettings />}
          {tab === 'bookings' && <><BookingApproval /><div style={{ height: 22 }} /><BookingRulesSettings /></>}
        </div>
      </div>
    </FloatingWindow>
  );
}
