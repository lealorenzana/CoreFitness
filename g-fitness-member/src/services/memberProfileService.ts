import { supabase } from '../lib/supabaseClient';
import { getCurrentMembership, type MembershipWithPlan } from '../lib/api/memberships';
import { getGymSettings, type GymSettingsRow } from '../lib/api/settings';
import { myLogin, type MyLogin } from '../lib/api/logins';
import type { WaiverStatus } from '../lib/api/waiver';
import { getGymContext, type GymContext } from '../lib/gymContext';
import { bmi, type BodyMeasurementRow } from '../lib/api/progress';
import type { MemberProfileRow, ProfileRow } from '../types/db';
import { todayKey } from '../utils/dates';

export const PROFILE_MEASUREMENTS = [
  ['weight_kg', 'Weight', 'kg'],
  ['height_cm', 'Height', 'cm'],
  ['body_fat_pct', 'Body fat', '%'],
  ['neck_cm', 'Neck', 'cm'],
  ['shoulders_cm', 'Shoulders', 'cm'],
  ['chest_cm', 'Chest', 'cm'],
  ['arms_cm', 'Upper arms', 'cm'],
  ['forearm_cm', 'Forearms', 'cm'],
  ['waist_cm', 'Waist', 'cm'],
  ['hips_cm', 'Hips', 'cm'],
  ['thighs_cm', 'Thighs', 'cm'],
  ['calf_cm', 'Calves', 'cm'],
] as const;
type MeasurementKey = (typeof PROFILE_MEASUREMENTS)[number][0];
export interface DatedValue {
  value: number;
  date: string;
}
export interface ProfileBody {
  readings: Record<MeasurementKey, DatedValue | null>;
  bmi: DatedValue | null;
  today: string;
}
export type ProfilePart<T> = { data: T; failed: false } | { data: null; failed: true };
export interface MemberHours {
  id: string;
  label: string;
  days: number[];
  starts: string;
  ends: string;
  open_to_you: boolean;
}
export interface ActivitySummary {
  visits: number | null;
  lastVisit: string | null;
  workouts: number | null;
  lastWorkout: { performed_on: string; activity: string | null; duration_minutes: number | null } | null;
}
export interface ProfilePayment {
  amount: number;
  paid_on: string;
  method: string;
}
export interface MemberProfileRecord {
  profile: ProfileRow;
  email: string | null;
  linkedGoogle: { known: boolean; linked: boolean; email: string | null };
  preferences: { goals: string[]; schedule: string | null };
  gymContext: GymContext | null;
  member: ProfilePart<MemberProfileRow | null>;
  membership: ProfilePart<MembershipWithPlan | null>;
  gym: ProfilePart<GymSettingsRow | null>;
  hours: ProfilePart<MemberHours[]>;
  body: ProfilePart<ProfileBody>;
  activity: ProfilePart<ActivitySummary>;
  payment: ProfilePart<ProfilePayment | null>;
  login: ProfilePart<MyLogin | null>;
  waiver: ProfilePart<WaiverStatus | null>;
}

