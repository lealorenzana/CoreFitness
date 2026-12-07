/**
 * 0318: what happens to the drawer after a close. Keep (the default) changes nothing; a change fund hands the rest of
 * the COUNT to the person picked; empty hands all of it; an automatic close hands nothing; a redo hands over again from
 * the new count, never twice; the next day opens with what stayed; only the owner sets the rule.
 *
 *   node <repo>/scripts/sql/drawer-after-close.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a3180000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), M = id('0c');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const day = (n) => `(manila_today() + ${n})`;
const sum = async (n) => {
  const r = await one(`select * from cash_day_summary(${day(n)})`);
  for (const k of ['opening', 'expected', 'counted', 'auto_handed', 'handed_over']) r[k] = r[k] == null ? null : Number(r[k]);
  return r;
};
const autoOuts = async (n) => (await db.query(`select amount::numeric a, taken_by::text t, voided_at is not null v from cash_outs where gym_id = '${GYM}' and day = ${day(n)} and auto order by created_at`)).rows.map((r) => ({ ...r, a: Number(r.a) }));

await owner();
await db.exec(`
  ${[['own', AD, 'admin'], ['desk', ST, 'staff'], ['mem', M, 'member']].map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@after-close-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@after-close-test.com', 'active', '${role}', '${GYM}') on conflict (id) do update set active_gym_id = excluded.active_gym_id;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active');`).join('\n')}
  delete from cash_closeouts where gym_id = '${GYM}';
  delete from cash_outs where gym_id = '${GYM}';
  set session_replication_role = replica;
  insert into payments (gym_id, member_id, amount, method, status, invoice_number, paid_on) values
    ('${GYM}', '${M}', 3000, 'Cash', 'completed', 'AFC-1', ${day(-3)}),
    ('${GYM}', '${M}', 2000, 'Cash', 'completed', 'AFC-2', ${day(-2)}),
    ('${GYM}', '${M}', 1500, 'Cash', 'completed', 'AFC-3', ${day(-1)});
  set session_replication_role = origin;`);

// ---- who sets it ----
await as(ST);
check('the desk reads the rule, keep by default', (await one(`select drawer_settings() s`)).s?.after_close === 'keep');
check('the desk cannot set it', /Only the gym owner/.test((await tryExec(`select set_drawer_settings('{"after_close":"empty","hand_to":"${AD}"}')`)) ?? ''));
await as(M);
check('a member reads nothing', (await one(`select drawer_settings() s`)).s === null);
await as(AD);
check('a change fund needs someone to take the rest', /Pick who takes/.test((await tryExec(`select set_drawer_settings('{"after_close":"float","float":1000,"hand_to":""}')`)) ?? ''));
check('...and only an owner or desk account', /active owner or front desk/.test((await tryExec(`select set_drawer_settings('{"after_close":"float","float":1000,"hand_to":"${M}"}')`)) ?? ''));

// ---- keep: nothing handed over ----
await as(ST);
const d3 = await sum(-3);
check('keep: a close hands nothing over', !(await tryExec(`select close_cash_day(${day(-3)}, ${d3.expected}, null)`)) && (await autoOuts(-3)).length === 0);

// ---- a change fund ----
await as(AD);
check('the owner sets a ₱1,000 change fund going to the owner', !(await tryExec(`select set_drawer_settings('{"after_close":"float","float":1000,"hand_to":"${AD}"}')`)));
await as(ST);
const d2 = await sum(-2);
const counted2 = d2.expected - 100;
check('a counted close with a change fund', !(await tryExec(`select close_cash_day(${day(-2)}, ${counted2}, 'short a bill')`)));
let outs = await autoOuts(-2);
check('...hands the count above the fund to the owner, marked automatic', outs.length === 1 && outs[0].a === counted2 - 1000 && outs[0].t === AD, JSON.stringify(outs));
let s2 = await sum(-2);
check('...the summary says how much and to whom', s2.auto_handed === counted2 - 1000 && s2.auto_hand_to === 'own T', JSON.stringify(s2));
check('...and what should be in the drawer drops by it (the fund, plus the ₱100 the count was short)', s2.expected === 1100, JSON.stringify(s2));
const s1 = await sum(-1);
check('the next day opens with the change fund', s1.opening === 1000, JSON.stringify(s1));

// ---- a redo hands over again, never twice ----
await as(AD);
check('the owner redoes the count', !(await tryExec(`select close_cash_day(${day(-2)}, ${d2.expected}, 'found the bill')`)));
outs = await autoOuts(-2);
check('...the first automatic hand over is undone and a new one made from the new count',
  outs.length === 2 && outs[0].v && !outs[1].v && outs[1].a === d2.expected - 1000, JSON.stringify(outs));
check('...the next day still opens with the fund', (await sum(-1)).opening === 1000);

// ---- an automatic close hands nothing ----
await as(ST);
await db.exec(`select auto_close_cash_days()`);
const c1 = await one(`select auto from cash_closeouts where gym_id = '${GYM}' and day = ${day(-1)}`);
check('an automatic close (nobody counted) hands nothing over', c1?.auto === true && (await autoOuts(-1)).length === 0, JSON.stringify(c1));

// ---- empty ----
await as(AD);
await db.exec(`select set_drawer_settings('{"after_close":"empty","hand_to":"${ST}"}')`);
await as(ST);
const e1 = await sum(-1);
check('empty: the desk counts over the automatic close', !(await tryExec(`select close_cash_day(${day(-1)}, ${e1.expected}, null)`)));
outs = await autoOuts(-1);
check('...the whole count goes to the person picked', outs.length === 1 && outs[0].a === e1.expected && outs[0].t === ST, JSON.stringify(outs));
check('...and today opens at ₱0', (await sum(0)).opening === 0);

// ---- the owner undoes it the usual way ----
await as(AD);
const oid = (await one(`select id from cash_outs where gym_id = '${GYM}' and day = ${day(-1)} and auto and voided_at is null`)).id;
check('the owner can undo an automatic hand over', !(await tryExec(`select void_cash_out('${oid}', 'kept it in the drawer')`)));
check('...and today opens with the count again', (await sum(0)).opening === e1.expected);

// ---- a person who left ----
await owner();
await db.exec(`update gym_roles set status = 'suspended' where user_id = '${ST}' and gym_id = '${GYM}'`);
await as(AD);
const d0 = await sum(0);
await db.exec(`select close_cash_day(${day(0)}, ${d0.expected}, null)`);
check('if the person picked is no longer active, nothing is handed over', (await autoOuts(0)).length === 0);
await owner();
check('...and the log says why', !!(await one(`select 1 x from activity_log where action = 'cash.auto_hand_over' and gym_id = '${GYM}'`)));

check('closed to visitors', !(await one(`select has_function_privilege('anon', 'set_drawer_settings(jsonb)', 'execute') x`)).x
  && !(await one(`select has_function_privilege('authenticated', 'drawer_hand_over(uuid, date, numeric)', 'execute') x`)).x);
check('marker', (await one(`select migration_0318_applied() ok`)).ok === true);
console.log(failures ? `\n${failures} FAILED` : '\nall 0318 checks passed');
process.exit(failures ? 1 : 0);
