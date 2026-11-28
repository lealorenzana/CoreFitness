/**
 * 0293 on the website: with the documents verified, the applicant's next step is the set-up questions;
 * the tab shows the questions from the database; a tick saves a draft a moment later (one call, not
 * sent); Send waits for every question; Send is one call that sends; Filipino switches the words; at a
 * phone's width each choice takes the full row. Website dev server on :5176.
 */
async (page) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const out = [];
  const say = (label, ok, why = '') => out.push(`${label}: ${ok ? 'yes' : 'MISSING' + (why ? ' ' + why : '')}`);
  const iso = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const APP = 'a2930000-0000-4000-8000-0000000000aa';
  const CALLS = [];
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const USER = { id: 'u-ana', aud: 'authenticated', role: 'authenticated', email: 'ana@ironden.ph', user_metadata: {}, app_metadata: {}, identities: [{ id: 'i1' }], created_at: iso(3) };
  const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp, email: USER.email })}.sig`;
  const QS = [
    { key: 'pay_for', multi: true, en: 'What do members pay for?', fil: 'Ano ang binabayaran ng mga miyembro?',
      options: [{ key: 'plans', en: 'Monthly or yearly membership plans', fil: 'Buwanan o taunang membership' }, { key: 'shop', en: 'Things from our shop', fil: 'Mga paninda' }] },
    { key: 'coach_paid', multi: false, en: 'Who is paid for coaching?', fil: 'Kanino binabayaran ang coaching?',
      options: [{ key: 'gym_priced', en: "The gym, at the gym's prices", fil: 'Sa gym, sa presyo ng gym' }, { key: 'trainer_direct', en: 'The coach directly', fil: 'Diretso sa coach' }] },
    { key: 'different', multi: false, text: true, optional: true, en: 'Anything your gym does differently?', fil: 'May iba pa bang paraan ang gym ninyo?', options: [] },
  ];
  const APPLICATION = {
    id: APP, status_token: 'c'.repeat(64), gym_name: 'Iron Den', owner_name: 'Ana Cruz', email: 'ana@ironden.ph', status: 'pending', reason: null,
    created_at: iso(2), decided_at: null, plan: { key: 'starter', name: 'Starter', price_monthly: '1299', price_yearly: null, trial_days: null }, billing: 'monthly',
    gym_slug: null, paid_until: null, pay: null, contact: null, messages: [], missing: [],
    documents: ['permit', 'dti_sec', 'bir_2303', 'barangay', 'owner_id', 'front_photo'].map((k, i) => ({ id: 'd' + i, kind: k, label: k, path: `${APP}/${k}.jpg`,
      file_name: `${k}.jpg`, expires_on: null, status: 'verified', reason: null, uploaded_at: iso(1), reviewed_at: iso(0.5) })),
  };
  let sent = null;
  const RPC = {
    list_gyms: () => [], platform_price_list: () => [], platform_public_terms: () => null, public_testimonials: () => [],
    my_applications: () => [APPLICATION], application_document_kinds: () => [],
    application_payment_state: () => ({ due: true, ready: !!sent, paid: false, last: null, plan_name: 'Starter', months: 1, amount: 1299 }),
    setup_questions: () => QS,
    my_application_setup: () => ({ answers: {}, submitted_at: sent }),
    save_application_setup: (b) => { CALLS.push(['save', b]); if (b.p_submit) sent = new Date().toISOString(); return { answers: b.p_answers, submitted_at: sent }; },
  };
  await page.route('**/rest/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (path.includes('/rpc/')) {
      const fn = path.split('/rpc/')[1];
      return json(fn in RPC ? RPC[fn](JSON.parse(req.postData() || '{}')) : null);
    }
    return json([]);
  });
  await page.route('**/auth/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (url.pathname.endsWith('/token')) return json({ access_token: JWT, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user: USER });
    if (url.pathname.endsWith('/user')) return json(USER);
    return json({});
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('http://localhost:5176/#account', { waitUntil: 'domcontentloaded' });
  await page.locator('#acc-email').waitFor();
  await page.locator('#acc-email').fill('ana@ironden.ph');
  await page.locator('#acc-password').fill('correct-horse');
  await page.locator('form.account-form button[type=submit]').click();
  await page.locator('[data-app-tabs]').waitFor({ timeout: 8000 });
  await page.waitForTimeout(800);
  say('documents verified: the next step is the set-up questions', /Answer the set-up questions/.test(await page.locator('[data-next-step]').innerText().catch(() => '')));
  say('…and the payment card waits for the answers', /set-up answers are sent/.test(await page.locator('[data-pay-state="waiting"]').innerText().catch(() => '')));
  say('the track has a Set-up questions step', /Set-up questions/.test(await page.locator('.status-track').innerText()));
  await page.locator('[data-next-step]').getByRole('button', { name: 'Open Set-up questions' }).click();
  await page.locator('[data-setup-questions]').waitFor({ timeout: 8000 });
  say('the tab shows the questions from the database', (await page.locator('[data-question]').count()) === 3 && /Who is paid for coaching\?/.test(await page.locator('[data-setup-questions]').innerText()));
  const send = page.locator('[data-setup-send]');
  say('Send waits for every question', await send.isDisabled());
  await page.locator('[data-question="pay_for"] [data-option="plans"]').check();
  await page.waitForTimeout(1200);
  const draft = CALLS.filter((c) => c[0] === 'save').at(-1)?.[1];
  say('a tick saves a draft a moment later, not sent', draft?.p_submit === false && draft?.p_answers.pay_for.picked[0] === 'plans', JSON.stringify(draft));
  await page.locator('[data-question="coach_paid"] [data-option="trainer_direct"]').check();
  await page.locator('[data-other="pay_for"]').fill('Locker rental');
  await page.waitForTimeout(300);
  say('answered: Send opens', !(await send.isDisabled()));
  await page.screenshot({ path: 'shots/site-setup.png', fullPage: true });
  await send.click();
  await page.waitForTimeout(1500);
  const fin = CALLS.filter((c) => c[0] === 'save').at(-1)?.[1];
  say('Send is one call that sends, with the Other words', fin?.p_submit === true && fin?.p_answers.coach_paid.picked[0] === 'trainer_direct' && fin?.p_answers.pay_for.other === 'Locker rental', JSON.stringify(fin));
  await page.locator('[data-tab="setup"]').click();
  await page.locator('[data-setup-questions]').waitFor();
  await page.locator('[data-setup-lang]').click();
  say('Filipino switches the words', /Kanino binabayaran ang coaching\?/.test(await page.locator('[data-setup-questions]').innerText()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const w = await page.locator('[data-question="pay_for"] .sq-opt').first().evaluate((el) => el.getBoundingClientRect().width / el.parentElement.getBoundingClientRect().width);
  say('at a phone width each choice takes the full row', w > 0.95, String(w));
  await page.screenshot({ path: 'shots/site-setup-phone.png', fullPage: true });
  return out.join(String.fromCharCode(10));
}
