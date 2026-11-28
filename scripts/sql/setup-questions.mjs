/**
 * 0293: set-up questions. Anyone reads the ten questions (English and Filipino); only the applicant
 * reads and saves their answers (a draft, then Submit with every question answered; choices only from
 * the list, one where one is asked); paying waits for the answers, and so does approval (a free trial
 * included); the platform reads them, saves the styles the owner's onboarding shows ticked, and sees
 * every "Other" answer; an existing gym is asked only when the platform switches it on, and only its
 * owner answers; nobody reads the gym's answers directly.
 *
 *   node <repo>/scripts/sql/setup-questions.mjs "<repo>"   (from a dir with pglite installed)
 */
import { liveDb, describe } from './lib/live-db.mjs';

const REPO = process.argv[2];
const db = await liveDb(REPO);
const GYM = 'c0f1e55e-0000-4000-8000-000000000001';
const id = (n) => `a2930000-0000-4000-8000-0000000000${n}`;
const PA = id('01'), ANA = id('02'), TIM = id('03'), EVE = id('04'), OWN = id('05'), MEM = id('06');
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
const KINDS = ['permit', 'dti_sec', 'bir_2303', 'owner_id', 'front_photo', 'barangay'];
const EXP = (k) => (['permit', 'barangay', 'owner_id'].includes(k) ? `${TODAY} + 200` : 'null');
const J = (o) => `'${JSON.stringify(o).replace(/'/g, "''")}'::jsonb`;
const FULL = {
  pay_for: { picked: ['plans', 'coaching'] }, use: { picked: ['open_gym', 'coaching_packages'] },
  coach_paid: { picked: ['gym_priced'] }, coach_pick: { picked: ['member_picks'] }, coach_pay: { picked: ['share'], other: 'Plus a bonus at 20 trainees' },
  bookings: { picked: ['coach'] }, door: { picked: ['desk'] }, rules: { picked: ['freeze', 'refunds'] }, money: { picked: ['cash', 'ewallet'] },
  different: { text: 'We close at noon on Sundays for family day.' },
};

await owner();
await db.exec(`
  insert into auth.users (id, email, raw_user_meta_data) values ('${PA}', 'pa@setup-test.com', '{}'), ('${OWN}', 'own@setup-test.com', '{}'), ('${MEM}', 'mem@setup-test.com', '{}');
  insert into profiles (id, first_name, last_name, email, status, role, active_gym_id) values
    ('${PA}', 'Pat', 'P', 'pa@setup-test.com', 'active', 'member', null),
    ('${OWN}', 'Olga', 'O', 'own@setup-test.com', 'active', 'admin', '${GYM}'),
    ('${MEM}', 'Mo', 'M', 'mem@setup-test.com', 'active', 'member', '${GYM}') on conflict (id) do nothing;
  delete from gym_roles where user_id in ('${PA}', '${OWN}', '${MEM}');
  insert into gym_roles (gym_id, user_id, role, status) values ('${GYM}', '${OWN}', 'admin', 'active'), ('${GYM}', '${MEM}', 'member', 'active');
  insert into platform_admins (user_id) values ('${PA}') on conflict do nothing;
  update platform_plans set price_monthly = 1299, is_active = true, is_public = true where key = 'starter';
  insert into platform_payment_methods (id, kind, label, account_number) values ('${id('90')}', 'gcash', 'GCash · Core Fitness', '09170000000');`);

