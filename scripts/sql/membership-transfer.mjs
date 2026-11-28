/**
 * 0291: membership transfer. Off until the owner turns it on; every rule the owner's; the member asks,
 * the desk (or only the owner) declines with a reason or approves; approving moves exactly the days
 * left, ends the giver's membership with a 'transfer' event, records the fee once as cash with no
 * points, and moves a coaching package to the same coach and end date at ₱0.
 * 0292: with consent 'ask' (the default) the receiver accepts in the app before anyone can approve; their
 * no closes the request; a new person the desk picks is asked then. The sections above run with 'none'.
 *
 *   node <repo>/scripts/sql/membership-transfer.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2910000-0000-4000-8000-0000000000${n}`;
const OWN = id('0a'), DESK = id('0b'), GIVER = id('0c'), TAKER = id('0d'), COACH = id('0e'), OTHER = id('0f');
const G2 = id('1a'), R2 = id('1b'), G3 = id('1c'), R3 = id('1d'), G4 = id('1e'), R4 = id('2a');
const PAID = id('f1'), PAID2 = id('f2'), FREE = id('f3');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const settings = (j) => db.exec(`select set_membership_transfer_settings('${JSON.stringify(j)}'::jsonb)`);
const membership = (who, plan, days, extra = '') => db.exec(`
  insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires ${extra ? ', transfer_count' : ''})
  values ('${who}', '${GYM}', '${plan}', 'active', manila_today() - 5, manila_today() + ${days}, false ${extra ? ', ' + extra : ''})`);

await owner();
const people = [['own', OWN, 'admin', 'own_u'], ['desk', DESK, 'staff', 'desk_u'], ['gia', GIVER, 'member', 'gia_u'],
  ['tom', TAKER, 'member', 'tom_u'], ['coa', COACH, 'trainer', 'coa_u'], ['oli', OTHER, 'member', 'oli_u'],
  ['gb', G2, 'member', 'gb_u'], ['rb', R2, 'member', 'rb_u'], ['gc', G3, 'member', 'gc_u'], ['rc', R3, 'member', 'rc_u'],
  ['gd', G4, 'member', 'gd_u'], ['rd', R4, 'member', 'rd_u']];
await db.exec(`
  ${people.map(([k, u, role, un], i) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@transfer-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id, username, phone)
      values ('${u}', '${k}', 'T', '${k}@transfer-test.com', 'active', '${role}', '${GYM}', '${un}', '+63 917 000 12${i}0') on conflict (id) do nothing;
    update profiles set username = '${un}', phone = '+63 917 000 12${i}0' where id = '${u}';
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into member_profiles (profile_id, gym_id, qr_code) values ('${GIVER}', '${GYM}', 'QR-TR1'), ('${TAKER}', '${GYM}', 'QR-TR2'), ('${OTHER}', '${GYM}', 'QR-TR3'),
    ${[G2, R2, G3, R3, G4, R4].map((u, i) => `('${u}', '${GYM}', 'QR-TRC${i}')`).join(', ')} on conflict do nothing;
  insert into membership_plans (id, gym_id, name, price, duration_days, tier, can_book_classes, can_book_pt, is_active) values
    ('${PAID}', '${GYM}', 'Transfer Premium', 900, 30, 'premium', true, true, true),
    ('${PAID2}', '${GYM}', 'Transfer Pro', 1500, 30, 'pro', true, true, true),
    ('${FREE}', '${GYM}', 'Transfer Free', 0, 30, 'free', false, false, true);`);
await membership(GIVER, PAID, 20);
await db.exec(`insert into coachings (gym_id, member_id, trainer_id, kind, months, status, fee_mode, price, started_by, starts_on, ends_on)
  values ('${GYM}', '${GIVER}', '${COACH}', 'pt', 2, 'active', 'trainer_direct', 3000, 'member', manila_today() - 10, manila_today() + 40)`);

// ---- off by default; only the owner sets the rules ----
await as(GIVER);
check('off by default: the member is told this gym does not transfer', /does not transfer/.test((await one(`select my_transfer_state() j`)).j.block ?? ''));
check('off by default: asking is refused', (await tryExec(`select request_membership_transfer('tom_u', 'moving away')`)) !== null);
check('a member cannot set the rules', (await tryExec(`select set_membership_transfer_settings('{"mode":"days"}')`)) !== null);
await as(DESK);
check('the desk cannot set the rules', (await tryExec(`select set_membership_transfer_settings('{"mode":"days"}')`)) !== null);
await as(OWN);
check('0292: the receiver accepts first by default', (await one(`select membership_transfer_settings() j`)).j.consent === 'ask');
await settings({ mode: 'days_package', fee: 200, fee_reason: 'Paperwork', approver: 'owner', min_days: 7, consent: 'none' });
const st = (await one(`select membership_transfer_settings() j`)).j;
check('the owner turns it on with a fee and owner-only approval', st.mode === 'days_package' && Number(st.fee) === 200 && st.approver === 'owner', JSON.stringify(st));

// ---- the member asks ----
await as(GIVER);
const state = (await one(`select my_transfer_state() j`)).j;
check('the member sees 20 days left, no block, and the package', state.days_left === 20 && state.block === null && !!state.package, JSON.stringify(state));
check('an unknown person is refused when only members may receive', (await tryExec(`select request_membership_transfer('nobody_here', 'moving away')`)) !== null);
check('transferring to yourself is refused', (await tryExec(`select request_membership_transfer('gia_u', 'moving away')`)) !== null);
check('a reason is required', (await tryExec(`select request_membership_transfer('tom_u', '  ')`)) !== null);
const asked = (await one(`select request_membership_transfer('@tom_u', 'Moving to Manila', true) j`)).j;
check('asking by username works and names the receiver', asked.found === true && /tom/.test(asked.receiver), JSON.stringify(asked));
const byPhone = (await one(`select request_membership_transfer('0917 000 1230', 'Moving to Manila', true) j`)).j;
await owner();
check('asking again by phone replaces the first ask', byPhone.found === true
  && (await one(`select count(*)::int n from membership_transfers where member_id = '${GIVER}' and status = 'open'`)).n === 1);
await as(GIVER);
check('a member reads no transfer rows directly (RLS, no policy)', (await one(`select count(*)::int n from membership_transfers`)).n === 0);

// ---- who decides ----
await as(DESK);
const reqId = byPhone.id;
check('the owner chose to decide: the desk cannot approve', (await tryExec(`select approve_membership_transfer('${reqId}')`)) !== null);
check('…nor decline', (await tryExec(`select decline_membership_transfer('${reqId}', 'no')`)) !== null);
check('the desk still sees the queue', (await one(`select count(*)::int n from open_membership_transfers()`)).n === 1);

// ---- approve ----
await owner();
// Control: the same member paying an ordinary payment earns the gym's payment points.
await db.exec(`insert into point_rules (gym_id, key, points, is_active) values ('${GYM}', 'membership_paid', 10, true)
  on conflict (gym_id, key) do update set points = 10, is_active = true`).catch(async () =>
  db.exec(`update point_rules set points = 10, is_active = true where gym_id = '${GYM}' and key = 'membership_paid'`));
const ptsBase = (await one(`select count(*)::int n from point_ledger where member_id = '${GIVER}'`)).n;
await db.exec(`select act_as_gym('${GYM}'); insert into payments (member_id, amount, method, status, paid_on, gym_id) values ('${GIVER}', 100, 'cash', 'completed', manila_today(), '${GYM}')`);
const giverPtsBefore = (await one(`select count(*)::int n from point_ledger where member_id = '${GIVER}'`)).n;
const controlPts = giverPtsBefore - ptsBase;
await as(OWN);
const res = (await one(`select approve_membership_transfer('${reqId}') j`)).j;
await owner();
const giverM = await one(`select status::text s from memberships where member_id = '${GIVER}' and plan_id = '${PAID}'`);
const takerM = await one(`select plan_id, expiry_date - manila_today() as days, start_date = manila_today() as today, transfer_count from memberships where member_id = '${TAKER}'`);
const ev = await one(`select kind, reason from membership_events where member_id = '${GIVER}' order by created_at desc limit 1`);
check('approving moves exactly the 20 days on the same plan, starting today', res.days === 20 && takerM.days === 20 && takerM.today && takerM.plan_id === PAID && takerM.transfer_count === 1, JSON.stringify([res, takerM]));
check("the giver's membership ends with a 'transfer' event naming the receiver", giverM.s === 'cancelled' && ev.kind === 'transfer' && /Transferred to tom/.test(ev.reason), JSON.stringify([giverM, ev]));
const pay = await one(`select amount, method, status::text s, notes from payments where id = '${res.payment_id}'`);
check('the fee is one cash payment with its reason', Number(pay.amount) === 200 && pay.method === 'cash' && pay.s === 'completed' && /Paperwork/.test(pay.notes), JSON.stringify(pay));
check('a normal payment still earns points (control)', controlPts >= 1, String(controlPts));
check('the fee earns no points', (await one(`select count(*)::int n from point_ledger where member_id = '${GIVER}'`)).n === giverPtsBefore
  && (await one(`select count(*)::int n from point_ledger where source_id = '${res.payment_id}'`)).n === 0);
const oldC = await one(`select status, ends_on = manila_today() as today from coachings where member_id = '${GIVER}'`);
const newC = await one(`select status, price, transfer_ends_on - manila_today() as left_days, trainer_id from coachings where member_id = '${TAKER}'`);
check("the giver's package ends today", oldC.status === 'ended' && oldC.today, JSON.stringify(oldC));
check('the receiver gets a request to the same coach, ₱0, ending on the same day', newC.status === 'requested' && Number(newC.price) === 0 && newC.left_days === 40 && newC.trainer_id === COACH, JSON.stringify(newC));
await as(COACH);
await db.exec(`select respond_coaching('${res.coaching_id}', true, 2500)`);
await owner();
const live = await one(`select status, price, ends_on - manila_today() as d from coachings where id = '${res.coaching_id}'`);
check('the coach accepts (even typing a price): it starts at once, ₱0, same end date', live.status === 'active' && Number(live.price) === 0 && live.d === 40, JSON.stringify(live));
check('approving again does nothing', (await tryExec(`select approve_membership_transfer('${reqId}')`)) !== null);

// ---- limits ----
await as(TAKER);
check('days moved once cannot move again (max 1)', /already been transferred/.test((await one(`select my_transfer_state() j`)).j.block ?? ''));
await owner();
await membership(OTHER, PAID, 3);
await as(OTHER);
check('fewer days than the minimum are refused', /at least 7 days/.test((await one(`select my_transfer_state() j`)).j.block ?? ''));
await owner();
await db.exec(`update memberships set expiry_date = manila_today() + 30, plan_id = '${FREE}' where member_id = '${OTHER}'`);
await as(OTHER);
check('a free plan is refused', /free plan/.test((await one(`select my_transfer_state() j`)).j.block ?? ''));
await as(OWN);
await settings({ plan_ids: [PAID2], approver: 'desk', receiver: 'anyone', has_plan: 'add_days', mode: 'days' });
await owner();
await db.exec(`update memberships set plan_id = '${PAID}' where member_id = '${OTHER}'`);
await as(OTHER);
check('a plan the owner left out is refused', /cannot be transferred at this gym/.test((await one(`select my_transfer_state() j`)).j.block ?? ''));
await as(OWN);
await settings({ plan_ids: null });

// ---- anyone; the receiver already has a plan ----
await as(OTHER);
check('days only now: a package cannot be asked for', (await tryExec(`select request_membership_transfer('Ana Cruz 0918', 'gift', true)`)) !== null);
const anyone = (await one(`select request_membership_transfer('Ana Cruz 0918', 'A gift for my sister') j`)).j;
check('anyone: a person not here yet is kept as typed', anyone.found === false && anyone.receiver === 'Ana Cruz 0918');
await as(DESK);
check('the desk must pick an account before approving', /Pick the person/.test((await tryExec(`select approve_membership_transfer('${anyone.id}')`)) ?? ''));
const before = (await one(`select expiry_date - manila_today() as d from memberships where member_id = '${TAKER}' and status = 'active'`)).d;
const got = (await one(`select approve_membership_transfer('${anyone.id}', '${TAKER}') j`)).j;
const after = (await one(`select expiry_date - manila_today() as d, count(*) over () n from memberships where member_id = '${TAKER}' and status = 'active'`));
check('add days: the same running plan gets the days added, no second membership', after.d === before + got.days && Number(after.n) === 1, JSON.stringify([before, got, after]));
await as(OWN);
await settings({ has_plan: 'refuse' });
await owner();
await membership(GIVER, PAID2, 25);
await as(GIVER);
const r2 = (await one(`select request_membership_transfer('tom_u', 'again') j`)).j;
await as(DESK);
check('refuse: a receiver with a running membership is refused', /already has a membership running/.test((await tryExec(`select approve_membership_transfer('${r2.id}')`)) ?? ''));
await db.exec(`select decline_membership_transfer('${r2.id}', 'Tom already has a plan')`);
await as(GIVER);
const s2 = (await one(`select my_transfer_state() j`)).j;
check('declined: the member reads the reason', s2.request.status === 'declined' && s2.request.close_note === 'Tom already has a plan', JSON.stringify(s2.request));
await db.exec(`select request_membership_transfer('tom_u', 'once more')`);
check('withdraw closes the open ask', (await tryExec(`select withdraw_membership_transfer()`)) === null
  && (await one(`select my_transfer_state() j`)).j.request.status === 'withdrawn');

// ---- 0292: the receiver accepts first ----
await as(OWN);
await settings({ consent: 'ask', mode: 'days', receiver: 'anyone', has_plan: 'refuse', approver: 'desk' });
await owner();
await membership(G2, PAID, 20); await membership(G3, PAID, 20); await membership(G4, PAID, 20);
await as(G2);
const c1 = (await one(`select request_membership_transfer('rb_u', 'For my brother') j`)).j;
await owner();
check('asking tells the receiver to accept or decline', (await one(`select count(*)::int n from notifications where user_id = '${R2}' and title = 'Someone wants to give you their membership'`)).n === 1);
await as(DESK);
check('nobody can approve before the receiver accepts', /Waiting for rb/.test((await tryExec(`select approve_membership_transfer('${c1.id}')`)) ?? ''));
check('the queue says it is waiting', (await one(`select waiting from open_membership_transfers() where id = '${c1.id}'`)).waiting === true);
await as(R2);
const inc = (await one(`select my_transfer_state() j`)).j.incoming;
check('the receiver sees the offer: who, how many days, which plan', inc.length === 1 && /gb/.test(inc[0].from) && inc[0].days_left === 20 && inc[0].plan === 'Transfer Premium', JSON.stringify(inc));
await as(OTHER);
check('someone else cannot answer it', (await tryExec(`select answer_membership_transfer('${c1.id}', true)`)) !== null);
await as(R2);
await db.exec(`select answer_membership_transfer('${c1.id}', true)`);
check('after yes the offer leaves their list', (await one(`select my_transfer_state() j`)).j.incoming.length === 0);
await as(G2);
check('the giver sees the receiver accepted', (await one(`select my_transfer_state() j`)).j.request.receiver_ok === true);
await as(DESK);
check('…and then the desk can approve', (await one(`select approve_membership_transfer('${c1.id}') j`)).j.days === 20);

await as(G3);
const c2 = (await one(`select request_membership_transfer('rc_u', 'For my sister') j`)).j;
await as(R3);
await db.exec(`select answer_membership_transfer('${c2.id}', false)`);
await as(G3);
const s3 = (await one(`select my_transfer_state() j`)).j.request;
check('a no closes the request, and the giver reads it', s3.status === 'declined' && /rc T said no/.test(s3.close_note), JSON.stringify(s3));
await owner();
check('…and is told', (await one(`select count(*)::int n from notifications where user_id = '${G3}' and title = 'Transfer request closed'`)).n === 1);

await as(G4);
const c3 = (await one(`select request_membership_transfer('Someone New 0919', 'A gift') j`)).j;
await as(DESK);
const linked = (await one(`select approve_membership_transfer('${c3.id}', '${R4}') j`)).j;
check('a new person the desk picks is asked first, not given the days', linked.waiting === true
  && (await one(`select count(*)::int n from memberships where member_id = '${R4}'`)).n === 0);
await as(R4);
await db.exec(`select answer_membership_transfer('${c3.id}', true)`);
await as(DESK);
check('after they accept, the desk approves', (await one(`select approve_membership_transfer('${c3.id}') j`)).j.days === 20);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
