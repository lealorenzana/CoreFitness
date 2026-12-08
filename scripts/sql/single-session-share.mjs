/**
 * 0321: the gym's share of single 1-on-1 sessions. Who sets and sees it, which sessions count (completed,
 * not a no show, not cancelled, not paid at the desk, not part of a package, from the day it was switched on),
 * both group rules, the desk marking a day paid, a later session showing as owed again, and the owner's undo.
 *
 *   node <repo>/scripts/sql/single-session-share.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a3210000-0000-4000-8000-0000000000${n}`;
const A = id('0a'), B = id('0b'), C = id('0c'), D = id('0d');
const T = id('1a'), T2 = id('1b'), AD = id('2a'), ST = id('2b');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const all = async (sql) => (await db.query(sql)).rows;
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
// A Manila day `d` days ago at `h` o'clock.
const at = (d, h) => `(((manila_today() - ${d})::timestamp + interval '${h} hours') at time zone 'Asia/Manila')`;
const S = Object.fromEntries(['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 'sa'].map((k, i) => [k, id(`7${i}`)]));

await owner();
await db.exec(`
  ${[['a', A, 'member'], ['b', B, 'member'], ['c', C, 'member'], ['d', D, 'member'],
     ['rae', T, 'trainer'], ['ben', T2, 'trainer'], ['own', AD, 'admin'], ['desk', ST, 'staff']].map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@share-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@share-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id, specialization) values ('${T}', '${GYM}', 'Strength'), ('${T2}', '${GYM}', 'Strength') on conflict do nothing;
  insert into member_profiles (profile_id, gym_id, qr_code) values
    ('${A}', '${GYM}', 'QR-SA'), ('${B}', '${GYM}', 'QR-SB'), ('${C}', '${GYM}', 'QR-SC'), ('${D}', '${GYM}', 'QR-SD') on conflict do nothing;
  select act_as_gym('${GYM}');
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active)
    values ('${id('f1')}', '${GYM}', 'With coach', 900, 30, 'premium', true, true, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date) values
    ${[A, B, C, D].map((m) => `('${m}', '${GYM}', '${id('f1')}', 'active', manila_today() - 30, manila_today() + 30)`).join(',\n    ')};
  -- A is on a package with Rae: her sessions with Rae are never single sessions.
  insert into coachings (gym_id, member_id, trainer_id, kind, months, status, fee_mode, price, paid_at, starts_on, ends_on, started_by)
    values ('${GYM}', '${A}', '${T}', 'pt', 1, 'active', 'trainer_direct', 3000, now(), manila_today() - 20, manila_today() + 10, 'member');
  insert into payments (id, gym_id, member_id, amount, method, invoice_number, paid_on)
    values ('${id('e0')}', '${GYM}', '${B}', 300, 'cash', 'S-1', manila_today() - 1);
  insert into pt_sessions (id, gym_id, member_id, trainer_id, starts_at, duration_minutes, status, attended, payment_id) values
    ('${S.s1}', '${GYM}', '${B}', '${T}', ${at(1, 9)}, 60, 'approved', null, null),       -- counts
    ('${S.s2}', '${GYM}', '${C}', '${T}', ${at(1, 11)}, 60, 'approved', 'no_show', null), -- a no show
    ('${S.s3}', '${GYM}', '${D}', '${T}', ${at(1, 13)}, 60, 'rejected', null, null),      -- never happened
    ('${S.s4}', '${GYM}', '${A}', '${T}', ${at(1, 15)}, 60, 'approved', 'came', null),    -- part of A's package
    ('${S.s5}', '${GYM}', '${B}', '${T}', ${at(1, 17)}, 60, 'approved', 'came', '${id('e0')}'), -- paid at the desk
    ('${S.s6}', '${GYM}', '${C}', '${T}', ${at(1, 19)}, 60, 'approved', 'came', null),    -- a group of three
    ('${S.s7}', '${GYM}', '${D}', '${T2}', ${at(1, 9)}, 60, 'approved', null, null),      -- Ben's
    ('${S.s8}', '${GYM}', '${B}', '${T}', ${at(12, 9)}, 60, 'approved', 'came', null),    -- before the share began
    ('${S.s9}', '${GYM}', '${B}', '${T}', ${at(-1, 9)}, 60, 'approved', null, null);      -- tomorrow
  insert into pt_session_people (gym_id, session_id, member_id) values
    ('${GYM}', '${S.s6}', '${C}'), ('${GYM}', '${S.s6}', '${B}'), ('${GYM}', '${S.s6}', '${D}');`);

const setShare = (on, amount, group) => `select set_single_session_share(${on}, ${amount}, '${group}')`;
const shares = async (uid) => { await as(uid); return all(`select * from single_session_shares(manila_today() - 30, manila_today())`); };
const row = (rows, trainer, d) => rows.find((r) => r.trainer_id === trainer && r.day_offset === d);
const withOffset = async (uid) => {
  const rows = await shares(uid);
  await owner();
  const today = (await one(`select manila_today() t`)).t;
  return rows.map((r) => ({ ...r, day_offset: Math.round((today - r.day) / 86400000), owed: Number(r.owed), paid: Number(r.paid) }));
};

// ---- defaults: nothing changes until the owner says so ----
await as(AD);
let r = await one(`select * from single_session_share()`);
check('a gym that chose nothing takes no share of single sessions', r.share_on === false && Number(r.amount) === 0 && r.group_mode === 'per_session', JSON.stringify(r));
check('…and coach pay lists none', (await shares(ST)).length === 0);

// ---- who may set it ----
for (const [who, uid] of [['the desk', ST], ['a coach', T], ['a member', A]]) {
  await as(uid);
  check(`${who} cannot change it`, /Only the gym owner/.test((await tryExec(setShare(true, 150, 'per_session'))) ?? ''));
}
await db.exec(`reset role; set role anon;`);
check('a visitor cannot change it', !!(await tryExec(setShare(true, 150, 'per_session'))));
await as(AD);
check('switched on, it needs an amount above zero', /above zero/.test((await tryExec(setShare(true, 0, 'per_session'))) ?? ''));
check('a made-up group rule is refused, in words', /Choose once per session/.test((await tryExec(setShare(true, 150, 'sometimes'))) ?? ''));
check('the owner switches it on', (await tryExec(setShare(true, 150, 'per_session'))) === null);
await owner();
check('…from today', (await one(`select single_cut_since = manila_today() ok from gym_settings where gym_id = '${GYM}'`)).ok);
// Pretend it was switched on ten days ago.
await db.exec(`update gym_settings set single_cut_since = manila_today() - 10 where gym_id = '${GYM}'`);

await as(A);
r = await one(`select * from single_session_share()`);
check('a member reads that the share exists, never the amount or the rule', r.share_on === true && r.amount === null && r.group_mode === null && r.since === null, JSON.stringify(r));
check('a member cannot read coach pay', /Only coaches and the front desk/.test((await tryExec(`select * from single_session_shares(manila_today() - 30, manila_today())`)) ?? ''));
await as(T);
r = await one(`select * from single_session_share()`);
check('a coach reads the amount', Number(r.amount) === 150, JSON.stringify(r));

// ---- which sessions count, once per session ----
let rows = await withOffset(ST);
let rae = row(rows, T, 1);
check('yesterday Rae had two completed single sessions (no show, rejected, package and desk paid left out)', rae?.sessions === 2, JSON.stringify(rae));
check('…owing ₱300, once per session (the group of three counts once)', rae?.owed === 300 && rae?.paid === 0, JSON.stringify(rae));
check('Ben is listed apart, ₱150', row(rows, T2, 1)?.owed === 150, JSON.stringify(row(rows, T2, 1)));
check('a session before the share began is not owed', !rows.some((x) => x.day_offset === 12));
check('a session not yet held is not owed', !rows.some((x) => x.day_offset < 0));
check('every row names its coach', rows.every((x) => typeof x.trainer_name === 'string' && x.trainer_name.length > 0), JSON.stringify(rows));

await as(AD);
await db.exec(setShare(true, 150, 'per_member'));
rae = row(await withOffset(ST), T, 1);
check('once for each person: the group of three owes three times (₱600 in all)', rae?.owed === 600, JSON.stringify(rae));
await as(AD);
check('changing the rule keeps the start date', (await tryExec(setShare(true, 150, 'per_session'))) === null);
await owner();
check('…(still ten days ago)', (await one(`select single_cut_since = manila_today() - 10 ok from gym_settings where gym_id = '${GYM}'`)).ok);

// ---- coaches see their own ----
rows = await withOffset(T);
check('a coach sees only their own days', rows.length > 0 && rows.every((x) => x.trainer_id === T), JSON.stringify(rows));
await as(T);
check('a coach cannot mark their own day paid', /front desk records/.test((await tryExec(`select settle_single_shares('${T}', manila_today() - 1)`)) ?? ''));

// ---- the desk marks a day paid ----
await as(ST);
check('the desk cannot mark a day that has not happened', /not happened yet/.test((await tryExec(`select settle_single_shares('${T}', manila_today() + 1)`)) ?? ''));
check('…nor one before the share began', /share started on/.test((await tryExec(`select settle_single_shares('${T}', manila_today() - 12)`)) ?? ''));
r = await one(`select settle_single_shares('${T}', manila_today() - 1) total`);
check('the desk marks Rae\'s yesterday paid: ₱300', Number(r.total) === 300, JSON.stringify(r));
rae = row(await withOffset(ST), T, 1);
check('…the day now reads paid ₱300, nothing owed', rae?.paid === 300 && rae?.owed === 0 && rae?.open_sessions === 0 && !!rae?.paid_at, JSON.stringify(rae));
check('…and Ben\'s day is untouched', row(await withOffset(ST), T2, 1)?.owed === 150);
await as(ST);
check('marking it again says nothing is owed', /Nothing is owed/.test((await tryExec(`select settle_single_shares('${T}', manila_today() - 1)`)) ?? ''));

// A session that ended after the desk marked the day: owed again, never lost.
await owner();
await db.exec(`insert into pt_sessions (id, gym_id, member_id, trainer_id, starts_at, duration_minutes, status) values
  ('${S.sa}', '${GYM}', '${D}', '${T}', ${at(1, 21)}, 60, 'approved')`);
rae = row(await withOffset(ST), T, 1);
check('a session finished after the day was marked shows as owed again (₱150 open, ₱300 paid)', rae?.owed === 150 && rae?.paid === 300 && rae?.open_sessions === 1 && rae?.sessions === 3, JSON.stringify(rae));
await as(ST);
r = await one(`select settle_single_shares('${T}', manila_today() - 1) total`);
check('…and the desk marks just that one', Number(r.total) === 150, JSON.stringify(r));

// A no show recorded after the day was paid stays paid (the money changed hands).
await owner();
await db.exec(`update pt_sessions set attended = 'no_show' where id = '${S.s1}'`);
rae = row(await withOffset(ST), T, 1);
check('a session marked a no show after it was paid keeps what was paid', rae?.paid === 450 && rae?.owed === 0, JSON.stringify(rae));

// ---- only the owner undoes ----
await as(ST);
check('the desk cannot undo a recorded payment', /Only the gym owner/.test((await tryExec(`select unsettle_single_shares('${T}', manila_today() - 1)`)) ?? ''));
await as(AD);
check('the owner undoes it', (await tryExec(`select unsettle_single_shares('${T}', manila_today() - 1)`)) === null);
rae = row(await withOffset(ST), T, 1);
check('…and the day is owed again (the no show now left out)', rae?.paid === 0 && rae?.owed === 300, JSON.stringify(rae));
await as(AD);
check('undoing a day not marked says so', /was not marked paid/.test((await tryExec(`select unsettle_single_shares('${T2}', manila_today() - 5)`)) ?? ''));

// ---- off again ----
await as(AD);
await db.exec(setShare(false, 0, 'per_session'));
check('switched off, coach pay lists no single sessions', (await shares(ST)).length === 0);
await as(ST);
check('…and the desk cannot mark one', /does not take a share/.test((await tryExec(`select settle_single_shares('${T}', manila_today() - 1)`)) ?? ''));
await as(AD);
r = await one(`select * from single_session_share()`);
check('switching off keeps the amount for next time', Number(r.amount) === 150, JSON.stringify(r));

// ---- grants ----
await owner();
r = await one(`select has_function_privilege('authenticated', 'single_share_sessions(uuid, date, date)', 'execute') a,
                      has_function_privilege('anon', 'single_session_shares(date, date)', 'execute') b`);
check('the internal session list is not callable by a signed-in user, coach pay not by a visitor', !r.a && !r.b, JSON.stringify(r));
r = await one(`select relrowsecurity rls, (select count(*) from pg_policies where tablename = 'single_share_paid')::int pol
                 from pg_class where relname = 'single_share_paid'`);
check('the paid table has RLS on and no policy (definer functions only)', r.rls && r.pol === 0, JSON.stringify(r));

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