const apply = async (name, email, plan) => {
  await anon();
  const t = (await one(`select submit_gym_application('${name}', 'Owner', '${email}', '09171234567', null, null, null, ${plan ? `'${plan}'` : 'null'}, ${plan === 'starter' ? `'monthly'` : 'null'}) t`)).t;
  await owner();
  return { tok: t, app: (await one(`select id from gym_applications where status_token = '${t}'`)).id };
};
const A = await apply('Iron Den', 'ana@ironden.ph', 'starter');
const T = await apply('Trial Gym', 'tim@trial.ph', 'trial');
await db.exec(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
  ('${ANA}', 'ana@ironden.ph', now(), '{"signup_source":"gym_applicant","application_token":"${A.tok}","first_name":"Ana","last_name":"Cruz"}'),
  ('${TIM}', 'tim@trial.ph', now(), '{"signup_source":"gym_applicant","application_token":"${T.tok}","first_name":"Tim","last_name":"T"}'),
  ('${EVE}', 'eve@evil.ph', now(), '{}');`);
const fileAll = async (uid, appId) => {
  await as(uid);
  for (const k of KINDS) await db.exec(`select save_document_draft('${appId}', '${k}', '${appId}/${k}-1.jpg', '${k}.jpg', ${EXP(k)})`);
  await db.exec(`select submit_documents('${appId}')`);
  await as(PA);
  for (const r of (await db.query(`select id from application_documents_of('${appId}') where status = 'pending'`)).rows) await db.exec(`select platform_review_document('${r.id}', true)`);
};

// ---- the questions ----
await anon();
const qs = (await one(`select setup_questions() q`)).q;
check('anyone reads the ten questions, each in English and Filipino', qs.length === 10 && qs.every((q) => q.en && q.fil && q.options.every((o) => o.en && o.fil)), String(qs.length));
check("the 'use' answers are the gym styles", qs.find((q) => q.key === 'use').options.map((o) => o.key).join() === 'open_gym,classes,pt_appointments,coaching_packages,time_slots');

// ---- the applicant ----
await as(ANA);
check('a draft saves with only some answers', (await tryExec(`select save_application_setup('${A.app}', ${J({ pay_for: { picked: ['plans'] } })})`)) === null
  && (await one(`select my_application_setup('${A.app}') s`)).s.answers.pay_for.picked[0] === 'plans');
check('a choice not in the list is refused', /not one of its choices/.test((await tryExec(`select save_application_setup('${A.app}', ${J({ pay_for: { picked: ['robots'] } })})`)) ?? ''));
check('two answers where one is asked are refused', /Pick one/.test((await tryExec(`select save_application_setup('${A.app}', ${J({ coach_paid: { picked: ['gym_priced', 'included'] } })})`)) ?? ''));
check('a question we do not ask is refused', (await tryExec(`select save_application_setup('${A.app}', ${J({ salary_of_owner: { picked: [] } })})`)) !== null);
check('sending with a question unanswered is refused', /Answer "/.test((await tryExec(`select save_application_setup('${A.app}', ${J({ pay_for: { picked: ['plans'] } })}, true)`)) ?? ''));
await as(EVE);
check('someone else cannot read the answers', (await one(`select my_application_setup('${A.app}') s`)).s === null);
check('…or write them', (await tryExec(`select save_application_setup('${A.app}', ${J(FULL)})`)) !== null);
await anon();
check('a visitor cannot read gym_applications', (await tryExec(`select setup_answers from gym_applications`)) !== null
  || (await one(`select count(*)::int n from gym_applications`)).n === 0);

// ---- paying and approving wait for the answers ----
await fileAll(ANA, A.app);
await as(ANA);
check('the payment card is not ready before the answers', (await one(`select application_payment_state('${A.app}') s`)).s.ready === false);
check('with documents verified, paying still waits for the answers', /set-up answers/.test((await tryExec(`select claim_application_payment('${A.app}', '${id('90')}', 'REF-9001')`)) ?? ''));
const sent = (await one(`select save_application_setup('${A.app}', ${J(FULL)}, true) s`)).s;
check('every question answered: sent, with Other kept and blanks dropped', !!sent.submitted_at && sent.answers.coach_pay.other === 'Plus a bonus at 20 trainees', JSON.stringify(sent));
check('…then the card is ready', (await one(`select application_payment_state('${A.app}') s`)).s.ready === true);
check('…then paying opens', (await tryExec(`select claim_application_payment('${A.app}', '${id('90')}', 'REF-9001')`)) === null);

await fileAll(TIM, T.app);
await as(PA);
check('a free trial (nothing to pay) is not let in without the answers', /set-up answers/.test((await tryExec(`select create_gym('Trial Gym', 'trial-gym-s', '${T.app}')`)) ?? ''));
await as(TIM);
const tAll = { ...FULL, coach_paid: { picked: ['no_coaches'] } };
await db.exec(`select save_application_setup('${T.app}', ${J(tAll)}, true)`);

// ---- the platform ----
await as(ANA);
check('the applicant cannot read the platform view', (await one(`select platform_application_setup('${A.app}') s`)).s === null);
check('…or set the styles', (await tryExec(`select platform_set_application_preset('${A.app}', array['classes'])`)) !== null);
await as(PA);
check('the platform reads the answers', (await one(`select platform_application_setup('${A.app}') s`)).s.answers.use.picked.includes('coaching_packages'));
check('a style that does not exist is refused', (await tryExec(`select platform_set_application_preset('${A.app}', array['yoga_retreat'])`)) !== null);
await db.exec(`select platform_set_application_preset('${T.app}', array['open_gym', 'coaching_packages'])`);
const others = (await db.query(`select name, answer from platform_setup_others()`)).rows;
check('the Other list has the Other answers and the "anything different" ones', others.some((o) => /bonus at 20/.test(o.answer)) && others.some((o) => /family day/.test(o.answer)), JSON.stringify(others));
const tg = (await one(`select create_gym('Trial Gym', 'trial-gym-s', '${T.app}') id`)).id;
check('with the answers sent, the trial gym is let in', !!tg);

// ---- the new gym's owner sees the styles the platform picked ----
await owner();
await db.exec(`update profiles set active_gym_id = '${tg}' where id = '${TIM}';`);
await as(TIM);
const preset = (await one(`select my_gym_setup_preset() p`)).p;
check("the new owner's onboarding gets the platform's styles", JSON.stringify(preset) === JSON.stringify(['open_gym', 'coaching_packages']), JSON.stringify(preset));

// ---- an existing gym ----
await as(OWN);
check('an existing gym is not asked until the platform switches it on', (await one(`select my_gym_setup() s`)).s.ask === false
  && /has not asked/.test((await tryExec(`select save_gym_setup(${J(FULL)})`)) ?? ''));
check('an owner cannot switch it on themselves', (await tryExec(`select platform_set_ask_setup('${GYM}', true)`)) !== null);
await as(PA);
await db.exec(`select platform_set_ask_setup('${GYM}', true)`);
await as(MEM);
check('a member cannot answer for the gym', (await tryExec(`select save_gym_setup(${J(FULL)})`)) !== null);
check('…or read the card', (await one(`select my_gym_setup() s`)).s === null);
check('…or read the table', (await one(`select count(*)::int n from gym_setup_answers`)).n === 0);
await as(OWN);
check('switched on: the owner sees the card', (await one(`select my_gym_setup() s`)).s.ask === true);
await db.exec(`select save_gym_setup(${J({ door: { picked: ['kiosk'] } })})`);
check('…saves a draft', (await one(`select my_gym_setup() s`)).s.answers.door.picked[0] === 'kiosk');
check('…and sends with every question answered', (await tryExec(`select save_gym_setup(${J(FULL)}, true)`)) === null && !!(await one(`select my_gym_setup() s`)).s.submitted_at);
await as(PA);
check('the platform reads the gym\'s answers', (await one(`select platform_gym_setup('${GYM}') s`)).s.answers.bookings.picked[0] === 'coach');

console.log(failures ? `\n${failures} FAILED` : '\nall passed');
process.exit(failures ? 1 : 0);
