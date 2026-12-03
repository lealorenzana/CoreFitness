export interface ManualExerciseChoice { exerciseId: string | null; customName: string | null }
export interface ManualSetDraft { reps: string; weight: string; minutes: string; seconds: string; entryOpen: boolean; count?: string }
export interface ManualWorkoutDraft { choices: ManualExerciseChoice[]; drafts: Record<string, ManualSetDraft>; active: string | null; mode?: 'live' | 'quick'; duration?: string }
const PREFIX = 'cf-manual-workout:';
const key = (member: string, log: string) => `${PREFIX}${member}:${log}`;
export const manualExerciseKey = (exercise: ManualExerciseChoice) => exercise.exerciseId ?? `custom:${exercise.customName}`;
export function readManualWorkoutDraft(member: string, log: string): ManualWorkoutDraft | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(key(member, log)) ?? 'null');
    if (!value || !Array.isArray(value.choices) || !value.drafts || typeof value.drafts !== 'object') return null;
    if (!value.choices.every((item: ManualExerciseChoice) => item && ((typeof item.exerciseId === 'string' && item.customName === null) || (item.exerciseId === null && typeof item.customName === 'string' && !!item.customName.trim())))) return null;
    for (const draft of Object.values(value.drafts) as ManualSetDraft[]) if (!draft || !['reps', 'weight', 'minutes', 'seconds'].every(field => typeof (draft as unknown as Record<string, unknown>)[field] === 'string') || typeof draft.entryOpen !== 'boolean') return null;
    return { choices: value.choices, drafts: value.drafts, active: typeof value.active === 'string' ? value.active : null, mode: value.mode === 'quick' ? 'quick' : 'live', duration: typeof value.duration === 'string' ? value.duration : '' };
  } catch { return null; }
}
export function saveManualWorkoutDraft(member: string, log: string, value: ManualWorkoutDraft) {
  try { sessionStorage.setItem(key(member, log), JSON.stringify(value)); } catch { /* The live session still works if storage is blocked. */ }
}
export function dropManualWorkoutDraft(member: string, log: string) { try { sessionStorage.removeItem(key(member, log)); } catch { /* Private storage. */ } }
export function clearManualWorkoutDrafts() {
  try { for (let i = sessionStorage.length - 1; i >= 0; i--) { const name = sessionStorage.key(i); if (name?.startsWith(PREFIX)) sessionStorage.removeItem(name); } } catch { /* Private storage. */ }
}