async function part<T>(read: () => PromiseLike<T>): Promise<ProfilePart<T>> {
  try {
    return { data: await read(), failed: false };
  } catch {
    return { data: null, failed: true };
  }
}
const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Latest nonempty value for every site; dates stay attached to their actual readings. */
async function readBody(memberId: string, gymId: string | null): Promise<ProfileBody> {
  const today = todayKey();
  const { data, error, count } = await supabase
    .from('body_measurements')
    .select('*', { count: 'exact' })
    .match({ member_id: memberId, ...(gymId ? { gym_id: gymId } : {}) })
    .lte('measured_on', today)
    .order('measured_on', { ascending: false })
    .range(0, 999);
  if (error) throw error;
  const rows = [...((data ?? []) as BodyMeasurementRow[])]
    .filter((r) => r.measured_on <= today)
    .sort((a, b) => b.measured_on.localeCompare(a.measured_on));
  const hasOlder = count == null ? rows.length === 1000 : count > rows.length;
  const values = await Promise.all(
    PROFILE_MEASUREMENTS.map(async ([key]) => {
      let row = rows.find((r) => number(r[key]));
      if (!row && hasOlder) {
        const older = await supabase
          .from('body_measurements')
          .select('*')
          .match({ member_id: memberId, ...(gymId ? { gym_id: gymId } : {}) })
          .lte('measured_on', today)
          .not(key, 'is', null)
          .order('measured_on', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (older.error) throw older.error;
        row = older.data ?? undefined;
      }
      return [key, row && number(row[key]) ? { value: row[key], date: row.measured_on } : null] as const;
    }),
  );
  let pair = rows.find((r) => bmi(r.weight_kg, r.height_cm) != null);
  if (!pair && hasOlder) {
    const older = await supabase
      .from('body_measurements')
      .select('*')
      .match({ member_id: memberId, ...(gymId ? { gym_id: gymId } : {}) })
      .lte('measured_on', today)
      .gt('weight_kg', 0)
      .gt('height_cm', 0)
      .order('measured_on', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (older.error) throw older.error;
    pair = older.data ?? undefined;
  }
  const value = pair ? bmi(pair.weight_kg, pair.height_cm) : null;
  return {
    readings: Object.fromEntries(values) as ProfileBody['readings'],
    bmi: pair && value != null ? { value, date: pair.measured_on } : null,
    today,
  };
}

async function readActivity(memberId: string, gymId: string | null): Promise<ActivitySummary> {
  const [visits, workouts] = await Promise.all([
    supabase
      .from('attendance')
      .select('check_in_time', { count: 'exact' })
      .match({ member_id: memberId, ...(gymId ? { gym_id: gymId } : {}) })
      .order('check_in_time', { ascending: false })
      .limit(1),
    supabase
      .from('workout_logs')
      .select('performed_on,activity,duration_minutes', { count: 'exact' })
      .match({ member_id: memberId, ...(gymId ? { gym_id: gymId } : {}) })
      .order('performed_on', { ascending: false })
      .limit(1),
  ]);
  if (visits.error) throw visits.error;
  if (workouts.error) throw workouts.error;
  return {
    visits: visits.count,
    lastVisit: visits.data?.[0]?.check_in_time ?? null,
    workouts: workouts.count,
    lastWorkout: workouts.data?.[0] ?? null,
  };
}

/** Independent sections fail independently. No profile cache can hide a just-saved contact change. */
export async function loadMemberProfileRecord(): Promise<MemberProfileRecord> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error('Please sign in again to read your profile.');
  const gymContext = await getGymContext(true);
  const reads = await Promise.all([
    supabase.from('profiles').select('*').eq('id', user.id).single(),
    part(async () => {
      const r = await supabase.from('member_profiles').select('*').eq('profile_id', user.id).maybeSingle();
      if (r.error) throw r.error;
      return r.data as MemberProfileRow | null;
    }),
    part(() => getCurrentMembership(user.id)),
    part(getGymSettings),
    part(() => readBody(user.id, gymContext?.gymId ?? null)),
    part(() => readActivity(user.id, gymContext?.gymId ?? null)),
    part(myLogin),
    part(async () => {
      const { data, error } = await supabase.rpc('my_waiver_status');
      if (error) throw error;
      const row = data?.[0];
      return row
        ? ({
            waiverId: row.waiver_id,
            version: row.version,
            title: row.title,
            body: row.body,
            acceptedAt: row.accepted_at,
            required: row.required,
            flagged: row.flagged,
          } as WaiverStatus)
        : null;
    }),
    part(async () => {
      const r = await supabase.rpc('my_member_hours');
      if (r.error) throw r.error;
      return (r.data ?? []) as MemberHours[];
    }),
    part(async () => {
      const r = await supabase
        .from('payments')
        .select('amount,paid_on,method')
        .match({ member_id: user.id, ...(gymContext?.gymId ? { gym_id: gymContext.gymId } : {}) })
        .eq('status', 'completed')
        .order('paid_on', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (r.error) throw r.error;
      return r.data as ProfilePayment | null;
    }),
  ]);
  const [profile, member, membership, gym, body, activity, login, waiver, hours, payment] = reads;
  if (profile.error) throw profile.error;
  if (!profile.data) throw new Error('Your profile could not be loaded.');
  const google = user.identities?.find((i) => i.provider === 'google');
  const meta = user.user_metadata?.fitness_preferences;
  return {
    profile: profile.data as ProfileRow,
    email: user.email ?? null,
    linkedGoogle: {
      known: Array.isArray(user.identities),
      linked: !!google,
      email: typeof google?.identity_data?.email === 'string' ? google.identity_data.email : null,
    },
    preferences: {
      goals: Array.isArray(meta?.goals)
        ? meta.goals.filter((v: unknown): v is string => typeof v === 'string')
        : [],
      schedule: typeof meta?.schedule === 'string' ? meta.schedule : null,
    },
    gymContext,
    member,
    membership,
    gym,
    body,
    activity,
    login,
    waiver,
    hours,
    payment,
  };
}
