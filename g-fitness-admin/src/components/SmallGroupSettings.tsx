import { useEffect, useState } from 'react';
import { SettingRow } from './DropInSettings';
import { groupRules, type GroupRules } from '../lib/api/smallGroups';
import { supabase } from '../lib/supabaseClient';
import { showToast } from '../utils/toast';
import { RD_INPUT, RD_INPUT_STYLE } from './ui/rdTokens';

/**
 * Small groups (0296), in Settings → Personal training: off at every gym; the most people in one session; who
 * pays what; whether members may join an open group themselves; the usual price of a group session. Renders
 * nothing before 0296. The owner saves; the desk only reads (the server refuses).
 */
export default function SmallGroupSettings() {
  const [rules, setRules] = useState<GroupRules | null>(null);
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { void (async () => { const r = await groupRules(); setRules(r); setPrice(r?.price != null ? String(r.price) : ''); })(); }, []);
  if (!rules) return null;

  const save = async (patch: Record<string, unknown>, said: string, next: GroupRules) => {
    const before = rules;
    setRules(next);
    setSaving(true);
    try {
      const { error } = await supabase.rpc('set_small_group_settings', { p: patch });
      if (error) throw new Error(error.message, { cause: error });
      showToast(said, 'success');
    } catch (e) { setRules(before); showToast(e instanceof Error ? e.message : 'Could not save that', 'error'); }
    finally { setSaving(false); }
  };
  const chip = <K extends keyof GroupRules>(key: K, value: GroupRules[K], label: string, said: string) => (
    <button type="button" className={`a-chip${rules[key] === value ? ' v' : ''}`} aria-pressed={rules[key] === value} disabled={saving}
      data-group-rule={`${String(key)}:${String(value)}`} onClick={() => void save({ [key]: value }, said, { ...rules, [key]: value })}>{label}</button>
  );

  return (
    <div data-small-group-settings>
      <SettingRow title="Small groups" hint="2 to 4 people in one coaching session, made by the coach or the desk">
        {chip('on', false, 'Off', 'Small groups are off')}
        {chip('on', true, 'On', 'Coaches and the desk can make small groups')}
      </SettingRow>
      {rules.on && (<>
        <SettingRow title="The most in one session" hint="people, the one who booked it included">
          {chip('max', 2, '2', 'Up to 2 in a group')}
          {chip('max', 3, '3', 'Up to 3 in a group')}
          {chip('max', 4, '4', 'Up to 4 in a group')}
        </SettingRow>
        <SettingRow title="Who pays what" hint="what each person sees they owe">
          {chip('pay', 'split', 'Split the price', 'The price is split between everyone')}
          {chip('pay', 'each_full', 'Each pays in full', 'Each person pays the full price')}
          {chip('pay', 'one_payer', 'One pays for all', 'The person who booked pays for everyone')}
        </SettingRow>
        <SettingRow title="Joining" hint="who can put a member in a group">
          {chip('join', 'staff', 'The coach or desk adds them', 'Only the coach or the desk adds people')}
          {chip('join', 'members', 'Members can join open groups', 'Members can join an open group themselves')}
        </SettingRow>
        <SettingRow title="Usual price of a group session" hint="a coach or the desk can change it per session; leave empty for no price">
          <input inputMode="decimal" value={price} placeholder="No price" aria-label="Usual price of a group session" style={{ ...RD_INPUT_STYLE, width: 130 }} className={RD_INPUT}
            onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ''))}
            onBlur={() => { const v = price === '' ? null : Number(price); if (v !== rules.price) void save({ price: price === '' ? '' : v }, 'Usual price saved', { ...rules, price: v }); }} />
        </SettingRow>
      </>)}
    </div>
  );
}
