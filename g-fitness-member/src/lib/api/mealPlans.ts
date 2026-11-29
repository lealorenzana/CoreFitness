import { supabase } from '../supabaseClient';

/** Coach meal plans (0298). Numbers (kcal and grams) exist only when the gym allows them. */
export interface Meal { slot: string; text: string; kcal?: number; protein?: number; carbs?: number; fat?: number }
export interface MealDay { day: string; meals: Meal[] }
export interface MyMealPlan { days: MealDay[]; note: string | null; updated_at: string; coach: string | null; numbers: boolean }
export interface TraineeMealPlan { can_edit: boolean; numbers: boolean; plan: { days: MealDay[]; note: string | null; updated_at: string } | null }
export interface MealTemplate { id: string; name: string; days: MealDay[]; note: string | null }

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message, { cause: e }); };

/** Null with meal plans off, no plan, or before 0298. */
export async function myMealPlan(): Promise<MyMealPlan | null> {
  const { data, error } = await supabase.rpc('my_meal_plan');
  return error ? null : (data as MyMealPlan | null);
}
/** Null unless the caller is this member's package coach and meal plans are on. */
export async function traineeMealPlan(memberId: string): Promise<TraineeMealPlan | null> {
  const { data, error } = await supabase.rpc('trainee_meal_plan', { p_member: memberId });
  return error ? null : (data as TraineeMealPlan | null);
}
export async function saveMealPlan(memberId: string, days: MealDay[], note: string | null): Promise<void> {
  const { error } = await supabase.rpc('save_meal_plan', { p_member: memberId, p_days: days, p_note: note }); fail(error);
}
export async function deleteMealPlan(memberId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_meal_plan', { p_member: memberId }); fail(error);
}
export async function mealTemplates(): Promise<MealTemplate[]> {
  const { data, error } = await supabase.rpc('meal_settings');
  if (error) return [];
  return ((data as { templates?: MealTemplate[] } | null)?.templates) ?? [];
}

/** A day's totals, from the figures the coach typed (never computed from the words). */
export function dayTotals(d: MealDay): { kcal: number; protein: number; carbs: number; fat: number } | null {
  const has = d.meals.some((m) => m.kcal != null || m.protein != null || m.carbs != null || m.fat != null);
  if (!has) return null;
  return d.meals.reduce((t, m) => ({ kcal: t.kcal + (m.kcal ?? 0), protein: t.protein + (m.protein ?? 0), carbs: t.carbs + (m.carbs ?? 0), fat: t.fat + (m.fat ?? 0) }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 });
}
