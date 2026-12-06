import type { NewSet } from '../../lib/api/workoutSets';

/** One exercise of a finished workout, its sets as typed (strings, so a half-typed "62." survives). An empty exerciseId is the member's own, saved by name. */
export interface QuickRow { exerciseId: string; name: string; isTimed: boolean; sets: { reps: string; weight: string; min: string; sec: string }[] }

export const blankSet = { reps: '', weight: '', min: '', sec: '' };

/** A set counts once it has reps (or a time); an empty row is skipped, never saved as zero. */
const filled = (r: QuickRow, s: QuickRow['sets'][number]) => r.isTimed ? Number(s.min || 0) * 60 + Number(s.sec || 0) > 0 : Number(s.reps) > 0;

export function quickSets(rows: QuickRow[]): NewSet[] {
  return rows.flatMap((r) => r.sets.filter((s) => filled(r, s)).map((s, i) => ({
    exerciseId: r.exerciseId || null, customName: r.exerciseId ? null : r.name, setNumber: i + 1,
    reps: r.isTimed ? null : Number(s.reps),
    weightKg: r.isTimed || s.weight.trim() === '' || !Number.isFinite(Number(s.weight)) ? null : Number(s.weight),
    durationSeconds: r.isTimed ? Number(s.min || 0) * 60 + Number(s.sec || 0) : null,
  })));
}

