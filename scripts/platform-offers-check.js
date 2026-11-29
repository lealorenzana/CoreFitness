/**
 * Platform offers (0300, 0301): Settings -> Offers lists the promo codes with their uses, makes a new one (letters
 * and numbers only, sent as typed), and saves the new-customer offer with its public line; Bill this gym -> Change
 * the discount shows the live one with the next month's price, prefills They paid with the discounted amount, and
 * sends a new discount. Light and dark, no dashes. Platform dev server :5175, fixtures only.
 */
async (page) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const REF = 'ifwxtekyjgeljerslnzr';
  const KEY = `sb-${REF}-auth-token`;
  const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const b64 = (o) => {
    const str = JSON.stringify(o); let bits = '', out = '';
    for (let i = 0; i < str.length; i++) bits += str.charCodeAt(i).toString(2).padStart(8, '0');
    while (bits.length % 6) bits += '0';
    for (let i = 0; i < bits.length; i += 6) out += CHARS[parseInt(bits.slice(i, i + 6), 2)];
    return out;
  };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const session = {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'pa', role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_at: exp,
    user: { id: 'pa', aud: 'authenticated', role: 'authenticated', email: 'owner@corefitness.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);
  // Manila calendar dates, as the app computes them.
  const manila = (n) => new Date(Date.now() + 8 * 3600000 + n * 86400000).toISOString().slice(0, 10);
  const plus = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const label = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  const base = (i, over = {}) => ({ id: `g${i}`, name: `Gym ${i}`, slug: `gym-${i}`, status: 'active', plan: 'growth',
    paid_until: manila(6), lock_reason: null, members: 120, staff: 2, created_at: new Date().toISOString(), last_activity: new Date().toISOString(),
    owners: 1, onboarded: true, plan_name: 'Growth', price_monthly: '2999', days_left: 6, max_members: 300, paid_total: '5998', logo_url: null, accent: 'violet', ...over });
  const GYMS = [
    base(1, { name: 'Lab Growth Gym' }),
    base(2, { name: 'Trial Gym', plan: 'trial', plan_name: 'Free trial', price_monthly: null, max_members: null, paid_total: '0', paid_until: manila(3), days_left: 3, members: 12 }),
    base(3, { name: 'Late Gym', plan: 'starter', plan_name: 'Starter', price_monthly: '1299', max_members: 75, lock_reason: 'overdue', paid_until: manila(-10), days_left: -10, members: 40 }),
  ];
  const PLANS = [
    { key: 'trial', name: 'Free trial', is_active: true, sort_order: 0, price_monthly: '0', price_yearly: null, max_members: null },
    { key: 'starter', name: 'Starter', is_active: true, sort_order: 1, price_monthly: '1299', price_yearly: '12990', max_members: 75 },
    { key: 'growth', name: 'Growth', is_active: true, sort_order: 2, price_monthly: '2999', price_yearly: '29990', max_members: 300 },
    { key: 'pro', name: 'Pro', is_active: true, sort_order: 3, price_monthly: '5999', price_yearly: '59990', max_members: null },
  ];
  const CALLS = [];

  const PROMOS = [{ id: 'c1', code: 'LAUNCH50', kind: 'percent', value: 50, months: 2, max_uses: 20, expires_on: '2099-12-31', note: 'Launch week', active: true, uses: 3 }];
  const OFFER = { on: false, kind: 'percent', value: null, months: null, note: null };
  const DISC = { discount: { kind: 'percent', value: 20, months: 3, starts_on: '2026-12-06', ends_on: '2027-03-05', note: 'Referral', source: 'platform', code: null },
    month: { amount: 2399.2, full: 2999, discount: 599.8 }, year: { amount: 28190.5, full: 29990, discount: 1799.5 } };
  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const path = (after.indexOf('?') === -1 ? after : after.slice(0, after.indexOf('?')));
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-9/10', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : session);
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      const b = JSON.parse(req.postData() || '{}');
      if (fn === 'is_platform_admin') return json(true);
      if (fn === 'platform_promos') return json(PROMOS);
      if (fn === 'platform_offer_settings') return json(OFFER);
      if (fn === 'platform_gym_discounts') return json(DISC);
      if (['platform_save_promo', 'platform_set_new_offer', 'platform_set_gym_discount', 'platform_end_gym_discount'].includes(fn)) {
        CALLS.push([fn, b]);
        if (fn === 'platform_save_promo' && !b.p_id) PROMOS.push({ id: 'c9', code: b.p_code, kind: b.p_kind, value: b.p_value, months: b.p_months,
          max_uses: b.p_max_uses, expires_on: b.p_expires_on, note: b.p_note, active: b.p_active, uses: 0 });
        return json(fn === 'platform_save_promo' ? 'c9' : null);
      }
      if (fn === 'platform_gyms') return json(GYMS);
      if (fn === 'billing_settings') return json([{ grace_days: 7, reminder_days: [7, 3, 1], business_name: 'Core Fitness' }]);
      if (['record_gym_payment', 'set_gym_plan', 'platform_set_billing'].includes(fn)) { CALLS.push([fn, b]); return json(fn === 'record_gym_payment' ? 'p1' : null); }
      return json([]);
    }
    if (path.endsWith('/platform_plans')) return json(PLANS);
    return json([]);
  });

  const out = [];
  const say = (k, ok, v = '') => out.push(`${k}: ${ok ? 'yes' : 'MISSING ' + v}`);
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  await page.setViewportSize({ width: 1280, height: 860 });
  for (const scheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('http://localhost:5175/settings?part=offers', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-promo-codes]').waitFor({ timeout: 15000 });
    await page.waitForTimeout(400);
    const t = await text();
    say(`${scheme}: the codes with their uses`, /LAUNCH50/.test(t) && /50% off for 2 months · every plan · used 3 of 20/.test(t), t.slice(0, 200));
    say(`${scheme}: no dash in the words`, !/[\u2014\u2013]/.test(await page.locator('[data-platform-offers]').innerText()));
    await page.screenshot({ path: `.tmp-shots/platform-offers-${scheme}.png` });
  }
  await page.locator('[data-new-promo]').click();
  await page.getByLabel('Code').fill('half-off 2');
  say('a code keeps letters and numbers only', (await page.getByLabel('Code').inputValue()) === 'HALFOFF2', await page.getByLabel('Code').inputValue());
  await page.locator('#pc-value').fill('30');
  await page.locator('#pc-months').fill('1');
  await page.getByRole('button', { name: 'Make code' }).click();
  await page.waitForTimeout(600);
  const sp = CALLS.find(([f]) => f === 'platform_save_promo')?.[1];
  say('Make code sends it', sp && sp.p_code === 'HALFOFF2' && sp.p_kind === 'percent' && Number(sp.p_value) === 30 && sp.p_months === 1 && sp.p_max_uses === null, JSON.stringify(sp));
  await page.locator('[data-offer-on]').getByRole('radio', { name: 'On' }).click();
  await page.locator('#no-value').fill('25');
  await page.locator('#no-months').fill('2');
  await page.locator('#no-note').fill('New gyms: 25% off your first 2 months');
  await page.locator('[data-plan-pick="no"]').getByRole('button', { name: 'Growth' }).click();
  await page.getByRole('button', { name: 'Save the offer' }).click();
  await page.waitForTimeout(600);
  const so = CALLS.find(([f]) => f === 'platform_set_new_offer')?.[1];
  say('the offer is saved with its public line, for Growth only', so && so.p_on === true && Number(so.p_value) === 25 && so.p_months === 2 && /first 2 months/.test(so.p_note) && JSON.stringify(so.p_plans) === '["growth"]', JSON.stringify(so));

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('http://localhost:5175/gyms', { waitUntil: 'domcontentloaded' });
  await page.locator('.gym-card').first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  const c = page.getByRole('button', { name: 'Lab Growth Gym, open' }); await c.hover(); await page.waitForTimeout(700);
  await c.getByRole('button', { name: 'Bill', exact: true }).click();
  await page.locator('[data-bill-gym]').waitFor({ timeout: 5000 });
  await page.waitForTimeout(500);
  say('They paid starts at the discounted month', (await page.getByLabel('Amount (₱)').inputValue()) === '2399.2', await page.getByLabel('Amount (₱)').inputValue());
  await page.getByRole('radio', { name: 'Change the discount' }).click();
  const now = await page.locator('[data-discount-now]').innerText();
  say('the live discount, with the next month', /20% off for 3 months/.test(now) && /2,399\.2/.test(now) && /2,999/.test(now), now);
  await page.locator('#bg-d-kind').selectOption('amount');
  await page.locator('#bg-d-value').fill('500');
  await page.locator('#bg-dnote').fill('Founding gym');
  say('the review says it replaces the old one', /replaces the discount it has now/.test(await page.locator('[data-bill-review]').innerText()));
  await page.screenshot({ path: '.tmp-shots/platform-bill-discount.png' });
  await page.locator('[data-bill-gym]').getByRole('button', { name: 'Confirm' }).click();
  await page.waitForTimeout(700);
  const sd = CALLS.find(([f]) => f === 'platform_set_gym_discount')?.[1];
  say('a new discount is sent', sd && sd.p_kind === 'amount' && Number(sd.p_value) === 500 && sd.p_months === null && sd.p_note === 'Founding gym', JSON.stringify(sd));
  return out.join('\n');
}
