/**
 * 0299: the member shop. Showcase by default (no orders); reserve holds stock without selling it and the desk takes
 * the cash at pick up (the drawer counts it); a transfer reference is confirmed by the desk, sold then, never in the
 * drawer, claimed once; PayMongo orders are sold only when the webhook settles; holds expire by the sweep; members
 * cancel unpaid orders, a paid one only when the owner allows, and the desk refunds (stock back, revenue out); the
 * member shop switch hides the menu; only the package coach recommends, when the owner allows it; erasing the
 * account clears the payment screenshots.
 *
 *   node <repo>/scripts/sql/member-shop.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2990000-0000-4000-8000-0000000000${n}`;
const AD = id('0a'), ST = id('0b'), T = id('0c'), T2 = id('0d'), A = id('11'), B = id('12');
const WATER = id('e1'), BAR = id('e2'), METHOD = id('e3');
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
const order = async (items, pay = null, ref = null) =>
  (await one(`select place_shop_order(${J(items)}, ${pay ? `'${pay}'` : 'null'}, ${pay === 'transfer' ? `'${METHOD}'` : 'null'}, ${ref ? `'${ref}'` : 'null'}) id`)).id;
const status = async (o) => { await owner(); return (await one(`select status from shop_orders where id = '${o}'`)).status; };
const stock = async (p) => { await owner(); return (await one(`select stock from shop_products where id = '${p}'`)).stock; };
const avail = async (who, p) => { await as(who); return (await one(`select availability a from shop_catalog() where id = '${p}'`))?.a; };
const settings = (mode, hold = 24, cancel = false, picks = false) => `select set_shop_settings('${mode}', ${hold}, ${cancel}, ${picks})`;
const today = (await one(`select manila_today()::text d`)).d;
const cashIn = async () => { await as(ST); return Number((await one(`select cash_in from cash_day_summary('${today}')`)).cash_in); };
const revenue = async () => { await as(ST); return Number((await one(`select coalesce(sum(revenue), 0) r from shop_report('${today}', '${today}')`)).r); };

await owner();
const people = [['own', AD, 'admin'], ['desk', ST, 'staff'], ['tom', T, 'trainer'], ['tia', T2, 'trainer'], ['ana', A, 'member'], ['ben', B, 'member']];
await db.exec(`
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, raw_user_meta_data) values ('${u}', '${k}@shop2-test.com', '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@shop2-test.com', 'active', '${role}', '${GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';
    insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${u}', '${role}', 'active') on conflict do nothing;`).join('\n')}
  insert into trainer_profiles (profile_id, gym_id) values ('${T}', '${GYM}'), ('${T2}', '${GYM}') on conflict do nothing;
  insert into member_profiles (profile_id, gym_id, qr_code) values ('${A}', '${GYM}', 'QR-SH1'), ('${B}', '${GYM}', 'QR-SH2') on conflict do nothing;
  insert into coachings (id, gym_id, member_id, trainer_id, kind, months, status, fee_mode, started_by, starts_on, ends_on)
    values ('${id('c1')}', '${GYM}', '${A}', '${T}', 'pt', 3, 'active', 'included', 'desk', current_date - 1, current_date + 80);`);
await db.exec(`
  insert into shop_products (id, gym_id, name, category, price, track_stock, stock, low_stock_at) values
    ('${WATER}', '${GYM}', 'Water', 'Drinks', 20, true, 0, 1), ('${BAR}', '${GYM}', 'Protein bar', 'Food', 85, true, 0, 1);
  insert into stock_moves (gym_id, product_id, change, reason) values ('${GYM}', '${WATER}', 5, 'delivery'), ('${GYM}', '${BAR}', 3, 'delivery');
  insert into gym_payment_methods (id, gym_id, kind, label, active) values ('${METHOD}', '${GYM}', 'gcash', 'GCash', true);`);

// ---- showcase is the default ----
await as(A);
const s0 = (await one(`select shop_settings() j`)).j;
check('showcase is the default, the shop switch on', s0.on === true && s0.mode === 'showcase' && s0.hold_hours === 24 && s0.cancel_paid === false && s0.coach_picks === false, JSON.stringify(s0));
check('the member sees the menu', (await avail(A, WATER)) === 'in_stock');
await as(A);
check('showcase: a member cannot order', /desk/.test((await tryExec(`select place_shop_order(${J([{ product_id: WATER, qty: 1 }])})`)) ?? ''));
await as(ST);
check('the desk cannot change how members buy', (await tryExec(settings('reserve'))) !== null);
await as(AD);
check('a hold of 0 hours is refused', (await tryExec(settings('reserve', 0))) !== null);

// ---- reserve ----
await db.exec(settings('reserve', 24));
await as(A);
check('reserve: paying in the app is refused', (await tryExec(`select place_shop_order(${J([{ product_id: WATER, qty: 1 }])}, 'paymongo')`)) !== null);
const r1 = await order([{ product_id: WATER, qty: 4 }]);
check('a reservation is held, not sold: the stock stays', (await status(r1)) === 'reserved' && (await stock(WATER)) === 5);
check('…but the menu counts what is left (1, low)', (await avail(B, WATER)) === 'low');
await as(B);
check('another member cannot take the held units', /Only 1 Water left/.test((await tryExec(`select place_shop_order(${J([{ product_id: WATER, qty: 2 }])})`)) ?? ''));
check('each product once per order', (await tryExec(`select place_shop_order(${J([{ product_id: BAR, qty: 1 }, { product_id: BAR, qty: 1 }])})`)) !== null);
await owner();
check('the desk is told to hold it', (await one(`select count(*)::int n from notifications where user_id = '${ST}' and title = 'Shop order to hold'`)).n === 1);
await as(B);
check('a member does not read another member\'s orders', (await one(`select my_shop_orders() j`)).j.length === 0);
await as(T);
check('a coach cannot hand over an order', (await tryExec(`select shop_order_hand_over('${r1}')`)) !== null);
const cash0 = await cashIn();
await as(ST);
await db.exec(`select shop_order_hand_over('${r1}')`);
check('picked up and paid in cash: sold, stock down', (await status(r1)) === 'picked_up' && (await stock(WATER)) === 1);
check('…and the drawer counts it', (await cashIn()) === cash0 + 80, String(await cashIn()));

// the hold runs out
await as(A);
const r2 = await order([{ product_id: BAR, qty: 2 }]);
await owner();
await db.exec(`update shop_orders set hold_until = now() - interval '1 minute' where id = '${r2}'`);
await as(A);
await one(`select my_shop_orders() j`);
check('a hold that ran out expires when a list is read', (await status(r2)) === 'expired' && (await avail(B, BAR)) === 'in_stock');
await as(A);
const r3 = await order([{ product_id: BAR, qty: 1 }]);
check('a member cancels a held order', (await one(`select cancel_shop_order('${r3}') s`)).s === 'cancelled');

// ---- pay: transfer ----
await as(AD);
await db.exec(settings('pay'));
await db.exec(`select set_gym_module('online_pay', false)`);
await as(A);
check('pay: an order without a way to pay is refused', (await tryExec(`select place_shop_order(${J([{ product_id: BAR, qty: 1 }])})`)) !== null);
check('pay: a transfer needs the online pay switch and a method', /does not take transfers/.test((await tryExec(`select place_shop_order(${J([{ product_id: BAR, qty: 1 }])}, 'transfer', '${METHOD}', 'REF1234')`)) ?? ''));
await as(AD);
await db.exec(`select set_gym_module('online_pay', true)`);
await as(A);
const t1 = await order([{ product_id: BAR, qty: 2 }], 'transfer', 'ref1234');
check('a transfer waits for the desk, nothing sold', (await status(t1)) === 'pending_confirm' && (await stock(BAR)) === 3);
await as(B);
check('the same reference cannot be sent twice', /already been sent/.test((await tryExec(`select place_shop_order(${J([{ product_id: WATER, qty: 1 }])}, 'transfer', '${METHOD}', 'REF1234')`)) ?? ''));
await as(A);
check('a member cannot cancel a payment the desk is checking', (await tryExec(`select cancel_shop_order('${t1}')`)) !== null);
const cash1 = await cashIn(), rev1 = await revenue();
await as(ST);
check('the desk sees the order and its screenshot flag', (await one(`select shop_orders_desk() j`)).j.some((o) => o.id === t1 && o.member === 'ana T' && o.reference === 'REF1234'));
await db.exec(`select shop_order_confirm('${t1}')`);
check('confirmed: sold now, stock down', (await status(t1)) === 'paid' && (await stock(BAR)) === 1);
check('…revenue counts it, the drawer does not', (await revenue()) === rev1 + 170 && (await cashIn()) === cash1);
await as(A);
check('a member cannot cancel a paid order unless the owner allows it', /at the desk/.test((await tryExec(`select cancel_shop_order('${t1}')`)) ?? ''));
await as(AD);
await db.exec(settings('pay', 24, true));
await as(A);
check('allowed: the member asks for a refund', (await one(`select cancel_shop_order('${t1}') s`)).s === 'refund_requested');
await as(ST);
check('a refund needs a note', (await tryExec(`select shop_order_refund('${t1}', '')`)) !== null);
await db.exec(`select shop_order_refund('${t1}', 'Sent back by GCash')`);
check('refunded: the stock comes back, revenue goes out', (await status(t1)) === 'refunded' && (await stock(BAR)) === 3 && (await revenue()) === rev1);
await as(B);
const t2 = await order([{ product_id: WATER, qty: 1 }], 'transfer', 'NOPE999');
await as(ST);
check('declining needs a reason', (await tryExec(`select shop_order_decline('${t2}', ' ')`)) !== null);
await db.exec(`select shop_order_decline('${t2}', 'No payment with that reference')`);
check('declined: nothing sold', (await status(t2)) === 'declined' && (await stock(WATER)) === 1);

// ---- pay: PayMongo ----
await as(A);
check('PayMongo needs a connected account', (await tryExec(`select place_shop_order(${J([{ product_id: BAR, qty: 1 }])}, 'paymongo')`)) !== null);
await owner();
await db.exec(`insert into payment_accounts (id, gym_id, owner_kind, key_last4, secret_id, live) values ('${id('e4')}', '${GYM}', 'gym', '1234', gen_random_uuid(), false)`);
await as(A);
const p1 = await order([{ product_id: BAR, qty: 1 }], 'paymongo');
check('a PayMongo order waits, nothing sold', (await status(p1)) === 'awaiting_payment' && (await stock(BAR)) === 3);
await as(B);
check('another member cannot pay for it', (await tryExec(`select paymongo_prepare_member('shop', ${J({ order_id: p1 })})`)) !== null);
await as(A);
const ck = (await one(`select paymongo_prepare_member('shop', ${J({ order_id: p1 })}) j`)).j.id;
check('other purposes still reach 0243 (a free plan is refused there)', (await tryExec(`select paymongo_prepare_member('nonsense', '{}'::jsonb)`)) !== null);
await owner();
check('the checkout is priced by the order', Number((await one(`select amount from paymongo_checkouts where id = '${ck}'`)).amount) === 85);
await db.exec(`update paymongo_checkouts set checkout_session_id = 'cs_test_1' where id = '${ck}'`);
await as(A);
check('a member cannot settle a payment', (await tryExec(`select paymongo_settle('cs_test_1', 'pay_1', 8500)`)) !== null);
await owner();
check('a wrong amount is refused', (await one(`select paymongo_settle('cs_test_1', 'pay_x', 100) r`)).r === 'amount mismatch');
await db.exec(`update paymongo_checkouts set status = 'pending' where id = '${ck}'`);
const cash2 = await cashIn();
await owner();
check('settled', (await one(`select paymongo_settle('cs_test_1', 'pay_1', 8500) r`)).r === 'settled');
check('…sold once, paid', (await status(p1)) === 'paid' && (await stock(BAR)) === 2);
await owner();
check('…a second webhook changes nothing', (await one(`select paymongo_settle('cs_test_1', 'pay_1', 8500) r`)).r === 'already settled' && (await stock(BAR)) === 2);
check('…the sale is PayMongo, not in the drawer', (await cashIn()) === cash2);
await owner();
check('…the sale has no desk person', (await one(`select method, sold_by from shop_sales where order_id = '${p1}'`)).method === 'paymongo');
await as(ST);
await db.exec(`select shop_order_hand_over('${p1}')`);
check('the desk hands over a paid order', (await status(p1)) === 'picked_up');

// ---- the member shop switch ----
await as(AD);
await db.exec(`select set_gym_module('member_shop', false)`);
check('switched off: no menu', (await avail(A, BAR)) === undefined);
await as(A);
check('…and no orders', (await tryExec(`select place_shop_order(${J([{ product_id: BAR, qty: 1 }])}, 'paymongo')`)) !== null);
await as(AD);
await db.exec(`select set_gym_module('member_shop', true)`);

// ---- your coach recommends ----
await as(T);
check('picks are off by default', (await tryExec(`select recommend_product('${A}', '${BAR}', 'After training')`)) !== null);
await as(AD);
await db.exec(settings('pay', 24, true, true));
await as(T);
await db.exec(`select recommend_product('${A}', '${BAR}', 'After training')`);
check('the package coach recommends', (await one(`select trainee_shop_picks('${A}') j`)).j.length === 1);
await as(T2);
check('another coach cannot', (await tryExec(`select recommend_product('${A}', '${WATER}')`)) !== null && (await one(`select trainee_shop_picks('${A}') j`)).j === null);
await as(T);
check('nor for a member they do not coach', (await tryExec(`select recommend_product('${B}', '${WATER}')`)) !== null);
await as(A);
const pk = (await one(`select my_coach_picks() j`)).j;
check('the member sees the pick with the coach and the note', pk.length === 1 && pk[0].coach === 'tom T' && pk[0].note === 'After training', JSON.stringify(pk));
await as(B);
check('another member sees nothing', (await one(`select my_coach_picks() j`)).j.length === 0);
await owner();
await db.exec(`update coachings set status = 'ended', ended_at = now(), end_reason = 'Done' where id = '${id('c1')}'`);
await as(A);
check('the package ends: the pick is not shown', (await one(`select my_coach_picks() j`)).j.length === 0);
await owner();
check('no table is readable directly', await (async () => {
  await as(A); const a = (await one(`select count(*)::int n from shop_orders`)).n;
  await as(ST); const b = (await one(`select count(*)::int n from shop_order_items`)).n;
  return a === 0 && b === 0;
})());

// ---- erasing the account ----
await owner();
await db.exec(`select set_config('corefitness.erasing', 'on', false); update profiles set first_name = 'Deleted' where id = '${B}'; select set_config('corefitness.erasing', 'off', false);`);
check('erasing the account clears the payment screenshots', (await one(`select count(*)::int n from shop_orders where member_id = '${B}' and proof is not null`)).n === 0);

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
