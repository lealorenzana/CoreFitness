/**
 * 0297: billing to gym owners. After the grace days the gym is 'unpaid' (still writable: the desk checks people
 * in, members keep the app); after the members' extra days it is 'overdue' (read-only); only the platform sets
 * the extra days. On the first reminder day a numbered bill is issued once (the plan's monthly price, or the
 * yearly one when the gym last paid for a year), the owner is told, nobody else reads it; a free trial and a
 * plan with no price get none; a payment past the due date marks it paid. The sweep says the new dates.
 *
 *   node <repo>/scripts/sql/gym-bills.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2970000-0000-4000-8000-0000000000${n}`;
const PA = id('01'), OWN = id('02'), DESK = id('03'), MEM = id('04');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const TODAY = `(now() at time zone 'Asia/Manila')::date`;
const setPaid = async (offset) => { await owner(); await db.exec(`update gyms set paid_until = ${TODAY} + (${offset}) where id = '${GYM}'`); };

await owner();
const people = [['pa', PA, 'member'], ['own', OWN, 'admin'], ['desk', DESK, 'staff'], ['mem', MEM, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@bills-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@bills-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;`).join('\n')}
  delete from gym_roles where gym_id = '${GYM}' and role = 'admin';
  delete from gym_roles where user_id in ('${OWN}', '${DESK}', '${MEM}');
  insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${OWN}', 'admin', 'active'), ('${GYM}', '${DESK}', 'staff', 'active'), ('${GYM}', '${MEM}', 'member', 'active');
  insert into platform_admins (user_id) values ('${PA}') on conflict do nothing;
  update platform_plans set price_monthly = 1299, price_yearly = 12990, is_active = true where key = 'starter';
  update gyms set plan = 'starter', onboarded_at = now(), status = 'active' where id = '${GYM}';
  update platform_billing set grace_days = 7, reminder_days = '{7,3,1}', member_grace_days = 3 where id;
  delete from gym_payments where gym_id = '${GYM}';
  insert into gym_payments (gym_id, amount, covers_from, covers_until, plan_key) values ('${GYM}', 1299, ${TODAY} - 40, ${TODAY} - 10, 'starter');`);

// ---- the stages ----
const state = async () => { await as(OWN); return (await one(`select gym_state() s, gym_lock_reason() r, gym_writable() w`)); };
await setPaid(-8);
let s = await state();
check('8 days late (grace 7): unpaid, not locked, still writable', s.s === 'unpaid' && s.r === null && s.w === true, JSON.stringify(s));
await setPaid(-10);
s = await state();
check('10 days late: still within the members\' 3 extra days', s.s === 'unpaid' && s.w === true, JSON.stringify(s));
await setPaid(-11);
s = await state();
check('11 days late: overdue and read-only', s.s === 'overdue' && s.r === 'overdue' && s.w === false, JSON.stringify(s));
await as(OWN);
check('an owner cannot change the extra days', (await tryExec(`select set_member_grace_days(10)`)) !== null);
await as(PA);
await db.exec(`select set_member_grace_days(0)`);
await setPaid(-8);
s = await state();
check('with 0 extra days, 8 days late is overdue at once', s.s === 'overdue', JSON.stringify(s));
await as(PA);
check('…the platform reads it', (await one(`select billing_member_grace() d`)).d === 0);
await db.exec(`select set_member_grace_days(3)`);

// ---- the bill ----
await setPaid(8);
await as(OWN);
await db.exec(`select billing_reminders_sweep()`);
await owner();
check('8 days out (before the first reminder day): no bill', (await one(`select count(*)::int n from gym_bills where gym_id = '${GYM}'`)).n === 0);
await setPaid(7);
await as(OWN);
await db.exec(`select billing_reminders_sweep()`);
await db.exec(`select billing_reminders_sweep()`);
await owner();
const b = await one(`select * from gym_bills where gym_id = '${GYM}'`);
check('on the first reminder day one bill is issued, numbered', !!b && /^CF-B-\d{4}-00001$/.test(b.bill_no) && Number(b.amount) === 1299 && b.period === 'month',
  JSON.stringify(b));
check('…once', (await one(`select count(*)::int n from gym_bills where gym_id = '${GYM}'`)).n === 1);
check('…and the owner is told', (await one(`select count(*)::int n from notifications where user_id = '${OWN}' and title like 'Your Core Fitness bill CF-B-%'`)).n === 1);
await as(OWN);
const mine = (await one(`select my_gym_bill() j`)).j;
check('the owner reads the open bill and both dates', mine.open?.bill_no === b.bill_no && !!mine.bill_only_on && !!mine.paused_on, JSON.stringify(mine));
await as(DESK);
check('the desk does not', (await one(`select my_gym_bill() j`)).j === null);
await as(MEM);
check('…nor a member, nor the table', (await one(`select my_gym_bill() j`)).j === null && (await one(`select count(*)::int n from gym_bills`)).n === 0);
await as(PA);
check('the platform lists it', (await one(`select platform_gym_bills() j`)).j.some((x) => x.bill_no === b.bill_no));

await owner();
await db.exec(`update gyms set paid_until = paid_until + 30 where id = '${GYM}'`);
check('a payment past the due date marks it paid', !!(await one(`select paid_at from gym_bills where id = '${b.id}'`)).paid_at);

await db.exec(`insert into gym_payments (gym_id, amount, covers_from, covers_until, plan_key) values ('${GYM}', 12990, ${TODAY} - 330, ${TODAY} + 2, 'starter')`);
await setPaid(3);
await as(OWN);
await db.exec(`select billing_reminders_sweep()`);
await owner();
const yb = await one(`select * from gym_bills where gym_id = '${GYM}' and due_on = ${TODAY} + 3`);
check('a gym that last paid for a year is billed the yearly price', !!yb && Number(yb.amount) === 12990 && yb.period === 'year', JSON.stringify(yb));

await db.exec(`update platform_plans set price_monthly = null, price_yearly = null where key = 'starter'`);
await setPaid(2);
await as(OWN);
await db.exec(`select billing_reminders_sweep()`);
await owner();
check('a plan with no price gets no bill (never a made-up amount)', (await one(`select count(*)::int n from gym_bills where gym_id = '${GYM}' and due_on = ${TODAY} + 2`)).n === 0);

// ---- the sweep's words ----
await db.exec(`update platform_plans set price_monthly = 1299 where key = 'starter'`);
await setPaid(-9);
await as(OWN);
await db.exec(`select billing_reminders_sweep()`);
await owner();
check('in the extra days the owner is told the admin shows only the bill', (await one(`select count(*)::int n from notifications where user_id = '${OWN}' and title = 'Your admin app shows only the bill'`)).n === 1);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
