import { supabase } from './supabaseClient';

/**
 * Everything this app can do, in one file — and every one of these is a
 * SECURITY DEFINER function that refuses anyone outside `platform_admins`
 * (0106). There is no table read here at all: the platform sees gyms, counts
 * and its own decisions, never a gym's members (docs/TENANCY.md).
 */

export interface PlatformGym {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'suspended' | 'cancelled' | 'archived';
  /** A key in `platform_plans` (0108), not one of three fixed words any more. */
  plan: string;
  paid_until: string | null;
  lock_reason: 'suspended' | 'overdue' | 'trial_ended' | 'archived' | 'cancelled' | null;
  members: number;
  staff: number;
  created_at: string;
  last_activity: string | null;
  /** Active admins. 0 means nobody can sign into this gym yet (0107). */
  owners: number;
  /** True once the owner finished first-run setup in the admin app (0107). */
  onboarded: boolean;
  /** From the plan row (0108). NULL price = the owner has not set one. */
  plan_name: string | null;
  price_monthly: string | null;
  /** Days until `paid_until`; negative is overdue, null is no date set. */
  days_left: number | null;
  max_members: number | null;
  /** Everything this gym has ever paid. */
  paid_total: string;
  /** The gym's own logo and colour (0134). Absent before 0134. */
  logo_url?: string | null;
  accent?: string | null;
}

/** A tier of the service itself (0108). Prices are strings: numeric over the wire. */
export interface PlatformPlan {
  key: string;
  name: string;
  blurb: string | null;
  price_monthly: string | null;
  price_yearly: string | null;
  trial_days: number | null;
  max_members: number | null;
  max_staff: number | null;
  /** 0121. Photos a gym may upload (exercise guides); NULL = unlimited. Absent before 0121. */
  max_photos?: number | null;
  /** 0247: megabytes of uploads (reel videos, chat photos, the gym's own pictures); NULL = no limit. Absent before 0247. */
  storage_mb?: number | null;
  /** 0163: the AI coach ceiling; undefined before 0163, null = no ceiling. */
  ai_daily_cap?: number | null;
  ai_monthly_cap?: number | null;
  is_public: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface PlatformFeature {
  key: string;
  label: string;
  description: string;
  sort_order: number;
}

export interface PlanFeatureCell {
  plan_key: string;
  feature_key: string;
  enabled: boolean;
}

export interface GymPayment {
  id: string;
  /** CF-<year>-<00001>, issued by the database (0138). Absent before 0138. */
  receipt_no?: string;
  gym_id: string;
  amount: string;
  paid_on: string;
  covers_from: string | null;
  covers_until: string;
  method: string | null;
  reference: string | null;
  note: string | null;
  plan_key: string | null;
  created_at: string;
}

export interface RevenueMonth {
  month: string;
  gyms: number;
  payments: number;
  total: string;
}

export interface GymDue {
  id: string;
  name: string;
  plan: string;
  paid_until: string;
  days_left: number;
  lock_reason: 'suspended' | 'overdue' | 'trial_ended' | 'archived' | 'cancelled' | null;
  members: number;
}

/** What approve-gym gives back. `password` is null when the owner already had an account. */
export interface OwnerInvited {
  id: string;
  email: string;
  gym: string;
  existing: boolean;
  password: string | null;
}

export interface Application {
  id: string;
  gym_name: string;
  owner_name: string;
  email: string;
  phone: string;
  address: string | null;
  member_estimate: number | null;
  message: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  reason: string | null;
  gym_id: string | null;
  created_at: string;
  /** Other applications from the same address or gym name (0111). */
  duplicates?: number;
  /** That address already owns a gym here — an existing customer, not a new one. */
  already_a_gym?: boolean;
  /** 0148: what the website's form now asks. Absent before 0148. */
  plan_key?: string | null;
  plan_name?: string | null;
  billing?: 'monthly' | 'yearly' | null;
  heard_from?: string | null;
  contact_pref?: 'call' | 'sms' | 'viber' | 'messenger' | 'whatsapp' | 'email' | null;
  contact_handle?: string | null;
  /** The applicant's private status link (0148). */
  status_token?: string | null;
  messages?: number;
  unread?: number;
  last_message_at?: string | null;
  /** 0154: the version of the gym documents the applicant agreed to, and when. Absent before 0154. */
  terms_version?: string | null;
  terms_accepted_at?: string | null;
}

export interface PlatformEvent {
  id: number;
  gym_id: string | null;
  action: string;
  summary: string;
  detail: Record<string, unknown> | null;
  created_at: string;
}

export interface CrashReport {
  id: string;
  gym_id: string | null;
  gym_name: string | null;
  app: string;
  route: string | null;
  message: string;
  /** Added in 0109; undefined against an older database. */
  stack?: string | null;
  build: string | null;
  created_at: string;
  resolved_at?: string | null;
}

const call = async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
};

export const listGyms = () => call<PlatformGym[]>('platform_gyms');
export const listApplications = (status?: string) =>
  call<Application[]>('platform_applications', { p_status: status ?? null });
export const listEvents = (limit = 100) => call<PlatformEvent[]>('platform_events_recent', { p_limit: limit });
/** Open reports only by default — a list that only grows stops being read (0109). */
export const listCrashes = (days = 14, includeResolved = false) =>
  call<CrashReport[]>('platform_crash_reports', { p_days: days, p_include_resolved: includeResolved });

export const createGym = (name: string, slug: string, applicationId?: string) =>
  call<string>('create_gym', { p_name: name, p_slug: slug, p_application: applicationId ?? null });
export const rejectApplication = (id: string, reason: string) =>
  call<void>('reject_application', { p_id: id, p_reason: reason });
export const setGymStatus = (gym: string, status: 'active' | 'suspended' | 'archived', reason: string) =>
  call<void>('set_gym_status', { p_gym: gym, p_status: status, p_reason: reason });
export const setGymPlan = (gym: string, plan: string, paidUntil: string | null) =>
  call<void>('set_gym_plan', { p_gym: gym, p_plan: plan, p_paid_until: paidUntil });

/**
 * Turn "Could not find the table 'public.platform_plan_features'" into the
 * sentence that actually helps.
 *
 * Migrations here are pasted by hand, one at a time, so an app deployed ahead
 * of its migration is a normal state rather than a fault — and PostgREST's own
 * wording ("schema cache") sends the reader looking for a cache problem that
 * does not exist. Every screen that needs a migration says which one.
 */
