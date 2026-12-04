/**
 * 0309: the booking audit, part 2 (2026-12-04).
 *   1. events: the true headcount for members; no registration past capacity, on a cancelled event, or once over;
 *   2. events: cancelling, moving and deleting tell the people signed up;
 *   3. time slots: a booking never outlives its slot (changed or deleted: cancelled and told; Fill from hours
 *      keeps a booking whose time it writes again); 4. booking a slot needs the waiver;
 *   5. small groups: a member joining is held to membership, booking pause and waiver; no leaving after it started;
 *   6. a declined group session tells its people;  7. the AI coach's log uses Manila's today.
 *
 *   node <repo>/scripts/sql/events-slots-groups.mjs "<repo>"   (from a dir with pglite installed)
 *   BEFORE=0309 … replays without it, to prove the checks can fail.
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO, { before: process.env.BEFORE || null });
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (s) => `a3090000-0000-4000-8000-0000000000${s}`;
const T = id('0c'), AD = id('0d'), ST = id('0e');
const M = [id('a1'), id('a2'), id('a3'), id('a4'), id('a5')];
const PLAN = id('f1');
let failures = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  -- ' + detail}`); if (!ok) failures++; };
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const safe = async (sql) => { try { return await one(sql); } catch { return null; } };
const told = async (uid, title) => (await owner(), (await one(`select count(*)::int n from notifications where user_id = '${uid}' and title = '${title}'`)).n);

await owner();
const people = [['coach', T, 'trainer'], ['own', AD, 'admin'], ['desk', ST, 'staff'], ...M.map((u, i) => [`m${i}`, u, 'member'])];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@esg-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@esg-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id, specialization) values ('${T}', '${GYM}', 'Strength') on conflict do nothing;
  select act_as_gym('${GYM}');
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active) values
    ('${PLAN}', '${GYM}', 'All in', 1500, 30, 'premium', true, true, true);
  ${M.map((u, i) => `
    insert into member_profiles (profile_id, gym_id, qr_code) values ('${u}', '${GYM}', 'QR-ESG-${i}') on conflict do nothing;
    insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date)
      values ('${u}', '${GYM}', '${PLAN}', 'active', manila_today() - ${i === 4 ? 60 : 1}, manila_today() + ${i === 4 ? -5 : 60});`).join('\n')}
  update gym_settings set opening_time = '06:00', closing_time = '22:00', closed_days = '{}', waiver_required = false,
         pt_booking_approval = 'instant' where gym_id = '${GYM}';
  insert into gym_waivers (gym_id, version, title, body, published_at) values ('${GYM}', 1, 'Waiver', 'Train at your own risk.', now()) on conflict do nothing;`);
await as(AD);
await db.exec(`select set_gym_module('events', true); select set_gym_module('slots', true);`);

// ---- 1. events: headcount and the registration rules ----------------------------------------------------------
await owner();
const event = async (title, startsSql, cap = 2) => (await one(`insert into events (gym_id, title, starts_at, duration_minutes, capacity, created_by)
  values ('${GYM}', '${title}', ${startsSql}, 60, ${cap}, '${AD}') returning id`)).id;
const E1 = await event('Fun run', `now() + interval '2 days'`);
for (const m of [M[0], M[1]]) { await as(m); await db.exec(`insert into event_registrations (gym_id, event_id, member_id) values ('${GYM}', '${E1}', '${m}')`); }
await as(M[2]);
check('a member sees the true headcount of an event', (await safe(`select taken from event_headcounts() where event_id = '${E1}'`))?.taken === 2);
check('a member cannot register past capacity', /full/.test((await tryExec(`insert into event_registrations (gym_id, event_id, member_id) values ('${GYM}', '${E1}', '${M[2]}')`)) ?? ''));
await as(ST);
check('…nor can the desk, and it is told how to add more', /Raise its places/.test((await tryExec(`insert into event_registrations (gym_id, event_id, member_id) values ('${GYM}', '${E1}', '${M[2]}')`)) ?? ''));

await owner();
const E2 = await event('Cancelled one', `now() + interval '3 days'`, 10);
await db.exec(`update events set cancelled = true where id = '${E2}'`);
const E3 = await event('Over', `now() - interval '3 hours'`, 10);
const E4 = await event('Running now', `now() - interval '10 minutes'`, 10);
await as(M[2]);
check('a cancelled event takes no registration', /cancelled/.test((await tryExec(`insert into event_registrations (gym_id, event_id, member_id) values ('${GYM}', '${E2}', '${M[2]}')`)) ?? ''));
check('a finished event takes no registration', /over/.test((await tryExec(`insert into event_registrations (gym_id, event_id, member_id) values ('${GYM}', '${E3}', '${M[2]}')`)) ?? ''));
check('a member cannot register once it started', /started/.test((await tryExec(`insert into event_registrations (gym_id, event_id, member_id) values ('${GYM}', '${E4}', '${M[2]}')`)) ?? ''));
await as(ST);
check('…the desk still can, at the door', (await tryExec(`insert into event_registrations (gym_id, event_id, member_id) values ('${GYM}', '${E4}', '${M[2]}')`)) === null);

// ---- 2. events: the people signed up are told -----------------------------------------------------------------
await as(AD);
await db.exec(`update events set starts_at = starts_at + interval '1 day' where id = '${E1}'`);
check('moving an event tells who signed up', (await told(M[0], 'An event moved')) === 1 && (await told(M[1], 'An event moved')) === 1);
await as(AD);
await db.exec(`update events set cancelled = true where id = '${E1}'`);
check('cancelling it tells them', (await told(M[0], 'An event was cancelled')) === 1);
await as(AD);
await db.exec(`update events set cancelled = false where id = '${E1}'`);
check('putting it back tells them', (await told(M[1], 'An event is back on')) === 1);
check('nobody who did not sign up is told', (await told(M[3], 'An event was cancelled')) === 0);
await as(AD);
await db.exec(`delete from events where id = '${E1}'`);
check('deleting it tells them before their sign-up goes', (await told(M[0], 'An event was removed')) === 1);

// ---- 3. time slots: a booking never outlives its slot ---------------------------------------------------------
await owner();
const tmr = (await one(`select (manila_today() + 1)::text d, extract(dow from manila_today() + 1)::int w`));
await as(AD);
await db.exec(`select set_slot_settings('reserve', 7, 1, 0, true)`);
const slot = (await one(`select save_slot_template(null, ${tmr.w}::smallint, '10:00', '11:00', 5) id`)).id;
for (const m of [M[0], M[1]]) { await as(m); await db.exec(`select book_slot('${tmr.d}', '10:00')`); }
await as(AD);
await db.exec(`select save_slot_template('${slot}', ${tmr.w}::smallint, '10:00', '11:30', 5)`);
await owner();
check('a slot that only ends later keeps its bookings, which follow the new end',
  (await one(`select count(*)::int n from slot_bookings where slot_date = '${tmr.d}' and cancelled_at is null and ends = '11:30'`)).n === 2);
await as(AD);
await db.exec(`select save_slot_template('${slot}', ${tmr.w}::smallint, '12:00', '13:00', 5)`);
await owner();
check('a slot moved to another time cancels its bookings', (await one(`select count(*)::int n from slot_bookings where slot_date = '${tmr.d}' and starts = '10:00' and cancelled_at is null`)).n === 0);
check('…and tells the members', (await told(M[0], 'Your time slot changed')) === 1 && (await told(M[1], 'Your time slot changed')) === 1);
await as(M[0]);
check('…who can book the new time (the old one no longer fills their one slot a day)', (await tryExec(`select book_slot('${tmr.d}', '12:00')`)) === null);
await as(AD);
await db.exec(`select fill_slots_from_hours(60, 5)`);
await as(M[2]);
await db.exec(`select book_slot('${tmr.d}', '15:00')`);
await as(AD);
await db.exec(`select fill_slots_from_hours(60, 5)`);
await owner();
check('Fill from hours again keeps a booking whose time it writes again',
  (await one(`select count(*)::int n from slot_bookings where member_id = '${M[2]}' and slot_date = '${tmr.d}' and starts = '15:00' and cancelled_at is null`)).n === 1);
await as(AD);
await db.exec(`select fill_slots_from_hours(120, 5)`);
await owner();
check('…and cancels it when the new grid has no slot then', (await one(`select count(*)::int n from slot_bookings where member_id = '${M[2]}' and slot_date = '${tmr.d}' and starts = '15:00' and cancelled_at is null`)).n === 0);

// ---- 4. time slots: the waiver ---------------------------------------------------------------------------------
await owner();
await db.exec(`update gym_settings set waiver_required = true where gym_id = '${GYM}'`);
await as(M[3]);
check('booking a slot needs the waiver, like a class', /waiver/.test((await tryExec(`select book_slot('${tmr.d}', '10:00')`)) ?? ''));
await owner();
await db.exec(`update gym_settings set waiver_required = false where gym_id = '${GYM}'`);

// ---- 5. small groups -------------------------------------------------------------------------------------------
await as(AD);
await db.exec(`select set_small_group_settings('${JSON.stringify({ on: true, max: 4, price: 800, join: 'members' })}'::jsonb)`);
await owner();
const S = (await one(`insert into pt_sessions (gym_id, member_id, trainer_id, starts_at, duration_minutes, status)
  values ('${GYM}', '${M[0]}', '${T}', now() + interval '48 hours', 60, 'approved') returning id`)).id;
await as(T);
await db.exec(`select set_session_group('${S}', 4, 800)`);
await as(M[4]);
check('a member with no active membership cannot join a group', /not active/.test((await tryExec(`select add_to_group('${S}', '${M[4]}')`)) ?? ''));
await owner();
await db.exec(`insert into booking_pauses (gym_id, member_id, since, until, reason) values ('${GYM}', '${M[3]}', now() - interval '1 day', now() + interval '3 days', 'two no-shows')`);
await as(M[3]);
check('a member whose booking is paused cannot join a group', /two no-shows/.test((await tryExec(`select add_to_group('${S}', '${M[3]}')`)) ?? ''));
await owner();
await db.exec(`update gym_settings set waiver_required = true where gym_id = '${GYM}'`);
await as(M[2]);
check('a member who has not signed the waiver cannot join a group', /waiver/.test((await tryExec(`select add_to_group('${S}', '${M[2]}')`)) ?? ''));
await as(ST);
check('…the desk can still add them', (await tryExec(`select add_to_group('${S}', '${M[2]}')`)) === null);
await owner();
await db.exec(`update gym_settings set waiver_required = false where gym_id = '${GYM}'`);
await as(M[1]);
check('an active member joins', (await tryExec(`select add_to_group('${S}', '${M[1]}')`)) === null);
check('…and can leave before it starts', (await tryExec(`select remove_from_group('${S}', '${M[1]}')`)) === null);
check('…and the coach is told', (await told(T, 'Someone left a small group')) === 1);
await owner();
await db.exec(`update pt_sessions set starts_at = now() - interval '2 hours' where id = '${S}'`);
await as(M[2]);
check('nobody leaves a session that has started', /started/.test((await tryExec(`select remove_from_group('${S}', '${M[2]}')`)) ?? ''));

// ---- 6. declined tells the group --------------------------------------------------------------------------------
await owner();
const S2 = (await one(`insert into pt_sessions (gym_id, member_id, trainer_id, starts_at, duration_minutes, status)
  values ('${GYM}', '${M[0]}', '${T}', now() + interval '72 hours', 60, 'approved') returning id`)).id;
await as(T);
await db.exec(`select set_session_group('${S2}', 3, 600)`);
await as(ST);
await db.exec(`select add_to_group('${S2}', '${M[1]}')`);
await owner();
await db.exec(`update pt_sessions set status = 'rejected' where id = '${S2}'`);
check('a declined group session tells the people in it', (await told(M[1], 'A small-group session was declined')) === 1);

// ---- 7. AI coach -------------------------------------------------------------------------------------------------
await owner();
const def = (await one(`select pg_get_functiondef('ai_proposal_check(text, jsonb, uuid, uuid)'::regprocedure) d`)).d;
check("the AI coach's log uses Manila's today, not UTC's", /manila_today\(\) - 30 and manila_today\(\)/.test(def) && !/between current_date/.test(def));

check('helpers stay closed', (await safe(`select migration_0309_applied()`)) !== null && !(await one(`select has_function_privilege('authenticated', 'trg_event_registration_rules()', 'execute')
  or has_function_privilege('authenticated', 'event_tell_registered(events, text, text, text)', 'execute')
  or has_function_privilege('authenticated', 'trg_slot_template_gone()', 'execute') x`)).x);
check('marker', (await safe(`select migration_0309_applied() ok`))?.ok === true);
console.log(failures ? `\n${failures} FAILED` : '\nall 0309 checks passed');
process.exit(failures ? 1 : 0);
