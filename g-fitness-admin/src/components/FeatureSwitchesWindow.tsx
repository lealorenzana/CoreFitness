import { useEffect, useState, type ReactNode } from 'react';
import { Lock, Settings2 } from 'lucide-react';
import FloatingWindow from './ui/FloatingWindow';
import SkelRows from './ui/SkelRows';
import { getGymModules, setGymModule, type GymModule } from '../lib/api/gymApp';
import { refreshGymModules } from '../hooks/useGymModules';
import { showToast } from '../utils/toast';

/** A page's own settings window (owner, 2026-12-08): the switches in Your app → What you run that the page
 *  depends on, the same rows, plus anything the page adds below them. Used by Challenges and Rewards. */
export default function FeatureSwitchesWindow({ open, onClose, title, keys, children, ...rest }: {
  open: boolean; onClose: () => void; title: string; keys: string[]; children?: ReactNode;
} & { [k: `data-${string}`]: string | boolean | undefined }) {
  const [mods, setMods] = useState<GymModule[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getGymModules().catch(() => []).then((m) => { if (live) setMods(m); });
    return () => { live = false; };
  }, [open]);
  const flip = async (m: GymModule) => {
    if (m.state === 'not_sold' || m.state === 'parent_off') return;
    try { await setGymModule(m.feature_key, !m.enabled); setMods(await getGymModules()); refreshGymModules(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'That could not be saved', 'error'); }
  };
  const keep = (mods ?? []).filter((m) => keys.includes(m.feature_key));
  return (
    <FloatingWindow open={open} onClose={onClose} title={title} icon={Settings2} width={560} {...rest}>
      <div className="att" style={{ padding: '8px 20px 16px' }}>
        <p className="a-sub" style={{ margin: '6px 0 10px' }}>The same switches as Your app, What you run. Switching off hides it from members; nothing is deleted.</p>
        {mods === null ? <SkelRows label="Loading…" />
          : !keep.length ? <p className="a-sub">The switches could not be loaded: a connection problem, not an empty list.</p>
          : keep.map((m) => {
            const locked = m.state === 'not_sold'; const held = m.state === 'parent_off';
            return (
              <div key={m.feature_key} className="a-setting" style={m.parent_key ? { paddingLeft: 20 } : undefined} data-module={m.feature_key}>
                <div className="t"><b>{m.label}</b><small>{locked ? 'Your Core Fitness plan does not include this.' : held ? 'Off because Points, rewards and challenges is off.' : m.description}</small></div>
                {locked ? <Lock size={15} style={{ color: 'var(--a-muted)' }} aria-label={`${m.label} is not on your plan`} />
                  : <button type="button" className={`a-toggle ${m.enabled ? '' : 'off'}`} disabled={held} onClick={() => void flip(m)}
                      aria-pressed={m.enabled} aria-label={m.enabled ? `Switch off ${m.label}` : `Switch on ${m.label}`} />}
              </div>
            );
          })}
        {children}
      </div>
    </FloatingWindow>
  );
}
