import { useEffect, useState, type ReactNode } from 'react';
import { doorExtras, saveDoorExtras, type DoorExtras } from '../lib/api/doorExtras';
import { showToast } from '../utils/toast';

export function SettingRow({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="a-setting"><div className="t"><b>{title}</b><small>{hint}</small></div>
      <div role="group" aria-label={title} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{children}</div></div>
  );
}

/** One chip per choice of a 0295 rule; the owner's saves, the desk only reads (the server refuses). */
// eslint-disable-next-line react-refresh/only-export-components -- shared with MemberHoursSettings; only hot reload in development is affected
export function useDoorExtras() {
  const [rules, setRules] = useState<DoorExtras | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { void (async () => setRules(await doorExtras()))(); }, []);
  const chip = <K extends keyof DoorExtras>(key: K, value: DoorExtras[K], label: string, said: string) => rules && (
    <button type="button" className={`a-chip${rules[key] === value ? ' v' : ''}`} aria-pressed={rules[key] === value} disabled={saving}
      data-door-rule={`${String(key)}:${String(value)}`} onClick={() => void (async () => {
        const before = rules;
        setRules({ ...rules, [key]: value });
        setSaving(true);
        try { await saveDoorExtras({ [key]: value } as Partial<DoorExtras>); showToast(said, 'success'); }
        catch (e) { setRules(before); showToast(e instanceof Error ? e.message : 'Could not save that', 'error'); }
        finally { setSaving(false); }
      })()}>{label}</button>
  );
  return { rules, chip };
}

/** Drop-in classes (0295), in Settings → Bookings. Renders nothing before 0295. */
export default function DropInSettings() {
  const { rules, chip } = useDoorExtras();
  if (!rules) return null;
  return (
    <div data-dropin-settings>
      <SettingRow title="Classes" hint="drop-in classes have nothing to book: a check-in near the class counts for it">
        {chip('class_dropin', 'per_class', 'Each class is booked or drop-in', 'Each class says whether it is booked or drop-in')}
        {chip('class_dropin', 'all', 'Every class is drop-in', 'Every class is drop-in: nothing to book')}
      </SettingRow>
      <SettingRow title="A full drop-in class" hint="when as many people came as the class has room for">
        {chip('dropin_full', 'count', 'Only show the count', 'A full drop-in class only shows the count')}
        {chip('dropin_full', 'refuse', 'Turn people away', 'The door turns people away once a drop-in class is full')}
      </SettingRow>
    </div>
  );
}
