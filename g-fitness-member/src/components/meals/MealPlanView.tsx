import { SectionHead } from '../ui/noc';
import { dayTotals, type MealDay } from '../../lib/api/mealPlans';
import { useT } from '../../lib/i18n';

/** A meal plan, read only: each day, its meals, and (when the gym allows numbers) the day's totals. */
export default function MealPlanView({ days, note, numbers }: { days: MealDay[]; note: string | null; numbers: boolean }) {
  const t = useT();
  return (
    <div className="flex flex-col" style={{ gap: 18 }} data-meal-plan-view>
      {days.map((d) => {
        const tot = numbers ? dayTotals(d) : null;
        return (
          <section key={d.day} aria-label={d.day} data-meal-day={d.day}>
            <SectionHead title={d.day} meta={tot ? `${tot.kcal} kcal · ${tot.protein} g protein · ${tot.carbs} g carbs · ${tot.fat} g fat` : undefined} />
            {d.meals.map((m, i) => (
              <div key={i} style={{ padding: '9px 0', borderBottom: i === d.meals.length - 1 ? undefined : '1px solid var(--color-separator)' }}>
                <p style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-primary-300)' }}>{m.slot}</p>
                <p style={{ fontSize: 14, lineHeight: 1.5, marginTop: 2, color: 'var(--color-text-primary)', whiteSpace: 'pre-line' }}>{m.text}</p>
                {numbers && (m.kcal != null || m.protein != null) && (
                  <p style={{ fontSize: 12, marginTop: 2, color: 'var(--color-text-muted)' }}>
                    {[m.kcal != null && `${m.kcal} kcal`, m.protein != null && `${m.protein} g protein`, m.carbs != null && `${m.carbs} g carbs`, m.fat != null && `${m.fat} g fat`].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
            ))}
          </section>
        );
      })}
      {note && <p style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--color-text-secondary)', whiteSpace: 'pre-line' }}>{note}</p>}
      <p style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }} data-meal-disclaimer>
        {t('Your coach’s guidance, not medical advice. If you have a health condition, an allergy or an injury, check with a doctor or a dietitian first.')}
      </p>
    </div>
  );
}
