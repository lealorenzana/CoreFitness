/**
 * 0288: storage kept small. The same photo is one file and one slot; a file is
 * "in use" while any row anywhere names it; the owner's list of unused files
 * leaves out anything in use, new, or another gym's; the bar's parts add up;
 * a full gym adds no pictures.
 *
 *   node <repo>/scripts/sql/storage-tidy.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const GYM2 = 'c0f1e55e-0000-4000-8000-0000000002b8';
const id = (n) => `a2880000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), M = id('0c'), T = id('0e'), OTHER = id('0f');
const H1 = 'a'.repeat(64), H2 = 'b'.repeat(64);
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const all = async (sql) => (await db.query(sql)).rows;
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const file = (bucket, name, bytes, age = '5 days') =>
  `insert into storage.objects (bucket_id, name, metadata, created_at) values ('${bucket}', '${name}', '{"size": ${bytes}}', now() - interval '${age}');`;

await owner();
await db.exec(`grant usage on schema storage to authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
  grant execute on all functions in schema storage to authenticated;
  insert into storage.buckets (id, name) values ('media', 'media'), ('reels', 'reels'), ('chat', 'chat') on conflict do nothing;`);
await db.exec(`
  insert into gyms (id, slug, name) values ('${GYM2}', 'other-tidy-gym', 'Other Gym') on conflict do nothing;
  ${[['own', AD, 'admin', GYM], ['desk', ST, 'staff', GYM], ['m', M, 'member', GYM], ['coach', T, 'trainer', GYM], ['other', OTHER, 'admin', GYM2]].map(([k, u, role, g]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@tidy-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@tidy-test.com', 'active', '${role}', '${g}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${g}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  update platform_plans set storage_mb = null, max_photos = null where key = (select plan from gyms where id = '${GYM}');`);

// ---- 1. one file per fingerprint ----
await as(M);
check('a member cannot reserve a photo', (await tryExec(`select * from reserve_gym_photo_for('${H1}')`)) !== null);
await as(T);
check('a malformed fingerprint is refused', (await tryExec(`select * from reserve_gym_photo_for('xyz')`)) !== null);
const first = await one(`select * from reserve_gym_photo_for('${H1}')`);
check('a new photo gets a slot named by its fingerprint', first.existing === false && first.path === `gyms/${GYM}/content/${H1}.jpg`, JSON.stringify(first));
await as(AD);
const again = await one(`select * from reserve_gym_photo_for('${H1}')`);
check('the same photo again is the same file, already there', again.existing === true && again.path === first.path, JSON.stringify(again));
await owner();
check('…and spends no second slot', (await one(`select count(*)::int n from gym_photos where gym_id = '${GYM}' and sha256 = '${H1}'`)).n === 1);

// ---- 2. in use ----
const used = `gyms/${GYM}/products/${H2}.jpg`;
const loose = `gyms/${GYM}/products/loose.jpg`;
const fresh = `gyms/${GYM}/products/fresh.jpg`;
await db.exec(`${file('media', used, 1000)} ${file('media', loose, 2000)} ${file('media', fresh, 500, '1 hour')}
  ${file('media', first.path, 3000)} ${file('media', `gyms/${GYM2}/products/theirs.jpg`, 999)}
  ${file('reels', `gyms/${GYM}/reels/r.mp4`, 10000)} ${file('chat', `gyms/${GYM}/chat/${M}/c.jpg`, 400)}
  update gym_settings set logo_url = 'https://x.supabase.co/storage/v1/object/public/media/${used}' where gym_id = '${GYM}';
  insert into gym_settings (gym_id, logo_url) values ('${GYM2}', 'https://x.supabase.co/storage/v1/object/public/media/${first.path}')
    on conflict (gym_id) do update set logo_url = excluded.logo_url;`);
await as(ST);
check('a file named in a row is in use', (await one(`select gym_file_in_use('${used}') v`)).v === true);
check('a file named nowhere is not', (await one(`select gym_file_in_use('${loose}') v`)).v === false);
check("a file named only in ANOTHER gym's row is still in use", (await one(`select gym_file_in_use('${first.path}') v`)).v === true);
check("another gym's file cannot be asked about", (await tryExec(`select gym_file_in_use('gyms/${GYM2}/products/theirs.jpg')`)) !== null);
await as(M);
check('a member cannot ask', (await tryExec(`select gym_file_in_use('${loose}')`)) !== null);

// ---- 3. unused ----
await as(AD);
const unused = (await all(`select path from gym_unused_files()`)).map((r) => r.path);
check('the owner sees the file nothing names', unused.includes(loose), JSON.stringify(unused));
check('…not one in use', !unused.includes(used) && !unused.includes(first.path));
check('…not one uploaded in the last two days', !unused.includes(fresh));
check("…not another gym's", unused.every((p) => p.startsWith(`gyms/${GYM}/`)));
await as(ST);
check('the desk gets no list', (await one(`select count(*)::int n from gym_unused_files()`)).n === 0);

// ---- 4. parts and library ----
await as(AD);
const parts = await one(`select * from my_gym_storage_parts()`);
check('the bar splits into photos, reels and chat', Number(parts.photos_bytes) === 6500 && Number(parts.reels_bytes) === 10000 && Number(parts.chat_bytes) === 400, JSON.stringify(parts));
const lib = (await all(`select path from gym_photo_library()`)).map((r) => r.path);
check("the library lists the gym's own pictures only", lib.includes(used) && lib.includes(first.path) && !lib.some((p) => p.includes(GYM2)), JSON.stringify(lib));
await as(M);
check('a member gets no library', (await one(`select count(*)::int n from gym_photo_library()`)).n === 0);

// ---- 5. full ----
await as(AD);
check('with room, the owner may add a picture', (await one(`select may_write_media('gyms/${GYM}/products/new.jpg') v`)).v === true);
await owner();
await db.exec(`update platform_plans set storage_mb = 1 where key = (select plan from gyms where id = '${GYM}');
  ${file('media', `gyms/${GYM}/products/huge.jpg`, 2000000)}`);
await as(AD);
check('at the limit, no more pictures', (await one(`select may_write_media('gyms/${GYM}/products/new.jpg') v`)).v === false);
check('…and a new photo slot says the storage is full', /storage is full/i.test(await tryExec(`select * from reserve_gym_photo_for('${'c'.repeat(64)}')`) ?? ''));
check('…but a photo the gym already has is still reused', (await one(`select existing from reserve_gym_photo_for('${H1}')`)).existing === true);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
