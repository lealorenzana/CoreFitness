/**
 * 0317: the desk cancels one class date with a reason. Everyone booked is cancelled and told the reason, the
 * waitlist is told and cleared, the coach is told; the date never comes back from the weekly timetable; nobody
 * books it; the mark is final; a member or a coach cannot do it.
 *
 *   node <repo>/scripts/sql/cancel-class.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a3170000-0000-4000-8000-0000000000${n}`;
const M = id('0a'), M2 = id('0b'), W = id('0f'), T = id('0c'), AD = id('0d'), ST = id('0e');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryOne = async (sql) => { try { return { row: (await db.query(sql)).rows[0], err: null }; } catch (e) { return { row: null, err: describe(e) }; } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);

await owner();
await db.exec(`
  ${[['m', M, 'member'], ['m2', M2, 'member'], ['w', W, 'member'], ['coach', T, 'trainer'], ['own', AD, 'admin'], ['desk', ST, 'staff']].map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@cancelclass-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@cancelclass-test.com', 'active', '${role}', '${GYM}') on conflict (id) do update set active_gym_id = excluded.active_gym_id;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active');`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id, specialization) values ('${T}', '${GYM}', 'Strength') on conflict do nothing;
  insert into member_profiles (profile_id, gym_id, qr_code) values ('${M}', '${GYM}', 'QR-CC1'), ('${M2}', '${GYM}', 'QR-CC2'), ('${W}', '${GYM}', 'QR-CC3') on conflict do nothing;
  select act_as_gym('${GYM}');
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, class_bookings_per_week, is_active)
    values ('${id('f1')}', '${GYM}', 'Classes', 500, 30, 'premium', true, true, null, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires)
    values ('${M}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false),
           ('${M2}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false),
           ('${W}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false);
  update gym_settings set waiver_required = false where gym_id = '${GYM}';`);

// A weekly class, two weeks of dates made from it; the first date is full (capacity 2) with a waitlist.
await owner();
const tpl = (await one(`insert into class_templates (gym_id, name, trainer_id, level, capacity, day_of_week, start_time, duration_minutes, active)
  values ('${GYM}', 'Morning HIIT', '${T}', 'all_levels', 2, extract(dow from (now() at time zone 'Asia/Manila') + interval '2 days')::int, '09:00', 60, true) returning id`)).id;
await db.exec(`select generate_class_instances(2, '${GYM}')`);
const dates = (await db.query(`select id from classes where template_id = '${tpl}' order by scheduled_at`)).rows.map((r) => r.id);
check('the weekly class made its dates', dates.length >= 2, String(dates.length));
const C = dates[0];
await as(ST);
await db.exec(`select desk_book_class('${M}', '${C}'); select desk_book_class('${M2}', '${C}');`);
await owner();
await db.exec(`insert into class_waitlist (gym_id, class_id, member_id) values ('${GYM}', '${C}', '${W}')`);

// Who may not.
await as(M);
check('a member cannot cancel a class', /front desk/.test((await tryOne(`select cancel_class('${C}', 'No coach today')`)).err ?? ''));
await as(T);
check('a coach cannot cancel one either', /front desk/.test((await tryOne(`select cancel_class('${C}', 'No coach today')`)).err ?? ''));
await as(ST);
check('a reason is required', /Say why/.test((await tryOne(`select cancel_class('${C}', '  ')`)).err ?? ''));
await as(AD);
check('no one sets the mark by hand', /Cancel this class/.test((await tryOne(`update classes set cancelled_at = now() where id = '${C}' returning id`)).err ?? ''));

// The desk cancels it.
await as(ST);
const r = await tryOne(`select cancel_class('${C}', 'Coach is sick today') n`);
check('the front desk cancels the date', r.err === null && r.row?.n === 2, r.err ?? JSON.stringify(r.row));
await owner();
const cls = await one(`select cancelled_at is not null x, cancel_reason r, cancelled_by::text b from classes where id = '${C}'`);
check('...the class keeps its row, marked with the reason', cls?.x === true && cls?.r === 'Coach is sick today' && cls?.b === ST, JSON.stringify(cls));
const bk = (await db.query(`select status::text s, cancellation_note n, cancelled_by_role r from bookings where class_id = '${C}'`)).rows;
check('...every booking is cancelled with the reason as its note', bk.length === 2 && bk.every((b) => b.s === 'cancelled' && b.n === 'Class cancelled: Coach is sick today' && b.r === 'staff'), JSON.stringify(bk));
const told = (await db.query(`select user_id::text u, title, message from notifications where metadata->>'dedupe' like 'class-cancel:${C}:%'`)).rows;
const msgFor = (u) => told.find((t) => t.u === u);
check('...each booked member is told, with the reason', [M, M2].every((u) => msgFor(u)?.title === 'Your class was cancelled' && /Coach is sick today/.test(msgFor(u)?.message ?? '')), JSON.stringify(told));
check('...the waitlist is told and cleared', /waitlist/.test(msgFor(W)?.message ?? '') && !(await one(`select 1 x from class_waitlist where class_id = '${C}'`)));
check('...nobody is offered a seat in it', !(await one(`select 1 x from notifications where user_id = '${W}' and title = 'A spot opened up'`)));
check('...the coach is told', msgFor(T)?.title === 'A class you teach was cancelled');

// It stays gone and final.
await db.exec(`select generate_class_instances(2, '${GYM}')`);
const after = (await one(`select count(*)::int n, count(*) filter (where cancelled_at is null)::int live from classes where template_id = '${tpl}'`));
check('the weekly timetable does not make the date again; the next week still runs', after.n === dates.length && after.live === dates.length - 1, JSON.stringify(after));
await as(AD);
check('the cancel cannot be undone', /stays cancelled/.test((await tryOne(`update classes set cancelled_at = null where id = '${C}' returning id`)).err ?? ''));
check('...or moved to another time', /stays cancelled/.test((await tryOne(`update classes set scheduled_at = scheduled_at + interval '1 day' where id = '${C}' returning id`)).err ?? ''));
await as(ST);
check('not twice', /already cancelled/.test((await tryOne(`select cancel_class('${C}', 'Again')`)).err ?? ''));
check('nobody books a cancelled class', /was cancelled/.test((await tryOne(`select desk_book_class('${W}', '${C}')`)).err ?? ''));
await as(W);
check('...not even a member on their own', /was cancelled/.test((await tryOne(`insert into bookings (gym_id, member_id, class_id, status) values ('${GYM}', '${W}', '${C}', 'pending') returning id`)).err ?? ''));

// A class that has started.
await owner();
const past = (await one(`insert into classes (gym_id, name, trainer_id, capacity, scheduled_at, duration_minutes) values ('${GYM}', 'Earlier', '${T}', 5, now() - interval '1 hour', 60) returning id`)).id;
await as(AD);
check('a class that has started cannot be cancelled', /already started/.test((await tryOne(`select cancel_class('${past}', 'Too late')`)).err ?? ''));

await owner();
check('closed to visitors', !(await one(`select has_function_privilege('anon', 'cancel_class(uuid, text)', 'execute') x`)).x);
check('marker', (await one(`select migration_0317_applied() ok`)).ok === true);
console.log(failures ? `\n${failures} FAILED` : '\nall 0317 checks passed');
process.exit(failures ? 1 : 0);
