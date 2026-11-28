/**
 * 0294: announcements. Only the owner and the desk (with the announcements area) schedule, edit,
 * stop, skip and pin; the sweep sends what is due once (marked from the gym, to the right audience),
 * moves a repeat to its next future date, and sends nothing early; one pin per gym, shown on Today to
 * its audience only and hidden per person when the owner allows; the desk sets repeats only when the
 * owner allows; the four auto switches are off by default, gather a burst of changes into one waiting
 * message, as a draft (ask me first) or scheduled (send at once), and ignore changes made by nobody at
 * the gym; nobody reads the tables directly.
 *
 *   node <repo>/scripts/sql/announcements-more.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2940000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), ST2 = id('0c'), M = id('0d'), M2 = id('0e'), T = id('0f');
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
const inbox = async (uid, title) => (await one(`select count(*)::int n from notifications where user_id = '${uid}' and title = '${title}'`)).n;

await owner();
const people = [['own', AD, 'admin'], ['desk', ST, 'staff'], ['desk2', ST2, 'staff'], ['mia', M, 'member'], ['max', M2, 'member'], ['tom', T, 'trainer']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@ann-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@ann-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id) values ('${T}', '${GYM}') on conflict do nothing;
  insert into staff_permissions (gym_id, user_id, areas) values ('${GYM}', '${ST2}', array['checkins']) on conflict do nothing;
  insert into member_profiles (profile_id, gym_id, qr_code) values ('${M}', '${GYM}', 'QR-AN1'), ('${M2}', '${GYM}', 'QR-AN2') on conflict do nothing;
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active)
    values ('${id('f1')}', '${GYM}', 'Ann Premium', 900, 30, 'premium', true, true, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires) values
    ('${M}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false);`);

// ---- who may ----
await as(M);
check('a member cannot schedule', (await tryExec(`select save_announcement(${J({ title: 'Hi', message: 'x', send_at: new Date(Date.now() + 864e5).toISOString() })})`)) !== null);
check('…or read the list', (await one(`select list_announcements() j`)).j.length === 0);
check('…or read the table', (await one(`select count(*)::int n from gym_announcements`)).n === 0);
await as(ST2);
check('a desk account without the announcements area cannot', (await tryExec(`select save_announcement(${J({ title: 'Hi', message: 'x', send_at: new Date(Date.now() + 864e5).toISOString() })})`)) !== null);

// ---- scheduling ----
await as(ST);
check('the chat is for everyone only', /Everyone/.test((await tryExec(`select save_announcement(${J({ title: 'A', message: 'b', audience: 'all_members', channel: 'both', send_at: new Date(Date.now() + 864e5).toISOString() })})`)) ?? ''));
check('a time in the past is refused', /from now on/.test((await tryExec(`select save_announcement(${J({ title: 'A', message: 'b', send_at: new Date(Date.now() - 36e5).toISOString() })})`)) ?? ''));
const later = (await one(`select save_announcement(${J({ title: 'Later one', message: 'Members only', audience: 'all_members', send_at: new Date(Date.now() + 864e5).toISOString() })}) j`)).j;
check('the desk schedules one for tomorrow', later.status === 'scheduled');
check('the sweep sends nothing early', (await one(`select send_due_announcements() n`)).n === 0 && (await inbox(M, 'Later one')) === 0);
await owner();
await db.exec(`update gym_announcements set send_at = now() - interval '1 minute' where id = '${later.id}'`);
await as(M2);
check('when due, the sweep run by any member sends it', (await one(`select send_due_announcements() n`)).n === 1);
await owner();
check('…to the members, not the coach', (await inbox(M, 'Later one')) === 1 && (await inbox(M2, 'Later one')) === 1 && (await inbox(T, 'Later one')) === 0);
check('…marked as the gym\'s own message', (await one(`select bool_and(from_gym) b from notifications where title = 'Later one'`)).b === true);
check('…once: a second sweep sends nothing', (await one(`select send_due_announcements_all() n`)).n === 0 && (await inbox(M, 'Later one')) === 1);
check('…and it is done', (await one(`select status from gym_announcements where id = '${later.id}'`)).status === 'done');

// ---- repeats ----
await as(AD);
await db.exec(`select set_announcement_settings(${J({ desk_repeat: false })})`);
await as(ST);
check('the desk cannot set a repeat when the owner says no', /owner sets repeating/.test((await tryExec(`select save_announcement(${J({ title: 'Weekly', message: 'w', repeat: 'weekly', send_at: new Date(Date.now() + 6e5).toISOString() })})`)) ?? ''));
await as(AD);
const wk = (await one(`select save_announcement(${J({ title: 'Weekly', message: 'Leg day Monday', repeat: 'weekly', send_at: new Date(Date.now() + 6e5).toISOString() })}) j`)).j;
await owner();
await db.exec(`update gym_announcements set send_at = now() - interval '22 days' where id = '${wk.id}'`);
await db.exec(`select send_due_announcements_all()`);
const wk2 = await one(`select status, send_at > now() fut, send_at < now() + interval '7 days' near, sent_count from gym_announcements where id = '${wk.id}'`);
check('a weekly repeat missed for three weeks sends once, then waits for its next future date', wk2.status === 'scheduled' && wk2.fut && wk2.near && wk2.sent_count === 1 && (await inbox(M, 'Weekly')) === 1, JSON.stringify(wk2));
await as(AD);
await db.exec(`select announcement_action('${wk.id}', 'stop')`);
await owner();
check('Stop ends a repeat', (await one(`select status from gym_announcements where id = '${wk.id}'`)).status === 'stopped');
await as(AD);

// ---- pins ----
const p1 = (await one(`select save_announcement(${J({ title: 'Pin one', message: 'Closed Monday', send_now: true, pin: true })}) j`)).j;
check('Send now with a pin sends and pins', p1.status === 'done' && !!p1.pinned_at && (await inbox(T, 'Pin one')) === 1);
await as(M);
check('a member sees the pin on Today', (await one(`select my_pinned_announcement() j`)).j?.title === 'Pin one');
await as(ST);
const p2 = (await one(`select save_announcement(${J({ title: 'Pin two', message: 'For members', audience: 'all_members', send_now: true, pin: true })}) j`)).j;
await owner();
check('pinning another unpins the first: one pin per gym', (await one(`select count(*)::int n from gym_announcements where pinned_at is not null`)).n === 1);
await as(T);
check('a pin for members is not shown to a coach', (await one(`select my_pinned_announcement() j`)).j === null);
await as(M);
await db.exec(`select hide_pinned_announcement('${p2.id}')`);
check('a member hides the pin for themselves', (await one(`select my_pinned_announcement() j`)).j === null);
await as(M2);
check('…and the others still see it', (await one(`select my_pinned_announcement() j`)).j?.title === 'Pin two');
await as(AD);
await db.exec(`select set_announcement_settings(${J({ pin_hideable: false })})`);
await as(M);
check('when the owner keeps pins, a hidden one shows again', (await one(`select my_pinned_announcement() j`)).j?.title === 'Pin two');
check('…and hiding is refused', (await tryExec(`select hide_pinned_announcement('${p2.id}')`)) !== null);
check('the pin table is closed to members', (await one(`select count(*)::int n from announcement_pin_hidden`)).n === 0);
await owner();
await db.exec(`update gym_announcements set pin_until = manila_today() - 1 where id = '${p2.id}'`);
await as(M2);
check('after its last day the pin is gone', (await one(`select my_pinned_announcement() j`)).j === null);

// ---- the gym chat ----
await as(AD);
await db.exec(`select set_gym_module('gym_chat', true)`);
await db.exec(`select save_announcement(${J({ title: 'Both ways', message: 'Inbox and chat', channel: 'both', send_now: true })})`);
await owner();
check('Inbox and chat: one inbox row each and one chat announcement', (await inbox(M, 'Both ways')) === 1
  && (await one(`select count(*)::int n from gym_chat_messages where kind = 'announcement' and title = 'Both ways' and sender_id = '${AD}'`)).n === 1);
await as(AD);

// ---- auto-announce ----
await as(AD);
await db.exec(`update gym_settings set opening_time = '06:00' where gym_id = '${GYM}'`);
await owner();
check('the switches are off by default: a change makes nothing', (await one(`select count(*)::int n from gym_announcements where source <> 'owner'`)).n === 0);
check('a member cannot change the switches', await (async () => { await as(M); return (await tryExec(`select set_announcement_settings(${J({ auto_hours: true })})`)) !== null; })());
await as(ST);
check('…nor the desk', (await tryExec(`select set_announcement_settings(${J({ auto_hours: true })})`)) !== null);
await as(AD);
await db.exec(`select set_announcement_settings(${J({ auto_hours: true, auto_classes: true, auto_coach_hours: true, auto_slots: true })})`);
await db.exec(`update gym_settings set opening_time = '05:30', closing_time = '21:00' where gym_id = '${GYM}'`);
await db.exec(`update gym_settings set closed_days = array[0]::smallint[] where gym_id = '${GYM}'`);
await owner();
const h = await one(`select status, message, count(*) over ()::int n from gym_announcements where source = 'hours'`);
check('ask me first (the default): two edits make one draft with the new hours', h?.n === 1 && h.status === 'draft' && /5:30 AM to 9:00 PM/.test(h.message) && /Closed every Sunday/.test(h.message), JSON.stringify(h));
const draftId = (await one(`select id from gym_announcements where source = 'hours'`)).id;
await as(AD);
await db.exec(`select announcement_action('${draftId}', 'skip')`);
await owner();
check('Skip drops a draft', (await one(`select status from gym_announcements where id = '${draftId}'`)).status === 'skipped');
await as(AD);

await db.exec(`select set_announcement_settings(${J({ auto_mode: 'send' })})`);
const k = (await one(`insert into classes (gym_id, name, capacity, scheduled_at, duration_minutes) values ('${GYM}', 'Spin', 10, now() + interval '2 days', 45) returning id`)).id;
await db.exec(`update classes set scheduled_at = scheduled_at + interval '1 day' where id = '${k}'`);
await owner();
const c = await one(`select status, message, send_at > now() + interval '9 minutes' later from gym_announcements where source = 'classes' and status = 'scheduled'`);
check('send at once: a moved class is scheduled ten minutes out', c?.later === true && /Spin moved from/.test(c.message), JSON.stringify(c));
await as(AD);
await db.exec(`delete from classes where id = '${k}'`);
await owner();
check('…and cancelling it replaces that line in the same message', /Spin on .* is cancelled\./.test((await one(`select message from gym_announcements where source = 'classes' and status = 'scheduled'`)).message)
  && (await one(`select count(*)::int n from gym_announcements where source = 'classes'`)).n === 1);
await db.exec(`update gym_announcements set send_at = now() - interval '1 minute' where source = 'classes'`);
await db.exec(`select send_due_announcements_all()`);
check('…sent to members by default', (await inbox(M, 'Class changes')) === 1 && (await inbox(T, 'Class changes')) === 0);

await as(T);
await db.exec(`insert into trainer_availability (trainer_id, gym_id, day_of_week, start_time, end_time) values ('${T}', '${GYM}', 1, '06:00', '09:00')`);
await owner();
check("a coach's own hours change is announced", /Coach tom: Mon 6:00 AM to 9:00 AM\./.test((await one(`select message from gym_announcements where source = 'coach_hours'`))?.message ?? ''));
await db.exec(`insert into slot_templates (gym_id, day_of_week, starts, ends, capacity) values ('${GYM}', 2, '07:00', '08:00', 20)`);
check('a change by nobody at the gym (a script, the platform) is not announced', (await one(`select count(*)::int n from gym_announcements where source = 'time_slots'`)).n === 0);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
