import { supabase } from '../lib/supabaseClient';
import { getGymContext, type GymContext } from '../lib/gymContext';

export type SetupLevel = 'beginner' | 'intermediate' | 'advanced';
export interface SetupAnswers {
  goals: string[];
  experience: SetupLevel | null;
  schedule: string | null;
  interests: string[];
}
export interface SetupSnapshot {
  userId: string;
  name: string;
  photoUrl: string | null;
  completed: boolean;
  hasMemberRow: boolean;
  gym: GymContext | null;
  answers: SetupAnswers;
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === 'string'))] : [];
const level = (v: unknown): SetupLevel | null =>
  v === 'beginner' || v === 'intermediate' || v === 'advanced' ? v : null;

/** Read without clearing parked answers or replacing failed reads with empty preferences. */
export async function loadSetup(): Promise<SetupSnapshot> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error('Please sign in before setting up your member profile.');
  const [profile, member, gym] = await Promise.all([
    supabase.from('profiles').select('first_name,last_name,photo_url').eq('id', user.id).single(),
    supabase
      .from('member_profiles')
      .select('experience_level,interests,onboarding_completed_at')
      .eq('profile_id', user.id)
      .maybeSingle(),
    getGymContext(true),
  ]);
  if (profile.error) throw profile.error;
  if (!profile.data) throw new Error('Your member profile could not be read. Please try again.');
  if (member.error) throw member.error;
  const meta = user.user_metadata ?? {};
  const prefs =
    meta.fitness_preferences && typeof meta.fitness_preferences === 'object' ? meta.fitness_preferences : {};
  return {
    userId: user.id,
    name: [profile.data?.first_name, profile.data?.last_name].filter(Boolean).join(' '),
    photoUrl: profile.data?.photo_url ?? null,
    completed: !!(member.data?.onboarding_completed_at || meta.onboarding_completed_at),
    hasMemberRow: !!member.data,
    gym,
    answers: {
      goals: Array.isArray(prefs.goals)
        ? strings(prefs.goals)
        : typeof meta.signup_goal === 'string' && meta.signup_goal
          ? [meta.signup_goal]
          : [],
      experience:
        level(member.data?.experience_level) ?? level(meta.experience_level) ?? level(meta.signup_experience),
      schedule: typeof prefs.schedule === 'string' ? prefs.schedule : null,
      // An explicitly empty saved list must not be replaced by old parked interests.
      interests:
        member.data && Array.isArray(member.data.interests)
          ? strings(member.data.interests)
          : strings(meta.interests),
    },
  };
}

/** Check the account and gym again before any photo or preference write. */
export async function checkSetupSession(snapshot: SetupSnapshot): Promise<GymContext> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user || user.id !== snapshot.userId)
    throw new Error('Your sign-in has changed. Reload setup before saving.');
  const gym = await getGymContext(true);
  if (!gym || gym.gymId !== snapshot.gym?.gymId)
    throw new Error('Your gym has changed or could not be read. Reload setup before saving.');
  if (gym.role !== 'member')
    throw new Error('Member setup is only available for a member account at this gym.');
  return gym;
}

/**
 * Goals and rhythm are account preferences, shown again in setup and its review.
 * They do not create bookings or change the training plan. The real recommendation
 * inputs remain member_profiles.experience_level and interests. Completion is the
 * last write, after every answer was acknowledged, and is never queued offline.
 */
export async function saveSetup(
  snapshot: SetupSnapshot,
  answers: SetupAnswers,
  skip = false,
): Promise<GymContext> {
  if (!navigator.onLine)
    throw new Error('Connect to the internet to save your setup. Your choices are still here.');
  const gym = await checkSetupSession(snapshot);
  if (!skip && (!answers.experience || answers.interests.length === 0))
    throw new Error('Choose your experience and at least one activity before finishing.');
  const completedAt = new Date().toISOString();
  const patch = skip
    ? { onboarding_completed_at: completedAt }
    : {
        experience_level: answers.experience!,
        interests: answers.interests,
        onboarding_completed_at: completedAt,
      };
  if (!skip || !snapshot.hasMemberRow) {
    // The existing parked-answer keys support a member whose row is not available yet.
    const data = {
      ...(!skip ? { fitness_preferences: { goals: answers.goals, schedule: answers.schedule } } : {}),
      ...(!snapshot.hasMemberRow ? patch : {}),
    };
    const { error } = await supabase.auth.updateUser({ data });
    if (error) throw error;
  }
  if (snapshot.hasMemberRow) {
    const { data, error } = await supabase
      .from('member_profiles')
      .update(patch)
      .eq('profile_id', snapshot.userId)
      .select('profile_id');
    if (error) throw error;
    if (!data?.length) throw new Error('Your setup was not saved. Reload the page and try again.');
    // A current database answer wins over old parked values on later reads.
  }
  return gym;
}
