/**
 * 0286: AI cost, income and margin per gym. The platform sees the coach's cost
 * at its own token prices, in pesos only once it sets a rate, the AI top-ups
 * paid and everything paid to Core Fitness; nobody else sees or sets any of it.
 *
 *   node <repo>/scripts/sql/ai-margin.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2860000-0000-4000-8000-0000000000${n}`;
const OWNER = id('01'), M1 = id('02'), PA = id('03');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);

await owner();
await db.exec(`
  ${[['owner', OWNER, 'admin'], ['m1', M1, 'member'], ['pa', PA, 'member']].map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@margin-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@margin-test.com', 'active', 'member', '${GYM}') on conflict (id) do nothing;
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active')
      on conflict (gym_id, user_id) do update set role = excluded.role, status = 'active';`).join('\n')}
  delete from gym_roles where user_id = '${PA}';
  insert into platform_admins (user_id) values ('${PA}') on conflict do nothing;
  insert into platform_billing (grace_days) select 7 where not exists (select 1 from platform_billing);
  -- 1M tokens in, 1M out today: $2 + $10 = $12 at 0149's prices.
  insert into ai_usage_days (gym_id, member_id, day, messages, tokens_in, tokens_out)
    values ('${GYM}', '${M1}', (now() at time zone 'Asia/Manila')::date, 40, 1000000, 1000000);
  insert into ai_topups (gym_id, packs, messages, amount, reference, status, decided_at)
    values ('${GYM}', 1, 500, 300, 'MARGIN-REF-1', 'paid', now()),
           ('${GYM}', 1, 500, 999, 'MARGIN-REF-2', 'pending', null);
  insert into gym_payments (gym_id, amount, covers_until) values ('${GYM}', 1299, (now() + interval '30 days')::date);`);

const row = async () => one(`select * from platform_ai_money(30) where gym_id = '${GYM}'`);

await as(PA);
let r = await row();
check('cost in dollars at the default token prices', Number(r?.cost_usd) === 12, JSON.stringify(r));
check('…and no pesos until a rate is set', r?.cost_php === null, JSON.stringify(r));
check('only PAID top-ups count as AI income', Number(r?.topups_paid) === 300, JSON.stringify(r));
check('the plan payment is counted', Number(r?.plan_paid) === 1299, JSON.stringify(r));

check('the platform sets a rate and token prices', (await tryExec(`select platform_set_ai_rates(58, 3, 15)`)) === null);
r = await row();
check('cost follows the new token prices', Number(r?.cost_usd) === 18, JSON.stringify(r));
check('…and is in pesos at the rate', Number(r?.cost_php) === 1044, JSON.stringify(r));
check('a rate of zero is refused', (await tryExec(`select platform_set_ai_rates(0, 3, 15)`)) !== null);
check('the rate can be cleared again', (await tryExec(`select platform_set_ai_rates(null, 3, 15)`)) === null
  && (await one(`select usd_php from platform_ai_rates()`)).usd_php === null);

await as(OWNER);
check('a gym owner reads no margin rows', (await one(`select count(*)::int n from platform_ai_money(30)`)).n === 0);
check('…and no rates', (await one(`select count(*)::int n from platform_ai_rates()`)).n === 0);
check('…and cannot set them', (await tryExec(`select platform_set_ai_rates(1, 0, 0)`)) !== null);
await db.exec(`reset role; set role anon;`);
check('a visitor cannot call it at all', (await tryExec(`select * from platform_ai_money(30)`)) !== null);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
