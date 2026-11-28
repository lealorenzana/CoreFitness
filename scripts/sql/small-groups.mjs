/**
 * 0296: small groups. Off by default; only the owner sets the rules; the session's coach or the desk makes a
 * coming session a group (up to the owner's maximum, at the gym's usual price or its own) and adds people; a
 * member joins only themselves and only when the owner lets members join; a full group, a clash and someone
 * from another gym are refused; what each owes follows the owner's rule (split, each full, one payer);
 * the coach or desk marks who paid; people in the group see names and their own share only; someone else
 * sees nothing; the host cancelling tells the others; a group session counts as the member's own time; the
 * table is closed to every role; the gym styles know Small-group coaching.
 *
 *   node <repo>/scripts/sql/small-groups.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2960000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), T = id('0c'), T2 = id('0d'), A = id('11'), B = id('12'), C = id('13'), D = id('14'), E = id('15');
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

await owner();
const people = [['own', AD, 'admin'], ['desk', ST, 'staff'], ['tom', T, 'trainer'], ['tia', T2, 'trainer'],
  ['ana', A, 'member'], ['ben', B, 'member'], ['cy', C, 'member'], ['dee', D, 'member'], ['eli', E, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@sg-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@sg-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id) values ('${T}', '${GYM}'), ('${T2}', '${GYM}') on conflict do nothing;
  insert into member_profiles (profile_id, gym_id, qr_code) values
    ${[A, B, C, D, E].map((m, i) => `('${m}', '${GYM}', 'QR-SG${i}')`).join(', ')} on conflict do nothing;
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active)
    values ('${id('f1')}', '${GYM}', 'SG Premium', 900, 30, 'premium', true, true, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires) values
    ${[A, B, C, D, E].map((m) => `('${m}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false)`).join(', ')};`);
const session = async (member, hours, trainer = T) => (await one(`insert into pt_sessions (gym_id, member_id, trainer_id, starts_at, duration_minutes, status)
  values ('${GYM}', '${member}', '${trainer}', now() + interval '${hours} hours', 60, 'approved') returning id`)).id;
const S1 = await session(A, 48);

// ---- the owner's rules ----
await as(T);
check('off by default: a coach cannot make a group', /does not run small groups/.test((await tryExec(`select set_session_group('${S1}', 3, 600)`)) ?? ''));
check('a coach cannot change the rules', (await tryExec(`select set_small_group_settings(${J({ on: true })})`)) !== null);
await as(AD);
await db.exec(`select set_small_group_settings(${J({ on: true, max: 3, price: 900 })})`);
await as(A);
check('everyone at the gym reads the rules', (await one(`select small_group_settings() s`)).s.max === 3);

// ---- making a group ----
await as(T2);
check("another coach cannot run this coach's session", (await tryExec(`select set_session_group('${S1}', 3, 600)`)) !== null);
await as(T);
check('more than the owner allows is refused', /up to 3/.test((await tryExec(`select set_session_group('${S1}', 4, 600)`)) ?? ''));
await db.exec(`select set_session_group('${S1}', 3, 600)`);
await owner();
check('the coach makes it a group of 3 at ₱600, the host in it', (await one(`select group_size, group_price from pt_sessions where id = '${S1}'`)).group_size === 3
  && (await one(`select count(*)::int n from pt_session_people where session_id = '${S1}' and member_id = '${A}'`)).n === 1);
await as(ST);
await db.exec(`select add_to_group('${S1}', '${B}')`);
await owner();
check('the desk adds a member, who is told', (await one(`select count(*)::int n from pt_session_people where session_id = '${S1}'`)).n === 2);
check('…told once', (await one(`select count(*)::int n from notifications where user_id = '${B}' and title = 'You are in a small-group session'`)).n === 1);

await as(T);
check('the coach finds members to add by name', (await one(`select group_candidates('${S1}', 'cy') j`)).j.some((m) => m.member_id === C));
await as(D);
check('…a member cannot search', (await one(`select group_candidates('${S1}', 'cy') j`)).j.length === 0);

// ---- members joining ----
await as(C);
check('a member cannot join by default', /coach or the front desk adds/.test((await tryExec(`select add_to_group('${S1}', '${C}')`)) ?? ''));
check('…and sees no open groups', (await one(`select open_small_groups() j`)).j.length === 0);
await as(AD);
await db.exec(`select set_small_group_settings(${J({ join: 'members' })})`);
await as(C);
check('when the owner lets members join, they see the open group', (await one(`select open_small_groups() j`)).j.length === 1);
check('…cannot add someone else', (await tryExec(`select add_to_group('${S1}', '${D}')`)) !== null);
await db.exec(`select add_to_group('${S1}', '${C}')`);
check('…and join themselves', (await one(`select session_group('${S1}') g`)).g.people.length === 3);
await as(ST);
check('a full group is refused', /full \(3 of 3\)/.test((await tryExec(`select add_to_group('${S1}', '${D}')`)) ?? ''));

// ---- what each owes ----
const owed = async (m) => Number((await one(`select session_group('${S1}') g`)).g.people.find((p) => p.member_id === m).owed);
await as(T);
check('split (the default): ₱600 ÷ 3 = ₱200 each', (await owed(A)) === 200 && (await owed(C)) === 200);
await as(AD);
await db.exec(`select set_small_group_settings(${J({ pay: 'each_full' })})`);
await as(T);
check('each pays in full: ₱600 each', (await owed(B)) === 600);
await as(AD);
await db.exec(`select set_small_group_settings(${J({ pay: 'one_payer' })})`);
await as(T);
check('one payer: the host ₱600, the others ₱0', (await owed(A)) === 600 && (await owed(B)) === 0);
await as(AD);
await db.exec(`select set_small_group_settings(${J({ pay: 'split' })})`);
await as(T);
await db.exec(`select mark_group_paid('${S1}', '${B}', true)`);
await owner();
check('…recorded with the amount owed then', Number((await one(`select paid_amount from pt_session_people where member_id = '${B}' and session_id = '${S1}'`)).paid_amount) === 200);
await as(B);
check('a member cannot mark paid', (await tryExec(`select mark_group_paid('${S1}', '${B}', true)`)) !== null);
const mine = (await one(`select session_group('${S1}') g`)).g.people;
check("people in it see names and only their own share", mine.length === 3 && mine.find((p) => p.member_id === B).owed !== null
  && mine.find((p) => p.member_id === A).owed === null);
check('…and it is in their sessions', (await one(`select my_group_sessions() j`)).j.some((s) => s.id === S1 && Number(s.owed) === 200 && s.paid_at));
await as(D);
check('someone not in it sees nothing', (await one(`select session_group('${S1}') g`)).g === null);
check('the table is closed to members', (await one(`select count(*)::int n from pt_session_people`)).n === 0);

// ---- time, gyms, leaving ----
await owner();
const S2 = await session(D, 48, T2);
await as(T);
await db.exec(`select set_session_group('${S1}', 3, 600)`);
await as(B);
await db.exec(`select remove_from_group('${S1}', '${B}')`);
check('a member leaves a group themselves', (await one(`select session_group('${S1}') g`)).g === null);
await as(ST);
check('someone already busy then is refused', /clashes with/.test((await tryExec(`select add_to_group('${S1}', '${D}')`)) ?? ''));
check('the host cannot be removed (they cancel instead)', /cancels the session/.test((await tryExec(`select remove_from_group('${S1}', '${A}')`)) ?? ''));
await owner();
check("a group session counts as the member's own time", /clashes with A small-group session/.test((await tryExec(`select assert_member_free('${C}', now() + interval '48 hours', now() + interval '49 hours', 'class', null)`)) ?? ''));
await db.exec(`delete from pt_sessions where id = '${S2}'`);
await as(A);
const cerr = await tryExec(`select cancel_booking('pt', '${S1}', 'changed_plans', null)`);
await owner();
check('the host cancels through cancel_booking', cerr === null && (await one(`select status from pt_sessions where id = '${S1}'`)).status === 'cancelled', cerr ?? '');
check('…and the others in the group are told', (await one(`select count(*)::int n from notifications where user_id = '${C}' and title = 'A small-group session was cancelled'`)).n === 1);

// ---- gym styles ----
await as(AD);
await db.exec(`select set_small_group_settings(${J({ on: false })})`);
const ch = (await db.query(`select setting, next_value from gym_style_changes(array['small_group'])`)).rows;
check('the gym styles know Small-group coaching', ch.some((c) => c.setting === 'small_group' && c.next_value === 'Yes'), JSON.stringify(ch));
await db.exec(`select apply_gym_styles(array['small_group'])`);
await owner();
check('…and applying it turns small groups on', (await one(`select small_group_on from gym_settings where gym_id = '${GYM}'`)).small_group_on === true);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
