/**
 * 0320: a gym's owner asks Core Fitness to change plans; the platform approves or declines.
 *
 *   node <repo>/scripts/sql/plan-change-requests.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a3200000-0000-4000-8000-0000000000${n}`;
const OWNER = id('01'), DESK = id('02'), M1 = id('03'), PA = id('05');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const all = async (sql) => (await db.query(sql)).rows;
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const anon = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const plan = async () => { await owner(); return (await one(`select plan from gyms where id = '${GYM}'`)).plan; };

await owner();
await db.exec(`
  ${[['owner', OWNER, 'admin'], ['desk', DESK, 'staff'], ['m1', M1, 'member'], ['pa', PA, 'member']].map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@plan-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@plan-test.com', 'active', 'member', '${GYM}') on conflict (id) do nothing;
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active')
      on conflict (gym_id, user_id) do update set role = excluded.role, status = 'active';`).join('\n')}
  delete from gym_roles where user_id = '${PA}';
  insert into platform_admins (user_id) values ('${PA}') on conflict do nothing;
  update gyms set plan = 'starter' where id = '${GYM}';`);

await anon();
check('a visitor cannot ask', !!(await tryExec(`select request_plan_change('growth')`)));
check('…nor read the table', !!(await tryExec(`select * from gym_plan_requests`)));
await as(M1);
check('a member cannot ask', !!(await tryExec(`select request_plan_change('growth')`)));
await as(DESK);
check('the front desk cannot ask', !!(await tryExec(`select request_plan_change('growth')`)));
check('…nor see the request', (await all(`select * from my_plan_request()`)).length === 0);
check('…nor read the table directly', !!(await tryExec(`select * from gym_plan_requests`)));

await as(OWNER);
check('the current plan is refused', /already on/i.test((await tryExec(`select request_plan_change('starter')`)) ?? ''));
check('a plan not on offer is refused', /not on offer/i.test((await tryExec(`select request_plan_change('premium')`)) ?? ''));
const r1 = (await one(`select request_plan_change('growth', 'We passed 70 members') id`)).id;
check('the owner asks for Growth', !!r1);
check('…and only one open request at a time', /already have a plan change waiting/i.test((await tryExec(`select request_plan_change('pro')`)) ?? ''));
const mine = await one(`select * from my_plan_request()`);
check('the owner sees it waiting, from Starter to Growth, with the note', mine?.status === 'pending' && mine?.from_name && mine?.to_name === 'Growth' && mine?.note === 'We passed 70 members', JSON.stringify(mine));
check('asking does not change the plan', (await plan()) === 'starter');
check('the owner cannot decide it', !!(await (async () => { await as(OWNER); return tryExec(`select platform_decide_plan_request('${r1}', true)`); })()));

await as(OWNER);
await db.exec(`select withdraw_plan_request('${r1}')`);
check('the owner withdraws it', (await one(`select * from my_plan_request()`))?.status === 'withdrawn');
check('…and a withdrawn one cannot be decided', !!(await (async () => { await as(PA); return tryExec(`select platform_decide_plan_request('${r1}', true)`); })()));

await as(OWNER);
const r2 = (await one(`select request_plan_change('pro') id`)).id;
await as(PA);
const list = await all(`select * from platform_plan_requests()`);
const row = list.find((x) => x.id === r2);
check('the platform lists it first, with the gym and its members', list[0]?.id === r2 && row?.gym_name && row?.members >= 1 && row?.to_name === 'Pro', JSON.stringify(list[0]));
check('declining needs a reason', /say why/i.test((await tryExec(`select platform_decide_plan_request('${r2}', false, '  ')`)) ?? ''));
await db.exec(`select platform_decide_plan_request('${r2}', false, 'Pay this month first')`);
check('declined: the plan stays', (await plan()) === 'starter');
await owner();
check('…and the owner is told why', (await one(`select count(*)::int n from notifications where user_id = '${OWNER}' and message like '%Pay this month first%'`)).n === 1);
await as(OWNER);
check('…and reads it on Your plan', (await one(`select * from my_plan_request()`))?.reason === 'Pay this month first');

await as(OWNER);
const r3 = (await one(`select request_plan_change('growth') id`)).id;
await owner();
const before = (await one(`select paid_until from gyms where id = '${GYM}'`)).paid_until;
await as(PA);
await db.exec(`select platform_decide_plan_request('${r3}', true)`);
check('approved: the gym is on Growth at once', (await plan()) === 'growth');
await owner();
check('…its covered-until date untouched', String((await one(`select paid_until from gyms where id = '${GYM}'`)).paid_until) === String(before));
check('…and the owner is told', (await one(`select count(*)::int n from notifications where user_id = '${OWNER}' and title = 'Your gym is now on Growth'`)).n === 1);
await as(PA);
check('a decided request cannot be decided again', !!(await tryExec(`select platform_decide_plan_request('${r3}', false, 'no')`)));
await as(DESK);
check('a non-platform caller sees no list', (await all(`select * from platform_plan_requests()`)).length === 0);

await owner();
await db.close?.();
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
