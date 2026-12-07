/**
 * The admin app updates itself (0314, 2026-12-07). The dashboard stays open; another app
 * checks someone in and sends the owner a message. Within seconds, with no reload, the
 * morning's "Checked in today" and the alert bell show it. Then the same with the pulse
 * missing (0314 not pasted): the owner's screens still follow, read from the activity log.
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
  const OWNER = 'u-owner';
  const session = {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: OWNER, role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id: OWNER, aud: 'authenticated', role: 'authenticated', email: 'owner@lab.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);

  const nowIso = () => new Date().toISOString();
  const people = [{ id: OWNER, first_name: 'Gabby', last_name: 'Owner', role: 'admin', status: 'active', email: 'owner@lab.test', created_at: '2025-01-01T00:00:00Z' }];
  const DB = {
    profiles: people, gym_people: people,
    gym_settings: [{ id: true, gym_id: 'gym-a', gym_name: 'Core Fitness Lab', short_name: 'Lab', logo_url: null, address: 'Mamburao', opening_time: '00:00', closing_time: '23:59' }],
    attendance: [{ id: 'a0', member_id: 'm0', check_in_time: nowIso() }],
    notifications: [],
    activity_log: [],
  };
  const pulse = { now: nowIso(), rows: [], inbox: null };
  let pulseLive = true;
  const RPC = {
    my_gym_context: [{ gym_id: 'gym-a', gym_name: 'Core Fitness Lab', slug: 'lab', role: 'admin', status: 'active', lock_reason: null, short_name: 'Lab', logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'active' }],
    my_gym_app: [{ gym_id: 'gym-a', gym_name: 'Core Fitness Lab', slug: 'lab', short_name: 'Lab', logo_url: null, accent: 'violet', accent_action: null, tagline: null, points_name: 'Points', points_name_short: 'points', welcome_message: null, vocabulary: {}, join_policy: 'closed', join_code: null, modules: {} }],
    my_gym_modules: [], my_support_grant: [], my_gyms: [], my_announcements: [], sweep_stale_requests: 0, billing_reminders_sweep: 0,
  };
  const keep = (row, k, v) => {
    if (!(k in row)) return true;
    const x = row[k]; let m;
    if (v === 'is.null') return x == null;
    if ((m = /^eq\.(.*)$/.exec(v))) return String(x) === m[1];
    if ((m = /^(gte|gt)\.(.*)$/.exec(v))) return x != null && Date.parse(x) >= Date.parse(m[2]);
    if ((m = /^(lte|lt)\.(.*)$/.exec(v))) return x != null && Date.parse(x) <= Date.parse(m[2]);
    return true;
  };
  let pulses = 0;
  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const head = req.method() === 'HEAD' || /count=exact/.test(req.headers()['prefer'] || '');
    const json = (b, total, status = 200) => route.fulfill({ status, contentType: 'application/json', body: req.method() === 'HEAD' ? '' : JSON.stringify(b),
      headers: { 'Content-Range': `0-${Math.max(0, (Array.isArray(b) ? b.length : 1) - 1)}/${total ?? (Array.isArray(b) ? b.length : 1)}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : session);
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      if (fn === 'admin_live_pulse') {
        pulses++;
        if (!pulseLive) return json({ code: 'PGRST202', message: 'Could not find the function' }, 1, 404);
        return json({ ...pulse, now: nowIso() });
      }
      return json(fn in RPC ? RPC[fn] : null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1];
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const rows = (DB[t] ?? []).filter((r) => [...url.searchParams.entries()].every(([k, v]) =>
      ['select', 'order', 'limit', 'offset', 'or'].includes(k) ? true : keep(r, k, v)));
    if (one) return json(rows[0] ?? null);
    return json(head ? [] : rows, rows.length);
  });

  const out = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('http://localhost:5174/dashboard', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-dashboard="v2"]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  const checkedIn = async () => {
    const t = (await page.locator('[data-dashboard="v2"]').innerText()).replace(/\s+/g, ' ');
    const m = /Checked in today (\d+)/.exec(t); return m ? Number(m[1]) : null;
  };
  const bell = async () => (await page.locator('[aria-label$=" alert"], [aria-label$=" alerts"], [aria-label="Alerts"]').first().getAttribute('aria-label')) ?? '';
  const loads = await page.evaluate(() => performance.getEntriesByType('navigation').length);
  out.push('before: one check-in, a quiet bell: ' + ((await checkedIn()) === 1 && (await bell()) === 'Alerts' ? 'yes' : `MISSING ${await checkedIn()} ${await bell()}`));

  // Another app: a member checks in, the owner gets a message. The activity log records the check-in.
  DB.attendance.push({ id: 'a1', member_id: 'm1', check_in_time: nowIso() });
  DB.notifications.push({ id: 'n1', user_id: OWNER, type: 'system', title: 'New sign-up', message: 'Ana registered', read: false, archived_at: null, created_at: nowIso() });
  pulse.rows = [{ id: 'log-a1', kind: 'attendance' }];
  pulse.inbox = nowIso();
  const t0 = Date.now();
  let seen = false;
  while (Date.now() - t0 < 12000) { if ((await checkedIn()) === 2 && /^1 alert$/.test(await bell())) { seen = true; break; } await page.waitForTimeout(250); }
  out.push(`the check-in and the message appear without a reload: ${seen ? 'yes' : `MISSING ${await checkedIn()} ${await bell()}`} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  out.push('the page was never reloaded: ' + ((await page.evaluate(() => performance.getEntriesByType('navigation').length)) === loads && page.url().endsWith('/dashboard') ? 'yes' : 'MISSING'));

  // 0314 not pasted: the pulse is asked of the activity log, which the owner may read.
  pulseLive = false;
  await page.waitForTimeout(6000);
  DB.attendance.push({ id: 'a2', member_id: 'm2', check_in_time: nowIso() });
  DB.activity_log.push({ id: 'log-a2', subject_type: 'attendance', occurred_at: nowIso() });
  const t1 = Date.now(); seen = false;
  while (Date.now() - t1 < 12000) { if ((await checkedIn()) === 3) { seen = true; break; } await page.waitForTimeout(250); }
  out.push('before 0314 is pasted, the owner’s screen still follows: ' + (seen ? 'yes' : `MISSING ${await checkedIn()}`));

  // A hidden tab asks nothing.
  const before = pulses;
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); });
  await page.waitForTimeout(11000);
  out.push('a hidden tab stops asking: ' + (pulses === before ? 'yes' : `MISSING ${pulses - before} asks`));
  return out.join(String.fromCharCode(10));
}
