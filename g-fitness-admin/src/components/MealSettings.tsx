import { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import Modal from './ui/Modal';
import { RdButton, RdField } from './ui/rd';
import { RD_INPUT, RD_INPUT_STYLE } from './ui/rdTokens';
import { SettingRow } from './DropInSettings';
import { supabase } from '../lib/supabaseClient';
import { showToast } from '../utils/toast';

interface Meal { slot: string; text: string }
interface Day { day: string; meals: Meal[] }
interface Template { id: string; name: string; days: Day[]; note: string | null }
interface Settings { on: boolean; numbers: boolean; templates: Template[]; plans: { member_id: string; member: string; coach: string | null; updated_at: string }[] | null }
const BLANK: Day[] = [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: '' }, { slot: 'Lunch', text: '' }, { slot: 'Dinner', text: '' }] }];
const MUTED = 'var(--color-text-muted)';

/**
 * Coach meal plans (0298), in Settings → Personal training. The switch itself is What you run (Meal plans from
 * coaches, under Coaches); here: whether plans may carry calorie and macro figures, the gym's templates, and who
 * has a plan. Renders nothing before 0298. The owner changes these; the desk reads.
 */
export default function MealSettings() {
  const [s, setS] = useState<Settings | null>(null);
  const [edit, setEdit] = useState<{ id: string | null; name: string; days: Day[]; note: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('meal_settings');
    // Nothing unless it is the 0298 shape: a reply without its lists rendered a crash, not "nothing".
    const ok = !error && data && Array.isArray((data as Settings).templates);
    setS(ok ? (data as Settings) : null);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (!s) return null;

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, said: string) => {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { showToast(error.message, 'error'); return false; }
    showToast(said, 'success'); await load(); return true;
  };
  const setMeal = (di: number, mi: number, patch: Partial<Meal>) => edit && setEdit({ ...edit,
    days: edit.days.map((d, i) => i !== di ? d : { ...d, meals: d.meals.map((m, j) => j !== mi ? m : { ...m, ...patch }) }) });
  const chip = (on: boolean) => ({ height: 34, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 600,
    ...(on ? { background: 'color-mix(in srgb, var(--color-primary) 22%, transparent)', color: 'var(--color-text-primary)', border: '1px solid color-mix(in srgb, var(--color-primary) 70%, transparent)' }
      : { color: 'var(--color-text-secondary)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.12)' }) });

  return (
    <div data-meal-settings>
      <p className="a-sub" style={{ marginBottom: 8 }}>
        {s.on ? 'Meal plans are on: a member’s package coach can write them a plan if they choose.' : 'Meal plans are off. Turn on “Meal plans from coaches” in Your app → What you run.'}
      </p>
      <SettingRow title="Calories and macros" hint="off: meals in plain words and portions; on: the coach may add calories and grams, and the app adds up each day (the gym is responsible for that advice)">
        {([[false, 'Words only'], [true, 'Allow figures']] as const).map(([v, l]) => (
          <button key={l} type="button" className={`a-chip${s.numbers === v ? ' v' : ''}`} aria-pressed={s.numbers === v} disabled={busy} data-meal-numbers={String(v)}
            onClick={() => void run(() => supabase.rpc('set_meal_numbers', { p_on: v }), v ? 'Coaches may add calories and grams' : 'Meal plans are in words only')}>{l}</button>
        ))}
      </SettingRow>
      <div className="flex items-center justify-between mt-4 mb-2">
        <b className="text-[14px]" style={{ color: 'var(--color-text-primary)' }}>The gym&rsquo;s templates</b>
        <RdButton size="sm" variant="primary" icon={Plus} onClick={() => setEdit({ id: null, name: '', days: BLANK, note: '' })} data-add-meal-template>Add a template</RdButton>
      </div>
      {s.templates.length === 0 ? <p className="a-sub">None yet. A coach can start from one instead of a blank plan.</p> : s.templates.map((t) => (
        <div key={t.id} className="a-setting" data-meal-template={t.name}>
          <div className="t"><b>{t.name}</b><small>{t.days.length} day{t.days.length === 1 ? '' : 's'}, {t.days.reduce((n, d) => n + d.meals.length, 0)} meals</small></div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="a-chip" aria-label={`Edit ${t.name}`} onClick={() => setEdit({ id: t.id, name: t.name, days: t.days, note: t.note ?? '' })}><Pencil size={13} /></button>
            <button type="button" className="a-chip" aria-label={`Delete ${t.name}`} disabled={busy} onClick={() => void run(() => supabase.rpc('delete_meal_template', { p_id: t.id }), 'Template deleted')}><Trash2 size={13} /></button>
          </div>
        </div>
      ))}
      {s.plans && (<>
        <b className="block text-[14px] mt-4 mb-2" style={{ color: 'var(--color-text-primary)' }}>Who has a plan</b>
        {s.plans.length === 0 ? <p className="a-sub">No member has a meal plan yet.</p> : (
          <div className="flex flex-col gap-1" data-meal-plans style={{ maxHeight: 220, overflowY: 'auto' }}>
            {s.plans.map((p) => <p key={p.member_id} className="text-[13px]" style={{ color: 'var(--color-text-primary)' }}>{p.member} <span style={{ color: MUTED }}>from {p.coach ?? 'a coach'}, {new Date(p.updated_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}</span></p>)}
          </div>
        )}
      </>)}

      <Modal isOpen={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit a meal template' : 'Add a meal template'} subtitle="Coaches start from it, then change it for their member." hideFooter size="lg">
        {edit && (
          <div className="flex flex-col gap-3" data-meal-template-form style={{ maxHeight: '64vh', overflowY: 'auto' }}>
            <RdField label="Name"><input value={edit.name} maxLength={60} aria-label="Name" placeholder="Lean and simple" className={RD_INPUT} style={RD_INPUT_STYLE} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></RdField>
            {edit.days.map((d, di) => (
              <div key={di} className="flex flex-col gap-2">
                <input value={d.day} maxLength={30} aria-label="Day" className={RD_INPUT} style={RD_INPUT_STYLE} onChange={(e) => setEdit({ ...edit, days: edit.days.map((x, i) => i === di ? { ...x, day: e.target.value } : x) })} />
                {d.meals.map((m, mi) => (
                  <div key={mi} className="grid gap-2" style={{ gridTemplateColumns: '140px minmax(0, 1fr)' }}>
                    <input value={m.slot} maxLength={30} aria-label="Meal" className={RD_INPUT} style={RD_INPUT_STYLE} onChange={(e) => setMeal(di, mi, { slot: e.target.value })} />
                    <input value={m.text} maxLength={400} aria-label="What to eat" placeholder="A palm of chicken, a cup of rice" className={RD_INPUT} style={RD_INPUT_STYLE} onChange={(e) => setMeal(di, mi, { text: e.target.value })} />
                  </div>
                ))}
                <div className="flex gap-2">
                  {d.meals.length < 8 && <button type="button" style={chip(false)} onClick={() => setEdit({ ...edit, days: edit.days.map((x, i) => i !== di ? x : { ...x, meals: [...x.meals, { slot: 'Snack', text: '' }] }) })}>Add a meal</button>}
                  {edit.days.length > 1 && <button type="button" style={chip(false)} onClick={() => setEdit({ ...edit, days: edit.days.filter((_, i) => i !== di) })}>Remove this day</button>}
                </div>
              </div>
            ))}
            {edit.days.length < 7 && <button type="button" style={{ ...chip(false), alignSelf: 'flex-start' }} onClick={() => setEdit({ ...edit, days: [...edit.days, { day: 'Monday', meals: [{ slot: 'Breakfast', text: '' }] }] })}>Add a day</button>}
            <RdField label="A note (optional)"><input value={edit.note} maxLength={600} aria-label="A note" className={RD_INPUT} style={RD_INPUT_STYLE} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></RdField>
            <div className="flex justify-end gap-2">
              <RdButton variant="ghost" onClick={() => setEdit(null)}>Cancel</RdButton>
              <RdButton variant="primary" disabled={busy || !edit.name.trim()} data-save-meal-template
                onClick={() => void run(() => supabase.rpc('save_meal_template', { p_id: edit.id, p_name: edit.name, p_days: edit.days, p_note: edit.note || null }), 'Template saved').then((ok) => { if (ok) setEdit(null); })}>Save template</RdButton>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
