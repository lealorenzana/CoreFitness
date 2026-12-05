/**
 * 0310: a member signs the receipt of a membership payment. Signed while the online payment waits,
 * the signature moves onto the payment the desk records; cash is signed later from Payments.
 * Nobody reads the table directly; the desk sees a signature only through payment_signature().
 *
 *   node <repo>/scripts/sql/signed-receipts.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);

const GYM_A = 'c0f1e55e-0000-4000-8000-000000000001';
const GYM_B = 'b0000000-0000-4000-8000-00000000000b';
const OWN = 'a9100000-0000-4000-8000-000000000001';
const DESK = 'a9100000-0000-4000-8000-000000000002';
const MEM = 'a9100000-0000-4000-8000-000000000003';
const MEM2 = 'a9100000-0000-4000-8000-000000000004';
const OWN_B = 'a9100000-0000-4000-8000-000000000005';

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : '  — ' + detail}`);
  if (!ok) failures++;
};
const one = async (sql) => (await db.query(sql)).rows[0];
const owner = () => db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`);
const as = async (uid, gym = GYM_A) => {
  await db.exec(`reset role; update profiles set active_gym_id = '${gym}' where id = '${uid}';
    select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
};
const tryExec = async (sql) => { try { await db.exec(sql); return null; } catch (e) { return describe(e); } };
const QR = 'data:image/png;base64,iVBORw0KGgo=';
const SIG = `300, 120, array['M10.5,20 Q30,40 50.25,22 Z', 'M60,60 L80,90 Z']`;

await owner();
const person = (id, n, role) => `insert into auth.users (id, email, raw_user_meta_data) values ('${id}', '${n}@sign-test.com', '{}');
  insert into profiles (id, first_name, last_name, email, status, role) values ('${id}', '${n}', 'Reyes', '${n}@sign-test.com', 'active', '${role}')
    on conflict (id) do update set first_name = excluded.first_name, status = 'active';`;
await db.exec(`
  insert into gyms (id, slug, name) values ('${GYM_B}', 'gym-b', 'Gym B') on conflict do nothing;
  ${person(OWN, 'olga', 'admin')} ${person(DESK, 'dina', 'staff')} ${person(MEM, 'mila', 'member')}
  ${person(MEM2, 'marco', 'member')} ${person(OWN_B, 'bert', 'admin')}
  delete from gym_roles where gym_id = '${GYM_A}' and role = 'admin';
  insert into gym_roles (gym_id, user_id, role, status) values
    ('${GYM_A}', '${OWN}', 'admin', 'active'), ('${GYM_A}', '${DESK}', 'staff', 'active'),
    ('${GYM_A}', '${MEM}', 'member', 'active'), ('${GYM_A}', '${MEM2}', 'member', 'active'),
    ('${GYM_B}', '${OWN_B}', 'admin', 'active')
  on conflict (gym_id, user_id) do update set role = excluded.role, status = excluded.status;
  insert into member_profiles (profile_id, gym_id, qr_code) values
    ('${MEM}', '${GYM_A}', 'QR-SIGN-1'), ('${MEM2}', '${GYM_A}', 'QR-SIGN-2')
  on conflict do nothing;
  update gym_modules set enabled = true where feature_key = 'online_pay';
`);
const plan = await one(`select id, price from membership_plans where gym_id = '${GYM_A}' and is_active and price > 0 order by price limit 1`);
check('fixture: the gym has a paid plan', !!plan, 'no paid plan');
await as(OWN);
const gcash = (await one(`select save_gym_payment_method(null, 'gcash', 'GCash', 'Lab', '0917 000 0000', '${QR}', null, true) as id`)).id;

// ---- paid online, signed while it waits ----
await as(MEM);
const req = (await one(`select request_renewal_paid('${plan.id}', '${gcash}', 'GC-SIGN-01') as id`)).id;
check('a member cannot read the table directly', !!(await tryExec(`select * from payment_signatures`)));
check('a scribble that is not path data is refused', /inside the box/.test(await tryExec(`select sign_renewal_request('${req}', 300, 120, array['<script>'])`) ?? ''));
check('an empty signature is refused', /inside the box/.test(await tryExec(`select sign_renewal_request('${req}', 300, 120, array[]::text[])`) ?? ''));
await as(MEM2);
check('another member cannot sign it', /not yours/.test(await tryExec(`select sign_renewal_request('${req}', ${SIG})`) ?? ''));
await as(MEM);
check('the member signs the waiting payment', !(await tryExec(`select sign_renewal_request('${req}', ${SIG})`)));
check('…once', /already signed/.test(await tryExec(`select sign_renewal_request('${req}', ${SIG})`) ?? ''));
const mine = (await db.query(`select * from my_payment_signatures()`)).rows;
check('the member reads it back, not yet on a payment', mine.length === 1 && mine[0].renewal_request_id === req && mine[0].payment_id === null, JSON.stringify(mine));

// ---- the desk records the payment: the signature moves onto it ----
await owner();
const ms = (await one(`insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date)
  values ('${MEM}', '${GYM_A}', '${plan.id}', 'active', manila_today(), manila_today() + 30) returning id`)).id;
const pay = (await one(`insert into payments (gym_id, member_id, amount, method, status, invoice_number, paid_on, membership_id)
  values ('${GYM_A}', '${MEM}', ${plan.price}, 'GCash', 'completed', 'SIGN-1', manila_today(), '${ms}') returning id`)).id;
const after = await one(`select r.status, s.payment_id from renewal_requests r join payment_signatures s on s.renewal_request_id = r.id where r.id = '${req}'`);
check('recording it fulfils the request and carries the signature', after.status === 'fulfilled' && after.payment_id === pay, JSON.stringify(after));

await as(DESK);
const seen = (await one(`select payment_signature('${pay}') j`)).j;
check('the desk sees the signature on the receipt', seen && seen.width === 300 && seen.paths.length === 2, JSON.stringify(seen));
await as(MEM2);
check('another member cannot see it', /front desk/.test(await tryExec(`select payment_signature('${pay}')`) ?? ''));
await as(OWN_B, GYM_B);
check('another gym\'s owner cannot see it', /front desk/.test(await tryExec(`select payment_signature('${pay}')`) ?? ''));
await as(MEM);
check('it cannot be signed again from Payments', /already signed/.test(await tryExec(`select sign_payment('${pay}', ${SIG})`) ?? ''));

// ---- cash at the desk, signed later ----
await owner();
const cash = (await one(`insert into payments (gym_id, member_id, amount, method, status, invoice_number, paid_on)
  values ('${GYM_A}', '${MEM}', 500, 'cash', 'completed', 'SIGN-2', manila_today()) returning id`)).id;
await as(DESK);
check('unsigned cash reads as null for the desk', (await one(`select payment_signature('${cash}') j`)).j === null);
await as(MEM2);
check('another member cannot sign someone\'s cash', /not yours/.test(await tryExec(`select sign_payment('${cash}', ${SIG})`) ?? ''));
await as(MEM);
check('the member signs their cash payment', !(await tryExec(`select sign_payment('${cash}', ${SIG})`)));
check('the member now has two signatures', (await one(`select count(*)::int n from my_payment_signatures()`)).n === 2);
await as(DESK);
check('the desk cannot sign for the member', /not yours/.test(await tryExec(`select sign_payment('${cash}', ${SIG})`) ?? ''));
check('nobody can change a signature', !!(await tryExec(`update payment_signatures set paths = array['M0,0 Z']`)));

await as(MEM, GYM_B);
check('in another gym the member sees none of them', (await one(`select count(*)::int n from my_payment_signatures()`)).n === 0);

await owner();
check('anon cannot call the signing functions', (await one(`select has_function_privilege('anon', 'sign_payment(uuid,int,int,text[])', 'execute') a`)).a === false);
check('authenticated cannot call the path check helper', (await one(`select has_function_privilege('authenticated', 'signature_paths_ok(int,int,text[])', 'execute') a`)).a === false);

console.log(failures ? `\n${failures} FAILED` : '\nall 0310 checks passed');
process.exit(failures ? 1 : 0);
