/**
 * scripts/demo-data/lab-full: fill Core Fitness Lab so every feature shows data (2026-12-07).
 * Starts from the Lab as it is live after Remove demo data (the four sign-ins, the plans, no made-up people),
 * runs the whole chain, then checks: every chain file runs, a second run adds nothing, the four sign-ins'
 * passwords and names are untouched, triggers are back on, and lists every gym table the Lab still has 0 rows in.
 *
 *   node <repo>/scripts/sql/lab-full.mjs "<repo>"   (from a dir with pglite installed)
 */
import { readFileSync } from 'node:fs';
import { liveDb, describe } from './lib/live-db.mjs';
import { CHAIN, ALLOWED_EMPTY } from '../demo-data/lab-full/chain.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const n = async (sql) => Number((await one(sql)).n);
const run = async (file) => {
  try { await db.exec('reset role'); await db.exec(readFileSync(`${REPO}/scripts/${file}`, 'utf8')); return null; }
  catch (e) { return describe(e); }
};
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const PA = 'a1000000-0000-4000-8000-0000000000aa';

await db.exec(`reset role;
  create or replace function extensions.gen_salt(text) returns text language sql as $$ select 'salt' $$;
  create or replace function extensions.crypt(text, text) returns text language sql as $$ select 'h:' || md5($1) $$;`);

// The Lab as the original builder made it, then emptied of made-up rows, the way it is live today.
let err = await run('fresh-start/2-test-gym.sql');
check('the Lab builder runs (setup)', err === null, String(err));
await db.exec(`reset role;
  insert into auth.users (id, email, raw_user_meta_data) values ('${PA}', 'super@corefitness.test', '{}') on conflict do nothing;
  insert into profiles (id, first_name, last_name, email, status, role) values ('${PA}', 'S', 'A', 'super@corefitness.test', 'active', 'admin') on conflict (id) do nothing;
  insert into platform_admins (user_id) values ('${PA}') on conflict do nothing;
  select set_config('request.jwt.claim.sub', '${PA}', false); set role authenticated;
  select remove_demo_data();
  reset role;`);
check('setup: no made-up people left', await n(`select count(*) as n from profiles where id::text like '5eed%'`) === 0);
const pw = async () => (await db.query(`select id, encrypted_password, email from auth.users where id::text like 'cf1ab000%' order by id`)).rows;
const names = async () => (await db.query(`select id, first_name, last_name, role, status from profiles where id::text like 'cf1ab000%' order by id`)).rows;
const pwBefore = JSON.stringify(await pw());
const namesBefore = JSON.stringify(await names());

for (const f of CHAIN) {
  err = await run(f);
  check(`${f} runs`, err === null, String(err));
}

const counts = async () => {
  const out = {};
  for (const { t } of (await db.query(`select c.relname as t from pg_class c join pg_namespace s on s.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid where s.nspname = 'public' and c.relkind = 'r' and a.attname = 'gym_id' and not a.attisdropped order by 1`)).rows) {
    out[t] = await n(`select count(*) as n from public.${t} where gym_id = '${GYM}'`);
  }
  return out;
};
const after = await counts();
const empty = Object.keys(after).filter((t) => after[t] === 0 && !ALLOWED_EMPTY.includes(t));
check('every feature table has Lab rows', empty.length === 0, empty.join(', '));

for (const f of CHAIN) { err = await run(f); if (err) check(`${f} runs a second time`, false, err); }
const again = await counts();
const grew = Object.keys(again).filter((t) => again[t] !== after[t]);
check('a second run adds nothing', grew.length === 0, grew.map((t) => `${t} ${after[t]}→${again[t]}`).join(', '));

check('the four sign-ins keep their passwords', JSON.stringify(await pw()) === pwBefore);
check('…and their names, roles and status', JSON.stringify(await names()) === namesBefore);
check('every user trigger is back on', await n(`select count(*) as n from pg_trigger where not tgisinternal and tgenabled = 'D'`) === 0);
check('nothing was written to another gym', await n(`select count(*) as n from gym_roles where user_id::text like '5eed%' and gym_id <> '${GYM}'
  and gym_id <> 'c0f1e55e-0000-4000-8000-000000000002'`) === 0);
console.log('      rows: ' + Object.entries(after).filter(([, v]) => v > 0).map(([t, v]) => `${t}=${v}`).join(' '));

console.log(failures ? `\n${failures} FAILED` : '\nall lab-full checks passed');
process.exit(failures ? 1 : 0);
