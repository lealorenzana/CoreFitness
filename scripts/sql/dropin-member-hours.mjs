/**
 * 0295: drop-in classes and members-only hours. A drop-in class (marked, from its timetable class, or every class
 * when the gym says so) cannot be booked; a check-in near it counts for it; the count is for the owner, desk and
 * coaches only; a full one turns people away only when the owner says so, and the desk may let them in. A window
 * keeps out members not on its plans, not in its group, or not of its gender; firm holds against the desk, warn lets
 * them in and tells the desk; members see only the windows that keep them out unless the owner shows all; only the
 * owner sets windows and groups; the desk picks who is in a group; the gym styles know "Drop-in classes".
 *
 *   node <repo>/scripts/sql/dropin-member-hours.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2950000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), T = id('0c'), ANA = id('0d'), BEN = id('0e'), CY = id('0f');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const J = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;
const refusal = async (m) => (await one(`select checkin_refusal('${m}', '${GYM}', now()) r`)).r;
const clearVisits = () => db.exec(`delete from attendance where gym_id = '${GYM}' and member_id in ('${ANA}', '${BEN}', '${CY}')`);

await owner();
const people = [['own', AD, 'admin'], ['desk', ST, 'staff'], ['tom', T, 'trainer'], ['ana', ANA, 'member'], ['ben', BEN, 'member'], ['cy', CY, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@p6-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@p6-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id) values ('${T}', '${GYM}') on conflict do nothing;
  insert into member_profiles (profile_id, gym_id, qr_code, gender) values
    ('${ANA}', '${GYM}', 'QR-P61', 'female'), ('${BEN}', '${GYM}', 'QR-P62', 'male'), ('${CY}', '${GYM}', 'QR-P63', null) on conflict do nothing;
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active) values
    ('${id('f1')}', '${GYM}', 'P6 Premium', 900, 30, 'premium', true, true, true),
    ('${id('f2')}', '${GYM}', 'P6 Basic', 500, 30, 'freemium', true, true, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires) values
    ('${ANA}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false),
    ('${BEN}', '${GYM}', '${id('f2')}', 'active', manila_today() - 1, manila_today() + 30, false),
    ('${CY}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false);
  delete from slot_templates where gym_id = '${GYM}';
  delete from member_hour_windows where gym_id = '${GYM}';
  update gym_settings set slot_door = 'reserve' where gym_id = '${GYM}';`);

// ---- drop-in classes ----
const mk = async (name, mins, extra = '') => (await one(`insert into classes (gym_id, name, capacity, scheduled_at, duration_minutes${extra ? ', drop_in' : ''})
  values ('${GYM}', '${name}', 2, now() + interval '${mins} minutes', 60${extra ? ', ' + extra : ''}) returning id`)).id;
const booked = await mk('Spin', 600);
const drop = await mk('Zumba', 10, 'true');
await as(ANA);
check('a drop-in class cannot be booked', /drop-in: no booking needed/.test((await tryExec(`insert into bookings (member_id, class_id, gym_id) values ('${ANA}', '${drop}', '${GYM}')`)) ?? ''));
check('…a booked class is not refused as drop-in', !/drop-in/.test((await tryExec(`insert into bookings (member_id, class_id, gym_id, status) values ('${ANA}', '${booked}', '${GYM}', 'pending')`)) ?? ''));
await owner();
const tpl = (await one(`insert into class_templates (gym_id, name, capacity, day_of_week, start_time, duration_minutes, drop_in)
  values ('${GYM}', 'Yoga', 10, 1, '07:00', 60, true) returning id`)).id;
const fromTpl = (await one(`insert into classes (gym_id, name, capacity, scheduled_at, duration_minutes, template_id)
  values ('${GYM}', 'Yoga', 10, now() + interval '3 days', 60, '${tpl}') returning drop_in`)).drop_in;
check('a class made from a drop-in timetable class is drop-in', fromTpl === true);
await db.exec(`update class_templates set drop_in = false where id = '${tpl}'`);
check('…and changing the timetable class changes its upcoming classes', (await one(`select bool_or(drop_in) b from classes where template_id = '${tpl}'`)).b === false);

await as(ANA);
check('a member cannot change the drop-in rules', (await tryExec(`select set_door_extras(${J({ class_dropin: 'all' })})`)) !== null);
await as(AD);
await db.exec(`select set_door_extras(${J({ class_dropin: 'all' })})`);
await as(BEN);
check('timetable only: every class is drop-in, nothing to book', (await one(`select class_is_drop_in('${booked}') b`)).b === true
  && /drop-in/.test((await tryExec(`insert into bookings (member_id, class_id, gym_id) values ('${BEN}', '${booked}', '${GYM}')`)) ?? ''));
check('…and members read only that word', (await one(`select gym_class_dropin() m`)).m === 'all' && (await one(`select door_extras_settings() s`)).s === null);
await as(AD);
await db.exec(`select set_door_extras(${J({ class_dropin: 'per_class' })})`);

await owner();
await clearVisits();
await as(ST);
await db.exec(`insert into attendance (member_id, gym_id, method, recorded_by, source) values ('${ANA}', '${GYM}', 'manual', '${ST}', 'desk')`);
await owner();
check('a check-in 10 minutes before a drop-in class counts for it', (await one(`select class_id from attendance where member_id = '${ANA}'`)).class_id === drop);
await as(T);
check('the coach sees the count', (await one(`select came from dropin_counts(array['${drop}']::uuid[])`))?.came === 1);
await as(BEN);
check('a member does not', (await db.query(`select * from dropin_counts(array['${drop}']::uuid[])`)).rows.length === 0);

await owner();
check('full by default only counts: a third person still gets in', await (async () => {
  await db.exec(`insert into attendance (member_id, gym_id, method, source) values ('${BEN}', '${GYM}', 'manual', 'desk')`);
  return (await refusal(CY)) === null;
})());
await as(AD);
await db.exec(`select set_door_extras(${J({ dropin_full: 'refuse' })})`);
await owner();
check('when the owner turns them away, a full class says so at the door', /Zumba at .* is full \(2 of 2\)\./.test((await refusal(CY)) ?? ''), await refusal(CY));
await as(ST);
check('…and the desk may let them in anyway', (await tryExec(`select desk_let_in('${CY}')`)) === null);
await as(AD);
await db.exec(`select set_door_extras(${J({ dropin_full: 'count' })})`);
await owner();
await db.exec(`delete from classes where id = '${drop}'`);
await clearVisits();

// ---- members-only hours ----
await as(ST);
check('the desk cannot set a window', (await tryExec(`select save_member_hour_window(${J({ label: 'X', days: [0,1,2,3,4,5,6], starts: '00:00', ends: '23:59', who: 'gender', gender: 'female' })})`)) !== null);
await as(AD);
const win = (await one(`select save_member_hour_window(${J({ label: 'Ladies only', days: [0,1,2,3,4,5,6], starts: '00:00', ends: '23:59', who: 'gender', gender: 'female' })}) i`)).i;
await owner();
check('a woman gets in during a ladies window', (await refusal(ANA)) === null);
const r = await refusal(BEN);
check('a man is refused with the window, never his gender', /^Ladies only \(12:00 AM to 11:59 PM\): ben T is not in it\.$/.test(r ?? '') && !/male/.test(r ?? ''), r);
check('no gender on the profile is not in a gender window', (await refusal(CY)) !== null);
await as(ST);
check('the desk may let him in (the default)', (await tryExec(`select desk_let_in('${BEN}')`)) === null);
await owner();
await clearVisits();
await as(AD);
await db.exec(`select set_door_extras(${J({ member_hours_door: 'firm' })})`);
await as(ST);
check('firm: the desk cannot', /firm/.test((await tryExec(`select desk_let_in('${BEN}')`)) ?? ''));
await as(AD);
await db.exec(`select set_door_extras(${J({ member_hours_door: 'warn' })})`);
await owner();
check('warn: he gets in', (await refusal(BEN)) === null);
await as(ST);
check('…and the desk is told why', /Ladies only/.test((await one(`select checkin_warning('${BEN}') w`)).w ?? ''));
await as(BEN);
check('…a member cannot ask for that warning', (await one(`select checkin_warning('${ANA}') w`)).w === null);

await as(AD);
await db.exec(`select set_door_extras(${J({ member_hours_door: 'refuse' })})`);
await db.exec(`update member_hour_windows set active = false where id = '${win}'`.replace('update', 'select 1; update')).catch(() => {});
await db.exec(`select save_member_hour_window(${J({ id: win, label: 'Ladies only', days: [0,1,2,3,4,5,6], starts: '00:00', ends: '23:59', who: 'gender', gender: 'female', active: false })})`);
const g = (await one(`select save_member_group(null, 'Seniors') i`)).i;
check('a second group with the same name is refused', /already have a group/.test((await tryExec(`select save_member_group(null, ' seniors ')`)) ?? ''));
await db.exec(`select save_member_hour_window(${J({ label: 'Seniors hour', days: [0,1,2,3,4,5,6], starts: '00:00', ends: '23:59', who: 'group', group_id: g })})`);
await as(ST);
check('the desk picks who is in a group, members only', (await one(`select set_group_people('${g}', array['${CY}', '${T}']::uuid[]) n`)).n === 1);
await owner();
check('in the group: in', (await refusal(CY)) === null);
check('not in the group: out', /Seniors hour/.test((await refusal(ANA)) ?? ''));
await as(ANA);
check('a member sees only the windows that keep them out', JSON.stringify((await one(`select my_member_hours() h`)).h.map((w) => [w.label, w.open_to_you])) === '[["Seniors hour",false]]');
await as(CY);
check('…so a group member sees none', (await one(`select my_member_hours() h`)).h.length === 0);
await as(AD);
await db.exec(`select set_door_extras(${J({ member_hours_show: 'all' })})`);
await as(CY);
check('when the owner shows all, the member sees it marked open to them', (await one(`select my_member_hours() h`)).h.some((w) => w.label === 'Seniors hour' && w.open_to_you));
check('members read no table', (await one(`select count(*)::int n from member_hour_windows`)).n === 0 && (await one(`select count(*)::int n from member_group_people`)).n === 0);
await as(AD);
await db.exec(`select delete_member_group('${g}')`);
await owner();
check('deleting a group takes its windows with it', (await one(`select count(*)::int n from member_hour_windows where gym_id = '${GYM}' and label = 'Seniors hour'`)).n === 0);
await as(AD);
const pw = (await one(`select save_member_hour_window(${J({ label: 'Premium hour', days: [0,1,2,3,4,5,6], starts: '00:00', ends: '23:59', who: 'plans', plan_ids: [id('f1')] })}) i`)).i;
await owner();
check('a plan window lets in that plan and keeps out another', (await refusal(ANA)) === null && /Premium hour/.test((await refusal(BEN)) ?? ''));
await as(AD);
await db.exec(`select delete_member_hour_window('${pw}')`);

// ---- gym styles ----
const ch = (await db.query(`select setting, next_value from gym_style_changes(array['drop_in'])`)).rows;
check('the gym styles know Drop-in classes: drop-in alone is every class', ch.some((c) => c.setting === 'class_dropin' && c.next_value === 'Every class'), JSON.stringify(ch));
await db.exec(`select apply_gym_styles(array['drop_in'])`);
await owner();
check('…and applying it sets the gym to timetable only', (await one(`select class_dropin from gym_settings where gym_id = '${GYM}'`)).class_dropin === 'all');

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
