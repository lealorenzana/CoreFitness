/**
 * Drop-in classes and members-only hours (0295) on the phone: Today shows today's window that keeps the member
 * out, marked Not open to you; This week lists every window the database returns; Book a class shows a drop-in
 * class as "Drop in, no booking needed" with nothing to tap, next to a booked class that still says Join.
 * Light mode too. Member :5173.
 */
async (page) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const REF = 'ifwxtekyjgeljerslnzr';
  const KEY = `sb-${REF}-auth-token`;
  const C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const b64 = (o) => {
    const str = JSON.stringify(o); let bits = '', out = '';
    for (let i = 0; i < str.length; i++) bits += str.charCodeAt(i).toString(2).padStart(8, '0');
    while (bits.length % 6) bits += '0';
    for (let i = 0; i < bits.length; i += 6) out += C[parseInt(bits.slice(i, i + 6), 2)];
    return out;
  };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const sessionFor = (id, email) => ({
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {} },
  });
  const now = new Date();
  const dstr = (d) => { const x = new Date(now); x.setDate(now.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const at = (days, h) => { const x = new Date(now); x.setDate(now.getDate() + days); x.setHours(h, 0, 0, 0); return x.toISOString(); };
  const MEMBER = 'a3f92b00-0000-4000-8000-000000000295';
  const ME = { id: MEMBER, first_name: 'Ben', last_name: 'Cruz', email: 'ben@p6.com', role: 'member', status: 'active', phone: null, photo_url: null, created_at: now.toISOString() };
  const PREMIUM = { id: 'p3', name: 'Premium', tier: 'premium', price: 1500, duration_days: 30, is_active: true, description: 'All',
    can_book_classes: true, can_book_pt: true, class_bookings_per_week: null, pt_sessions_per_month: null };
  const CLASS = (id, name, drop) => ({ id, name, trainer_id: null, level: 'all_levels', capacity: 20, location: 'Studio', class_type: null,
    scheduled_at: new Date(now.getTime() + 60 * 60000).toISOString(), duration_minutes: 60, created_at: now.toISOString(), template_id: null, drop_in: drop });
  const DB = {
    profiles: [ME],
    member_profiles: [{ profile_id: MEMBER, experience_level: 'beginner', qr_code: MEMBER, created_at: now.toISOString(), profiles: ME, onboarding_completed_at: now.toISOString() }],
    membership_plans: [PREMIUM],
    memberships: [{ id: 'ms1', member_id: MEMBER, plan_id: 'p3', status: 'active', start_date: dstr(-5), expiry_date: dstr(25), never_expires: false, frozen_at: null, created_at: now.toISOString(), membership_plans: PREMIUM }],
    classes: [CLASS('c1', 'Zumba', true), CLASS('c2', 'Spin', false)],
  };
  const dow = now.getDay();
  const WINDOWS = [
    { id: 'w1', label: 'Ladies only', days: [dow], starts: '06:00:00', ends: '08:00:00', open_to_you: false },
    { id: 'w2', label: 'Seniors hour', days: [(dow + 2) % 7], starts: '09:00:00', ends: '10:00:00', open_to_you: false },
  ];

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const path = qi === -1 ? after : after.slice(0, qi);
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, status = 200) => {
      const n = Array.isArray(b) ? b.length : 1;
      return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b),
        headers: { 'Content-Range': `0-${Math.max(n - 1, 0)}/${n}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    };
    if (path.startsWith('/storage/')) return route.fulfill({ status: 404, body: '' });
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? sessionFor(ME.id, ME.email).user : sessionFor(ME.id, ME.email));
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', role: 'member', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1 }]);
      if (fn === 'my_gym_app') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', short_name: null, logo_url: null, accent: 'violet',
        points_name: null, points_name_short: null, welcome_message: null, tagline: null, vocabulary: null, modules: { reels: false, classes: true } }]);
      if (fn === 'my_member_hours') return json(WINDOWS);
      if (fn === 'gym_class_dropin') return json('per_class');
      if (fn === 'my_booking_modes') return json({ class: 'instant', pt: 'coach' });
      if (fn === 'my_features') return json(['workout_tracker', 'class_booking'].map((key) => ({ key, label: key, description: key, enabled: true })));
      return json(null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1].replace('gym_people', 'profiles');
    if (req.method() !== 'GET') return json([], 201);
    const rows = DB[t] ?? [];
    return json(one ? (rows[0] ?? null) : rows);
  });

  const out = [];
  const say = (label, ok, extra = '') => out.push(`${label}: ${ok ? 'yes' : 'MISSING ' + extra}`);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
  await page.setViewportSize({ width: 393, height: 852 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(([k, s]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s)); window.__CF_NO_TOURS = true; } catch { /* another frame */ } }, [KEY, sessionFor(MEMBER, ME.email)]);
  const go = async (p) => {
    await page.goto(`http://localhost:5173${p}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#boot', { state: 'detached', timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(2600);
  };

  await go('/member/home');
  const today = page.locator('[data-member-hours]');
  say("Today shows today's window", (await today.count()) === 1 && (await today.locator('[data-member-hour]').count()) === 1
    && /Ladies only/.test(await today.innerText()) && /Not open to you/.test(await today.innerText()), await today.innerText().catch(() => ''));
  await page.screenshot({ path: 'shots/member-hours-today.png' });

  await go('/member/week');
  say('This week lists every window returned', (await page.locator('[data-member-hours] [data-member-hour]').count()) === 2);

  await go('/member/book-class?tab=classes');
  await page.waitForTimeout(800);
  const text = await page.locator('main').innerText();
  say('a drop-in class says no booking needed', /Drop in, no booking needed/.test(text), text.slice(0, 400));
  say('…with Drop in where Join would be, and the booked class still offers Join', /Drop in\b/.test(text) && /Join/.test(text));
  await page.screenshot({ path: 'shots/member-dropin-classes.png' });

  await page.emulateMedia({ colorScheme: 'light' });
  await go('/member/home');
  const lbl = await page.locator('[data-member-hour] p').first().evaluate((el) => getComputedStyle(el).color);
  const lum = (s) => { const [r, g, b] = (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  say('light mode: the window name is dark words', lum(lbl) < 0.35, lbl);
  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
