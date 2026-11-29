/**
 * The platform's offers on the website (0300, 0301): Pricing says the new-customer offer's own line while it is on;
 * on the application page, before paying, the applicant sees their discount (already taken off the amount) and can
 * type a code: letters and numbers only, the database's refusal said word for word, and the amount updates once a
 * code is used. 0302: only the plans the offer is for show it, on the card (price struck, the offer price, a
 * sticker, then the full price) and on the apply form's plan buttons. No dashes. Website dev server :5176, fixtures only (setup from site-pay-check.js).
 */
async (page) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const out = [];
  const iso = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const APP = 'a2240000-0000-4000-8000-0000000000aa';
  const CALLS = [];
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const USER = { id: 'u-ana', aud: 'authenticated', role: 'authenticated', email: 'ana@ironden.ph', user_metadata: {}, app_metadata: {}, identities: [{ id: 'i1' }], created_at: iso(3) };
  const JWT = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', exp, email: USER.email })}.sig`;
  const KINDS = ['permit', 'dti_sec', 'bir_2303', 'barangay', 'owner_id', 'front_photo'].map((k, i) => ({ kind: k, label: k, needs_expiry: false, sort_order: i + 1 }));
  const APPLICATION = {
    id: APP, status_token: 'c'.repeat(64), gym_name: 'Iron Den', owner_name: 'Ana Cruz', email: 'ana@ironden.ph', status: 'pending', reason: null,
    created_at: iso(2), decided_at: null, plan: { key: 'starter', name: 'Starter', price_monthly: '1499', price_yearly: '14990', trial_days: null },
    billing: 'monthly', gym_slug: null, paid_until: null, pay: null, contact: null,
    messages: [{ from_platform: true, created_at: iso(0.1), sent_method: true, body: 'Here is our GCash.',
                 pay: { kind: 'gcash', label: 'GCash · Core Fitness', account_name: 'Core Fitness', account_number: '0917 555 0101', qr_image: null, instructions: null } },
               { from_platform: true, created_at: iso(0.05), body: 'Pay online: open Pay for your plan on your application page and press Pay online — GCash, Maya, card or online banking, through PayMongo.' }],
    documents: KINDS.map((k, i) => ({ id: 'd' + i, kind: k.kind, label: k.label, path: `${APP}/${k.kind}.jpg`, file_name: k.kind + '.jpg', expires_on: null, status: 'verified', reason: null, uploaded_at: iso(1), reviewed_at: iso(0.5) })),
    missing: [],
  };
  let STATE = { due: true, plan_name: 'Starter', months: 1, amount: 1049.3, ready: true, paid: false, last: null };
  let DISC = { kind: 'percent', value: 30, months: 2, note: 'New gyms: 30% off your first 2 months', source: 'new_customer', code: null };
  const METHODS = [{ id: 'm1', kind: 'gcash', label: 'GCash · Core Fitness', account_name: 'Core Fitness', account_number: '0917 555 0101', qr_image: null, instructions: null, sort_order: 1, active: true }];
  const RPC = {
    list_gyms: () => [], platform_price_list: () => [], platform_public_terms: () => null, public_testimonials: () => [],
    application_document_kinds: () => KINDS,
    my_applications: () => [APPLICATION],
    platform_payment_options: () => METHODS,
    platform_price_list: () => [
      { key: 'trial', name: 'Free trial', blurb: null, price_monthly: '0', price_yearly: null, trial_days: 7, max_members: 50, includes: [], sort_order: 0 },
      { key: 'starter', name: 'Starter', blurb: null, price_monthly: '1499', price_yearly: '14990', trial_days: null, max_members: 100, includes: [], sort_order: 1 },
      { key: 'growth', name: 'Growth', blurb: null, price_monthly: '3499', price_yearly: '34990', trial_days: null, max_members: 400, includes: [], sort_order: 2 }],
    change_application_plan: (b) => { CALLS.push(['plan', b]); return null; },
    application_payment_state: () => STATE,
    platform_public_offer: () => ({ kind: 'percent', value: 30, months: 2, note: 'New gyms: 30% off your first 2 months', plans: ['growth'] }),
    application_price: () => ({ discount: DISC, due: { amount: STATE.amount } }),
    apply_promo_to_application: (b) => { CALLS.push(['promo', b]);
      if (b.p_code !== 'BIG50') { throw Object.assign(new Error('refuse'), { refuse: 'Your current offer saves you more (₱899.40 over a year, against ₱74.95 with this code). Keep it.' }); }
      DISC = { kind: 'percent', value: 50, months: 3, note: null, source: 'promo', code: 'BIG50' }; STATE = { ...STATE, amount: 749.5 };
      return { discount: DISC, due: { amount: 749.5 } }; },
    claim_application_payment: (b) => { CALLS.push(['claim', b]);
      STATE = { ...STATE, last: { id: 'p1', status: 'pending', method_label: 'GCash · Core Fitness', reference: b.p_reference, amount: 1499, reason: null, created_at: iso(0), decided_at: null } }; return 'p1'; },
  };
  await page.route('**/rest/v1/**', async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
    if (path.includes('/rpc/')) {
      const fn = path.split('/rpc/')[1];
      try { return json(fn in RPC ? RPC[fn](JSON.parse(req.postData() || '{}')) : null); }
      catch (e) { return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 'P0001', message: e.refuse ?? String(e) }) }); }
    }
    return json([]);
  });
  await page.route('**/functions/v1/paymongo-checkout', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    CALLS.push(['paymongo', body]);
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(b) });
    if (body.probe) return json({ configured: true });
    if (body.reconcile) {
      STATE = { ...STATE, paid: true, last: { id: 'p2', status: 'paid', method_label: 'PayMongo · gcash', reference: 'pay_1', amount: 1499, reason: null, created_at: iso(0), decided_at: iso(0) } };
      return json({ status: 'paid' });
    }
    // The checkout "page": straight back to the site, as PayMongo's success_url does.
    return json({ configured: true, id: 'ck1', url: `${body.returnUrl}&paid=ck1` });
  });
  await page.route('**/auth/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b) });
    if (url.pathname.endsWith('/token')) return json({ access_token: JWT, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r1', user: USER });
    if (url.pathname.endsWith('/user')) return json(USER);
    if (url.pathname.endsWith('/logout')) return route.fulfill({ status: 204, body: '' });
    return json({});
  });

  const say = (k, ok, v = '') => out.push(`${k}: ${ok ? 'yes' : 'MISSING ' + v}`);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('http://localhost:5176/#pricing', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-offer-line]').waitFor({ timeout: 10000 }).catch(() => {});
  const line = (await page.locator('[data-offer-line]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  say('Pricing says the offer in its own words', /New gyms: 30% off your first 2 months/.test(line) && !/[\u2014\u2013]/.test(line), line);
  const growth = (await page.locator('[data-offer-price="growth"]').textContent().catch(() => '')) ?? '';
  say('0302: the Growth card shows the offer, struck and discounted', /30% off/.test(growth) && /₱3,499/.test(growth) && /₱2,449\.30/.test(growth), growth);
  say('…and says what follows', /30% off your first 2 months, then ₱3,499 a month/.test((await page.locator('[data-offer-then="growth"]').textContent().catch(() => '')) ?? ''));
  say('…a plan the offer is not for shows none', (await page.locator('[data-offer-price="starter"]').count()) === 0);
  await page.locator('.v2-plan-picker').getByRole('button', { name: 'Growth', exact: true }).click().catch(() => {});
  await page.waitForTimeout(500);
  await page.locator('#pricing').screenshot({ path: 'shots/site-offer-line.png' }).catch(() => {});
  await page.locator('.v2-plan-picker').getByRole('button', { name: 'Yearly' }).click().catch(() => {});
  await page.locator('[role=group] button', { hasText: 'Yearly' }).first().click().catch(() => {});
  await page.waitForTimeout(400);
  const gy = (await page.locator('[data-offer-price="growth"]').textContent().catch(() => '')) ?? '';
  say('…yearly: two months at the offer price, ten at a twelfth of the year', /₱34,990/.test(gy) && /₱33,240\.50/.test(gy), gy);
  const picks = await page.locator('[data-offer-pick]').evaluateAll((els) => els.map((e) => e.getAttribute('data-offer-pick') + ':' + e.textContent));
  say('0302: the apply form shows it on Growth only', picks.length === 1 && /growth:.*₱3,499.*₱2,449\.30/.test(picks[0]), JSON.stringify(picks));

  await page.goto('http://localhost:5176/#account', { waitUntil: 'domcontentloaded' });
  await page.locator('#acc-email').waitFor();
  await page.locator('#acc-email').fill('ana@ironden.ph');
  await page.locator('#acc-password').fill('correct-horse');
  await page.locator('form.account-form button[type=submit]').click();
  const pay = page.locator('[data-pay-plan]');
  await pay.waitFor({ timeout: 8000 });
  await page.locator('[data-promo]').waitFor({ timeout: 8000 }).catch(() => {});
  await page.locator('[data-change-plan]').click().catch(() => {});
  await page.locator('[data-offer-opt="growth"]').waitFor({ timeout: 8000 }).catch(() => {});
  const opt = (await page.locator('[data-offer-opt="growth"]').innerText().catch(() => '')).replace(/\s+/g, ' ');
  say('0302: Change plan shows the offer on Growth, the offer line under the prices', /₱3,499 ₱2,449\.30 a month 30% off your first 2 months/.test(opt), opt);
  say('…not on Starter', (await page.locator('[data-offer-opt="starter"]').count()) === 0);
  await page.locator('[data-change-plan-form]').screenshot({ path: 'shots/site-change-plan-offer.png' }).catch(() => {});
  await page.locator('[data-change-plan-form]').getByRole('button', { name: 'Cancel' }).click().catch(() => {});
  let t = (await pay.innerText()).replace(/\s+/g, ' ');
  say('the discount is said and already taken off', /₱1,049\.3/.test(t) && /30% off for 2 months, our new gym offer/.test(t) && /already taken off/.test(t), t.slice(0, 300));
  say('no dash in the words', !/[\u2014\u2013]/.test(await page.locator('[data-promo]').innerText()));
  await page.locator('#promo-code').fill('small-5');
  say('a code keeps letters and numbers only', (await page.locator('#promo-code').inputValue()) === 'small5');
  await page.locator('[data-promo-form]').getByRole('button', { name: 'Use code' }).click();
  await page.waitForTimeout(800);
  say('a refusal is said in the database\'s words', /saves you more/.test(await page.locator('[data-promo]').innerText()));
  await page.locator('#promo-code').fill('BIG50');
  await page.locator('[data-promo-form]').getByRole('button', { name: 'Use code' }).click();
  await page.waitForTimeout(1200);
  t = (await pay.innerText()).replace(/\s+/g, ' ');
  const sent = CALLS.filter((c) => c[0] === 'promo').map((c) => c[1].p_code + '@' + c[1].p_application);
  say('the codes go with the application', sent.join() === `small5@${APP},BIG50@${APP}`, sent.join());
  say('the amount updates, the code is named', /₱749\.5/.test(t) && /from the code BIG50/.test(t), t.slice(0, 300));
  await pay.screenshot({ path: 'shots/site-promo.png' });
  return out.join('\n');
}
