import { useEffect, useState } from 'react';
import { Page, PageTitle } from '../components/ui/page';
import { SkeletonList } from '../components/ui/Skeleton';
import MealPlanView from '../components/meals/MealPlanView';
import { myMealPlan, type MyMealPlan } from '../lib/api/mealPlans';
import { useT } from '../lib/i18n';

/** The member's meal plan from their package coach (0298). Reached from the Coach tab only when one exists. */
export default function MealPlan() {
  const t = useT();
  const [plan, setPlan] = useState<MyMealPlan | null | undefined>(undefined);
  useEffect(() => { void (async () => setPlan(await myMealPlan()))(); }, []);
  return (
    <Page>
      <PageTitle back fallback="/member/book-class?tab=coach" title={t('Your meal plan')}
        subtitle={plan ? `${t('From')} ${plan.coach ?? t('your coach')} · ${new Date(plan.updated_at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}` : undefined} />
      {plan === undefined ? <SkeletonList count={3} />
        : plan === null ? <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{t('Your coach has not written you a meal plan.')}</p>
        : <MealPlanView days={plan.days} note={plan.note} numbers={plan.numbers} />}
    </Page>
  );
}
