/**
 * An owner whose password the platform reset (reset-gym-password sets must_change_password) signs in
 * and reaches "Set up your login", then the dashboard after saving. It once hung on "Loading…"
 * (2026-12-08, G Fitness): this replays it with fixtures, no real account.
 *
 * Admin dev server on :5174. Screenshot shots/admin-reset-login.png.
 */
async (page) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const REF = 'ifwxtekyjgeljerslnzr';
  const C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const b64 = (o) => {
    const str = JSON.stringify(o); let bits = '', out = '';
    for (let i = 0; i < str.length; i++) bits += str.charCodeAt(i).toString(2).padStart(8, '0');
    while (bits.length % 6) bits += '0';
    for (let i = 0; i < bits.length; i += 6) out += C[parseInt(bits.slice(i, i + 6), 2)];
    return out;
  };
  // The sign in's token is a minute from expiry, so the library renews it at once: the renewal that deadlocked.
  let exp = Math.floor(Date.now() / 1000) + 3600;
  const U = { id: 'd2020000-0000-4000-8000-000000000009', email: 'owner@reset-test.com' };
  let meta = { email_verified: true, must_change_password: true };
  const sessionNow = () => ({
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U.id, role: 'authenticated', exp, user_metadata: meta })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id: U.id, aud: 'authenticated', role: 'authenticated', email: U.email, app_metadata: {}, user_metadata: meta },
  });
  const ctx = [{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', role: 'admin', status: 'active', lock_reason: null, short_name: null,
    logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'live' }];
  const CALLS = [];

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const path = req.url().replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-0/1', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch { /* none */ }
    if (path.startsWith('/auth/v1/user') && req.method() === 'PUT') { CALLS.push('updateUser'); meta = { ...meta, ...(body.data ?? {}) }; return json(sessionNow().user); }
    if (path.startsWith('/auth/v1/token')) {
      const pw = req.url().includes('grant_type=password');
      CALLS.push(pw ? 'signIn' : 'refresh');
      exp = Math.floor(Date.now() / 1000) + (pw ? 60 : 3600);
      return json(sessionNow());
    }
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? sessionNow().user : sessionNow());
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      CALLS.push(fn);
      if (fn === 'my_gym_context') return json(ctx);
      if (fn === 'my_gyms') return json(ctx.map((c) => ({ ...c, gym_status: 'active' })));
      if (fn === 'my_login') return json([{ username: null, has_email: true, email: U.email }]);
      return json(['my_gym_modules', 'my_announcements', 'my_gym_features', 'my_applications'].includes(fn) ? [] : null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    return json(one ? null : []);
  });

  const out = [];
  const has = (label, ok, detail = '') => out.push(`${label}: ${ok ? 'yes' : 'MISSING ' + detail}`);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('http://localhost:5174/admin/login', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto('http://localhost:5174/admin/login', { waitUntil: 'domcontentloaded' });
  await page.getByLabel('Email or username').fill(U.email);
  await page.getByLabel('Password', { exact: true }).fill('one-time-pass');
  await page.locator('button[type="submit"]').click();
  await page.locator('[data-set-up-login] input[aria-label="New password"]').waitFor({ timeout: 10000 }).catch(() => {});
  await page.screenshot({ path: 'shots/admin-reset-login.png' });
  has('signing in with the reset password opens Set up your login', page.url().endsWith('/admin/set-up-login')
    && (await page.getByLabel('New password').count()) === 1, `${page.url()} | ${(await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 120)}`);
  const refreshes = CALLS.filter((c) => c === 'refresh').length;
  has('no refresh loop', refreshes < 4, `${refreshes} refreshes: ${CALLS.slice(0, 30).join(',')}`);

  await page.getByLabel('New password').fill('owner-pass-2026');
  await page.getByLabel('Confirm password').fill('owner-pass-2026');
  await page.getByRole('button', { name: /Save and continue/ }).click();
  await page.waitForURL(/dashboard/, { timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(1500);
  has('…saving it lands on the dashboard, not Loading', /dashboard/.test(page.url()) && !/^\s*Loading…\s*$/.test(await page.locator('body').innerText()), page.url());
  has('no page errors', errs.length === 0, errs.join(' | '));
  return out.join('\n');
}
