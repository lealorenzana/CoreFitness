/**
 * 0305: every policy reads the signed-in user once per query. The same policies exist before and after, none
 * plain one (no subquery of its own) still calls auth.uid()/jwt()/role() bare, those with a subquery are untouched, and each rewritten policy is the old one with only the wrapper added
 * (what a policy allows is proven by every other suite, which runs on top of 0305). Re-running 0305 changes nothing.
 *
 *   node <repo>/scripts/sql/policies-read-user-once.mjs "<repo>"   (from a dir with pglite installed)
 */
import { readFileSync } from 'node:fs';
import { liveDb, applyMigrationsFrom } from './lib/live-db.mjs';

const REPO = process.argv[2];
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const POLICIES = `select schemaname||'.'||tablename||'.'||policyname k, coalesce(qual,'') q, coalesce(with_check,'') w
  from pg_policies where schemaname in ('public','storage') order by 1`;
const BARE = /(?<!SELECT )auth\.(uid|jwt|role)\(\)/;
// A policy with its own subquery is left alone (0305 says why); only plain ones are rewritten.
const SUBQUERY = /\bSELECT\b(?! auth\.(uid|jwt|role)\(\))/i;
// Nor one on a table another policy's subquery reads (0305 says why).
const readBy = (rows) => new Set(rows.flatMap((r) => [...(r.q + ' ' + r.w).matchAll(/(?:FROM|JOIN)\s+(?:public\.|storage\.)?"?(\w+)/gi)].map((m) => m[1].toLowerCase())));
const tableOf = (k) => k.split('.')[1];
// Postgres prints the wrapped call as "( SELECT auth.uid() AS uid)"; strip it back to the bare call to compare.
const unwrap = (s) => s.replace(/\( SELECT auth\.(uid|jwt|role)\(\) AS \1\)/g, 'auth.$1()');

const db = await liveDb(REPO, { before: '0305' });
const before = (await db.query(POLICIES)).rows;
await applyMigrationsFrom(db, REPO, '0305');
const after = (await db.query(POLICIES)).rows;

const bareBefore = before.filter((r) => BARE.test(r.q + r.w)).length;
check(`policies to rewrite were found (${bareBefore})`, bareBefore > 100, String(bareBefore));
check(`the same policies exist after (${after.length})`, after.length === before.length
  && after.every((r, i) => r.k === before[i].k), `${before.length} -> ${after.length}`);
const READ = readBy(before);
const keep = (r) => SUBQUERY.test(r.q + r.w) || READ.has(tableOf(r.k));
const stillBare = after.filter((r) => BARE.test(r.q + r.w) && !keep(r));
const leftAlone = after.filter((r, i) => keep(before[i]) && (r.q !== before[i].q || r.w !== before[i].w));
const rewritten = after.filter((r, i) => r.q !== before[i].q || r.w !== before[i].w).length;
check(`plain policies rewritten (${rewritten})`, rewritten > 50, String(rewritten));
check('a policy with its own subquery, or on a table another policy reads, is left exactly as it was', leftAlone.length === 0, leftAlone.slice(0, 5).map((r) => r.k).join(', '));
check('no plain policy calls auth.uid()/jwt()/role() bare', stillBare.length === 0, stillBare.slice(0, 5).map((r) => r.k).join(', '));
const changed = after.filter((r, i) => unwrap(r.q) !== unwrap(before[i].q) || unwrap(r.w) !== unwrap(before[i].w));
check('each policy is the old one with only the wrapper added', changed.length === 0, changed.slice(0, 3).map((r) => r.k).join(', '));

await db.exec(readFileSync(`${REPO}/supabase/migrations/0305_policies_read_the_user_once.sql`, 'utf-8'));
const again = (await db.query(POLICIES)).rows;
check('running 0305 again changes nothing', again.every((r, i) => r.q === after[i].q && r.w === after[i].w));

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
