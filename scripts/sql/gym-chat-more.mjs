/**
 * 0289: the chat's look (owner and desk only, a photo from the gym's own folder),
 * nicknames (your own; the owner and desk anyone's), timed mute (pushes skip it,
 * it ends by itself), announcements posted by the owner or desk even when the
 * chat is announcements only, and link previews written only by the service role.
 *
 *   node <repo>/scripts/sql/gym-chat-more.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2890000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), M = id('0c'), M2 = id('0d');
const msg = (n) => `b2890000-0000-4000-8000-0000000000${n}`;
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
const sync = async () => (await one(`select gym_chat_sync() j`)).j;
const PHOTO = `https://x.supabase.co/storage/v1/object/public/media/gyms/${GYM}/content/${'d'.repeat(64)}.jpg`;

await owner();
const people = [['own', AD, 'admin'], ['desk', ST, 'staff'], ['mia', M, 'member'], ['max', M2, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@chatmore-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@chatmore-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into member_profiles (profile_id, gym_id, qr_code) values ('${M}', '${GYM}', 'QR-CM1'), ('${M2}', '${GYM}', 'QR-CM2') on conflict do nothing;
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active)
    values ('${id('f1')}', '${GYM}', 'ChatMore Premium', 900, 30, 'premium', true, true, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires) values
    ('${M}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false),
    ('${M2}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false);
  insert into push_subscriptions (user_id, endpoint, p256dh, auth) values
    ${[AD, ST, M, M2].map((u, i) => `('${u}', 'https://push.test/cm${i}', 'k', 'a')`).join(',')};`);
await as(AD);
await db.exec(`select set_gym_module('gym_chat', true)`);

// ---- 1. the look ----
await as(M);
check('a member cannot set the chat look', (await tryExec(`select set_gym_chat_look('Our chat', null, '🔥')`)) !== null);
await as(ST);
check('a photo from outside the gym is refused', (await tryExec(`select set_gym_chat_look('Our chat', 'https://evil.test/a.jpg', '🔥')`)) !== null);
check('the desk sets a name, the gym photo and the quick emoji', (await tryExec(`select set_gym_chat_look('Iron Family', '${PHOTO}', '🔥')`)) === null);
await as(M);
let s = await sync();
check('everyone reads the look in the poll', s.chat_name === 'Iron Family' && s.chat_photo === PHOTO && s.quick_emoji === '🔥', JSON.stringify([s.chat_name, s.quick_emoji]));

// ---- 2. nicknames ----
check('a member sets their own nickname', (await tryExec(`select gym_chat_set_nickname('${M}', 'Mimi')`)) === null);
check("…but not someone else's", (await tryExec(`select gym_chat_set_nickname('${M2}', 'Loser')`)) !== null);
await db.exec(`select gym_chat_send('${msg('01')}', 'hello all')`);
let j = (await one(`select gym_chat_history(now() + interval '1 minute') j`)).j.find((m) => m.id === msg('01'));
check('the nickname shows, the real name rides along', j?.name === 'Mimi' && j?.full_name === 'mia T', JSON.stringify(j));
const mem = await one(`select name, nickname, full_name from gym_chat_members() where user_id = '${M}'`);
check('the people list carries the nickname', mem?.name === 'Mimi' && mem?.full_name === 'mia T', JSON.stringify(mem));
await as(AD);
check('the owner clears a nickname', (await tryExec(`select gym_chat_set_nickname('${M}', null)`)) === null);
check('…and it is gone', (await one(`select name from gym_chat_members() where user_id = '${M}'`)).name === 'mia T');
check('a nickname over 30 characters is refused', (await tryExec(`select gym_chat_set_nickname('${AD}', '${'x'.repeat(31)}')`)) !== null);

// ---- 3. timed mute ----
await as(M2);
check('a time in the past is refused', (await tryExec(`select gym_chat_mute_until(now() - interval '1 hour')`)) !== null);
await db.exec(`select gym_chat_mute_until(now() + interval '1 hour')`);
s = await sync();
check('muted for an hour, and the poll says until when', s.muted === true && !!s.muted_until, JSON.stringify([s.muted, s.muted_until]));
await as(M);
await db.exec(`select gym_chat_send('${msg('02')}', 'leg day?')`);
await owner();
let push = (await all(`select * from claim_gym_chat_push('${msg('02')}')`)).map((p) => p.endpoint);
check('a timed-muted person gets no push', !push.includes('https://push.test/cm3') && push.length === 2, JSON.stringify(push));
await db.exec(`update gym_chat_people set muted_until = now() - interval '1 minute' where user_id = '${M2}'`);
await as(M2);
check('the mute ends by itself', (await sync()).muted === false);
await db.exec(`select gym_chat_mute_until('infinity')`);
s = await sync();
check('until turned back on', s.muted === true && s.muted_until === null);
await db.exec(`select gym_chat_mute_until(null)`);
check('…and back on', (await sync()).muted === false);

// ---- 4. announcements ----
await as(AD);
await db.exec(`select set_gym_chat_announce_only(true)`);
await as(M);
check('a member cannot post an announcement', (await tryExec(`select gym_chat_announce('${msg('03')}', 'Closed', 'We are closed')`)) !== null);
await as(ST);
const a = (await one(`select gym_chat_announce('${msg('04')}', 'Closed Monday', 'Holiday: the gym is closed.') j`)).j;
check('the desk posts a marked announcement, even when announcements only', a.kind === 'announcement' && a.title === 'Closed Monday', JSON.stringify(a));
await owner();
push = await all(`select * from claim_gym_chat_push('${msg('04')}')`);
check('…and it is pushed as an announcement', push.length >= 3 && push.every((p) => p.title.startsWith('Announcement · Iron Family')), JSON.stringify(push.map((p) => p.title)));

// ---- 5. link previews ----
await as(AD);
await db.exec(`select set_gym_chat_announce_only(false)`);
await as(M);
await db.exec(`select gym_chat_send('${msg('05')}', 'look https://example.com/page?a=1 nice')`);
check('a member cannot take the link job', (await tryExec(`select gym_chat_link_job('${msg('05')}')`)) !== null);
check('…nor write a preview', (await tryExec(`select gym_chat_set_link('${msg('05')}', '{"url":"https://x"}')`)) !== null);
await owner();
check('the service role gets the first link once', (await one(`select gym_chat_link_job('${msg('05')}') u`)).u === 'https://example.com/page?a=1');
check('…and never again', (await one(`select gym_chat_link_job('${msg('05')}') u`)).u === null);
await db.exec(`select gym_chat_set_link('${msg('05')}', '{"url":"https://example.com/page?a=1","title":"Example"}')`);
await as(M2);
j = (await one(`select gym_chat_history(now() + interval '1 minute') j`)).j.find((m) => m.id === msg('05'));
check('everyone sees the preview', j?.link?.title === 'Example', JSON.stringify(j?.link));

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
