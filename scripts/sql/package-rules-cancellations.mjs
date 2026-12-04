/**
 * 0308: coaching package rules and cancellations (the 2026-12-04 booking audit).
 *   1. a coach's invitation honours "desk decides" / "coach, then desk";
 *   2. an included invitation needs a plan with 1-on-1;  3. a coach-paid invitation needs a price;
 *   4. no packages where the gym's styles leave them out;
 *   5. unpaid: the member cancels at once with a reason; paid: the member asks, the desk reviews the refund;
 *      a member or coach can no longer end a paid package directly; the drawer counts the gym's refund;
 *   6. reassigning a session asks the new coach again;
 *   7. the setting: a member on a package books only their coach or stand-in unless the owner allows more.
 *
 *   node <repo>/scripts/sql/package-rules-cancellations.mjs "<repo>"   (from a dir with pglite installed)
 *   BEFORE=0308 … replays without it, to prove the checks can fail.
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO, { before: process.env.BEFORE || null });
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (s) => `a3080000-0000-4000-8000-0000000000${s}`;
const T = id('0c'), T2 = id('0b'), AD = id('0d'), ST = id('0e');
const M = [id('a1'), id('a2'), id('a3'), id('a4'), id('a5'), id('a6'), id('a7')];
const NOPT = id('a9');
const PLAN = id('f1'), NOPLAN = id('f2');
let failures = 0;
const check = (label, ok, detail = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  -- ' + detail}`); if (!ok) failures++; };
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const tryOne = async (sql) => { try { return { row: await one(sql) }; } catch (e) { return { err: describe(e) }; } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const row = async (cid) => (await owner(), await one(`select status, coach_ok_at, price, paid_at from coachings where id = '${cid}'`));

await owner();
const people = [['coach', T, 'trainer'], ['coach2', T2, 'trainer'], ['own', AD, 'admin'], ['desk', ST, 'staff'],
  ...M.map((u, i) => [`m${i}`, u, 'member']), ['nopt', NOPT, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@pr-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@pr-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id, specialization) values ('${T}', '${GYM}', 'Strength'), ('${T2}', '${GYM}', 'Cardio') on conflict do nothing;
  select act_as_gym('${GYM}');
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active) values
    ('${PLAN}', '${GYM}', 'Coached', 1500, 30, 'premium', true, true, true),
    ('${NOPLAN}', '${GYM}', 'Floor', 300, 30, 'free', true, false, true);
  ${[...M, NOPT].map((u, i) => `
    insert into member_profiles (profile_id, gym_id, qr_code) values ('${u}', '${GYM}', 'QR-PR-${i}') on conflict do nothing;
    insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date)
      values ('${u}', '${GYM}', '${u === NOPT ? NOPLAN : PLAN}', 'active', manila_today() - 1, manila_today() + 60);`).join('\n')}
  insert into cancellation_reasons (gym_id, key, label, applies_to, needs_note, is_active) values
    ('${GYM}', 'pr_changed', 'Changed my mind', 'member', false, true),
    ('${GYM}', 'pr_coach_only', 'Coach reason', 'trainer', false, true)
  on conflict do nothing;`);
const settings = async (fee, modes = ['pick_pt', 'desk_assigns', 'coach_invites']) => {
  await as(AD); await db.exec(`select set_coaching_settings(array[${modes.map((m) => `'${m}'`).join(',')}]::text[], array[1, 3], '${fee}')`);
};
const approval = async (mode) => { await as(AD); await db.exec(`select set_coaching_approval('${mode}')`); };
const invite = async (m, price = null) => { await as(T); return tryOne(`select invite_coaching('${m}', 1, ${price ?? 'null'}) id`); };

// ---- 1. an invitation honours the gym's approval ----------------------------------------------------------
await settings('included');
await approval('desk');
let r = await invite(M[0]);
await as(M[0]);
const acc = await tryOne(`select respond_coaching('${r.row?.id}', true) s`);
let c = await row(r.row?.id);
check('desk decides: an accepted invitation waits for the desk (not active)', c && c.status === 'requested', JSON.stringify({ acc, c }));
await as(ST);
await db.exec(`select desk_decide_coaching('${r.row?.id}', true)`).catch(() => {});
check('…and the desk confirming starts it', (await row(r.row?.id)).status === 'active');

await approval('coach_desk');
r = await invite(M[1]);
await as(M[1]);
await tryExec(`select respond_coaching('${r.row?.id}', true)`);
c = await row(r.row?.id);
check('coach then desk: an accepted invitation waits for the desk, the offer counted as the coach\'s yes',
  c.status === 'requested' && c.coach_ok_at !== null, JSON.stringify(c));
await owner();
check('…the desk is told to confirm it', (await one(`select count(*)::int n from notifications where user_id = '${ST}' and title = 'A coaching offer was accepted, confirm it' and message like 'm1 %'`)).n === 1);
await as(T);
check('…the coach cannot answer it again', !!(await tryExec(`select respond_coaching('${r.row?.id}', true)`)));
await as(ST);
check('…the desk confirms it', (await tryExec(`select desk_decide_coaching('${r.row?.id}', true)`)) === null && (await row(r.row?.id)).status === 'active');

await approval('coach');
r = await invite(M[2]);
await as(M[2]);
await tryExec(`select respond_coaching('${r.row?.id}', true)`);
check('coach decides: an accepted invitation starts at once, as before', (await row(r.row?.id)).status === 'active');

// ---- 2. included needs a plan with 1-on-1 -----------------------------------------------------------------
r = await invite(NOPT);
await as(NOPT);
check('included: a member whose plan has no 1-on-1 cannot accept an invitation',
  /plan does not include a coach/.test((await tryExec(`select respond_coaching('${r.row?.id}', true)`)) ?? ''));
await as(NOPT);
await tryExec(`select respond_coaching('${r.row?.id}', false)`);

// ---- 3. a coach-paid invitation needs a price -------------------------------------------------------------
await settings('trainer_direct');
r = await invite(M[3]);
check('paid to the coach: an invitation with no price is refused', /Say what you charge/.test(r.err ?? ''), JSON.stringify(r));

// ---- 5. cancelling: unpaid at once with a reason, paid reviewed ------------------------------------------
r = await invite(M[3], 2000);
await as(M[3]);
await db.exec(`select respond_coaching('${r.row.id}', true)`);
const unpaid = r.row.id;
check('…priced, it waits for payment', (await row(unpaid)).status === 'awaiting_payment');
await as(M[3]);
check('a member cannot cancel without a reason', /Choose a reason/.test((await tryExec(`select member_cancel_coaching('${unpaid}', null)`)) ?? ''));
check('…nor with a coach-only reason', /Choose a reason/.test((await tryExec(`select member_cancel_coaching('${unpaid}', 'pr_coach_only')`)) ?? ''));
check('…nor end it through end_coaching', !!(await tryExec(`select end_coaching('${unpaid}')`)));
check('unpaid: the member cancels at once with a reason', (await tryExec(`select member_cancel_coaching('${unpaid}', 'pr_changed')`)) === null
  && (await row(unpaid)).status === 'cancelled');
await owner();
check('…the reason is kept and the coach is told it', (await one(`select end_reason from coachings where id = '${unpaid}'`)).end_reason === 'Changed my mind'
  && (await one(`select count(*)::int n from notifications where user_id = '${T}' and title = 'A package was cancelled' and message like '%Changed my mind%'`)).n === 1);

// 0307's path still works for an app open on the old build
await settings('trainer_direct');
r = await invite(M[3], 1500);
await as(M[3]);
await db.exec(`select respond_coaching('${r.row.id}', true)`);
check('the old cancel_unpaid_coaching still cancels an unpaid package', (await tryExec(`select cancel_unpaid_coaching('${r.row.id}', 'old app')`)) === null
  && (await row(r.row.id)).status === 'cancelled');

// a paid package (gym priced): the member asks, the desk reviews
await settings('gym_priced');
await as(AD); await db.exec(`select set_coaching_price('pt', 1, 3000)`);
await approval('coach');
await as(M[4]);
const paid = (await one(`select request_coaching('${T}', 'pt', 1, null) id`)).id;
await as(T); await db.exec(`select respond_coaching('${paid}', true)`);
await as(ST); await db.exec(`select confirm_coaching_payment('${paid}', true, 'cash')`);
check('a gym-priced package is paid and running', (await row(paid)).status === 'active');
await as(M[4]);
check('paid: the member cannot cancel it at once', /Ask to cancel/.test((await tryExec(`select member_cancel_coaching('${paid}', 'pr_changed')`)) ?? ''));
check('…nor end it directly', !!(await tryExec(`select end_coaching('${paid}')`)));
await as(T);
check('…nor can the coach end it', /front desk/.test((await tryExec(`select end_coaching('${paid}')`)) ?? ''));
await as(ST);
check('…nor the desk without a refund decision', /refund decision/.test((await tryExec(`select end_coaching('${paid}', 'x')`)) ?? ''));
await as(M[4]);
const req = (await one(`select request_coaching_cancel('${paid}', 'pr_changed', 'Moving to Manila') id`)).id;
check('the member asks to cancel; the package keeps running meanwhile', (await row(paid)).status === 'active');
await as(M[4]);
check('…asking twice is refused', /already asked/.test((await tryExec(`select request_coaching_cancel('${paid}', 'pr_changed')`)) ?? ''));
const mine = (await one(`select status, quote from coaching_cancel_requests_list('${paid}')`));
check('…the member sees it pending with a quote of the full price on day one', mine.status === 'pending' && Number(mine.quote) === 3000, JSON.stringify(mine));
await as(M[5]);
check('another member cannot see it', (await one(`select count(*)::int n from coaching_cancel_requests_list()`)).n === 0);
check('…nor read the table directly (RLS: zero rows)', (await one(`select count(*)::int n from coaching_cancel_requests`)).n === 0);
await as(T);
check('a coach cannot decide it', /owner or the front desk/.test((await tryExec(`select decide_coaching_cancel('${req}', true, 100)`)) ?? ''));
await as(ST);
check('a refund above the price is refused', /between/.test((await tryExec(`select decide_coaching_cancel('${req}', true, 5000)`)) ?? ''));
check('declining needs a note', /Say why/.test((await tryExec(`select decide_coaching_cancel('${req}', false)`)) ?? ''));
check('the desk approves with a refund of ₱2,500', (await tryExec(`select decide_coaching_cancel('${req}', true, 2500, 'Pro-rata')`)) === null);
c = await row(paid);
check('…the package ends', c.status === 'ended', JSON.stringify(c));
await owner();
const dec = await one(`select status, refund_amount, refund_by from coaching_cancel_requests where id = '${req}'`);
check('…the refund is recorded as the gym\'s', dec.status === 'approved' && Number(dec.refund_amount) === 2500 && dec.refund_by === 'gym', JSON.stringify(dec));
check('…the member is told to collect it', (await one(`select count(*)::int n from notifications where user_id = '${M[4]}' and title = 'Your package was cancelled' and message like '%2,500.00%'`)).n === 1);
await as(AD);
const drawer = await one(`select refunds_out from cash_moves('${GYM}', manila_today(), manila_today())`).catch(() => null);
await owner();
const drawer2 = await one(`select refunds_out from cash_moves('${GYM}', manila_today(), manila_today())`);
check('…and the cash drawer counts the ₱2,500 going out', Number(drawer2.refunds_out) >= 2500, JSON.stringify({ drawer, drawer2 }));

// a coach-paid package: the coach hands it back and confirms
await settings('trainer_direct');
await as(M[5]);
const tp = (await one(`select request_coaching('${T}', 'pt', 1, null) id`)).id;
await as(T); await db.exec(`select respond_coaching('${tp}', true, 1200)`);
await as(M[5]); await db.exec(`select submit_coaching_payment('${tp}', 'GC-PR-1')`);
await as(T); await db.exec(`select confirm_coaching_payment('${tp}')`);
await as(M[5]);
const req2 = (await one(`select request_coaching_cancel('${tp}', 'pr_changed') id`)).id;
await as(ST);
await db.exec(`select decide_coaching_cancel('${req2}', true, 1200)`);
await owner();
check('coach-paid: the refund is the coach\'s to return', (await one(`select refund_by from coaching_cancel_requests where id = '${req2}'`)).refund_by === 'coach');
check('…and it is not counted in the gym\'s drawer', Number((await one(`select refunds_out from cash_moves('${GYM}', manila_today(), manila_today())`)).refunds_out) === Number(drawer2.refunds_out));
await as(T2);
check('another coach cannot say it was returned', !!(await tryExec(`select coach_refund_returned('${req2}')`)));
await as(T);
await db.exec(`select coach_refund_returned('${req2}')`);
await owner();
check('…the paid coach confirms it was returned, and the member is told', (await one(`select refund_returned_at is not null x from coaching_cancel_requests where id = '${req2}'`)).x
  && (await one(`select count(*)::int n from notifications where user_id = '${M[5]}' and title = 'Your refund was returned'`)).n === 1);

// a declined request keeps the package
await settings('gym_priced');
await as(M[6]);
const p3 = (await one(`select request_coaching('${T2}', 'pt', 1, null) id`)).id;
await as(T2); await db.exec(`select respond_coaching('${p3}', true)`);
await as(ST); await db.exec(`select confirm_coaching_payment('${p3}', true, 'cash')`);
await as(M[6]);
const req3 = (await one(`select request_coaching_cancel('${p3}', 'pr_changed') id`)).id;
await as(AD);
await db.exec(`select decide_coaching_cancel('${req3}', false, null, 'Your term ends next week')`);
check('a declined request keeps the package running', (await row(p3)).status === 'active');
await as(AD);
check('the desk ends a paid package itself with a refund', (await tryExec(`select desk_end_coaching('${p3}', 0, 'Coach left')`)) === null && (await row(p3)).status === 'ended');

// ---- 4. packages only where offered -----------------------------------------------------------------------
await owner();
await db.exec(`update gym_settings set gym_styles = array['open_gym', 'pt_appointments'] where gym_id = '${GYM}'`);
await as(M[1]);
check('a gym that does not offer packages refuses a request', /does not offer coaching packages/.test((await tryOne(`select request_coaching('${T2}', 'pt', 1, null) id`)).err ?? ''));
check('…and an invitation', /does not offer coaching packages/.test((await invite(M[6], 100)).err ?? ''));
await owner();
await db.exec(`update gym_settings set gym_styles = null where gym_id = '${GYM}'`);

// ---- 7. the setting ---------------------------------------------------------------------------------------
await owner();
await db.exec(`update gym_settings set pt_booking_approval = 'coach' where gym_id = '${GYM}'`);
const at = (h) => `(date_trunc('day', now() at time zone 'Asia/Manila') + interval '3 days' + interval '${h} hours') at time zone 'Asia/Manila'`;
await as(M[0]);   // active package with T (from part 1)
check('setting off: a member on a package cannot book another coach',
  /book sessions with them or their stand-in/.test((await tryExec(`insert into pt_sessions (gym_id, trainer_id, member_id, starts_at, duration_minutes, status) values ('${GYM}', '${T2}', '${M[0]}', ${at(9)}, 60, 'pending')`)) ?? ''));
check('…but books their own coach', (await tryExec(`insert into pt_sessions (gym_id, trainer_id, member_id, starts_at, duration_minutes, status) values ('${GYM}', '${T}', '${M[0]}', ${at(11)}, 60, 'pending')`)) === null);
await as(ST);
check('…and the desk may still book any coach for them', (await tryExec(`insert into pt_sessions (gym_id, trainer_id, member_id, starts_at, duration_minutes, status) values ('${GYM}', '${T2}', '${M[0]}', ${at(13)}, 60, 'pending')`)) === null);
await as(ST);
check('only the owner flips the setting', !!(await tryExec(`select set_package_single_sessions(true)`)));
await as(AD);
await db.exec(`select set_package_single_sessions(true)`);
await as(M[0]);
check('setting on: the member books another coach too', (await one(`select package_single_sessions() x`)).x === true
  && (await tryExec(`insert into pt_sessions (gym_id, trainer_id, member_id, starts_at, duration_minutes, status) values ('${GYM}', '${T2}', '${M[0]}', ${at(15)}, 60, 'pending')`)) === null);

// ---- 6. reassigning asks the new coach again --------------------------------------------------------------
await owner();
const sid = (await one(`select id from pt_sessions where member_id = '${M[0]}' and trainer_id = '${T}' limit 1`)).id;
await db.exec(`update pt_sessions set status = 'approved', approved_at = now() where id = '${sid}'`);
await as(ST);
await db.exec(`select reassign_pt_session('${sid}', '${id('0b')}')`).catch(async (e) => console.log('reassign err', describe(e)));
await owner();
const rs = await one(`select status, trainer_id from pt_sessions where id = '${sid}'`);
check('reassigning an accepted session to a new coach asks that coach again (pending)', rs.status === 'pending' && rs.trainer_id === T2, JSON.stringify(rs));

await owner();
check('helpers stay closed', !(await one(`select has_function_privilege('authenticated', 'coaching_refund_quote(coachings)', 'execute')
  or has_function_privilege('authenticated', 'coaching_tell_desk_once(uuid, text, text, text)', 'execute')
  or has_function_privilege('authenticated', 'trg_pt_package_coach_only()', 'execute') x`)).x);
check('marker', (await one(`select migration_0308_applied() ok`)).ok === true);
console.log(failures ? `\n${failures} FAILED` : '\nall 0308 checks passed');
process.exit(failures ? 1 : 0);
