/**
 * 0304: the audit's security leftovers. A suspension's reason is told only to the signed-in person about their own
 * account (never to a visitor, never about someone else's email); "is this email / phone taken?" is limited to 20
 * answers an hour per address for everyone but the desk, then says "not taken" (the screens fail open); a member's
 * training numbers are the database's own (no caller may run member_training_stats); gym_settings reads are the
 * caller's own gym; no trigger function is executable by anon or authenticated.
 *
 *   node <repo>/scripts/sql/audit-security.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const GYM2 = 'b3040000-0000-4000-8000-0000000000b2';
const id = (n) => `a3040000-0000-4000-8000-0000000000${n}`;
const SUS = id('01'), MEM = id('02'), DESK = id('03'), OTHER = id('04');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid, ip = '203.0.113.7') => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false);
  select set_config('request.headers', '{"x-forwarded-for":"${ip}"}', false); set role authenticated;`);
const anon = (ip = '203.0.113.7') => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);
  select set_config('request.headers', '{"x-forwarded-for":"${ip}"}', false); set role anon;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);

await owner();
const people = [['sus', SUS, 'member', 'suspended', GYM], ['mem', MEM, 'member', 'active', GYM], ['desk', DESK, 'staff', 'active', GYM], ['other', OTHER, 'member', 'active', GYM2]];
await db.exec(`
  insert into gyms (id, slug, name, status) values ('${GYM2}', 'gym-two-sec', 'Gym Two', 'active');
  insert into gym_settings (gym_id, gym_name) values ('${GYM2}', 'Gym Two') on conflict do nothing;
  ${people.map(([k, u, role, st, g]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@sec-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, phone, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@sec-test.com', '0917000${u.slice(-4)}', 'active', '${role}', '${g}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${g}', '${u}', '${role}', '${st}');`).join('\n')}
  insert into account_status_events (profile_id, gym_id, status, previous_status, reason) values ('${SUS}', '${GYM}', 'suspended', 'active', 'Unpaid locker fees');`);

// ---- 1. the reason for a suspension ----
await anon();
check('a visitor learns nothing about an email', (await tryExec(`select account_lockout_reason('sus@sec-test.com')`)) !== null
  || (await one(`select account_lockout_reason('sus@sec-test.com') r`)).r === null);
await as(MEM);
check('another member learns nothing about it', (await one(`select account_lockout_reason('sus@sec-test.com') r`)).r === null);
await as(SUS);
check('the suspended person, signed in, reads their own reason', (await one(`select account_lockout_reason('anything@else.com') r`)).r === 'Unpaid locker fees');

// ---- 2. is this email taken? ----
await anon('198.51.100.1');
check('a visitor gets a true answer at first', (await one(`select is_email_taken('mem@sec-test.com') t`)).t === true);
for (let i = 0; i < 19; i++) await db.query(`select is_email_taken('nobody${i}@sec-test.com')`);
check('…after 20 an hour from one address, "not taken"', (await one(`select is_email_taken('mem@sec-test.com') t`)).t === false);
await anon('198.51.100.2');
check('…another address still gets answers', (await one(`select is_email_taken('mem@sec-test.com') t`)).t === true);
check('…phones share the limit', (await one(`select is_phone_taken('09170000002') t`)).t === true);
await as(DESK, '198.51.100.1');
check('the front desk is never limited', (await one(`select is_email_taken('mem@sec-test.com') t`)).t === true);
await as(MEM, '198.51.100.3');
check('a member\'s own phone is not "taken" by themselves', (await one(`select is_phone_taken('09170000002') t`)).t === false);

// ---- 3. a member's training numbers ----
await as(MEM);
check('a member cannot run member_training_stats on someone', /permission denied/.test((await tryExec(`select * from member_training_stats('${SUS}')`)) ?? ''));
await anon();
check('…nor a visitor', (await tryExec(`select * from member_training_stats('${SUS}')`)) !== null);
await as(MEM);
check('the database still uses it: achievements sync', (await tryExec(`select sync_my_achievements()`)) === null);

// ---- 4. gym_settings ----
await as(MEM);
const gs = (await db.query(`select gym_id from gym_settings`)).rows.map((r) => r.gym_id);
check('a member reads their own gym\'s settings only', gs.length === 1 && gs[0] === GYM, JSON.stringify(gs));

// ---- 5. trigger functions ----
await owner();
const open = (await one(`select count(*)::int c from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
    and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`)).c;
check('no trigger function is executable by anon or authenticated', open === 0, String(open));
await as(MEM);
await owner();
check('the hits table is not readable by callers', await (async () => { await as(MEM); return (await tryExec(`select count(*) from lookup_hits`)) !== null; })());

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
