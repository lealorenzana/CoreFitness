import { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { showToast } from '../utils/toast';
import { supabase } from '../lib/supabaseClient';
import CoachingRules from './CoachingRules';
import {
  coachingPrices, getCoachingSettings, MODE_WORDS, packageSingleSessions, saveCoachingSettings, setCoachingPrice, setPackageSingleSessions,
  type CoachingMode, type CoachingSettings as Settings, type FeeMode,
} from '../lib/api/coaching';

// Groups (pick_group) were removed by 0220 — personal training only.
const MODES: CoachingMode[] = ['classes', 'pick_pt', 'desk_assigns', 'coach_invites'];
const LENGTHS = [1, 2, 3, 6, 12];
const FEES: { key: FeeMode; title: string; blurb: string }[] = [
  { key: 'included', title: 'Included in the plan', blurb: 'A member whose plan includes 1-on-1 may have a coach. Nothing extra to pay.' },
  { key: 'gym_priced', title: 'Priced by the gym', blurb: 'You set a price per length. Members pay the gym; the desk confirms it and it is a payment like any other.' },
  { key: 'trainer_direct', title: 'Paid to the coach', blurb: 'Members pay the coach directly and the coach taps Received. You see who has a coach and until when — never the money.' },
];

/**
 * How coaching works at this gym (0181): the ways members get a coach, the
 * lengths offered, and who is paid. Saved as it is changed, through
 * set_coaching_settings(). Shared by Settings → Coaching and the setup wizard.
 * Then the gym's own rules (CoachingRules, 0235).
 * Renders nothing before 0181.
 */
export default function CoachingSettings() {
  const [s, setS] = useState<Settings | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      const [cfg, p] = await Promise.all([getCoachingSettings(), coachingPrices()]);
      setS(cfg);
      setPrices(Object.fromEntries(p.map((r) => [`${r.kind}:${r.months}`, String(r.price)])));
    })();
  }, []);
  if (!s) return null;

  const save = async (next: Settings) => {
    const before = s;
    setS(next);
    setSaving(true);
    try { await saveCoachingSettings(next); showToast('Saved', 'success'); }
    catch (e) { setS(before); showToast(e instanceof Error ? e.message : 'That could not be saved', 'error'); }
    finally { setSaving(false); }
  };
  const savePrice = async (kind: 'pt' | 'group', months: number) => {
    const raw = (prices[`${kind}:${months}`] ?? '').trim();
    try { await setCoachingPrice(kind, months, raw === '' ? null : Number(raw)); showToast('Price saved', 'success'); }
    catch (e) { showToast(e instanceof Error ? e.message : 'That could not be saved', 'error'); }
  };

  const muted = { color: 'var(--color-text-secondary)' };
  const box = (on: boolean) => ({ borderColor: on ? 'var(--color-primary)' : 'var(--color-border)', background: 'var(--color-bg)' });
  const tick = (on: boolean) => on
    ? <Check size={16} style={{ color: 'var(--color-primary)' }} />
    : <span className="block h-4 w-4 rounded border" style={{ borderColor: 'var(--color-border)' }} />;

  return (
    <div className="space-y-6" data-coaching-settings>
      <div data-focus="coach-modes">
        <p className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>How members get a coach</p>
        <p className="text-xs mt-0.5" style={muted}>Turn on as many as your gym does.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {MODES.map((m) => {
            const on = s.modes.includes(m);
            return (
              <button key={m} type="button" role="checkbox" aria-checked={on} disabled={saving} data-coaching-mode={m}
                onClick={() => void save({ ...s, modes: on ? s.modes.filter((x) => x !== m) : [...s.modes, m] })}
                className="flex items-start gap-3 rounded-lg border px-3.5 py-3 text-left" style={box(on)}>
                <span className="mt-0.5 shrink-0">{tick(on)}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>{MODE_WORDS[m].title}</span>
                  <span className="block text-xs mt-0.5" style={muted}>{MODE_WORDS[m].blurb}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Who approves a package (0258; since 0308 a coach's accepted offer too): only when packages can start without the desk. */}
      {(s.modes.includes('pick_pt') || s.modes.includes('coach_invites')) && <CoachingApproval />}
      {/* 0308: while a package runs, single sessions go to its coach unless the owner allows others. */}
      {(s.modes.includes('pick_pt') || s.modes.includes('desk_assigns') || s.modes.includes('coach_invites')) && <PackageSingles />}

      <div>
        <p className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>Lengths members choose from</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {LENGTHS.map((l) => {
            const on = s.lengths.includes(l);
            return (
              <button key={l} type="button" aria-pressed={on} disabled={saving || (on && s.lengths.length === 1)} data-coaching-length={l}
                onClick={() => void save({ ...s, lengths: on ? s.lengths.filter((x) => x !== l) : [...s.lengths, l].sort((a, b) => a - b) })}
                className="h-9 px-3 rounded-lg border text-xs font-semibold" style={{ ...box(on), color: on ? 'var(--color-primary)' : 'var(--color-text-secondary)' }}>
                {l} month{l === 1 ? '' : 's'}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <p className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>Who is paid for coaching</p>
        <div className="mt-2 grid gap-2">
          {FEES.map((f) => {
            const on = s.feeMode === f.key;
            return (
              <button key={f.key} type="button" role="radio" aria-checked={on} disabled={saving} data-fee-mode={f.key}
                onClick={() => { if (!on) void save({ ...s, feeMode: f.key }); }}
                className="flex items-start gap-3 rounded-lg border px-3.5 py-3 text-left" style={box(on)}>
                <span className="mt-0.5 shrink-0">{on ? <Check size={16} style={{ color: 'var(--color-primary)' }} /> : <span className="block h-4 w-4 rounded-full border" style={{ borderColor: 'var(--color-border)' }} />}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>{f.title}</span>
                  <span className="block text-xs mt-0.5" style={muted}>{f.blurb}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {s.feeMode === 'gym_priced' && (
        <div data-coaching-prices>
          <p className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>Your prices (₱)</p>
          <p className="text-xs mt-0.5" style={muted}>Empty means not offered.</p>
          <div className="mt-2 overflow-x-auto">
            <table className="text-xs">
              <thead><tr><th className="text-left pr-3 py-1" style={muted}>Length</th><th className="text-left pr-3" style={muted}>Package</th></tr></thead>
              <tbody>
                {s.lengths.map((m) => (
                  <tr key={m}>
                    <td className="pr-3 py-1" style={{ color: 'var(--color-text-primary)' }}>{m} mo</td>
                    {(['pt'] as const).map((k) => (
                      <td key={k} className="pr-3">
                        <input aria-label={`Package price, ${m} months`} inputMode="decimal"
                          value={prices[`${k}:${m}`] ?? ''} onChange={(e) => setPrices((p) => ({ ...p, [`${k}:${m}`]: e.target.value.replace(/[^0-9.]/g, '') }))}
                          onBlur={() => void savePrice(k, m)}
                          className="w-24 rounded-lg border px-2 py-1.5" style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-primary)' }} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* The gym's own rules (0235): pause on a freeze, the gym's share, coach dues. */}
      <CoachingRules feeMode={s.feeMode} />
    </div>
  );
}

/**
 * May a member on a package also book single sessions with other coaches (0308)? Off by default: while a package
 * runs, the member books its coach or the stand-in, and the database refuses anyone else. The package coach is always
 * allowed. Renders nothing before 0308.
 */
function PackageSingles() {
  const [on, setOn] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void (async () => {
      const { error } = await supabase.rpc('migration_0308_applied');
      setOn(error ? null : await packageSingleSessions());
    })();
  }, []);
  if (on === null) return null;
  const flip = async () => {
    const next = !on;
    setOn(next);
    setSaving(true);
    try { await setPackageSingleSessions(next); showToast('Saved', 'success'); }
    catch (e) { setOn(!next); showToast(e instanceof Error ? e.message : 'That could not be saved', 'error'); }
    finally { setSaving(false); }
  };
  return (
    <div data-package-singles>
      <p className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>Single sessions while on a package</p>
      <button type="button" role="switch" aria-checked={on} disabled={saving} onClick={() => void flip()}
        className="mt-2 flex w-full items-start gap-3 rounded-lg border px-3.5 py-3 text-left"
        style={{ borderColor: on ? 'var(--color-primary)' : 'var(--color-border)', background: 'var(--color-bg)' }}>
        <span className="mt-0.5 shrink-0">{on ? <Check size={16} style={{ color: 'var(--color-primary)' }} />
          : <span className="block h-4 w-4 rounded border" style={{ borderColor: 'var(--color-border)' }} />}</span>
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>Members on a package can also book single sessions with other coaches</span>
          <span className="block text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>
            {on ? 'On: they book their package coach, the stand-in, or any other coach for a single session.'
              : 'Off: while a package runs they book only their package coach or the stand-in.'}
          </span>
        </span>
      </button>
    </div>
  );
}

type Approval = 'coach' | 'desk' | 'coach_desk';
const APPROVALS: { key: Approval; title: string; blurb: string }[] = [
  { key: 'coach', title: 'The coach decides', blurb: 'The coach accepts or declines. A coach’s own offer starts once the member accepts. You see every package on Personal training.' },
  { key: 'desk', title: 'The desk decides', blurb: 'You or the front desk accept or decline on Personal training, offers a coach made included. The coach is told when assigned.' },
  { key: 'coach_desk', title: 'Coach, then desk', blurb: 'The coach says yes first (their own offer counts as a yes), then you or the desk confirm. Only then is the coach assigned. A decline by either is final.' },
];

/**
 * Who approves a member's pick of a coach (0258, gym styles phase 2): the coach, the desk, or the coach then the
 * desk. Saved the moment it is picked. Renders nothing before 0258 is live — a setting nothing reads is a lie.
 */
function CoachingApproval() {
  const [mode, setMode] = useState<Approval | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.rpc('my_coaching_approval');
      if (!error && (data === 'coach' || data === 'desk' || data === 'coach_desk')) setMode(data);
    })();
  }, []);
  if (!mode) return null;
  const pick = async (next: Approval) => {
    const before = mode;
    setMode(next);
    setSaving(true);
    const { error } = await supabase.rpc('set_coaching_approval', { p_mode: next });
    setSaving(false);
    if (error) { setMode(before); showToast(error.message, 'error'); return; }
    showToast('Saved. It applies to the next request.', 'success');
  };
  return (
    <div data-coaching-approval>
      <p className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>Who approves a coaching package</p>
      <p className="text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>When a member asks a coach for a package, or accepts a package a coach offered them. Single 1-on-1 sessions and classes have their own approval setting.</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Who approves a coaching package">
        {APPROVALS.map((a) => {
          const on = mode === a.key;
          return (
            <button key={a.key} type="button" role="radio" aria-checked={on} disabled={saving} data-approval={a.key}
              onClick={() => { if (!on) void pick(a.key); }}
              className="flex items-start gap-3 rounded-lg border px-3.5 py-3 text-left"
              style={{ borderColor: on ? 'var(--color-primary)' : 'var(--color-border)', background: 'var(--color-bg)' }}>
              <span className="mt-0.5 shrink-0">
                {on ? <Check size={16} style={{ color: 'var(--color-primary)' }} />
                  : <span className="block h-4 w-4 rounded-full border" style={{ borderColor: 'var(--color-border)' }} />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>{a.title}</span>
                <span className="block text-xs mt-0.5" style={{ color: 'var(--color-text-secondary)' }}>{a.blurb}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
