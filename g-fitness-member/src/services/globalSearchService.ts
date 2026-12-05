import { supabase } from '../lib/supabaseClient';
import { getGymContext } from '../lib/gymContext';
import { moduleOn, type FeatureKey, type GymApp } from '../lib/gymApp';
import { safeSearchPath, type SearchEntry, type SearchGroup } from '../lib/globalSearch';

type Row = Record<string, unknown>;
export interface SearchBatch {
  source: string;
  label: string;
  entries: SearchEntry[];
  done: boolean;
  error?: string;
}
interface Context {
  user: string;
  gym: string;
  signal: AbortSignal;
  emit: (batch: SearchBatch) => void;
}
interface Provider {
  id: string;
  label: string;
  module?: FeatureKey;
  run: (ctx: Context) => Promise<void>;
}
const PAGE = 250;
const row = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {});
const text = (r: Row, key: string): string =>
  typeof r[key] === 'string' || typeof r[key] === 'number' ? String(r[key]) : '';
const first = (r: Row, keys: string[], fallback: string) =>
  keys.map((k) => text(r, k)).find(Boolean) ?? fallback;
const joined = (v: unknown) => row(Array.isArray(v) ? v[0] : v);
const ignored =
  /^(?:id|.*_id|sort_order|position|created_by|updated_by|recorded_by|is_active|hidden|published|archived|counts|can_.*|.*_path)$/;
function readable(value: unknown, depth = 0): string {
  if (depth > 4 || value == null || typeof value === 'boolean') return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) {
    const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
    if (!Number.isNaN(date.getTime()))
      return `${value} (${date.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })})`;
  }
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value))
    return value
      .map((v) => readable(v, depth + 1))
      .filter(Boolean)
      .join('\n');
  return Object.entries(row(value))
    .filter(([k]) => !ignored.test(k))
    .map(([k, v]) => {
      const words = readable(v, depth + 1);
      return words ? `${k.replace(/_/g, ' ')}: ${words}` : '';
    })
    .filter(Boolean)
    .join('\n');
}
function dated(r: Row): string {
  const value = first(
    r,
    [
      'measured_on',
      'performed_on',
      'paid_on',
      'starts_at',
      'start_time',
      'check_in_time',
      'created_at',
      'due_on',
    ],
    '',
  );
  if (!value) return '';
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' });
}
function record(
  source: string,
  r: Row,
  group: SearchGroup,
  title: string,
  path: string,
  subtitle = '',
  direct = false,
): SearchEntry {
  return {
    id: `${source}:${first(r, ['id', 'profile_id', 'post_id'], title)}`,
    group,
    title,
    subtitle,
    path: safeSearchPath(path),
    text: readable(r),
    direct,
  };
}
type Scope = 'gym' | 'member' | 'user' | 'profile' | 'member-profile' | 'public';
function table(
  id: string,
  label: string,
  tableName: string,
  scope: Scope,
  group: SearchGroup,
  path: string,
  map?: (r: Row, ctx: Context) => SearchEntry,
  options: {
    module?: FeatureKey;
    select?: string;
    filters?: Record<string, string | boolean>;
    order?: string;
  } = {},
): Provider {
  return {
    id,
    label,
    module: options.module,
    async run(ctx) {
      const filters: Record<string, string | boolean> = { ...options.filters };
      if (scope === 'gym' || scope === 'member' || scope === 'user') filters.gym_id = ctx.gym;
      if (scope === 'member') filters.member_id = ctx.user;
      if (scope === 'user') filters.user_id = ctx.user;
      if (scope === 'profile') filters.id = ctx.user;
      if (scope === 'member-profile') filters.profile_id = ctx.user;
      let offset = 0;
      while (!ctx.signal.aborted) {
        const response = await supabase
          .from(tableName)
          .select(options.select ?? '*')
          .match(filters)
          .order(options.order ?? 'id')
          .range(offset, offset + PAGE - 1)
          .abortSignal(ctx.signal);
        if (response.error) throw response.error;
        const rows = (response.data ?? []) as unknown as Row[];
        const entries = rows
          .filter((r) => r.hidden !== true && r.removed !== true)
          .map((r) =>
            map
              ? map(r, ctx)
              : record(
                  id,
                  r,
                  group,
                  first(r, ['title', 'name', 'activity', 'description'], label),
                  path,
                  [label, dated(r)].filter(Boolean).join(' · '),
                ),
          );
        ctx.emit({ source: id, label, entries, done: rows.length < PAGE });
        if (rows.length < PAGE) return;
        offset += rows.length;
      }
    },
  };
}
async function rpc(name: string, ctx: Context, args: Record<string, unknown> = {}): Promise<unknown> {
  if (ctx.signal.aborted) throw new DOMException('Search cancelled', 'AbortError');
  const { data, error } = await supabase.rpc(name, args).abortSignal(ctx.signal);
  if (error) throw error;
  return data;
}
function rpcSource(
  id: string,
  label: string,
  module: FeatureKey | undefined,
  name: string,
  group: SearchGroup,
  path: string,
  map?: (r: Row, ctx: Context) => SearchEntry,
): Provider {
  return {
    id,
    label,
    module,
    async run(ctx) {
      const value = await rpc(name, ctx);
      const rows = (Array.isArray(value) ? value : value ? [value] : []) as Row[];
      ctx.emit({
        source: id,
        label,
        done: true,
        entries: rows
          .filter((r) => r.hidden !== true && r.removed !== true)
          .map((r) =>
            map
              ? map(r, ctx)
              : record(
                  id,
                  r,
                  group,
                  first(r, ['title', 'name', 'reference'], label),
                  path,
                  [label, dated(r)].filter(Boolean).join(' · '),
                ),
          ),
      });
    },
  };
}

