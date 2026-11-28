/**
 * 0287: a photo on an equipment report. Only your own path attaches; the file
 * rules let you write only your own folder, and only you and the owner or desk
 * read it. Another member and another gym read nothing.
 *
 *   node <repo>/scripts/sql/equipment-photo.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const GYM2 = 'c0f1e55e-0000-4000-8000-0000000002b7';
const id = (n) => `a2870000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), M = id('0c'), M2 = id('0d'), OTHER = id('0f');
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
  insert into gyms (id, slug, name) values ('${GYM2}', 'other-photo-gym', 'Other Gym') on conflict do nothing;
  ${[['own', AD, 'admin', GYM], ['desk', ST, 'staff', GYM], ['m', M, 'member', GYM], ['m2', M2, 'member', GYM], ['other', OTHER, 'admin', GYM2]].map(([k, u, role, g]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@eqphoto-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@eqphoto-test.com', 'active', '${role}', '${g}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${g}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into gym_equipment (gym_id, name) values ('${GYM}', 'Photo test rack');`);
const item = (await one(`select id from gym_equipment where name = 'Photo test rack'`)).id;
const mine = `gyms/${GYM}/equipment/${M}/a.jpg`;
const theirs = `gyms/${GYM}/equipment/${M2}/b.jpg`;

await as(M);
check('a member may write their own equipment folder', (await one(`select may_write_equipment_file('${mine}') ok`)).ok === true);
check('…not another member\'s', (await one(`select may_write_equipment_file('${theirs}') ok`)).ok === false);
check('…not outside the equipment folder', (await one(`select may_write_equipment_file('gyms/${GYM}/chat/${M}/a.jpg') ok`)).ok === false);
check('another member\'s photo cannot be attached', (await tryExec(`select report_equipment('${item}', 'Cable frayed', '${theirs}')`)) !== null);
const err = await tryExec(`select report_equipment('${item}', 'Cable frayed', '${mine}')`);
check('your own photo attaches to the report', err === null, err ?? '');
await owner();
check('…and is stored on it', (await one(`select photo_path from equipment_reports where equipment_id = '${item}'`))?.photo_path === mine);
await as(M2);
check('the old two-argument report still works (no photo)', (await tryExec(`select report_equipment('${item}', 'Seat loose')`)) === null);
check('another member cannot read the photo', (await one(`select may_read_equipment_file('${mine}') ok`)).ok === false);
await as(ST);
check('the desk reads it', (await one(`select may_read_equipment_file('${mine}') ok`)).ok === true);
check('the desk list carries the photo', (await one(`select photo_path from open_equipment_reports() where photo_path is not null`))?.photo_path === mine);
await as(AD);
check('the owner reads it', (await one(`select may_read_equipment_file('${mine}') ok`)).ok === true);
await as(OTHER);
check('another gym\'s owner does not', (await one(`select may_read_equipment_file('${mine}') ok`)).ok === false);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
