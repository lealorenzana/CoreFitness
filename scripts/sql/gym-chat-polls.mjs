/**
 * 0290: polls in the gym chat (anyone who may post asks; everyone in the chat votes once,
 * changes or takes it back; counts computed; the votes table closed to every role) and the
 * quick emoji picked from a fixed list (typed words refused, an old typed value reset).
 *
 *   node <repo>/scripts/sql/gym-chat-polls.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2900000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), M = id('0c'), M2 = id('0d');
const msg = (n) => `b2900000-0000-4000-8000-0000000000${n}`;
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
const people = [['own', AD, 'admin'], ['mia', M, 'member'], ['max', M2, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@chatpoll-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@chatpoll-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into member_profiles (profile_id, gym_id, qr_code) values ('${M}', '${GYM}', 'QR-CP1'), ('${M2}', '${GYM}', 'QR-CP2') on conflict do nothing;
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active)
    values ('${id('f1')}', '${GYM}', 'ChatPoll Premium', 900, 30, 'premium', true, true, true);
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires) values
    ('${M}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false),
    ('${M2}', '${GYM}', '${id('f1')}', 'active', manila_today() - 1, manila_today() + 30, false);
  update gym_settings set chat_quick_emoji = '💪hell yea' where gym_id = '${GYM}';`).catch(() => {});

// ---- 1. the quick emoji ----
await as(AD);
await db.exec(`select set_gym_module('gym_chat', true)`);
check('typed words as the quick emoji are refused', (await tryExec(`select set_gym_chat_look(null, null, '💪hell yea')`)) !== null);
check('an emoji from the list is saved', (await tryExec(`select set_gym_chat_look(null, null, '💪')`)) === null
  && (await one(`select gym_chat_sync() j`)).j.quick_emoji === '💪');

// ---- 2. polls ----
await as(M);
check('one answer is not a poll', (await tryExec(`select gym_chat_send_poll('${msg('01')}', 'Leg day?', array['Yes'])`)) !== null);
check('two answers the same are refused', (await tryExec(`select gym_chat_send_poll('${msg('01')}', 'Leg day?', array['Yes', 'yes'])`)) !== null);
check('seven answers are refused', (await tryExec(`select gym_chat_send_poll('${msg('01')}', 'Day?', array['1','2','3','4','5','6','7'])`)) !== null);
let p = (await one(`select gym_chat_send_poll('${msg('01')}', 'Which day for the run?', array['Saturday', ' Sunday ', '']) j`)).j;
check('a member asks a poll: blanks dropped, answers trimmed', p.kind === 'poll' && p.body === 'Which day for the run?'
  && p.poll.options.map((o) => o.text).join('|') === 'Saturday|Sunday' && p.poll.total === 0 && p.poll.mine === null, JSON.stringify(p.poll));
check('sending the same id again is the same poll', (await one(`select gym_chat_send_poll('${msg('01')}', 'Which day for the run?', array['Saturday','Sunday']) j`)).j.id === msg('01'));

await as(M2);
p = (await one(`select gym_chat_vote('${msg('01')}', 1) j`)).j;
check('a vote counts and is marked mine', p.poll.options[1].count === 1 && p.poll.mine === 1 && p.poll.total === 1, JSON.stringify(p.poll));
p = (await one(`select gym_chat_vote('${msg('01')}', 0) j`)).j;
check('changing the vote moves it, still one vote', p.poll.options[0].count === 1 && p.poll.options[1].count === 0 && p.poll.total === 1, JSON.stringify(p.poll));
check('an answer that does not exist is refused', (await tryExec(`select gym_chat_vote('${msg('01')}', 2)`)) !== null);
await as(M);
p = (await one(`select gym_chat_vote('${msg('01')}', 0) j`)).j;
check("another person's vote adds up; mine is my own", p.poll.options[0].count === 2 && p.poll.mine === 0, JSON.stringify(p.poll));
p = (await one(`select gym_chat_vote('${msg('01')}', 0) j`)).j;
check('the same answer again takes the vote back', p.poll.options[0].count === 1 && p.poll.mine === null, JSON.stringify(p.poll));
check('nobody reads or writes the votes table directly', (await one(`select count(*)::int n from gym_chat_poll_votes`)).n === 0
  && (await tryExec(`insert into gym_chat_poll_votes (gym_id, message_id, user_id, option) values ('${GYM}', '${msg('01')}', '${M}', 1)`)) !== null);
await db.exec(`select gym_chat_send('${msg('02')}', 'just words')`);
check('voting on a message that is not a poll is refused', (await tryExec(`select gym_chat_vote('${msg('02')}', 0)`)) !== null);

await as(AD);
await db.exec(`select set_gym_chat_announce_only(true)`);
await as(M2);
check('in an announcements-only chat a member cannot ask a poll', (await tryExec(`select gym_chat_send_poll('${msg('03')}', 'Q?', array['a','b'])`)) !== null);
check('…but still votes, like a reaction', (await tryExec(`select gym_chat_vote('${msg('01')}', 1)`)) === null);
await as(AD);
await db.exec(`select set_gym_chat_announce_only(false)`);
await db.exec(`select gym_chat_remove('${msg('01')}', 'test')`);
await as(M2);
check('a removed poll shows no poll and takes no vote', (await one(`select gym_chat_sync() j`)).j.messages.find((m) => m.id === msg('01'))?.poll == null
  && (await tryExec(`select gym_chat_vote('${msg('01')}', 0)`)) !== null);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