function providers(app: GymApp | null): Provider[] {
  const all: Provider[] = [
    table('me', 'Your profile', 'profiles', 'profile', 'People', '/member/profile', (r, ctx) => {
      const name = [text(r, 'first_name'), text(r, 'last_name')].filter(Boolean).join(' ');
      return {
        ...record('person', r, 'People', name, '/member/profile', 'You · Profile', true),
        text: `${readable({ ...r, email: /@no-email\.invalid$/i.test(text(r, 'email')) ? null : r.email })} person people profile yourself`,
        person: { id: ctx.user, name, photo: text(r, 'photo_url') || null, role: 'Your profile', own: true },
      };
    }),
    table(
      'personal',
      'Personal details',
      'member_profiles',
      'member-profile',
      'Your records',
      '/member/profile',
      (r) =>
        record(
          'personal',
          r,
          'Your records',
          'Your personal and emergency details',
          '/member/profile',
          'Profile · Contact, address and training preferences',
        ),
      { order: 'profile_id' },
    ),
    table(
      'coaches',
      'Coaches',
      'public_trainers',
      'public',
      'People',
      '/member/book-class?tab=coach',
      (r) => {
        const name = [text(r, 'first_name'), text(r, 'last_name')].filter(Boolean).join(' ');
        return {
          ...record(
            'person',
            r,
            'People',
            name,
            `/member/trainer/${encodeURIComponent(text(r, 'id'))}`,
            text(r, 'specialization') || 'Coach',
            true,
          ),
          text: `${readable(r)} coach trainer instructor person people profile`,
          person: { id: text(r, 'id'), name, photo: text(r, 'photo_url') || null, role: 'Coach' },
        };
      },
      { module: 'coaching' },
    ),
    table(
      'exercises',
      'Exercises',
      'exercises',
      'public',
      'Training & library',
      '/member/workouts',
      undefined,
      { filters: { is_active: true } },
    ),
    table(
      'resources',
      'Training resources',
      'workout_resources',
      'public',
      'Training & library',
      '/member/workouts',
      undefined,
      { filters: { is_active: true } },
    ),
    table(
      'classes',
      'Classes',
      'classes',
      'gym',
      'Training & library',
      '/member/book-class?tab=classes',
      (r) => ({
        ...record(
          'class',
          r,
          'Training & library',
          first(r, ['name'], 'Class'),
          '/member/book-class?tab=classes',
          [dated(r), text(r, 'level'), 'Class'].filter(Boolean).join(' · '),
        ),
        relatedPeople: [text(r, 'trainer_id')].filter(Boolean),
      }),
      { module: 'classes' },
    ),
    table(
      'programs',
      'Training programs',
      'gym_programs',
      'gym',
      'Training & library',
      '/member/programs',
      (r) =>
        record(
          'program',
          r,
          'Training & library',
          first(r, ['name'], 'Training program'),
          `/member/program/${encodeURIComponent(text(r, 'id'))}`,
          'Training program',
          true,
        ),
      { module: 'programs', filters: { published: true, hidden: false } },
    ),
    table(
      'routines',
      'Your routines',
      'workout_routines',
      'member',
      'Training & library',
      '/member/track',
      undefined,
    ),
    table(
      'workouts',
      'Workout logs and sets',
      'workout_logs',
      'member',
      'Your records',
      '/member/workout-history',
      (r) =>
        record(
          'workout',
          r,
          'Your records',
          `${first(r, ['activity'], 'Workout')} · ${dated(r)}`,
          '/member/workout-history',
          'Workout log · Sets, reps and weights',
        ),
      {
        select:
          '*, workout_sets(set_number,reps,weight_kg,duration_seconds,distance_m,custom_name,exercises(name))',
      },
    ),
    table(
      'body',
      'Body readings',
      'body_measurements',
      'member',
      'Your records',
      '/member/progress/readings',
      (r) =>
        record(
          'body',
          r,
          'Your records',
          `Body reading · ${dated(r)}`,
          '/member/progress/readings',
          [
            text(r, 'weight_kg') ? `${text(r, 'weight_kg')} kg` : 'Measurements',
            text(r, 'height_cm') ? `${text(r, 'height_cm')} cm` : '',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      { module: 'progress' },
    ),
    table('payments', 'Payments', 'payments', 'member', 'Your records', '/member/payments', (r) =>
      record(
        'payment',
        r,
        'Your records',
        first(r, ['invoice_number'], 'Payment'),
        '/member/payments',
        [`₱${text(r, 'amount')}`, text(r, 'status'), dated(r)].filter(Boolean).join(' · '),
      ),
    ),
    table('visits', 'Gym visits', 'attendance', 'member', 'Your records', '/member/visits', (r) =>
      record(
        'visit',
        r,
        'Your records',
        `${text(r, 'activity') || 'Gym visit'} · ${dated(r)}`,
        '/member/visits',
        'Attendance · Check-in',
      ),
    ),
    table(
      'bookings',
      'Your class bookings',
      'bookings',
      'member',
      'Your records',
      '/member/sessions',
      (r) =>
        record(
          'booking',
          r,
          'Your records',
          first(joined(r.classes), ['name'], 'Class booking'),
          '/member/sessions',
          [text(r, 'status'), dated(r)].filter(Boolean).join(' · '),
        ),
      { module: 'classes', select: '*, classes(name,description)' },
    ),
    table(
      'sessions',
      'Your coach sessions',
      'pt_sessions',
      'member',
      'Your records',
      '/member/sessions',
      (r) => ({
        ...record(
          'session',
          r,
          'Your records',
          `Coach session · ${dated(r)}`,
          '/member/sessions',
          [text(r, 'status'), text(r, 'notes')].filter(Boolean).join(' · '),
        ),
        relatedPeople: [text(r, 'trainer_id')].filter(Boolean),
      }),
      { module: 'coaching' },
    ),
    table(
      'renewals',
      'Renewal requests',
      'renewal_requests',
      'member',
      'Your records',
      '/member/renew-membership',
      undefined,
    ),
    table(
      'membership-events',
      'Membership changes',
      'membership_events',
      'member',
      'Your records',
      '/member/membership',
      undefined,
    ),
    table(
      'memberships',
      'Your memberships',
      'memberships',
      'member',
      'Your records',
      '/member/membership',
      (r) =>
        record(
          'membership',
          r,
          'Your records',
          first(joined(r.membership_plans), ['name'], 'Membership'),
          '/member/membership',
          first(r, ['status'], 'Membership'),
        ),
      { select: '*, membership_plans(name,description)' },
    ),
    table(
      'notifications',
      'Inbox and announcements',
      'notifications',
      'user',
      'Gym news',
      '/member/notifications',
      (r) =>
        record(
          'notification',
          r,
          text(r, 'type') === 'announcement' ? 'Gym news' : 'Your records',
          first(r, ['title'], 'Inbox update'),
          safeSearchPath(r.action_url),
          [text(r, 'message'), dated(r)].filter(Boolean).join(' · '),
        ),
    ),
    table('events', 'Gym events', 'events', 'gym', 'Gym news', '/member/events', undefined, {
      module: 'events',
    }),
    table(
      'equipment',
      'Equipment',
      'gym_equipment',
      'gym',
      'Shop & equipment',
      '/member/equipment',
      undefined,
      { module: 'equipment' },
    ),
    table('rewards', 'Rewards', 'rewards', 'gym', 'Shop & equipment', '/member/rewards', undefined, {
      module: 'engagement',
      filters: { is_active: true },
    }),
    table(
      'challenges',
      'Challenges',
      'challenges',
      'gym',
      'Training & library',
      '/member/rewards?tab=challenges',
      undefined,
      { module: 'engagement', filters: { is_active: true } },
    ),
    table(
      'redemptions',
      'Your reward requests',
      'reward_redemptions',
      'member',
      'Your records',
      '/member/rewards/requests',
      undefined,
      { module: 'engagement' },
    ),
    table(
      'points',
      'Your points history',
      'point_ledger',
      'member',
      'Your records',
      '/member/rewards',
      undefined,
      { module: 'points' },
    ),
    table('plans', 'Your gym plan', 'gym_plans', 'member', 'Your records', '/member/gym-plan', undefined),
    rpcSource('shop', 'Shop products', 'shop', 'shop_catalog', 'Shop & equipment', '/member/shop'),
    rpcSource('orders', 'Your shop orders', 'shop', 'my_shop_orders', 'Your records', '/member/shop'),
    rpcSource('reels', 'Gym reels', 'reels', 'gym_reels_feed', 'Gym news', '/member/reels'),
    rpcSource('gyms', 'Your gyms', undefined, 'my_gyms', 'Your records', '/choose-gym'),
    rpcSource(
      'waiver',
      'Waiver and health declaration',
      undefined,
      'my_waiver_status',
      'Your records',
      '/member/waiver',
      (r) =>
        record(
          'waiver',
          r,
          'Your records',
          first(r, ['title'], 'Gym waiver'),
          '/member/waiver',
          'Waiver and your signing status',
        ),
    ),
    rpcSource(
      'parq',
      'Health questionnaire',
      undefined,
      'parq_questions',
      'Your records',
      '/member/waiver',
      (r) =>
        record(
          'parq',
          r,
          'Your records',
          first(r, ['question'], 'Health questionnaire'),
          '/member/waiver',
          'Your gym’s health questionnaire',
        ),
    ),
    rpcSource(
      'announcement',
      'Pinned gym update',
      undefined,
      'my_pinned_announcement',
      'Gym news',
      '/member/from-your-gym',
    ),
    {
      id: 'gym-details',
      label: 'Your gym information',
      async run(ctx) {
        const result = await supabase
          .from('gym_settings')
          .select('gym_name,address,phone,email,opening_time,closing_time')
          .eq('gym_id', ctx.gym)
          .abortSignal(ctx.signal)
          .maybeSingle();
        if (result.error) throw result.error;
        ctx.emit({
          source: 'gym-details',
          label: 'Your gym information',
          done: true,
          entries: result.data
            ? [
                record(
                  'gym-details',
                  row(result.data),
                  'Your records',
                  text(row(result.data), 'gym_name') || 'Gym details',
                  '/member/settings?section=gym',
                  'Gym contact and opening hours',
                ),
              ]
            : [],
        });
      },
    },
    {
      id: 'people',
      label: 'Gym people',
      module: 'gym_chat',
      async run(ctx) {
        const rows = ((await rpc('gym_chat_members', ctx)) ?? []) as Row[];
        ctx.emit({
          source: 'people',
          label: 'Gym people',
          done: true,
          entries: rows
            .filter(
              (r) =>
                text(r, 'role') !== 'left' && text(r, 'user_id') && (text(r, 'full_name') || text(r, 'name')),
            )
            .map((r) => {
              const id = text(r, 'user_id');
              const name = first(r, ['full_name', 'name'], 'Gym member');
              const coach = text(r, 'role') === 'trainer' && moduleOn(app, 'coaching');
              return {
                ...record(
                  'person',
                  { ...r, id },
                  'People',
                  name,
                  id === ctx.user
                    ? '/member/profile'
                    : coach
                      ? `/member/trainer/${encodeURIComponent(id)}`
                      : '/member/gym-chat',
                  id === ctx.user
                    ? 'You · Profile'
                    : text(r, 'role') === 'trainer'
                      ? 'Coach'
                      : text(r, 'role') === 'admin'
                        ? 'Gym owner'
                        : text(r, 'role') === 'staff'
                          ? 'Gym staff'
                          : 'Gym member',
                  id === ctx.user || coach,
                ),
                text: `${name} ${text(r, 'name')} ${text(r, 'role')} person people profile`,
                person: {
                  id,
                  name,
                  photo: text(r, 'photo') || null,
                  role: text(r, 'role'),
                  own: id === ctx.user,
                },
              };
            }),
        });
      },
    },
    {
      id: 'gym-messages',
      label: 'Gym chat history',
      module: 'gym_chat',
      async run(ctx) {
        let before = new Date().toISOString();
        const seen = new Set<string>();
        while (!ctx.signal.aborted) {
          const rows = ((await rpc('gym_chat_history', ctx, { p_before: before, p_limit: 100 })) ??
            []) as Row[];
          const fresh = rows.filter((r) => !seen.has(text(r, 'id')));
          fresh.forEach((r) => seen.add(text(r, 'id')));
          ctx.emit({
            source: 'gym-messages',
            label: 'Gym chat history',
            done: rows.length < 100,
            entries: fresh
              .filter((r) => !r.removed)
              .map((r) =>
                record(
                  'gym-message',
                  r,
                  'Messages & coaching',
                  first(r, ['title', 'name'], 'Gym chat message'),
                  '/member/gym-chat',
                  [text(r, 'body'), dated(r)].filter(Boolean).join(' · '),
                ),
              ),
          });
          if (rows.length < 100) return;
          const next = rows
            .map((r) => text(r, 'created_at'))
            .filter(Boolean)
            .sort()[0];
          if (!next || next >= before || fresh.length === 0)
            throw new Error('Older gym chat history could not be searched completely.');
          before = next;
        }
      },
    },
    {
      id: 'conversations',
      label: 'Coach conversations',
      module: 'chat',
      async run(ctx) {
        const conversations = ((await rpc('my_conversations', ctx)) ?? []) as Row[];
        for (const conversation of conversations) {
          const conversationId = text(conversation, 'id');
          const other = text(conversation, 'other_id');
          const name = first(conversation, ['other_name'], 'Coach conversation');
          ctx.emit({
            source: 'conversations',
            label: 'Coach conversations',
            done: false,
            entries: [
              {
                ...record(
                  'conversation',
                  conversation,
                  'Messages & coaching',
                  name,
                  `/member/chat/${encodeURIComponent(other)}`,
                  'Private coach conversation',
                  true,
                ),
                image: text(conversation, 'other_photo') || null,
              },
            ],
          });
          let offset = 0;
          while (!ctx.signal.aborted) {
            const result = await supabase
              .from('messages')
              .select('id,body,created_at,sender_id')
              .eq('conversation_id', conversationId)
              .order('id')
              .range(offset, offset + PAGE - 1)
              .abortSignal(ctx.signal);
            if (result.error) throw result.error;
            const rows = (result.data ?? []) as Row[];
            ctx.emit({
              source: 'conversations',
              label: 'Coach conversations',
              done: false,
              entries: rows.map((r) =>
                record(
                  'private-message',
                  r,
                  'Messages & coaching',
                  name,
                  `/member/chat/${encodeURIComponent(other)}`,
                  [text(r, 'body'), dated(r)].filter(Boolean).join(' · '),
                ),
              ),
            });
            if (rows.length < PAGE) break;
            offset += rows.length;
          }
        }
        ctx.emit({ source: 'conversations', label: 'Coach conversations', entries: [], done: true });
      },
    },
    {
      id: 'rooms',
      label: 'Coaching spaces and classwork',
      module: 'rooms',
      async run(ctx) {
        const rooms = ((await rpc('my_rooms', ctx)) ?? []) as Row[];
        for (const room of rooms) {
          const id = text(room, 'id');
          const name = first(room, ['name'], 'Coaching space');
          const path = `/member/rooms/${encodeURIComponent(id)}`;
          const people = ((await rpc('room_people', ctx, { p_room: id })) ?? []) as Row[];
          ctx.emit({
            source: 'rooms',
            label: 'Coaching spaces and classwork',
            done: false,
            entries: people
              .filter((p) => text(p, 'member_id') && text(p, 'name'))
              .map((p) => {
                const memberId = text(p, 'member_id');
                const own = memberId === ctx.user;
                const coach = p.is_trainer === true && moduleOn(app, 'coaching');
                const name = text(p, 'name');
                return {
                  id: `person:${memberId}`,
                  group: 'People',
                  title: name,
                  subtitle: `${coach ? 'Coach' : 'Gym member'} · ${text(room, 'name')}`,
                  path: own
                    ? '/member/profile'
                    : coach
                      ? `/member/trainer/${encodeURIComponent(memberId)}`
                      : path,
                  direct: own || coach,
                  text: `${name} person people profile ${text(room, 'name')}`,
                  person: {
                    id: memberId,
                    name,
                    photo: text(p, 'photo_url') || null,
                    role: coach ? 'trainer' : 'member',
                    own,
                  },
                };
              }),
          });
          ctx.emit({
            source: 'rooms',
            label: 'Coaching spaces and classwork',
            done: false,
            entries: [
              record('room', room, 'Messages & coaching', name, path, text(room, 'trainer_name'), true),
            ],
          });
          for (const nameOfRpc of ['room_stream', 'room_classwork']) {
            const rows = ((await rpc(nameOfRpc, ctx, { p_room: id })) ?? []) as Row[];
            ctx.emit({
              source: 'rooms',
              label: 'Coaching spaces and classwork',
              done: false,
              entries: rows.map((r) =>
                record(
                  `room-${nameOfRpc}`,
                  r,
                  'Messages & coaching',
                  first(r, ['title', 'author_name'], name),
                  path,
                  [name, first(r, ['body', 'instructions'], 'Classwork')].join(' · '),
                ),
              ),
            });
          }
        }
        ctx.emit({ source: 'rooms', label: 'Coaching spaces and classwork', entries: [], done: true });
      },
    },
  ];
  return all.filter((p) => moduleOn(app, p.module));
}

/** Progressive, read-only indexing. Cancels on close; no browser storage or read receipts. */
export async function loadGlobalSearch(
  app: GymApp | null,
  signal: AbortSignal,
  emit: (batch: SearchBatch) => void,
): Promise<void> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error('Sign in to search your records.');
  const gym = await getGymContext();
  if (!gym?.gymId || gym.role !== 'member') throw new Error('Choose your member gym to search its records.');
  const list = providers(app);
  let next = 0;
  for (const provider of list) emit({ source: provider.id, label: provider.label, entries: [], done: false });
  const ctx: Context = {
    user: user.id,
    gym: gym.gymId,
    signal,
    emit: (batch) => {
      if (!signal.aborted) emit(batch);
    },
  };
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (next < list.length && !signal.aborted) {
        const provider = list[next++];
        const scoped = {
          ...ctx,
          emit: (batch: SearchBatch) =>
            ctx.emit({
              ...batch,
              entries: batch.entries
                .filter((entry) => entry.title.trim())
                .map((entry) => ({ ...entry, module: entry.module ?? provider.module })),
            }),
        };
        try {
          await provider.run(scoped);
        } catch (err) {
          if (!signal.aborted)
            emit({
              source: provider.id,
              label: provider.label,
              entries: [],
              done: true,
              error: err instanceof Error ? err.message : 'This source could not be searched.',
            });
        }
      }
    }),
  );
}