export function explain(err: unknown, migration: string): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/schema cache|does not exist|Could not find the (table|function)/i.test(message)) {
    return `This screen needs migration ${migration}, which has not been pasted yet. `
         + `Paste supabase/migrations/${migration}_*.sql in the Supabase SQL editor, then `
         + `scripts/sql/verify/verify${migration}.sql, and reload. (${message})`;
  }
  return message;
}

// ---- what the service sells (0108) -------------------------------------------------
// These three tables are the only ones this app reads directly. They are the
// platform's own catalogue — no gym's data is in them — and RLS lets anyone
// signed in read them, because a gym's admin app shows a gym what its own plan
// includes from the same rows. Every write goes through a function that checks
// `platform_admins`, so reading is not writing.

export const listPlatformPlans = async (): Promise<PlatformPlan[]> => {
  const { data, error } = await supabase.from('platform_plans').select('*')
    .order('sort_order').order('name');
  if (error) throw new Error(error.message);
  return (data ?? []) as PlatformPlan[];
};

export const listPlatformFeatures = async (): Promise<PlatformFeature[]> => {
  const { data, error } = await supabase.from('platform_features').select('*').order('sort_order');
  if (error) throw new Error(error.message);
  return (data ?? []) as PlatformFeature[];
};

export const listPlanFeatures = async (): Promise<PlanFeatureCell[]> => {
  const { data, error } = await supabase.from('platform_plan_features').select('*');
  if (error) throw new Error(error.message);
  return (data ?? []) as PlanFeatureCell[];
};

/** Create or change a tier. A null price means "not decided", never free. */
export const savePlan = (p: {
  key: string; name: string; blurb: string | null;
  price_monthly: number | null; price_yearly: number | null; trial_days: number | null;
  max_members: number | null; max_staff: number | null;
  is_public: boolean; is_active: boolean; sort_order: number;
}) => call<string>('save_platform_plan', {
  p_key: p.key, p_name: p.name, p_blurb: p.blurb,
  p_price_monthly: p.price_monthly, p_price_yearly: p.price_yearly, p_trial_days: p.trial_days,
  p_max_members: p.max_members, p_max_staff: p.max_staff,
  p_is_public: p.is_public, p_is_active: p.is_active, p_sort: p.sort_order,
});

/** 0121: the photo limit is its own call, so save_platform_plan's signature stays as it is. */
/** 0247: megabytes a gym on this plan may keep in uploads; null = no limit. */
export const setPlanStorage = (plan: string, mb: number | null) =>
  call<void>('set_platform_plan_storage', { p_plan: plan, p_mb: mb });

/** 2048 → "2 GB"; 500 → "500 MB"; null → "No limit". */
export const storageWords = (mb: number | null | undefined): string =>
  mb == null ? 'No limit' : mb >= 1024 ? `${Number.isInteger(mb / 1024) ? mb / 1024 : (mb / 1024).toFixed(1)} GB` : `${mb} MB`;

export const setPlanPhotoLimit = (plan: string, max: number | null) =>
  call<void>('set_platform_plan_photo_limit', { p_plan: plan, p_max: max });

export const setPlanFeature = (plan: string, feature: string, enabled: boolean) =>
  call<void>('set_platform_plan_feature', { p_plan: plan, p_feature: feature, p_enabled: enabled });

/** Retires, never deletes — gyms point at these rows. Returns how many are on it. */
export const retirePlan = (key: string) => call<number>('retire_platform_plan', { p_key: key });

// ---- money -------------------------------------------------------------------------

export const recordPayment = (p: {
  gym: string; amount: number; coversUntil: string;
  paidOn?: string | null; coversFrom?: string | null;
  method?: string | null; reference?: string | null; note?: string | null;
}) => call<string>('record_gym_payment', {
  p_gym: p.gym, p_amount: p.amount, p_covers_until: p.coversUntil,
  p_paid_on: p.paidOn ?? null, p_covers_from: p.coversFrom ?? null,
  p_method: p.method ?? null, p_reference: p.reference ?? null, p_note: p.note ?? null,
});

export const listPayments = (gym?: string) =>
  call<GymPayment[]>('platform_gym_payments', { p_gym: gym ?? null });
export const listRevenue = (months = 12) => call<RevenueMonth[]>('platform_revenue', { p_months: months });
export const listDue = (withinDays = 14) => call<GymDue[]>('gyms_due', { p_within_days: withinDays });

/**
 * Give a gym its owner — the one thing in this app that is not a SQL function,
 * because creating a login needs the Auth admin key that only an Edge Function
 * may hold (supabase/functions/approve-gym).
 *
 * It answers with a temporary password when the account was created here. That
 * is the only time it ever exists in readable form, so the screen shows it once
 * and this app stores it nowhere.
 */
