import { useCallback, useEffect, useState } from 'react';
import { NocButton, Chip, SectionHead } from '../ui/noc';
import { Field, TextInput } from '../ui/Field';
import { toast } from '../ui/Toast';
import MealPlanView from './MealPlanView';
import { deleteMealPlan, mealTemplates, saveMealPlan, traineeMealPlan, type MealDay, type MealTemplate, type TraineeMealPlan } from '../../lib/api/mealPlans';

const START: MealDay[] = [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: '' }, { slot: 'Lunch', text: '' }, { slot: 'Dinner', text: '' }] }];
const NUMS = ['kcal', 'protein', 'carbs', 'fat'] as const;

/**
 * The package coach's meal plan editor for one trainee (0298): optional, nothing nags. Start blank or from one of
 * the gym's templates; days of meals; figures only when the gym allows them (the database refuses them otherwise).
 */
export default function MealPlanEditor({ memberId, name }: { memberId: string; name: string }) {
  const [info, setInfo] = useState<TraineeMealPlan | null | undefined>(undefined);
  const [templates, setTemplates] = useState<MealTemplate[]>([]);
  const [days, setDays] = useState<MealDay[] | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [i, t] = await Promise.all([traineeMealPlan(memberId), mealTemplates()]);
    setInfo(i); setTemplates(t); setDays(null);
  }, [memberId]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  if (!info) return null;

  const edit = (d: MealDay[], n: string | null) => { setDays(JSON.parse(JSON.stringify(d))); setNote(n ?? ''); };
  const set = (di: number, mi: number, patch: Record<string, string | number | undefined>) =>
    setDays((all) => all && all.map((d, i) => i !== di ? d : { ...d, meals: d.meals.map((m, j) => j !== mi ? m : { ...m, ...patch }) }));
  const save = async () => {
    if (!days) return;
    setBusy(true);
    try { await saveMealPlan(memberId, days, note.trim() || null); toast.success(`${name.split(' ')[0]} can read the plan now`); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not save the plan'); }
    finally { setBusy(false); }
  };

  if (days) {
    return (
      <div className="flex flex-col" style={{ gap: 14 }} data-meal-editor>
        {days.map((d, di) => (
          <section key={di} className="flex flex-col" style={{ gap: 8 }}>
            <Field label="Day"><TextInput value={d.day} maxLength={30} aria-label="Day"
              onChange={(e) => setDays(days.map((x, i) => i === di ? { ...x, day: e.target.value } : x))} /></Field>
            {d.meals.map((m, mi) => (
              <div key={mi} className="flex flex-col" style={{ gap: 6, padding: 10, borderRadius: 12, border: '1px solid var(--color-hairline)' }} data-meal-row>
                <TextInput value={m.slot} maxLength={30} aria-label="Meal" placeholder="Breakfast" onChange={(e) => set(di, mi, { slot: e.target.value })} />
                <textarea value={m.text} maxLength={400} rows={2} aria-label="What to eat" placeholder="A palm of chicken, a cup of rice, vegetables"
                  onChange={(e) => set(di, mi, { text: e.target.value })}
                  style={{ width: '100%', borderRadius: 10, padding: 10, fontSize: 14, background: 'var(--color-surface)', color: 'var(--color-text-primary)', border: '1px solid var(--color-hairline)' }} />
                {info.numbers && (
                  <div className="grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
                    {NUMS.map((k) => (
                      <TextInput key={k} inputMode="numeric" aria-label={k === 'kcal' ? 'Calories' : `${k} in grams`} placeholder={k === 'kcal' ? 'kcal' : `${k} g`}
                        value={m[k] ?? ''} onChange={(e) => set(di, mi, { [k]: e.target.value === '' ? undefined : Number(e.target.value.replace(/[^0-9]/g, '')) })} />
                    ))}
                  </div>
                )}
                {d.meals.length > 1 && <button type="button" onClick={() => setDays(days.map((x, i) => i !== di ? x : { ...x, meals: x.meals.filter((_, j) => j !== mi) }))}
                  style={{ alignSelf: 'flex-start', fontSize: 12.5, fontWeight: 600, color: 'var(--color-secondary)' }}>Remove meal</button>}
              </div>
            ))}
            <div className="flex flex-wrap" style={{ gap: 8 }}>
              {d.meals.length < 8 && <NocButton variant="ghost" onClick={() => setDays(days.map((x, i) => i !== di ? x : { ...x, meals: [...x.meals, { slot: 'Snack', text: '' }] }))}>Add a meal</NocButton>}
              {days.length > 1 && <NocButton variant="ghost" onClick={() => setDays(days.filter((_, i) => i !== di))}>Remove this day</NocButton>}
            </div>
          </section>
        ))}
        {days.length < 7 && <NocButton variant="ghost" onClick={() => setDays([...days, { day: 'Monday', meals: [{ slot: 'Breakfast', text: '' }] }])}>Add a day</NocButton>}
        <Field label="A note (optional)"><TextInput value={note} maxLength={600} aria-label="A note" onChange={(e) => setNote(e.target.value)} /></Field>
        {!info.numbers && <p style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>This gym&rsquo;s plans carry no calorie, macro or gram figures: say it in portions, like a palm of chicken or a cup of rice.</p>}
        <div className="flex flex-wrap" style={{ gap: 8 }}>
          <NocButton variant="action" disabled={busy} onClick={() => void save()}>Save the plan</NocButton>
          <NocButton variant="ghost" onClick={() => setDays(null)}>Cancel</NocButton>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col" style={{ gap: 14 }} data-meal-coach>
      {info.plan ? (<>
        <MealPlanView days={info.plan.days} note={info.plan.note} numbers={info.numbers} />
        <div className="flex flex-wrap" style={{ gap: 8 }}>
          <NocButton variant="action" onClick={() => edit(info.plan!.days, info.plan!.note)}>Edit the plan</NocButton>
          <NocButton variant="ghost" disabled={busy} onClick={() => void (async () => {
            setBusy(true);
            try { await deleteMealPlan(memberId); toast.success('Plan removed'); await load(); }
            catch (e) { toast.error(e instanceof Error ? e.message : 'Could not remove it'); }
            finally { setBusy(false); }
          })()}>Remove it</NocButton>
        </div>
      </>) : (<>
        <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>
          Optional: write {name.split(' ')[0]} a simple meal plan. They read it in their app as your guidance, not medical advice.
        </p>
        <NocButton variant="action" onClick={() => edit(START, null)}>Write a meal plan</NocButton>
        {templates.length > 0 && (<>
          <SectionHead title="Or start from the gym's" />
          <div className="flex flex-wrap" style={{ gap: 6 }}>
            {templates.map((t) => <Chip key={t.id} label={t.name} onClick={() => edit(t.days, t.note)} />)}
          </div>
        </>)}
      </>)}
    </div>
  );
}
