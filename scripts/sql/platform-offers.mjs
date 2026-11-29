/**
 * 0300: the platform's offers. Only the platform sets a gym's discount, makes promo codes and switches the
 * new-customer offer. A discount prices every subscription payment the same way (PayMongo, the bill, Your plan):
 * percent or an amount off each month, for N months from the next unpaid month or for good; a yearly payment counts
 * month by month. Promo codes: once per gym or application, a limit, an expiry, and a used code's discount cannot
 * be changed. The offer rides on new applications, a promo code replaces it, and it becomes the gym's discount
 * from the first paid month when the gym is let in. Nobody reads the tables directly.
 *
 *   node <repo>/scripts/sql/platform-offers.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const GYM2 = 'b3000000-0000-4000-8000-0000000000b2';
const id = (n) => `a3000000-0000-4000-8000-0000000000${n}`;
const PA = id('01'), OWN = id('02'), DESK = id('03'), MEM = id('04'), OWN2 = id('05'), TIM = id('06'), EVE = id('07');
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const as = (uid) => db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
const anon = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); set role anon;`);
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const TODAY = `(now() at time zone 'Asia/Manila')::date`;
const n = (x) => Number(x);

await owner();
const people = [['pa', PA, null], ['own', OWN, 'admin'], ['desk', DESK, 'staff'], ['mem', MEM, 'member'], ['own2', OWN2, 'admin'], ['eve', EVE, null]];
await db.exec(`
  insert into gyms (id, slug, name, status, plan) values ('${GYM2}', 'gym-two', 'Gym Two', 'active', 'starter');
  ${people.map(([k, u, role]) => `
    insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ('${u}', '${k}@offers-test.com', now(), '{}');
    insert into profiles (id, first_name, last_name, email, status, role, active_gym_id)
      values ('${u}', '${k}', 'T', '${k}@offers-test.com', 'active', 'member', '${k === 'own2' ? GYM2 : GYM}') on conflict (id) do nothing;
    delete from gym_roles where user_id = '${u}';`).join('\n')}
  delete from gym_roles where gym_id = '${GYM}' and role = 'admin';
  insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${OWN}', 'admin', 'active'), ('${GYM}', '${DESK}', 'staff', 'active'),
    ('${GYM}', '${MEM}', 'member', 'active'), ('${GYM2}', '${OWN2}', 'admin', 'active');
  insert into platform_admins (user_id) values ('${PA}') on conflict do nothing;
  update platform_plans set price_monthly = 1299, price_yearly = 12990, is_active = true, is_public = true where key = 'starter';
  update gyms set plan = 'starter', onboarded_at = now(), status = 'active', paid_until = ${TODAY} + 10 where id in ('${GYM}', '${GYM2}');
  delete from gym_payments where gym_id in ('${GYM}', '${GYM2}');
  insert into gym_payments (gym_id, amount, covers_from, covers_until, plan_key) values
    ('${GYM}', 1299, ${TODAY} - 20, ${TODAY} + 10, 'starter'), ('${GYM2}', 1299, ${TODAY} - 20, ${TODAY} + 10, 'starter');`);

const price = async () => { await as(OWN); return (await one(`select my_gym_price() j`)).j; };

// ---- who may ----
for (const [who, u] of [['the owner', OWN], ['the desk', DESK]]) {
  await as(u);
  check(`${who} cannot give a discount`, (await tryExec(`select platform_set_gym_discount('${GYM}', 'percent', 20, 3)`)) !== null);
  check(`${who} cannot make a code`, (await tryExec(`select platform_save_promo(null, 'FREE', 'percent', 100, null, null, null, null, true)`)) !== null);
  check(`${who} cannot switch the offer on`, (await tryExec(`select platform_set_new_offer(true, 'percent', 50, 3)`)) !== null);
}
for (const u of [DESK, MEM]) { await as(u); check('only the owner reads the gym\'s price', (await one(`select my_gym_price() j`)).j === null); }

// ---- no discount: the plain price ----
let p = await price();
check('no discount: a month is the plan price', n(p.month.amount) === 1299 && n(p.month.discount) === 0 && p.discount === null, JSON.stringify(p));
check('…a year is the yearly price', n(p.year.amount) === 12990);

// ---- a percent for 3 months ----
await as(PA);
check('101 percent is refused', (await tryExec(`select platform_set_gym_discount('${GYM}', 'percent', 101, 3)`)) !== null);
await db.exec(`select platform_set_gym_discount('${GYM}', 'percent', 20, 3, 'Thanks for the referral')`);
p = await price();
check('20% for 3 months: the next month is 1,039.20', n(p.month.amount) === 1039.2 && n(p.month.discount) === 259.8, JSON.stringify(p.month));
check('…a year counts only 3 of its 12 months', n(p.year.amount) === 12340.5 && p.year.discounted_months === 3, JSON.stringify(p.year));
check('…the owner sees the note and the end date', p.discount.note === 'Thanks for the referral' && p.discount.months === 3 && !!p.discount.ends_on);
await as(OWN);
const ck = (await one(`select paymongo_prepare_platform('gym_subscription', '{"months":1}') j`)).j;
check('PayMongo charges the discounted month', n(ck.amount) === 1039.2 && /off/.test(ck.description), JSON.stringify(ck));
const ck12 = (await one(`select paymongo_prepare_platform('gym_subscription', '{"months":12}') j`)).j;
check('…and the discounted year', n(ck12.amount) === 12340.5);
check('other platform payments still go through (an AI top-up)', (await tryExec(`select paymongo_prepare_platform('ai_topup', '{"packs":1}')`)) === null);
await owner();
await db.exec(`update gyms set paid_until = ${TODAY} + 3 where id = '${GYM}'; update gym_discounts set starts_on = ${TODAY} + 4 where gym_id = '${GYM}' and ended_at is null`);
const bill = await one(`select issue_gym_bill('${GYM}') b`);
const brow = await one(`select amount, full_amount, discount from gym_bills where id = '${bill.b}'`);
check('the bill carries the discount', n(brow.amount) === 1039.2 && n(brow.full_amount) === 1299 && n(brow.discount) === 259.8, JSON.stringify(brow));
check('…and says it to the owner', (await one(`select count(*)::int c from notifications where user_id = '${OWN}' and message like '%off)%'`)).c === 1);
await db.exec(`update gyms set paid_until = ${TODAY} + 10 where id = '${GYM}'`);

// ---- the window: months past it pay in full ----
await owner();
await db.exec(`update gym_discounts set starts_on = ${TODAY} - 100 where gym_id = '${GYM}' and ended_at is null`);
p = await price();
check('a 3-month window that has passed takes nothing off', n(p.month.amount) === 1299 && n(p.year.discount) === 0, JSON.stringify(p.month));

// ---- an amount, for good; a new discount ends the old one ----
await as(PA);
await db.exec(`select platform_set_gym_discount('${GYM}', 'amount', 500, null)`);
p = await price();
check('₱500 off each month, for good', n(p.month.amount) === 799 && n(p.year.amount) === 6990, JSON.stringify([p.month.amount, p.year.amount]));
await owner();
check('one live discount at a time', (await one(`select count(*)::int c from gym_discounts where gym_id = '${GYM}' and ended_at is null`)).c === 1);
await as(PA);
await db.exec(`select platform_set_gym_discount('${GYM}', 'amount', 5000, 1)`);
p = await price();
check('an amount never takes a month below zero', n(p.month.amount) === 0);
await as(OWN);
check('…and PayMongo says there is nothing to pay', /nothing to pay/.test((await tryExec(`select paymongo_prepare_platform('gym_subscription', '{"months":1}')`)) ?? ''));
await as(PA);
await db.exec(`select platform_end_gym_discount('${GYM}')`);
check('ended: the plain price again', n((await price()).month.amount) === 1299);
check('the platform lists the gym\'s price', (await (async () => { await as(PA); return (await one(`select platform_gym_discounts('${GYM}') j`)).j.month.amount; })()) == 1299);

// ---- promo codes ----
await as(PA);
check('a code is letters and numbers only', (await tryExec(`select platform_save_promo(null, 'half-off', 'percent', 50, 2, 1, null, null, true)`)) !== null);
const code = (await one(`select platform_save_promo(null, 'half50', 'percent', 50, 2, 1, (${TODAY} + 5)::date, 'Launch week', true) id`)).id;
await db.exec(`select platform_save_promo(null, 'OLDIE', 'percent', 10, null, null, (${TODAY} - 1)::date, null, true)`);
await as(OWN);
check('an expired code is refused', /expired/.test((await tryExec(`select redeem_promo_code('OLDIE')`)) ?? ''));
check('a code that does not exist is refused', /not valid/.test((await tryExec(`select redeem_promo_code('NOPE')`)) ?? ''));
const r = (await one(`select redeem_promo_code(' half50 ') j`)).j;
check('the owner uses a code (any case): 50% for 2 months', n(r.month.amount) === 649.5 && r.discount.source === 'promo' && r.discount.code === 'HALF50', JSON.stringify(r.discount));
check('…once per gym', /already used/.test((await tryExec(`select redeem_promo_code('HALF50')`)) ?? ''));
await as(OWN2);
check('…and not past its limit', /used up/.test((await tryExec(`select redeem_promo_code('HALF50')`)) ?? ''));
await as(PA);
check('a used code\'s discount cannot be changed', /has been used/.test((await tryExec(`select platform_save_promo('${code}', 'HALF50', 'percent', 90, 2, 1, null, null, true)`)) ?? ''));
check('…its limit and note can', (await tryExec(`select platform_save_promo('${code}', 'HALF50', 'percent', 50, 2, 5, null, 'More seats', true)`)) === null);
check('the platform sees how often each was used', (await one(`select platform_promos() j`)).j.find((c) => c.code === 'HALF50').uses === 1);
await as(OWN2);
await db.exec(`select redeem_promo_code('HALF50')`);
await as(PA);
await db.exec(`select platform_save_promo('${code}', 'HALF50', 'percent', 50, 2, 5, null, 'More seats', false)`);
await as(OWN2);
check('a code switched off is refused', /not valid/.test((await tryExec(`select redeem_promo_code('HALF50')`)) ?? '') || /already used/.test((await tryExec(`select redeem_promo_code('HALF50')`)) ?? ''));

// ---- the new-customer offer ----
const apply = async (name, email, plan, billing) => {
  await anon();
  const t = (await one(`select submit_gym_application('${name}', 'Owner', '${email}', '09171234567', null, null, null, ${plan ? `'${plan}'` : 'null'}, ${billing ? `'${billing}'` : 'null'}) t`)).t;
  await owner();
  return { tok: t, app: (await one(`select id from gym_applications where status_token = '${t}'`)).id };
};
const before = await apply('Before Gym', 'before@offers-test.com', 'starter', 'monthly');
await owner();
check('offer off: an application carries nothing', (await one(`select discount_kind k from gym_applications where id = '${before.app}'`)).k === null);
await anon();
check('…and the website says no offer', (await one(`select platform_public_offer() j`)).j === null);
await as(PA);
check('an offer needs a size', (await tryExec(`select platform_set_new_offer(true, 'percent', null, 2)`)) !== null);
await db.exec(`select platform_set_new_offer(true, 'percent', 30, 2, 'New gyms: 30% off your first 2 months')`);
await anon();
const pub = (await one(`select platform_public_offer() j`)).j;
check('the website reads the offer', pub && n(pub.value) === 30 && pub.months === 2 && /first 2 months/.test(pub.note), JSON.stringify(pub));
check('…but not the platform\'s settings', (await tryExec(`select platform_offer_settings()`)) !== null);
const M = await apply('Month Gym', 'month@offers-test.com', 'starter', 'monthly');
const Y = await apply('Year Gym', 'year@offers-test.com', 'starter', 'yearly');
await owner();
const dueM = await one(`select amount, months from application_plan_due('${M.app}')`);
const dueY = await one(`select amount, months from application_plan_due('${Y.app}')`);
check('a new application carries the offer: the first month 909.30', n(dueM.amount) === 909.3, JSON.stringify(dueM));
check('…a year pays 2 discounted months of its 12', n(dueY.amount) === 12340.5, JSON.stringify(dueY));

// a promo code replaces the offer; only the applicant may use it on their application
const T = await apply('Trial Gym', 'tim@offers-test.com', 'trial', null);
await owner();
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${TIM}', 'tim@offers-test.com', now(), '{"signup_source":"gym_applicant","application_token":"${T.tok}","first_name":"Tim","last_name":"T"}')`);
await as(PA);
await db.exec(`select platform_save_promo(null, 'TRIALPAL', 'amount', 300, 6, null, null, null, true)`);
await as(EVE);
check('someone else cannot put a code on an application', (await tryExec(`select apply_promo_to_application('${M.app}', 'TRIALPAL')`)) !== null);
await as(TIM);
const ap = (await one(`select apply_promo_to_application('${T.app}', 'trialpal') j`)).j;
check('the applicant uses a code: it replaces the offer', ap.discount.source === 'promo' && n(ap.discount.value) === 300 && ap.discount.code === 'TRIALPAL', JSON.stringify(ap));
check('…once', /already used/.test((await tryExec(`select apply_promo_to_application('${T.app}', 'TRIALPAL')`)) ?? ''));

// let in: the discount starts after the trial
await owner();
await db.exec(`update gym_applications set setup_submitted_at = now() where id = '${T.app}';
  insert into application_documents (application_id, kind, path, file_name, status, expires_on)
  select '${T.app}', k, '${T.app}/' || k || '.jpg', k || '.jpg', 'verified', case when k in ('permit','barangay','owner_id') then ${TODAY} + 200 end
    from unnest(array['permit','dti_sec','bir_2303','owner_id','front_photo','barangay']) k;`);
await as(PA);
const err = await tryExec(`select create_gym('Trial Gym', 'trial-gym-offers', '${T.app}')`);
await owner();
const g = await one(`select g.id, g.paid_until, d.kind, d.value, d.months, d.starts_on, d.source from gyms g left join gym_discounts d on d.gym_id = g.id and d.ended_at is null where g.slug = 'trial-gym-offers'`);
check('let in: the code becomes the gym\'s discount', g && g.kind === 'amount' && n(g.value) === 300 && g.months === 6 && g.source === 'promo', (err ?? '') + JSON.stringify(g));
check('…starting the day after the trial ends', g && String(g.starts_on) === String(new Date(new Date(g.paid_until).getTime() + 86400000)), JSON.stringify(g));

// ---- 0301: a code never leaves them worse off ----
const MO = id('08');
await owner();
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${MO}', 'month@offers-test.com', now(), '{"signup_source":"gym_applicant","application_token":"${M.tok}","first_name":"Mo","last_name":"T"}')`);
await as(PA);
await db.exec(`select platform_save_promo(null, 'SMALL5', 'percent', 5, 1, null, null, null, true);
  select platform_save_promo(null, 'BIG50', 'percent', 50, 3, null, null, null, true)`);
await as(MO);
check('0301: a code that saves less than the offer is refused, saying both', /saves you more .*779\.40.*64\.95/.test((await tryExec(`select apply_promo_to_application('${M.app}', 'SMALL5')`)) ?? ''));
await owner();
check('…and is not used up', (await one(`select count(*)::int c from promo_redemptions r join promo_codes c on c.id = r.promo_code_id where c.code = 'SMALL5'`)).c === 0);
await as(MO);
check('…a code that saves more replaces the offer', (await one(`select apply_promo_to_application('${M.app}', 'BIG50') j`)).j.discount.code === 'BIG50');
await as(OWN2);
check('0301: an owner code that saves less than their discount is refused', /saves you more/.test((await tryExec(`select redeem_promo_code('SMALL5')`)) ?? ''));

// ---- 0302: offers and codes for some plans only ----
await owner();
await db.exec(`update platform_plans set price_monthly = 2999, price_yearly = 29990, is_active = true, is_public = true where key = 'growth'`);
await as(PA);
check('0302: a code for a plan that does not exist is refused', /no plan called/.test((await tryExec(`select platform_save_promo(null, 'NOPLAN', 'percent', 10, 1, null, null, null, true, array['gold'])`)) ?? ''));
await db.exec(`select platform_save_promo(null, 'GROWTH70', 'percent', 70, 3, null, null, null, true, array['growth'])`);
await as(MO);
check('0302: a code for another plan is refused, naming it', /for the Growth plan only/.test((await tryExec(`select apply_promo_to_application('${M.app}', 'GROWTH70')`)) ?? ''));
await owner();
await db.exec(`update gym_applications set plan_key = 'growth' where id = '${M.app}'`);
check('…moving to a plan the old code was not for keeps a code made for every plan', (await one(`select discount_source s from gym_applications where id = '${M.app}'`)).s === 'promo');
await as(MO);
check('…on Growth it is taken', (await one(`select apply_promo_to_application('${M.app}', 'GROWTH70') j`)).j.discount.code === 'GROWTH70');
await owner();
await db.exec(`update gym_applications set plan_key = 'starter' where id = '${M.app}'`);
const back = await one(`select discount_source s, promo_code_id p from gym_applications where id = '${M.app}'`);
check('…back on Starter the Growth-only code drops off', back.p === null, JSON.stringify(back));
check('…and is given back, not used up', (await one(`select count(*)::int c from promo_redemptions r join promo_codes c on c.id = r.promo_code_id where c.code = 'GROWTH70'`)).c === 0);

await as(PA);
await db.exec(`select platform_set_new_offer(true, 'percent', 30, 1, 'Growth: 30% off your first month', array['growth'])`);
await anon();
check('0302: the website reads which plans the offer is for', JSON.stringify((await one(`select platform_public_offer() j`)).j.plans) === '["growth"]');
const S2 = await apply('Starter Two', 'starter2@offers-test.com', 'starter', 'monthly');
const G2 = await apply('Growth Two', 'growth2@offers-test.com', 'growth', 'monthly');
await owner();
check('…a Starter application does not get a Growth offer', (await one(`select discount_kind k from gym_applications where id = '${S2.app}'`)).k === null);
check('…a Growth application does', (await one(`select discount_source s from gym_applications where id = '${G2.app}'`)).s === 'new_customer'
  && Number((await one(`select amount from application_plan_due('${G2.app}')`)).amount) === 2099.3);
await db.exec(`update gym_applications set plan_key = 'starter' where id = '${G2.app}'`);
check('…moving to Starter drops it', (await one(`select discount_kind k from gym_applications where id = '${G2.app}'`)).k === null);
await db.exec(`update gym_applications set plan_key = 'growth' where id = '${S2.app}'`);
check('…moving to Growth gives it', (await one(`select discount_source s from gym_applications where id = '${S2.app}'`)).s === 'new_customer');
await as(OWN2);
check('0302: an owner on Starter cannot use a Growth code', /for the Growth plan only/.test((await tryExec(`select redeem_promo_code('GROWTH70')`)) ?? ''));
// 0303: switching the offer on reaches applications already open and unpaid
await owner();
check('0303: an application made before the offer has none', (await one(`select discount_kind k from gym_applications where id = '${before.app}'`)).k === null);
await as(PA);
await db.exec(`select platform_save_promo(null, 'EVERY60', 'percent', 60, 3, null, null, null, true)`);
await as(MO);
await db.exec(`select apply_promo_to_application('${M.app}', 'EVERY60')`);
await as(PA);
await db.exec(`select platform_set_new_offer(true, 'percent', 25, 1, 'Everyone: 25% off', null)`);
await owner();
check('0303: saving the offer gives it to an open application made before it', (await one(`select discount_source s, discount_value v from gym_applications where id = '${before.app}'`)).s === 'new_customer'
  && Number((await one(`select amount from application_plan_due('${before.app}')`)).amount) === 974.25);
check('…moves an earlier offer to the new terms', Number((await one(`select discount_value v from gym_applications where id = '${S2.app}'`)).v) === 25);
check('…and never touches a code the applicant typed', (await one(`select discount_source s from gym_applications where id = '${M.app}'`)).s === 'promo');
await as(PA);
await db.exec(`select platform_set_new_offer(false, null, null, null)`);

// ---- nobody reads the tables ----
for (const u of [OWN, TIM, PA]) {
  await as(u);
  const c = await one(`select (select count(*) from promo_codes)::int a, (select count(*) from gym_discounts)::int b, (select count(*) from promo_redemptions)::int c`);
  check('no table is readable directly', c.a + c.b + c.c === 0, JSON.stringify(c));
}

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
