/**
 * Coach meal plans (0298) on the phone: with a plan, the Coach tab has a Your meal plan row that opens it; the page
 * shows each day's meals and says it is the coach's guidance, not medical advice; with numbers allowed, the day's
 * totals show. With no plan, no row. Member :5173.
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
  const MEMBER = 'a3f92b00-0000-4000-8000-000000000294';
  const ME = { id: MEMBER, first_name: 'Lea', last_name: 'Lorenzana', email: 'lea@pin-test.com', role: 'member', status: 'active', phone: null, photo_url: null, created_at: now.toISOString() };
  const PREMIUM = { id: 'p3', name: 'Premium', tier: 'premium', price: 1500, duration_days: 30, is_active: true, description: 'All',
    can_book_classes: true, can_book_pt: true, class_bookings_per_week: null, pt_sessions_per_month: null };
  const DB = {
    profiles: [ME],
    member_profiles: [{ profile_id: MEMBER, experience_level: 'beginner', qr_code: MEMBER, created_at: now.toISOString(), profiles: ME }],
    membership_plans: [PREMIUM],
    memberships: [{ id: 'ms1', member_id: MEMBER, plan_id: 'p3', status: 'active', start_date: dstr(-5), expiry_date: dstr(25), never_expires: false, frozen_at: null, created_at: now.toISOString(), membership_plans: PREMIUM }],
  };
  const PIN = { id: 'pin1', title: 'Closed this Sunday', message: 'We are closed on Sunday for the fiesta.\nWe open Monday at 6.', image_url: null,
    action_url: '/member/events', pin_until: dstr(3), pinned_at: now.toISOString(), hideable: true };
  let pin = PIN; void pin;
  let MEAL = { coach: 'Coach Rio', updated_at: new Date().toISOString(), note: 'Drink water through the day.', numbers: false,
    days: [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: 'Two eggs and a cup of rice' }, { slot: 'Lunch', text: 'A palm of chicken, vegetables' }] }] };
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
      if (fn === 'my_pinned_announcement') return json(null);
      if (fn === 'my_meal_plan') return json(MEAL);
      if (fn === 'hide_pinned_announcement') { pin = null; return json(null); }
      if (fn === 'send_due_announcements') return json(0);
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
  await page.setViewportSize({ width: 393, height: 852 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(([k, s]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s)); window.__CF_NO_TOURS = true; } catch { /* another frame */ } }, [KEY, sessionFor(MEMBER, ME.email)]);
  const go = async (p) => {
    await page.goto(`http://localhost:5173${p}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#boot', { state: 'detached', timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(2600);
  };
  await go('/member/book-class?tab=coach');
  const row = page.locator('[data-meal-row]');
  say('the Coach tab has Your meal plan', (await row.count()) === 1 && /Coach Rio/.test(await row.innerText()));
  await row.getByText('Your meal plan').click(); await page.waitForTimeout(1500);
  say('…which opens the plan', /\/member\/meal-plan$/.test(new URL(page.url()).pathname));
  const view = page.locator('[data-meal-plan-view]');
  const t = await view.innerText().catch(() => '');
  say('each day and its meals', /Every day/.test(t) && /Two eggs and a cup of rice/.test(t) && /A palm of chicken/.test(t) && /Drink water/.test(t), t);
  say('…said to be the coach\'s guidance, not medical advice', /not medical advice/.test(t));
  say('…no totals while numbers are off', !/kcal/.test(t));
  await page.screenshot({ path: 'shots/member-meal-plan-dark.png' });
  MEAL = { ...MEAL, numbers: true, days: [{ day: 'Every day', meals: [{ slot: 'Breakfast', text: 'Oats', kcal: 350, protein: 12, carbs: 60, fat: 6 }, { slot: 'Lunch', text: 'Chicken and rice', kcal: 600, protein: 40, carbs: 70, fat: 12 }] }] };
  await page.emulateMedia({ colorScheme: 'light' });
  await go('/member/meal-plan');
  say('with numbers allowed, the day adds up', /950 kcal · 52 g protein · 130 g carbs · 18 g fat/.test(await view.innerText()), await view.innerText());
  await page.screenshot({ path: 'shots/member-meal-plan-light.png' });
  MEAL = null;
  await go('/member/book-class?tab=coach');
  say('no plan: no row', (await row.count()) === 0);
  return out.join(String.fromCharCode(10));
}
