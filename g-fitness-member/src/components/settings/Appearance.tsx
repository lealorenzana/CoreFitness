import { useEffect, useState } from 'react';
import { Check } from '@phosphor-icons/react';
import { Chip } from '../ui/noc';
import { colorModeChoice, onColorMode, setColorMode, type ColorMode } from '../../lib/colorMode';

/**
 * Light, dark, or the phone's own setting (0234) — saved on the account, so it
 * follows the person to a new phone. Changes the app at once.
 */
export default function Appearance({ enhanced = false }: { enhanced?: boolean }) {
  const [mode, setMode] = useState<ColorMode>(colorModeChoice());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const choose = async (next: ColorMode) => {
    if (busy || next === mode && !err) return;
    setBusy(true);
    setErr(null);
    try { setErr(await setColorMode(next)); }
    catch { setErr('Could not save your appearance. Please try again.'); }
    finally { setBusy(false); }
  };
  useEffect(() => onColorMode(setMode), []);
  if (!enhanced) return (
    <section data-appearance>
      <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', marginTop: 18 }}>Appearance</p>
      <div className="flex" style={{ gap: 8, marginTop: 10 }}>
        {([['system', 'Same as my phone'], ['light', 'Light'], ['dark', 'Dark']] as [ColorMode, string][]).map(([m, label]) => (
          <Chip key={m} label={label} on={mode === m} onClick={() => void choose(m)} />
        ))}
      </div>
      <p role={err ? 'alert' : undefined} style={{ fontSize: 12, marginTop: 8, lineHeight: 1.5, color: 'var(--color-text-muted)' }}>
        {err ?? 'Saved on your account. It follows you to any phone you sign in on.'}
      </p>
    </section>
  );
  return (
    <section data-appearance>
      <h2 style={{ fontSize: 15, fontWeight: 650, color: 'var(--color-text-primary)' }}>Appearance</h2>
      <p className="account-copy">Choose how the app looks. Your preview applies straight away.</p>
      <fieldset className="account-choices account-mode-choices" aria-label="Appearance" aria-busy={busy}>
        {([['system', 'Phone'], ['light', 'Light'], ['dark', 'Dark']] as [ColorMode, string][]).map(([m, label]) => (
          <label key={m} className="account-choice" data-mode-choice={m}>
            <input type="radio" name="account-appearance" value={m} checked={mode === m} disabled={busy} onChange={() => void choose(m)} aria-label={m === 'system' ? 'Same as my phone' : label} />
            <span className="account-mode-preview" aria-hidden="true"><i /><i /><i /></span>
            <span className="account-choice-head">{label}{mode === m && <Check size={14} weight="bold" aria-hidden />}</span>
          </label>
        ))}
      </fieldset>
      <p className={err ? 'account-error' : 'account-caption'} role={err ? 'alert' : 'status'} style={{ marginTop: 10 }}>
        {err ? `Preview applied, but not saved. ${err}` : busy ? 'Saving appearance…' : mode === 'system' ? 'Matches your phone preference. This choice follows your account.' : 'This choice follows your account to any phone you sign in on.'}
      </p>
      {err && <button type="button" className="account-text-link" disabled={busy} onClick={() => void choose(mode)}>Retry saving appearance</button>}
    </section>
  );
}
