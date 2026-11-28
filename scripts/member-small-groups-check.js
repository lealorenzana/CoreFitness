/**
 * Small groups (0296) on the phone: Your sessions lists the coming group sessions the member is in (coach, time,
 * how full, their share, Paid) with Leave, and the open groups they may join with Join; each is one call. With
 * neither, nothing shows. Light mode words readable. Member :5173.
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
  const later = (h) => new Date(now.getTime() + h * 3600_000).toISOString();
  const MEMBER = 'a3f92b00-0000-4000-8000-000000000296';
  const ME = { id: MEMBER, first_name: 'Celia', last_name: 'Cruz', email: 'celia@sg.com', role: 'member', status: 'active', phone: null, photo_url: null, created_at: now.toISOString() };
  const PREMIUM = { id: 'p3', name: 'Premium', tier: 'premium', price: 1500, duration_days: 30, is_active: true, description: 'All',
    can_book_classes: true, can_book_pt: true, class_bookings_per_week: null, pt_sessions_per_month: null };
  const DB = {
    profiles: [ME],
    member_profiles: [{ profile_id: MEMBER, experience_level: 'beginner', qr_code: MEMBER, created_at: now.toISOString(), profiles: ME }],
    membership_plans: [PREMIUM],
    memberships: [{ id: 'ms1', member_id: MEMBER, plan_id: 'p3', status: 'active', start_date: dstr(-5), expiry_date: dstr(25), never_expires: false, frozen_at: null, created_at: now.toISOString(), membership_plans: PREMIUM }],
  };
  let MINE = [{ id: 's1', starts_at: later(26), duration_minutes: 60, status: 'approved', coach: 'Coach Rio', size: 3, people: 2, owed: 450, paid_at: later(-1) }];
  let OPEN = [{ id: 's2', starts_at: later(50), duration_minutes: 60, coach: 'Coach Mia', size: 4, people: 1, price: 1200, pay: 'split' }];
  const CALLS = [];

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
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch { /* none */ }
      CALLS.push([fn, body]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', role: 'member', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1 }]);
      if (fn === 'my_gym_app') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', short_name: null, logo_url: null, accent: 'violet',
        points_name: null, points_name_short: null, welcome_message: null, tagline: null, vocabulary: null, modules: { reels: false } }]);
      if (fn === 'my_group_sessions') return json(MINE);
      if (fn === 'open_small_groups') return json(OPEN);
      if (fn === 'remove_from_group') { MINE = MINE.filter((s) => s.id !== body.p_session); return json(null); }
      if (fn === 'add_to_group') { OPEN = OPEN.filter((s) => s.id !== body.p_session); return json(null); }
      if (fn === 'my_features') return json(['workout_tracker'].map((key) => ({ key, label: key, description: key, enabled: true })));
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

  await go('/member/sessions');
  const box = page.locator('[data-my-small-groups]');
  const text = await box.innerText().catch(() => '');
  say('Your sessions lists the group they are in', /Small groups you are in/.test(text) && /Coach Rio/.test(text) && /2 of 3/.test(text) && /₱450/.test(text) && /Paid/.test(text), text);
  say('…and the open group they may join', /Open small groups/.test(text) && /Coach Mia/.test(text) && /1 of 4/.test(text) && /split between everyone/.test(text));
  await page.screenshot({ path: 'shots/member-small-groups-dark.png' });
  await box.getByText('Coach Mia', { exact: false }).click();
  await page.waitForTimeout(800);
  say('Join is one call for themselves', CALLS.some(([f, b]) => f === 'add_to_group' && b.p_session === 's2' && b.p_member === MEMBER));
  await box.getByText('Coach Rio', { exact: false }).click();
  await page.waitForTimeout(800);
  say('Leave is one call for themselves', CALLS.some(([f, b]) => f === 'remove_from_group' && b.p_session === 's1' && b.p_member === MEMBER));
  say('…and with neither, nothing shows', (await box.count()) === 0);

  MINE = [{ id: 's1', starts_at: later(26), duration_minutes: 60, status: 'approved', coach: 'Coach Rio', size: 3, people: 2, owed: 450, paid_at: null }];
  await page.emulateMedia({ colorScheme: 'light' });
  await go('/member/sessions');
  const c = await box.getByText(/Coach Rio/).first().evaluate((el) => getComputedStyle(el).color);
  const lum = (s) => { const [r, g, b] = (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  say('light mode: the row title is dark words', lum(c) < 0.35, c);
  await page.screenshot({ path: 'shots/member-small-groups-light.png' });
  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
