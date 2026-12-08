/**
 * The gym's side of its Core Fitness bill (0138): the banner counts down with
 * the platform's grace period (10 here, not the old hard-coded 7) and leads to
 * Your plan, which shows the read-only date, how full the plan is, and prints
 * a receipt for every payment.
 *
 * Playwright runner's `filename` argument, admin dev server on :5174.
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
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u2', role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id: 'u2', aud: 'authenticated', role: 'authenticated', email: 'ana@anafitness.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);
  const g = { gym_id: 'gym-a', gym_name: 'Ana Gymanigga', slug: 'ana-gym', short_name: 'anafitness', accent: 'violet' };
  const ymd = (d) => new Date(Date.now() + 8 * 3600000 - d * 86400000).toISOString().slice(0, 10);
  const SWEEPS = { n: 0 };
  // 0320: the owner asks Core Fitness to change plans.
  const PLAN = { req: null, sent: null, withdrawn: null };
  const PRICE_LIST = [
    { key: 'starter', name: 'Starter', blurb: null, price_monthly: 999, price_yearly: null, max_members: 100, max_staff: 3, includes: [], sort_order: 1, ai_monthly_cap: 300 },
    { key: 'growth', name: 'Growth', blurb: null, price_monthly: 2999, price_yearly: null, max_members: 300, max_staff: 6, includes: [], sort_order: 2, ai_monthly_cap: 1500 },
    { key: 'mini', name: 'Mini', blurb: null, price_monthly: 499, price_yearly: null, max_members: 20, max_staff: 1, includes: [], sort_order: 0, ai_monthly_cap: 100 },
  ];
  // Flipped halfway: the same gym, never paid, five days before its free trial ends (0139).
  const STATE = { trial: false };
  const PAYMENTS = [{ id: 'gp1', receipt_no: 'CF-2026-00012', amount: '999', paid_on: ymd(32), covers_from: ymd(32), covers_until: ymd(2), method: 'GCash', plan_name: 'Starter' }];

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const path = (after.indexOf('?') === -1 ? after : after.slice(0, after.indexOf('?')));
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-0/1', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    const one = req.headers()['accept']?.includes('vnd.pgrst.object');
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : session);
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      if (fn === 'my_gym_context') return json([{ gym_id: g.gym_id, gym_name: g.gym_name, slug: g.slug, role: 'admin',
        status: 'active', lock_reason: null, short_name: g.short_name, logo_url: null, accent: g.accent, gym_count: 1,
        onboarded: true, onboarding_step: null, gym_state: 'due' }]);
      if (fn === 'my_gym_app') return json([{ gym_id: g.gym_id, gym_name: g.gym_name, slug: g.slug, short_name: g.short_name,
        logo_url: null, accent: g.accent, accent_action: null, tagline: null, points_name: 'Points',
        points_name_short: 'points', welcome_message: null, vocabulary: {}, join_policy: 'open', join_code: null, modules: {} }]);
      if (fn === 'my_gym_billing') return json([{ plan_key: 'starter', plan_name: 'Starter', blurb: null, price_monthly: '999', price_yearly: null,
        paid_until: STATE.trial ? ymd(-5) : ymd(2), days_left: STATE.trial ? 5 : -2, lock_reason: null, max_members: 100, members: 38, max_staff: 3, staff: 2, last_paid_on: ymd(32), last_amount: '999' }]);
      if (fn === 'my_gym_subscription') return json([{ plan_name: 'Starter', price_monthly: '999', paid_until: STATE.trial ? ymd(-5) : ymd(2), days_left: STATE.trial ? 5 : -2, grace_days: 10,
        read_only_on: STATE.trial ? ymd(-16) : ymd(-9), lock_reason: null, max_members: 100, members: 38, max_staff: 3, staff: 2, on_trial: STATE.trial }]);
      if (fn === 'my_gym_payments') return json(PAYMENTS);
      if (fn === 'platform_price_list') return json(PRICE_LIST);
      if (fn === 'my_plan_request') return json(PLAN.req ? [PLAN.req] : []);
      if (fn === 'request_plan_change') {
        PLAN.sent = JSON.parse(req.postData() || '{}');
        const to = PRICE_LIST.find((x) => x.key === PLAN.sent.p_plan);
        PLAN.req = { id: 'pr1', from_plan: 'starter', from_name: 'Starter', to_plan: to.key, to_name: to.name, note: PLAN.sent.p_note, status: 'pending', reason: null, created_at: new Date().toISOString(), decided_at: null };
        return json(null);
      }
      if (fn === 'withdraw_plan_request') { PLAN.withdrawn = JSON.parse(req.postData() || '{}').p_id; PLAN.req = { ...PLAN.req, status: 'withdrawn' }; return json(null); }
      if (fn === 'billing_reminders_sweep') { SWEEPS.n++; return json(0); }
      if (fn === 'gym_payment_receipt') return json([{ ...PAYMENTS[0], reference: 'GC-8812', gym_name: g.gym_name, gym_address: 'Brgy Bunot',
        business_name: 'Core Fitness', business_address: 'San Jose, Occidental Mindoro', business_email: 'billing@corefitness.test',
        business_phone: null, receipt_note: null }]);
      return json(fn === 'my_gym_modules' || fn === 'my_support_grant' || fn === 'my_gyms' || fn === 'my_announcements' ? [] : null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1];
    if (t === 'gym_settings') {
      const row = { id: true, gym_id: g.gym_id, gym_name: g.gym_name, short_name: g.short_name, logo_url: null, address: 'Brgy Bunot' };
      return json(one ? row : [row]);
    }
    if (t === 'profiles' || t === 'gym_people') {
      const p = { id: 'u2', role: 'admin', status: 'active', first_name: 'Ana', last_name: 'Lisa',
        email: 'ana@anafitness.test', phone: null, photo_url: null, created_at: new Date().toISOString() };
      return json(one ? p : [p]);
    }
    return json(one ? null : []);
  });

  const out = [];
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto('http://localhost:5174/dashboard', { waitUntil: 'domcontentloaded' });
  await page.getByText(/was due 2 days ago/).waitFor({ timeout: 15000 });
  let t = await text();
  out.push("banner counts the platform's grace (10): " + (/In 9 days this app shows only the bill/.test(t) ? '9 days' : 'MISSING'));
  out.push('the owner\'s visit sweeps reminders: ' + (SWEEPS.n >= 1 ? 'yes' : 'MISSING'));
  // Design V2 (shell B): Your plan is a tab of the Gym section.
  await page.locator('[data-rail="gym"]').click();
  await page.locator('.cf-tabs').getByRole('link', { name: 'Your plan' }).click();
  await page.getByText('Payments to Core Fitness').waitFor({ timeout: 10000 });
  await page.waitForTimeout(400);
  t = await text();
  out.push('Your plan: ' + (/\/subscription$/.test(page.url()) && /2 days overdue/.test(t) && /this app shows only the bill/.test(t) && /10 days after the due date/.test(t) ? 'dates and grace shown' : 'MISSING ' + page.url()));
  out.push('how full the plan is: ' + (/38 of 100/.test(t) && /2 of 3/.test(t) ? 'shown' : 'MISSING'));
  out.push('Your plan in the menu: ' + ((await page.locator('.cf-tabs').getByText('Your plan').count()) === 1 ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-subscription.png' });
  await page.getByRole('button', { name: 'Receipt' }).click();
  await page.getByRole('document', { name: 'Receipt CF-2026-00012' }).waitFor({ timeout: 5000 });
  t = await text();
  out.push('a receipt to print: ' + (/Received from Ana Gymanigga/.test(t) && /₱999\.00/.test(t) && /GC-8812/.test(t) ? 'CF-2026-00012' : 'MISSING'));
  const hidden = await page.evaluate(() => document.body.classList.contains('receipt-open'));
  out.push('printing hides the dashboard: ' + (hidden ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-receipt.png' });

  // ---- 0320: Change plan ----
  await page.goto('http://localhost:5174/subscription', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-open-plan-change]').waitFor({ timeout: 15000 });
  await page.locator('[data-open-plan-change]').click();
  await page.locator('[data-plan-options]').waitFor({ timeout: 5000 });
  out.push('the current plan cannot be picked: ' + (await page.locator('[data-plan-option="starter"]').isDisabled() ? 'yes' : 'MISSING'));
  await page.locator('[data-plan-option="mini"]').click();
  out.push('a plan too small for the gym warns: ' + ((await page.locator('[data-plan-option="mini"] [data-plan-too-small]').count()) === 1 ? 'yes' : 'MISSING'));
  await page.locator('[data-plan-option="growth"]').click();
  await page.locator('#plan-note').fill('We passed 80 members');
  await page.screenshot({ path: 'shots/admin-plan-change.png' });
  await page.getByRole('button', { name: 'Ask for Growth' }).click();
  await page.locator('[data-plan-request="pending"]').waitFor({ timeout: 5000 });
  out.push('the request is sent with the plan and note: ' + (PLAN.sent?.p_plan === 'growth' && PLAN.sent?.p_note === 'We passed 80 members' ? 'yes' : 'MISSING ' + JSON.stringify(PLAN.sent)));
  out.push('…and shows as waiting: ' + (/Waiting for Core Fitness: Starter to Growth/.test(await text()) ? 'yes' : 'MISSING'));
  await page.locator('[data-plan-change]').screenshot({ path: 'shots/admin-plan-change-waiting.png' });
  await page.locator('[data-withdraw-plan]').click();
  await page.locator('[data-open-plan-change]').waitFor({ timeout: 5000 });
  out.push('withdrawing sends its id: ' + (PLAN.withdrawn === 'pr1' ? 'yes' : 'MISSING'));

  STATE.trial = true;
  await page.goto('http://localhost:5174/subscription', { waitUntil: 'domcontentloaded' });
  await page.getByText(/Free trial: \d+ days? left/).waitFor({ timeout: 15000 });
  await page.waitForTimeout(400);
  t = await text();
  out.push('a trial gym is told it is a trial: ' + (/Your free trial ends in 5 days/.test(t) && !/subscription runs out/.test(t) && /5 days left/.test(t) ? 'banner and page' : 'MISSING'));
  return out.join('\n');
}
