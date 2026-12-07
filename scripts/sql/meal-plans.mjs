/**
 * 0298: coach meal plans. Off by default; only the member's package coach (an active coaching) writes or changes the
 * plan, never a single-session coach, another coach, the desk or the member; calorie, macro and gram figures are
 * refused until the owner allows numbers, then kept as whole figures in range; the member reads their own plan (and
 * its row, for the data export), nobody else's; after the package ends the plan moves onto the package (0312), read only
 * through past_package() by its member and coach, and the coach can no longer edit; the owner keeps templates and sees who has a plan; erasing an account removes the plan.
 *
 *   node <repo>/scripts/sql/meal-plans.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2980000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), T = id('0c'), T2 = id('0d'), A = id('11'), B = id('12');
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
const PLAN = [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: '2 eggs, a cup of rice, a banana' }, { slot: 'Lunch', text: 'A palm of chicken, rice, vegetables' }] }];
const save = (m, days = PLAN, note = null) => `select save_meal_plan('${m}', ${J(days)}, ${note ? `'${note}'` : 'null'})`;

await owner();
const people = [['own', AD, 'admin'], ['desk', ST, 'staff'], ['tom', T, 'trainer'], ['tia', T2, 'trainer'], ['ana', A, 'member'], ['ben', B, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@meal-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@meal-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id) values ('${T}', '${GYM}'), ('${T2}', '${GYM}') on conflict do nothing;
  insert into member_profiles (profile_id, gym_id, qr_code) values ('${A}', '${GYM}', 'QR-ML1'), ('${B}', '${GYM}', 'QR-ML2') on conflict do nothing;
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active)
    values ('${id('f1')}', '${GYM}', 'Meal Premium', 900, 30, 'premium', true, true, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires) values
    ('${A}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false),
    ('${B}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false);
  insert into coachings (id, gym_id, member_id, trainer_id, kind, months, status, fee_mode, started_by, starts_on, ends_on)
    values ('${id('c1')}', '${GYM}', '${A}', '${T}', 'pt', 3, 'active', 'included', 'desk', current_date - 1, current_date + 80);
  insert into pt_sessions (gym_id, member_id, trainer_id, starts_at, duration_minutes, status)
    values ('${GYM}', '${B}', '${T2}', now() - interval '2 days', 60, 'approved');`);

// ---- off by default ----
await as(T);
check('off by default: the package coach cannot write a plan', /package coach/.test((await tryExec(save(A))) ?? ''));
check('…and sees nothing', (await one(`select trainee_meal_plan('${A}') j`)).j === null);
await as(AD);
await db.exec(`select set_gym_module('meal_plans', true)`);

// ---- who may ----
await as(T);
check('switched on: the package coach writes the plan', (await tryExec(save(A))) === null);
await as(T2);
check('another coach cannot', (await tryExec(save(A))) !== null && (await one(`select trainee_meal_plan('${A}') j`)).j === null);
check('a single-session coach cannot write for their client', (await tryExec(save(B))) !== null);
await as(ST);
check('the desk cannot', (await tryExec(save(A))) !== null);
await as(A);
check('the member cannot write their own', (await tryExec(save(A))) !== null);
const mine = (await one(`select my_meal_plan() j`)).j;
check('the member reads it, with the coach\'s name', mine?.days?.[0]?.meals?.length === 2 && mine.coach === 'tom T', JSON.stringify(mine));
check('…and their own row (the data export)', (await one(`select count(*)::int n from member_meal_plans`)).n === 1);
await owner();
check('…told once that it changed', (await one(`select count(*)::int n from notifications where user_id = '${A}' and title = 'Your coach updated your meal plan'`)).n === 1);
await as(B);
check('another member reads nothing', (await one(`select my_meal_plan() j`)).j === null && (await one(`select count(*)::int n from member_meal_plans`)).n === 0);

// ---- no numbers until the owner allows them ----
await as(T);
const kcal = [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: '500 kcal of oats' }] }];
check('a calorie figure is refused by default', /no calorie, macro or gram/.test((await tryExec(save(A, kcal))) ?? ''));
check('…so is "30 g protein"', (await tryExec(save(A, [{ day: 'Every day', meals: [{ slot: 'Lunch', text: 'chicken, 30 g protein' }] }]))) !== null);
await db.exec(save(A, [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: 'Oats', kcal: 400, protein: 20 }] }]));
await owner();
check('numbers sent anyway are dropped', JSON.stringify((await one(`select days from member_meal_plans where member_id = '${A}'`)).days[0].meals[0]) === '{"slot":"Breakfast","text":"Oats"}');
await as(T);
check('a coach cannot allow numbers', (await tryExec(`select set_meal_numbers(true)`)) !== null);
await as(AD);
await db.exec(`select set_meal_numbers(true)`);
await as(T);
await db.exec(save(A, [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: '500 kcal of oats', kcal: '400.6', protein: 20 }] }]));
await owner();
const nm = (await one(`select days from member_meal_plans where member_id = '${A}'`)).days[0].meals[0];
check('when the owner allows numbers they are kept, whole', nm.kcal === 401 && nm.protein === 20 && /kcal/.test(nm.text), JSON.stringify(nm));
await as(T);
check('…in range only', (await tryExec(save(A, [{ day: 'Every day', meals: [{ slot: 'Lunch', text: 'Rice', kcal: 90000 }] }]))) !== null);
check('more than 7 days is refused', (await tryExec(save(A, Array.from({ length: 8 }, (_, i) => ({ day: `Day ${i}`, meals: [{ slot: 'Lunch', text: 'Rice' }] }))))) !== null);

// ---- templates and the owner's view ----
await as(T);
check('a coach cannot keep templates', (await tryExec(`select save_meal_template(null, 'Lean', ${J(PLAN)})`)) !== null);
await as(AD);
await db.exec(`select save_meal_template(null, 'Lean', ${J(PLAN)})`);
await as(T);
check('a coach starts from the gym\'s templates', (await one(`select meal_settings() j`)).j.templates.some((t) => t.name === 'Lean'));
check('…but does not get the list of who has a plan', (await one(`select meal_settings() j`)).j.plans === null);
await as(ST);
check('the desk sees who has a plan, and from which coach', (await one(`select meal_settings() j`)).j.plans.some((p) => p.member === 'ana T' && p.coach === 'tom T'));
await as(A);
check('a member does not read the settings', (await one(`select meal_settings() j`)).j === null);

// ---- the package ends ----
await owner();
await db.exec(`update coachings set status = 'ended', ended_at = now(), end_reason = 'Done' where id = '${id('c1')}'`);
await as(T);
check('after the package ends the coach can no longer edit', (await tryExec(save(A))) !== null && (await one(`select trainee_meal_plan('${A}') j`)).j === null);
await as(A);
check('0312: with the package ended the member sees no plan', (await one(`select my_meal_plan() j`)).j === null);
await owner();
check('0312: the plan was copied onto the package and the live one removed',
  (await one(`select count(*)::int n from coaching_meal_plans where coaching_id = '${id('c1')}'`)).n === 1
  && (await one(`select count(*)::int n from member_meal_plans where member_id = '${A}'`)).n === 0);
await db.exec(`insert into pt_sessions (gym_id, member_id, trainer_id, starts_at, duration_minutes, status)
  values ('${GYM}', '${A}', '${T}', now() - interval '20 hours', 60, 'approved'),
         ('${GYM}', '${A}', '${T}', now() - interval '30 days', 60, 'approved')`);
await as(A);
const past = (await one(`select past_package('${id('c1')}') j`)).j;
check('0312: the member opens the past package with its meal plan', !!past?.meal_plan && past.meal_plan.days.length === 1 && past.end_reason === 'Done', JSON.stringify(past));
check('0312: only the sessions inside the package dates', past?.sessions?.length === 1, JSON.stringify(past?.sessions));
await as(T);
check('0312: the package coach opens it too', !!(await one(`select past_package('${id('c1')}') j`)).j?.meal_plan);
await as(T2);
check('0312: another coach gets nothing', (await one(`select past_package('${id('c1')}') j`)).j === null);
await as(T2);
check('0312: nor reads the copy directly', (await one(`select count(*)::int n from coaching_meal_plans`)).n === 0);
await as(B);
check('0312: another member gets nothing', (await one(`select past_package('${id('c1')}') j`)).j === null
  && (await one(`select count(*)::int n from coaching_meal_plans`)).n === 0);
await as(A);
check('0312: the member reads their own copy (data export)', (await one(`select count(*)::int n from coaching_meal_plans`)).n === 1);
// ---- 0312: the ended package's room takes nothing new; a new package opens it again ----
await owner();
await db.exec(`insert into rooms (id, gym_id, kind, trainer_id, member_id, name) values ('${id('e1')}', '${GYM}', 'pt', '${T}', '${A}', 'ana · 1-on-1');
  insert into room_members (gym_id, room_id, member_id) values ('${GYM}', '${id('e1')}', '${A}') on conflict do nothing;
  update coachings set room_id = '${id('e1')}' where id = '${id('c1')}';`);
await as(T);
const postSql = `insert into room_posts (gym_id, room_id, body) values ('${GYM}', '${id('e1')}', 'Keep going')`;
{ const e = await tryExec(postSql); check('0312: the coach cannot post in the ended package room', /package has ended/.test(e ?? ''), e); }
{ const e = await tryExec(`select create_assignment('${id('e1')}', 'checkin', null, 'text', 'How was it', null, manila_today())`); check('0312: …nor set classwork there', /package has ended/.test(e ?? ''), e); }
await owner();
await db.exec(`insert into coachings (id, gym_id, member_id, trainer_id, kind, months, status, fee_mode, started_by, starts_on, ends_on, room_id)
  values ('${id('c2')}', '${GYM}', '${A}', '${T}', 'pt', 1, 'active', 'included', 'desk', current_date, current_date + 30, '${id('e1')}')`);
await as(T);
{ const e = await tryExec(postSql); check('0312: a new package with the same coach opens the room again', e === null, e); }
await owner();
await db.exec(`update coachings set status = 'ended', ended_at = now() where id = '${id('c2')}'`);
await as(AD);
await db.exec(`select set_gym_module('meal_plans', false)`);
await as(A);
check('switched off: the member sees nothing', (await one(`select my_meal_plan() j`)).j === null);

// ---- erasing the account ----
await owner();
await db.exec(`select set_config('corefitness.erasing', 'on', false); update profiles set first_name = 'Deleted' where id = '${A}'; select set_config('corefitness.erasing', 'off', false);`);
check('erasing the account removes the plan and its copies', (await one(`select count(*)::int n from member_meal_plans where member_id = '${A}'`)).n === 0
  && (await one(`select count(*)::int n from coaching_meal_plans where member_id = '${A}'`)).n === 0);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
