import type { WorkoutSet } from '../../lib/api/workoutSets';
import type { LastSet, RoutineExercise } from '../../lib/api/routines';

export type SetLike = { reps: number | null; weightKg: number | null; durationSeconds: number | null };

export function describeSet(s: SetLike): string {
  if (s.durationSeconds != null) return `${s.durationSeconds} s`;
  return s.weightKg != null ? `${s.weightKg} kg × ${s.reps ?? 0}` : `${s.reps ?? 0} reps`;
}

/**
 * Did this set beat the same set last time? Weighted sets compare an estimated
 * one-rep max (Epley: kg × (1 + reps/30)), so 62.5 × 5 does not "beat" 60 × 10;
 * bodyweight sets compare reps, timed sets seconds. Nothing is stored — it is
 * worked out from last session's sets (member_last_sets) every time.
 */
export function beatLast(s: SetLike, p: LastSet | undefined): boolean {
  if (!p) return false;
  if (s.durationSeconds != null || p.durationSeconds != null) return (s.durationSeconds ?? 0) > (p.durationSeconds ?? 0);
  const sw = s.weightKg ?? 0;
  const pw = p.weightKg ?? 0;
  const sr = s.reps ?? 0;
  const pr = p.reps ?? 0;
  if (sw > 0 && pw > 0) return sw * (1 + sr / 30) > pw * (1 + pr / 30) + 1e-9;
  if (sw === 0 && pw === 0) return sr > pr;
  return sw > 0 && sr >= pr;
}

export const keyOf = (e: RoutineExercise) => e.exerciseId ?? `custom:${e.customName}`;
export const setsFor = (sets: WorkoutSet[], e: RoutineExercise) =>
  sets.filter((s) => (e.exerciseId ? s.exerciseId === e.exerciseId : s.customName === e.customName))
    .sort((a, b) => a.setNumber - b.setNumber);
