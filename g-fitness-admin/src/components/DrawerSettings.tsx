import { useEffect, useState, type ReactNode } from 'react';
import { drawerPeople, drawerSettings, saveDrawerSettings, peso, type DrawerRule } from '../lib/api/cash';
import { showToast } from '../utils/toast';

function Row({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="a-setting"><div className="t"><b>{title}</b><small>{hint}</small></div>
      <div role="group" aria-label={title} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>{children}</div></div>
  );
}

/**
 * What happens to the drawer after a close (0318): keep it all, keep a change fund and hand the rest over, or hand
 * all of it over. The hand over is recorded by the close itself, from the count, never from what was expected.
 * Renders nothing before 0318 (or for anyone who cannot read the drawer). The desk sees the rule; only the owner saves.
 */
export default function DrawerSettings() {
  const [rule, setRule] = useState<DrawerRule | null>(null);
  const [people, setPeople] = useState<{ id: string; name: string; role: string }[]>([]);
  const [fund, setFund] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      const [r, ppl] = await Promise.all([drawerSettings(), drawerPeople()]);
      setRule(r);
      setPeople(ppl);
      if (r) setFund(String(r.float || ''));
    })();
  }, []);
  if (!rule) return null;

  const save = async (patch: Partial<DrawerRule>, said: string) => {
    const before = rule;
    const next = { ...rule, ...patch };
    // Picking a hand over with nobody chosen yet starts with the owner, as Take cash out does.
    if (next.after_close !== 'keep' && !next.hand_to) next.hand_to = (people.find((p) => p.role === 'admin') ?? people[0])?.id ?? null;
    setRule(next);
    setSaving(true);
    try { await saveDrawerSettings({ after_close: next.after_close, float: next.float, hand_to: next.hand_to }); showToast(said, 'success'); }
    catch (e) { setRule(before); showToast(e instanceof Error ? e.message : 'Could not save that', 'error'); }
    finally { setSaving(false); }
  };
  const chip = (v: DrawerRule['after_close'], label: string, said: string) => (
    <button type="button" className={`a-chip${rule.after_close === v ? ' v' : ''}`} aria-pressed={rule.after_close === v} disabled={saving}
      data-drawer-rule={v} onClick={() => void save({ after_close: v }, said)}>{label}</button>
  );
  const who = people.find((p) => p.id === rule.hand_to)?.name ?? rule.hand_to_name ?? 'the person picked';

  return (
    <div data-drawer-settings>
      <Row title="After the drawer is closed" hint="what stays in the drawer for tomorrow">
        {chip('keep', 'Keep it all', 'The cash stays in the drawer after a close')}
        {chip('float', 'Keep a change fund', 'A change fund stays; the rest is handed over')}
        {chip('empty', 'Empty it', 'All the cash is handed over after a close')}
      </Row>
      {rule.after_close === 'float' && (
        <form className="a-setting" onSubmit={(e) => {
          e.preventDefault();
          const n = Number(fund);
          if (!Number.isFinite(n) || n < 0) { showToast('Type a change fund of ₱0 or more', 'error'); return; }
          void save({ float: n }, `${peso(n)} stays as the change fund`);
        }}>
          <div className="t"><b>Change fund</b><small>coins and small bills left for tomorrow's change</small></div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end' }}>
            <label className="a-input sm" style={{ width: 120 }}>₱<input value={fund} inputMode="decimal" aria-label="Change fund" data-drawer-fund
              onChange={(e) => setFund(e.target.value.replace(/[^0-9.]/g, '').slice(0, 9))} /></label>
            <button type="submit" className="a-btn violet sm" disabled={saving}>Save</button>
          </div>
        </form>
      )}
      {rule.after_close !== 'keep' && (
        <Row title="Handed to" hint="recorded as Handed over, marked automatic">
          {people.map((p) => (
            <button key={p.id} type="button" className={`a-chip${rule.hand_to === p.id ? ' v' : ''}`} aria-pressed={rule.hand_to === p.id} disabled={saving}
              data-drawer-to={p.id} onClick={() => void save({ hand_to: p.id }, `The cash goes to ${p.name}`)}>{p.name}{p.role === 'admin' ? ' (owner)' : ''}</button>
          ))}
        </Row>
      )}
      <p className="a-sub" style={{ marginTop: 6, whiteSpace: 'normal' }} data-drawer-explain>
        {rule.after_close === 'keep'
          ? 'Everything counted stays in the drawer, and tomorrow starts from it. Cash the owner collects is recorded by hand under Taken out.'
          : `When someone counts and closes the day, ${rule.after_close === 'float' ? `everything above ${peso(rule.float)}` : 'the whole count'} is recorded as handed to ${who}, and tomorrow starts from ${rule.after_close === 'float' ? 'the change fund' : '₱0'}. It uses the count, never the expected amount, so a day that closes by itself at midnight hands nothing over. The owner can undo it under Taken out.`}
      </p>
    </div>
  );
}