export async function inviteOwner(
  gymId: string,
  owner: { email: string; firstName: string; lastName: string; phone?: string },
): Promise<OwnerInvited> {
  // The token is passed by hand, not left to the client.
  //
  // supabase-js builds its Functions client with the *anon key* as the
  // Authorization header and swaps in the user's token when it sees a sign-in
  // or a refresh. A session restored from storage on page load is neither, so
  // after a reload `invoke` can still be sending the anon key — which reaches
  // the function, fails `getUser()`, and comes back as "Invalid session" while
  // every RPC on the same page works. Naming the header removes the question.
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('You are signed out. Sign in again and retry.');

  const { data, error } = await supabase.functions.invoke('approve-gym', {
    body: { gymId, ...owner },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  // An Edge Function's own error message lives in the response body, not in
  // `error.message` — which only ever says "non-2xx status code".
  if (error && (/Failed to send a request/i.test(error.message) || (error as { context?: Response }).context?.status === 404)) {
    throw new Error('The approve-gym Edge Function is not deployed, so no login can be made for the owner. '
      + 'Deploy it once (npx supabase functions deploy approve-gym, see supabase/README.md), then try again.');
  }
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
  return data as OwnerInvited;
}

/** "Maria Ferrer" → first and last. One box on the website's form, two columns here. */
export function splitName(full: string): { firstName: string; lastName: string } {
  const parts = full.trim().split(/\s+/);
  if (parts.length < 2) return { firstName: parts[0] ?? '', lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

/** Am I the platform owner? The one thing this app asks before showing anything. */
export async function isPlatformAdmin(): Promise<boolean> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return false;
  const { data, error } = await supabase.rpc('is_platform_admin');
  return !error && data === true;
}

/**
 * A link name from a gym's name: what `/join/<slug>` uses. Suggested, never
 * imposed — 0106 refuses anything but small letters, numbers and dashes, so a
 * suggestion that breaks the rule would be a dead end at the last step.
 */
export const slugFor = (name: string) =>
  name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

// ---- running the service (0109) ----------------------------------------------------

/** A gym's admins and staff. Never its members or coaches — see docs/TENANCY.md. */
export interface GymPerson {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  role: 'admin' | 'staff';
  status: string;
  is_owner: boolean;
}

export interface GymDetail {
  id: string; name: string; slug: string; status: string;
  plan: string; plan_name: string | null;
  paid_until: string | null; days_left: number | null;
  lock_reason: 'suspended' | 'overdue' | 'trial_ended' | 'archived' | 'cancelled' | null;
  created_at: string; onboarded_at: string | null;
  members: number; staff: number; owners: number; trainers: number;
  classes: number; checkins_30d: number; payments_30d: number;
  paid_total: string; last_paid_on: string | null;
  address: string | null; phone: string | null; email: string | null;
}

export interface Overview {
  gyms: number; gyms_live: number; gyms_suspended: number; gyms_locked: number;
  gyms_unclaimed: number; gyms_unset_up: number;
  members: number; staff: number; trainers: number;
  checkins_30d: number; new_gyms_30d: number;
  applications_waiting: number; crashes_open: number;
  revenue_this_month: string; revenue_all_time: string;
  overdue_gyms: number;
}

export interface PlatformAdmin {
  user_id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  is_me: boolean;
}

export const gymPeople = (gym: string) => call<GymPerson[]>('platform_gym_people', { p_gym: gym });
export const gymDetail = async (gym: string): Promise<GymDetail | null> => {
  const rows = await call<GymDetail[]>('platform_gym_detail', { p_gym: gym });
  return rows?.[0] ?? null;
};
export const renameGym = (gym: string, name: string, slug: string | null) =>
  call<void>('platform_rename_gym', { p_gym: gym, p_name: name, p_slug: slug });

export const resolveCrashes = (app: string, message: string) =>
  call<number>('resolve_crashes', { p_app: app, p_message: message });

export const getOverview = async (): Promise<Overview | null> => {
  const rows = await call<Overview[]>('platform_overview');
  return rows?.[0] ?? null;
};

export const listAdmins = () => call<PlatformAdmin[]>('list_platform_admins');
export const addAdmin = (email: string) => call<string>('add_platform_admin', { p_email: email });
export const removeAdmin = (user: string) => call<void>('remove_platform_admin', { p_user: user });

/**
 * Add a platform owner (a new account with a one-time password, or an existing account granted as it is),
 * or give a platform owner a new one-time password: the platform-owner Edge Function. The password comes
 * back once, to show and email; it is stored nowhere.
 */
export async function platformOwner(body: { action: 'create'; email: string; firstName: string; lastName: string } | { action: 'reset'; userId: string }):
  Promise<{ email: string | null; existing?: boolean; password?: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('You are signed out. Sign in again and retry.');
  const { data, error } = await supabase.functions.invoke('platform-owner', { body, headers: { Authorization: `Bearer ${session.access_token}` } });
  if (error) {
    const status = (error as { context?: Response }).context?.status;
    if (/FunctionsFetchError|FunctionsRelayError/.test(error.name) || status === 404) throw new Error('The platform-owner Edge Function is not deployed yet.');
    const b = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(b?.error ?? error.message);
  }
  return data as { email: string | null; existing?: boolean; password?: string };
}

/**
 * Give a gym's owner or front desk a new temporary password (support's answer
 * to "I cannot get in"). Returned once, shown once, stored nowhere.
 *
 * The token is passed by hand for the same reason inviteOwner does it: a
 * session restored from storage is neither a sign-in nor a refresh, so
 * supabase-js can still be sending the anon key.
 */
export async function resetGymPassword(gymId: string, userId: string):
  Promise<{ email: string | null; isOwner: boolean; password: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('You are signed out. Sign in again and retry.');

  const { data, error } = await supabase.functions.invoke('reset-gym-password', {
    body: { gymId, userId },
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) {
    // "Failed to send a request to the Edge Function" (FunctionsFetchError), a
    // relay error, or a 404 all mean the function is not deployed or not
    // reachable — not that the reset is refused. 0149 does the same reset in
    // SQL with the same rules, so support does not wait for a deploy.
    const status = (error as { context?: Response }).context?.status;
    const unreachable = /FunctionsFetchError|FunctionsRelayError/.test(error.name)
      || /Failed to send a request/i.test(error.message) || status === 404;
    if (unreachable) {
      const password = temporaryPassword();
      try {
        const r = await resetGymPasswordSql(gymId, userId, password);
        return { email: r?.email ?? null, isOwner: !!r?.is_owner, password };
      } catch (e) {
        throw new Error(explain(e, '0149').startsWith('This screen needs')
          ? 'The reset-gym-password Edge Function is not deployed, and migration 0149 (the SQL fallback) is not pasted. '
            + 'Paste 0149, or run: npx supabase functions deploy reset-gym-password'
          : (e as Error).message);
      }
    }
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
  return data as { email: string | null; isOwner: boolean; password: string };
}

/** Read down a phone line and typed once: no 0/O, 1/l/I. crypto, never Math.random — the Edge Function's alphabet. */
function temporaryPassword(): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint32Array(14);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/** When the weekly backup last reported itself (0111). Null = it never has. */
export interface Backup { at: string; summary: string; days_ago: number }

export const lastBackup = async (): Promise<Backup | null> => {
  const rows = await call<Backup[]>('last_backup');
  return rows?.[0] ?? null;
};

// ---- support access a gym granted (0113) -------------------------------------------

export interface SupportGrant {
  id: string;
  gym_id: string;
  gym_name: string;
  reason: string | null;
  expires_at: string;
  first_used_at: string | null;
}

/** The gyms that have invited us in right now. Never any we let ourselves into. */
export const listSupportGrants = () => call<SupportGrant[]>('platform_support_grants');

/**
 * Look at a gym that granted access. Read-only for the whole session — the
 * database refuses every write while it is in use — and the visit is written
 * into that gym's own log, where its owner can read it.
 */
export const enterSupport = (gym: string) => call<string>('enter_support_session', { p_gym: gym });
export const leaveSupport = () => call<void>('leave_support_session');

export interface SentEmail {
  id: string; gym_id: string | null; gym_name: string | null;
  to_email: string; to_name: string | null; subject: string; kind: string;
  status: 'queued' | 'sent' | 'failed' | 'not_configured';
  error: string | null; sent_at: string | null; created_at: string;
}

/** Who was told what, and whether it arrived. Never the body — it can hold a credential. */
export const listEmails = (days = 30) => call<SentEmail[]>('platform_email_log', { p_days: days });

/**
 * Send one message. Records it first and always, then tries to deliver: with no
 * provider configured the reply says `configured: false` and the screen keeps
 * offering the copy-paste, because nothing here claims a mail went out that did not.
 */
export async function sendEmail(m: {
  to: string; toName?: string | null; subject: string; body: string;
  kind: 'owner_credentials' | 'password_reset' | 'invitation'
      | 'application_approved' | 'application_rejected' | 'application_message' | 'application_documents' | 'account_suspended' | 'test';
  gymId?: string | null;
}): Promise<{ id: string; configured: boolean; status: string; error?: string; message?: string }> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('You are signed out. Sign in again and retry.');

  const { data, error } = await supabase.functions.invoke('send-email', {
    body: m,
    headers: { Authorization: `Bearer ${session.access_token}` },
  });
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
  return data as { id: string; configured: boolean; status: string };
}

// ---- the demo data (0117) -------------------------------------------------------------

export interface DemoSummary {
  people: number; coaches: number; payments: number; attendance: number;
  classes: number; bookings: number; events: number; challenges: number; rewards: number;
}

/** What `scripts/demo-data` put into this deployment. Read-only. */
export const demoSummary = async (): Promise<DemoSummary | null> => {
  const rows = await call<DemoSummary[]>('demo_data_summary');
  return rows?.[0] ?? null;
};

/**
 * Remove everything the demo seeds created, and only that.
 *
 * **Irreversible, and there is no undo anywhere behind it** — no soft delete,
 * no archive, no backup this app can reach. The screen asks for the word to be
 * typed for that reason and not as ceremony.
 *
 * Returns the sentence the function composed, which names how many people went
 * — so the confirmation the operator reads is the database's own count rather
 * than the number this app showed them a minute ago.
 */
export const removeDemoData = () => call<string>('remove_demo_data');

// ---- one gym's profile (0135) ----------------------------------------------------------------

export interface GymContact {
  user_id: string; name: string; email: string | null; phone: string | null; role: 'admin' | 'staff';
  is_owner: boolean; status: string; last_sign_in_at: string | null; joined_at: string;
}
export interface GymWeek { week_start: string; checkins: number; new_members: number; workouts: number; payments: string }
export interface GymFeature { feature: string; label: string; last_30: number; ever: number }
export interface GymNote { id: string; gym_id: string; body: string; pinned: boolean; created_at: string }

export const gymContacts = (gym: string) => call<GymContact[]>('platform_gym_contacts', { p_gym: gym });
export const gymWeeks = (gym: string, weeks = 26) => call<GymWeek[]>('platform_gym_weeks', { p_gym: gym, p_weeks: weeks });
export const gymFeatures = (gym: string) => call<GymFeature[]>('platform_gym_features', { p_gym: gym });
export const gymEvents = (gym: string, limit = 50) => call<PlatformEvent[]>('platform_gym_events', { p_gym: gym, p_limit: limit });

export async function gymNotes(gym: string): Promise<GymNote[]> {
  const { data, error } = await supabase.from('gym_notes').select('id, gym_id, body, pinned, created_at')
    .eq('gym_id', gym).order('pinned', { ascending: false }).order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []) as GymNote[];
}
export async function addGymNote(gym: string, body: string): Promise<void> {
  const { error } = await supabase.from('gym_notes').insert({ gym_id: gym, body: body.trim() });
  if (error) throw new Error(error.message);
}
export async function setNotePinned(id: string, pinned: boolean): Promise<void> {
  const { data, error } = await supabase.from('gym_notes').update({ pinned }).eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('That note could not be changed.');
}
export async function deleteGymNote(id: string): Promise<void> {
  const { data, error } = await supabase.from('gym_notes').delete().eq('id', id).select('id');
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error('That note could not be removed.');
}

// ---- gym health & growth (0136) --------------------------------------------------------------

export interface GymHealth {
  gym_id: string; name: string; logo_url: string | null; accent: string; score: number;
  level: 'high' | 'medium' | 'healthy'; reasons: string[]; checkins_14: number; usual_14: string; owner_seen: string | null;
}
export interface GrowthMonth { month: string; gyms: number; new_gyms: number; lost_gyms: number; members: number; revenue: string; mrr: string }
export interface Funnel { applied: number; let_in: number; set_up: number; active_30d: number; paying: number }
export interface Adoption { feature: string; label: string; gyms_30d: number; gyms_total: number }

export const gymHealth = () => call<GymHealth[]>('platform_gym_health');
export const growth = (months = 12) => call<GrowthMonth[]>('platform_growth', { p_months: months });
export const funnel = async (): Promise<Funnel | null> => (await call<Funnel[]>('platform_funnel'))?.[0] ?? null;
export const adoption = () => call<Adoption[]>('platform_feature_adoption');

// ---- talking to gyms (0137) ------------------------------------------------------------------

export interface PlatformAnnouncement {
  id: string; title: string; body: string; level: 'info' | 'warning'; plan_key: string | null;
  starts_at: string; ends_at: string | null; live: boolean; gyms_reached: number; dismissed: number;
}
export interface PlatformTicket {
  id: string; gym_id: string; gym_name: string; subject: string; status: 'open' | 'answered' | 'closed';
  opened_by_name: string; created_at: string; updated_at: string; last_from: 'gym' | 'platform'; unread: boolean; messages: number;
}
export interface TicketMessage { id: string; author_name: string; from_platform: boolean; body: string; created_at: string }
export interface BellItem { kind: string; label: string; count: number; href: string }

export const listAnnouncements = () => call<PlatformAnnouncement[]>('platform_announcements_list');
export const saveAnnouncement = (a: { id?: string | null; title: string; body: string; level: 'info' | 'warning'; plan: string | null; ends: string | null }) =>
  call<string>('save_announcement', { p_id: a.id ?? null, p_title: a.title, p_body: a.body, p_level: a.level,
    p_plan_key: a.plan, p_starts_at: null, p_ends_at: a.ends });
export const endAnnouncement = (id: string) => call<void>('end_announcement', { p_id: id });
export const listTickets = (status?: string) => call<PlatformTicket[]>('platform_support_tickets', { p_status: status ?? null });
export const ticketThread = (id: string) => call<TicketMessage[]>('support_thread', { p_ticket: id });
/** 0162: support access asked for and given on the ticket, and the fix written down. */
export interface TicketAccess {
  hours: number | null; why: string | null; requested_at: string | null; answer: 'approved' | 'declined' | null;
  expires_at: string | null; live: boolean; first_used_at: string | null; resolution: string | null; resolved_at: string | null;
  context: { message?: string; route?: string; build?: string; user_agent?: string; at?: string } | null;
}
export const ticketAccess = (id: string) => call<TicketAccess | null>('ticket_access_state', { p_ticket: id });
export const requestTicketAccess = (id: string, hours: number, why: string) =>
  call<void>('platform_request_ticket_access', { p_ticket: id, p_hours: hours, p_why: why });
export const resolveTicket = (id: string, resolution: string) => call<void>('resolve_ticket', { p_ticket: id, p_resolution: resolution });
/** 0163: a plan's AI coach ceiling; null = no ceiling. */
export const setPlanAiCaps = (plan: string, daily: number | null, monthly: number | null) =>
  call<void>('set_plan_ai_caps', { p_plan: plan, p_daily: daily, p_monthly: monthly });
/** 0164: start billing a gym (a covered-until date) or clear it (no billing). */
export const setGymBilling = (gym: string, paidUntil: string | null, note: string | null) =>
  call<void>('platform_set_billing', { p_gym: gym, p_paid_until: paidUntil, p_note: note });

export const replyTicket = (id: string, body: string, close = false) =>
  call<void>('reply_support_ticket', { p_ticket: id, p_body: body, p_close: close });
export const setTicketStatus = (id: string, status: 'open' | 'closed') => call<void>('set_ticket_status', { p_ticket: id, p_status: status });
export const bell = () => call<BellItem[]>('platform_bell');
/** Fired on window after a page changes something the sidebar badges or the bell count. */
export const CHANGED = 'platform:changed';

// ---- 0138: billing settings, receipts, reminders, capacity -----------------------------------
export interface BillingSettings {
  grace_days: number; reminder_days: number[]; business_name: string; business_address: string | null;
  business_email: string | null; business_phone: string | null; receipt_note: string | null;
}
export interface Receipt {
  receipt_no: string; amount: string; paid_on: string; covers_from: string | null; covers_until: string;
  method: string | null; reference: string | null; plan_name: string | null; gym_name: string; gym_address: string | null;
  business_name: string; business_address: string | null; business_email: string | null; business_phone: string | null;
  receipt_note: string | null;
}
export interface CapacityRow { kind: 'database' | 'table' | 'bucket' | 'storage' | 'gym' | 'users'; key: string; label: string; used: number; cap: number | null }

export const billingSettings = async () => (await call<BillingSettings[]>('billing_settings'))[0] ?? null;
export const saveBillingSettings = (b: BillingSettings) => call<void>('set_billing_settings', {
  p_grace_days: b.grace_days, p_reminder_days: b.reminder_days, p_business_name: b.business_name,
  p_business_address: b.business_address, p_business_email: b.business_email, p_business_phone: b.business_phone,
  p_receipt_note: b.receipt_note });
export const paymentReceipt = async (id: string) => (await call<Receipt[]>('gym_payment_receipt', { p_payment: id }))[0] ?? null;
export const capacity = async () => (await call<CapacityRow[]>('platform_capacity')).map((r) => ({ ...r, used: Number(r.used), cap: r.cap === null ? null : Number(r.cap) }));
/** Reminders to every gym's owners before a lock (0138). Never throws; a sweep never breaks a page. */
export const sweepBilling = () => { void supabase.rpc('billing_reminders_sweep').then(() => undefined, () => undefined); };

// ---- 0148: applicants we talk to, and gyms that pay from anywhere ----------------------------
export interface ApplicationMessage { id: string; from_platform: boolean; body: string; author_name: string | null; created_at: string;
  /** 0158: the payment method this message sent, if it sent one. */
  method_label?: string | null; method_kind?: string | null }
export interface PaymentMethod {
  id: string; kind: 'gcash' | 'maya' | 'bank' | 'other'; label: string; account_name: string | null;
  account_number: string | null; qr_image: string | null; instructions: string | null; sort_order: number; active: boolean;
}
export interface PaymentClaim {
  id: string; gym_id: string; gym_name: string; plan_key: string | null; plan_name: string | null;
  price_monthly: string | null; paid_until: string | null; amount: string; paid_on: string; method_label: string;
  reference: string; months: number; proof_image: string | null; note: string | null;
  status: 'pending' | 'verified' | 'rejected'; reason: string | null; submitted_by_name: string | null;
  created_at: string; decided_at: string | null; payment_id: string | null;
}

/** The applicant's private status page on the website. */
export const SITE = 'https://corefitness-site.vercel.app';
export const statusLink = (token: string) => `${SITE}/#status/${token}`;

// ---- PayMongo, part 1 (0191) ---------------------------------------------------------------

export interface OnlinePaymentRow {
  id: string; gym_id: string | null; gym_name: string | null; purpose: string; description: string; amount: number | string;
  status: 'paid' | 'expired' | 'failed' | 'pending'; method: string | null; payment_id: string | null; created_at: string; paid_at: string | null;
}
export const onlinePayments = () => call<OnlinePaymentRow[]>('platform_paymongo_checkouts');
export const setColoursPrice = (price: number) => call<void>('platform_set_custom_colours_price', { p_price: price });
/** The custom-colours price (platform_billing has no read policy; a definer reader). */
export const themePrice = () => call<number | string | null>('platform_custom_colours_price');

// ---- AI coach top-ups (0189) --------------------------------------------------------------

export interface AiTopupRow {
  id: string; gym_id: string; gym_name: string; packs: number; messages: number; amount: number | string; reference: string;
  proof_image: string | null; status: 'pending' | 'paid' | 'rejected'; reason: string | null; created_at: string; decided_at: string | null; balance: number;
}
export const aiTopups = () => call<AiTopupRow[]>('platform_ai_topups');
export const decideTopup = (id: string, paid: boolean, reason: string | null) =>
  call<void>('platform_decide_topup', { p_id: id, p_paid: paid, p_reason: reason });
export const topupPrice = async () => ((await call<{ messages: number; price: number | string }[]>('platform_topup_price')) ?? [])[0] ?? null;
export const setTopupPrice = (messages: number, price: number) => call<void>('platform_set_topup', { p_messages: messages, p_price: price });

// ---- what gyms tell Core Fitness (0188) -------------------------------------------------

export interface IdeaRow {
  id: string; gym_id: string; gym_name: string; title: string; body: string | null;
  status: 'open' | 'planned' | 'done' | 'not_now'; platform_note: string | null; created_at: string; decided_at: string | null;
}
export interface FeedbackData {
  ratings: { gym_id: string; gym_name: string; stars: number; comment: string | null; created_at: string; current: boolean }[];
  average: number | string | null;
  ideas: IdeaRow[];
  testimonials: { id: string; gym_name: string; quote: string; shown_name: string; shown_role: string | null;
    status: 'pending' | 'approved' | 'declined'; created_at: string; decided_at: string | null }[];
}
export const feedback = () => call<FeedbackData>('platform_feedback');
export const setIdea = (id: string, status: IdeaRow['status'], note: string | null) =>
  call<void>('platform_set_feature_request', { p_id: id, p_status: status, p_note: note });
export const setTestimonial = (id: string, approve: boolean) => call<void>('platform_set_testimonial', { p_id: id, p_approve: approve });
/** Which tickets are bug reports, and their screenshots. Empty before 0188. */
export async function ticketExtras(ids: string[]): Promise<Map<string, { kind: string; screenshot: string | null }>> {
  if (!ids.length) return new Map();
  try { return new Map((await call<{ id: string; kind: string; screenshot: string | null }[]>('ticket_extras', { p_ids: ids })).map((r) => [r.id, r])); }
  catch { return new Map(); }
}
export async function supportScreenshot(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('support').createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

// ---- applicant accounts and documents (0187) -------------------------------------------

export interface DocKind { kind: string; label: string; needs_expiry: boolean; sort_order: number }
export interface AppDocument {
  id: string; kind: string; label: string; path: string; file_name: string | null; expires_on: string | null;
  status: 'draft' | 'pending' | 'verified' | 'rejected' | 'requested' | 'replaced'; reason: string | null; uploaded_at: string; reviewed_at: string | null;
}
export interface DocSummary { application_id: string; verified: number; waiting: number; rejected: number; missing: string[] }

export const documentKinds = async () =>
  (await call<DocKind[]>('application_document_kinds')).sort((a, b) => a.sort_order - b.sort_order);
export const applicationDocuments = (id: string) => call<AppDocument[]>('application_documents_of', { p_application: id });
/** What was read from each sent document and what does not add up (0280). A suggestion: a person still verifies. */
export interface DocReading {
  readable: boolean; looks_like: string | null; business_name: string | null; owner_name: string | null;
  id_number: string | null; issued_on: string | null; expires_on: string | null; valid_for_year: string | null;
  confidence: 'high' | 'medium' | 'low';
}
export const documentChecks = (id: string) =>
  call<{ document_id: string; reading: DocReading | null; warnings: string[] }[]>('application_document_checks', { p_application: id });
export const reviewDocument = (id: string, ok: boolean, reason: string | null) =>
  call<void>('platform_review_document', { p_document: id, p_ok: ok, p_reason: reason });
/** Send a document back — one being checked, or one already verified (0223). */
export const requestDocumentAgain = (id: string, reason: string) =>
  call<void>('request_document_again', { p_document: id, p_reason: reason });
/** Per application: verified/waiting/rejected and what is still missing. Empty before 0187. */
export async function documentSummaries(): Promise<Map<string, DocSummary>> {
  try { return new Map((await call<DocSummary[]>('platform_application_documents_summary')).map((r) => [r.application_id, r])); }
  catch { return new Map(); }
}
/** 0224: an application on a paid plan — what it owes before approval, and its latest payment (null: none yet). */
export interface AppPayment {
  application_id: string; plan_name: string; amount: number; months: number;
  payment_id: string | null; status: 'pending' | 'paid' | 'refused' | null; method_label: string | null;
  reference: string | null; reason: string | null; created_at: string | null; decided_at: string | null;
}
/** Per application with something to pay. Empty before 0224 — and then nothing is asked to pay first. */
export async function applicationPayments(): Promise<Map<string, AppPayment>> {
  try { return new Map((await call<AppPayment[]>('platform_application_payments')).map((r) => [r.application_id, r])); }
  catch { return new Map(); }
}
/** The platform found the payment in its own history — or did not, and says why. */
export const confirmApplicationPayment = (id: string, ok: boolean, reason: string | null) =>
  call<void>('confirm_application_payment', { p_payment: id, p_ok: ok, p_reason: reason });
/** Which applications have an account behind them (0187). Empty before 0187. */
export async function applicationAccounts(): Promise<Set<string>> {
  try { return new Set((await call<{ application_id: string; has_account: boolean }[]>('platform_application_accounts')).filter((r) => r.has_account).map((r) => r.application_id)); }
  catch { return new Set(); }
}
/**
 * Each gym's front photo from its application (0267), as short-lived signed URLs keyed by gym.
 * Empty before 0267 or when nothing was uploaded: the card then falls back to the logo.
 */
export async function gymFrontPhotos(): Promise<Map<string, string>> {
  try {
    const rows = await call<{ gym_id: string; path: string }[]>('platform_gym_front_photos');
    if (!rows?.length) return new Map();
    const { data } = await supabase.storage.from('applications').createSignedUrls(rows.map((r) => r.path), 3600);
    const byPath = new Map((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
    return new Map(rows.filter((r) => byPath.has(r.path)).map((r) => [r.gym_id, byPath.get(r.path)!]));
  } catch { return new Map(); }
}
export async function documentUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('applications').createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}
/**
 * The one hard delete (0187): a turned-down or called-off applicant's account.
 * Their files go first (storage cannot be emptied from SQL), then the account;
 * the application row stays as the platform's record.
 */
export async function deleteApplicant(app: Application): Promise<void> {
  const docs = await applicationDocuments(app.id);
  if (docs.length) {
    const { error } = await supabase.storage.from('applications').remove(docs.map((d) => d.path));
    if (error) throw new Error(error.message);
  }
  await call<void>('platform_delete_applicant', { p_application: app.id });
}
/**
 * Mail the applicant (0187) — every answer, verdict and decision. Returns a line
 * for the screen saying what happened; never throws, and never claims a send
 * that did not happen: with no provider the record is kept and it says so.
 */
export async function emailApplicant(app: Application,
  kind: 'application_message' | 'application_documents' | 'application_approved' | 'application_rejected',
  subject: string, body: string): Promise<string> {
  try {
    const r = await sendEmail({
      to: app.email, toName: app.owner_name, kind, subject: `${subject}, ${app.gym_name}`,
      body: `Hi ${app.owner_name.split(' ')[0]},\n\n${body}\n\nRead and answer at ${SITE}/#account (sign in with the account you applied with).\n\n— Core Fitness`,
    });
    if (!r.configured) return `Not emailed, no mail provider is set up yet. ${app.owner_name.split(' ')[0]} sees it when they sign in.`;
    return r.status === 'sent' ? `Emailed to ${app.email}.` : `The email to ${app.email} did not go: ${r.error ?? r.status}.`;
  } catch (e) {
    return `Not emailed: ${e instanceof Error ? e.message : 'unknown error'}.`;
  }
}

/** 0156: the gym documents — which version is in effect, and which gyms have agreed to it. */
export interface GymTermsRow {
  gym_id: string; gym_name: string; published: string | null;
  accepted_version: string | null; accepted_at: string | null; accepted_by: string | null;
  /** The version the owner agreed to when they applied (0154), if they did. */
  from_application: string | null;
}
export const gymTerms = () => call<GymTermsRow[]>('platform_gym_terms');
export const publishGymTerms = (version: string | null) => call<void>('platform_publish_gym_terms', { p_version: version });

export const applicationThread = (id: string) => call<ApplicationMessage[]>('platform_application_thread', { p_id: id });
export const replyApplication = (id: string, body: string) => call<void>('platform_application_reply', { p_id: id, p_body: body });
/** 0158: send one saved way to pay inside the conversation — the applicant sees it as a card, kept current. */
export const sendApplicationPayment = (id: string, method: string, note: string | null) =>
  call<void>('platform_application_send_payment', { p_id: id, p_method: method, p_note: note });

export const paymentMethods = () => call<PaymentMethod[]>('platform_payment_options');
export const savePaymentMethod = (m: Omit<PaymentMethod, 'id'> & { id?: string | null }) => call<string>('save_payment_method', {
  p_id: m.id ?? null, p_kind: m.kind, p_label: m.label, p_account_name: m.account_name, p_account_number: m.account_number,
  p_qr_image: m.qr_image, p_instructions: m.instructions, p_sort: m.sort_order, p_active: m.active });
export const removePaymentMethod = (id: string) => call<void>('remove_payment_method', { p_id: id });

export const paymentClaims = (status: 'pending' | 'verified' | 'rejected' | null = 'pending') =>
  call<PaymentClaim[]>('platform_payment_claims', { p_status: status });
export const verifyPayment = (claim: string, coversUntil: string, amount?: number) =>
  call<string>('verify_gym_payment', { p_claim: claim, p_covers_until: coversUntil, p_amount: amount ?? null });
export const rejectPayment = (claim: string, reason: string) => call<void>('reject_gym_payment', { p_claim: claim, p_reason: reason });

// ---- 0149: numbers that explain themselves, support access that shows the gym -----------------
export interface CheckinGym {
  gym_id: string; name: string; logo_url: string | null; accent: string; checkins: number; demo: number;
  people: number; last_at: string | null; by_method: Record<string, number>;
}
export interface CheckinDay { day: string; checkins: number; demo: number }
export interface AiGym {
  gym_id: string; name: string; coach_messages: number; coach_members: number; tokens_in: number;
  tokens_out: number; est_cost_usd: number; assistant_messages: number; assistant_members: number;
}
const toNum = <T,>(rows: T[], keys: (keyof T)[]): T[] => (rows ?? []).map((r) => {
  const o = { ...r } as Record<string, unknown>;
  for (const k of keys) o[k as string] = Number(o[k as string] ?? 0);
  return o as T;
});
export const checkinsBreakdown = async (days = 30) =>
  toNum(await call<CheckinGym[]>('platform_checkins_breakdown', { p_days: days }), ['checkins', 'demo', 'people']);
export const checkinsDaily = async (days = 30) =>
  toNum(await call<CheckinDay[]>('platform_checkins_daily', { p_days: days }), ['checkins', 'demo']);
export const aiOverview = async (days = 30) => toNum(await call<AiGym[]>('platform_ai_overview', { p_days: days }),
  ['coach_messages', 'coach_members', 'tokens_in', 'tokens_out', 'est_cost_usd', 'assistant_messages', 'assistant_members']);

/** 0286: per gym, the coach's cost (pesos only once a rate is set), AI top-ups paid, and all paid to Core Fitness. */
export interface AiMoney { gym_id: string; cost_usd: number; cost_php: number | null; topups_paid: number; plan_paid: number }
export const aiMoney = async (days = 30) => (await call<AiMoney[]>('platform_ai_money', { p_days: days }) ?? []).map((r) => ({
  ...r, cost_usd: Number(r.cost_usd), cost_php: r.cost_php == null ? null : Number(r.cost_php),
  topups_paid: Number(r.topups_paid), plan_paid: Number(r.plan_paid),
}));
export interface AiRates { usd_php: number | null; usd_per_mtok_in: number; usd_per_mtok_out: number }
export const aiRates = async () => ((await call<AiRates[]>('platform_ai_rates')) ?? [])[0] ?? null;
export const setAiRates = (usdPhp: number | null, inUsd: number, outUsd: number) =>
  call<void>('platform_set_ai_rates', { p_usd_php: usdPhp, p_in: inUsd, p_out: outUsd });

/** The whole gym as one read-only document, while its grant is live. Logged in both logs. */
export interface SupportSnapshot {
  grant: { reason: string | null; expires_at: string; granted_by: string | null };
  gym: { id: string; name: string; slug: string; status: string; plan: string; paid_until: string | null;
         created_at: string; onboarded_at: string | null; lock_reason: string | null };
  settings: { phone: string | null; email: string | null; address: string | null; join_policy: string;
              join_code: string | null; accent: string | null; accent_action: string | null; logo_url: string | null } | null;
  counts: Record<string, number> | null;
  staff: { name: string | null; email: string | null; role: string; status: string; last_sign_in_at: string | null }[];
  members: { name: string | null; email: string | null; status: string; joined: string | null; last_sign_in_at: string | null }[];
  invitations: { email: string; name: string | null; role: string; created_at: string; expires_at: string;
                 accepted_at: string | null; revoked_at: string | null; state: string; has_account: boolean }[];
  pending_registrations: number;
  activity: { at: string; action: string; summary: string; by: string | null }[];
  errors: { at: string; app: string; route: string | null; message: string }[];
  plans: { name: string; price: string | null; active: string | null }[];
}
export const supportSnapshot = (gym: string) => call<SupportSnapshot>('platform_support_snapshot', { p_gym: gym });

/** The SQL path for a password reset (0149), used when the Edge Function cannot be reached. */
export const resetGymPasswordSql = async (gym: string, user: string, password: string) =>
  (await call<{ email: string | null; is_owner: boolean }[]>('platform_reset_gym_password', { p_gym: gym, p_user: user, p_password: password }))[0];

// ---- What's new (0212): short notes per app, each person sees the newest once ----------------------
export type ReleaseApp = 'admin' | 'member' | 'trainer';
export interface Release { id: string; app: ReleaseApp; title: string; items: string[]; published_at: string; seen: number }
export const listReleases = () => call<Release[]>('platform_releases');
export const saveRelease = (r: { id: string | null; app: ReleaseApp; title: string; items: string[] }) =>
  call<string>('platform_save_release', { p_id: r.id, p_app: r.app, p_title: r.title, p_items: r.items });
export const deleteRelease = (id: string) => call<void>('platform_delete_release', { p_id: id });

// ---- 0226: People — anyone, across every gym; the platform suspends and lifts ----
export interface PersonRow {
  id: string; name: string | null; email: string;
  gyms: { gym: string; role: string; status: string }[];
  applicant: boolean; platform_admin: boolean;
  suspended_reason: string | null; suspended_at: string | null;
}
export interface SuspendedRow { id: string; name: string | null; email: string; reason: string; suspended_at: string; gyms: string[] }
export const searchPeople = (q: string) => call<PersonRow[]>('platform_search_people', { p_q: q });
export const suspendedPeople = () => call<SuspendedRow[]>('platform_suspended_people');
export const suspendPerson = (id: string, reason: string) => call<void>('platform_suspend', { p_person: id, p_reason: reason });
export const liftSuspension = (id: string) => call<void>('platform_lift_suspension', { p_person: id });

// ---- 0265: appeals against a suspension — once each; any platform admin decides, with a note the person reads ----
export interface AppealRow {
  id: string; person: string; name: string | null; email: string | null; reason: string; suspended_at: string;
  statement: string; attachment: string | null; status: 'pending' | 'upheld' | 'lifted';
  decision_note: string | null; decided_at: string | null; created_at: string;
}
export const appealsList = () => call<AppealRow[]>('platform_appeals_list', { p_status: 'all' });
export const decideAppeal = (id: string, lift: boolean, note: string) => call<void>('platform_decide_appeal', { p_appeal: id, p_lift: lift, p_note: note });
/** The appeal's file, from the private 'appeals' bucket, for five minutes. */
export async function appealFileUrl(path: string): Promise<string | null> {
  const { data } = await supabase.storage.from('appeals').createSignedUrl(path, 300);
  return data?.signedUrl ?? null;
}

/** Tells the person themself — the only place the reason goes. Says plainly when no mail went. */
export async function emailSuspension(p: { email: string; name: string | null }, lifted: boolean, reason?: string): Promise<string> {
  const first = (p.name ?? '').split(' ')[0] || 'there';
  try {
    const r = await sendEmail({
      to: p.email, toName: p.name ?? undefined, kind: 'account_suspended',
      subject: lifted ? 'Your Core Fitness account is active again' : 'Your Core Fitness account is suspended',
      body: lifted
        ? `Hi ${first},\n\nCore Fitness has lifted the suspension on your account. You can sign in to every app again.\n\n— Core Fitness`
        : `Hi ${first},\n\nCore Fitness has suspended your account, so you cannot use the member, coach or gym apps for now.\n\nThe reason: ${reason}\n\nIf you think this is a mistake, sign in to the app and appeal: Core Fitness reviews each suspension once.\n\n— Core Fitness`,
    });
    if (!r.configured) return `Not emailed, no mail provider is set up yet. They see ${lifted ? 'it' : 'the reason'} when they sign in.`;
    return r.status === 'sent' ? `Emailed to ${p.email}.` : `The email to ${p.email} did not go: ${r.error ?? r.status}.`;
  } catch (e) {
    return `Not emailed: ${e instanceof Error ? e.message : 'unknown error'}.`;
  }
}

/** Which PayMongo key Core Fitness has saved — read from the key's prefix by the Edge Function; the key never comes back.
 *  null = the function could not be reached. */
export async function paymongoMode(): Promise<{ configured: boolean; live: boolean } | null> {
  const { data, error } = await supabase.functions.invoke('paymongo-checkout', { body: { probe: true } });
  if (error || !data || typeof data.configured !== 'boolean') return null;
  return { configured: data.configured, live: data.live === true };
}

// ---- demo gyms for a load test (0238) ----------------------------------------------
/** One demo gym as built so far: its number, name, town, link name, plan, steps done (6 = complete), members. */
export interface DemoGym { n: number; name: string; town: string; slug: string | null; plan: string | null; steps_done: number; members: number }
export const demoGyms = async (): Promise<DemoGym[]> =>
  (await call<DemoGym[]>('demo_summary')).map((g) => ({ ...g, members: Number(g.members) }));
/** One step of one demo gym (1 the gym and staff, 2–5 fifty members each, 6 coaching, chats, points, badges). */
export const demoGymStep = (n: number, step: number, password: string) =>
  call<string>('demo_gym_step', { p_n: n, p_step: step, p_password: password });
/** One removal step (1 the gym's rows, 2 its people and sign-ins). */
export const demoRemoveStep = (n: number, step: number) => call<string>('demo_remove_step', { p_n: n, p_step: step });

// ---- 0320: owners ask to change plans -----------------------------------------------------------
export interface PlanRequestRow {
  id: string; gym_id: string; gym_name: string; from_name: string | null; to_plan: string; to_name: string; note: string | null;
  status: 'pending' | 'approved' | 'declined' | 'withdrawn'; reason: string | null; created_at: string; decided_at: string | null;
  members: number; max_members: number | null; price_monthly: number | string | null;
}
export const planRequests = () => call<PlanRequestRow[]>('platform_plan_requests');
export const decidePlanRequest = (id: string, approve: boolean, reason: string | null) =>
  call<void>('platform_decide_plan_request', { p_id: id, p_approve: approve, p_reason: reason });
