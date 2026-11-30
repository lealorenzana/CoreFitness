/**
 * A gym that switched parts of the system off, and chose its own colour (0141),
 * seen from a member's phone and then a trainer's.
 *
 * What CLAUDE.md calls "a control writing a flag nothing reads" is the failure
 * here: 0110 gave gyms nine switches, 0118-0133 added ten features none of them
 * reached, and the trainer app read none at all. So this asserts the *effect* of
 * each switch on the screens, not the switch:
 *   - the More sheet drops what is off and keeps what is on;
 *   - the Train tab falls back to the free library when classes are off;
 *   - the check-in block and the assistant bubble leave with their switches;
 *   - a typed or notified link to a switched-off screen says "Not at this gym";
 *   - the trainer's tabs and rail follow the same switches;
 *   - a colour code reaches the phone, adjusted until its text reads at 4.5:1.
 *
 * Setup copied from member-shop-check.js.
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
  const now = new Date();
  const iso = (d, h, m) => { const x = new Date(now); x.setDate(now.getDate() + d); x.setHours(h, m, 0, 0); return x.toISOString(); };
  const dstr = (d) => { const x = new Date(now); x.setDate(now.getDate() + d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

  const ME = { id: 'm1', first_name: 'Lea', last_name: 'Lorenzana', email: 'lea@corefitness-test.com',
    role: 'member', status: 'active', phone: null, photo_url: null, created_at: iso(-90, 9, 0) };
  const session = {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'm1', role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_at: exp,
    user: { id: 'm1', aud: 'authenticated', role: 'authenticated', email: ME.email, app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => {
    localStorage.setItem(k, JSON.stringify(s));
    localStorage.setItem('user', JSON.stringify({ id: 'm1', name: 'Lea Lorenzana', email: 'lea@corefitness-test.com',
      role: localStorage.getItem('__role') || 'member' }));
  }, [KEY, session]);

  const QUARTER = { id: 'p4', name: 'Quarterly', tier: 'premium', price: 4200, duration_days: 90, is_active: true,
    description: 'Three months', can_book_classes: true, can_book_pt: true, class_bookings_per_week: null, pt_sessions_per_month: null };
  const PREMIUM = { id: 'p3', name: 'Premium', tier: 'premium', price: 1500, duration_days: 30, is_active: true,
    description: 'All', can_book_classes: true, can_book_pt: true, class_bookings_per_week: null, pt_sessions_per_month: null };
  const EX = [
    { id: 'e1', name: 'Barbell Squat', muscle_group: 'legs', equipment: 'barbell', is_timed: false, is_active: true, sort_order: 1 },
    { id: 'e2', name: 'Leg Press', muscle_group: 'legs', equipment: 'machine', is_timed: false, is_active: true, sort_order: 2 },
    { id: 'e3', name: 'Plank', muscle_group: 'core', equipment: 'bodyweight', is_timed: true, is_active: true, sort_order: 3 },
  ];
  let n = 0;
  const uid = (p) => `${p}-${++n}`;
  const DB = {
    profiles: [ME],
    member_profiles: [{ profile_id: 'm1', experience_level: 'beginner', qr_code: 'QR', created_at: iso(-90, 9, 0), profiles: ME }],
    membership_plans: [PREMIUM, QUARTER],
    renewal_requests: [], payments: [{ id: 'pay1', member_id: 'm1', membership_id: 'ms1', amount: 1500, method: 'cash', status: 'completed', due_date: null, invoice_number: 'INV-2026-0002', notes: null, recorded_by: 'u9', paid_on: dstr(-10), created_at: iso(-10, 10, 0), plan_id: 'p3', plan_name: 'Premium' }],
    memberships: [{ id: 'ms1', member_id: 'm1', plan_id: 'p3', status: 'active', start_date: dstr(-9), expiry_date: dstr(21),
      never_expires: false, frozen_at: null, created_at: iso(-10, 9, 0), membership_plans: PREMIUM }],
    exercises: EX,
    attendance: [-1, -3, -7, -8, -9, -14, -15, -16].map((d, i) => ({ id: 'a' + i, member_id: 'm1', check_in_time: iso(d, 18, 20 + i), method: 'qr', activity: 'Gym floor' })),
    workout_routines: [{ id: 'r1', member_id: 'm1', name: 'Leg day', notes: null, position: 0, updated_at: iso(-1, 9, 0) },
      { id: 'r2', member_id: 'm1', name: 'Arms day', notes: null, position: 1, updated_at: iso(-1, 9, 0) }],
    workout_routine_exercises: [
      { id: 'x1', routine_id: 'r1', position: 0, exercise_id: 'e1', custom_name: null, target_sets: 3,
        target_reps: 8, target_weight_kg: 60, target_seconds: null, rest_seconds: 90 },
      { id: 'x2', routine_id: 'r1', position: 1, exercise_id: 'e2', custom_name: null, target_sets: 2,
        target_reps: 12, target_weight_kg: 100, target_seconds: null, rest_seconds: 60 },
      { id: 'x3', routine_id: 'r1', position: 2, exercise_id: 'e3', custom_name: null, target_sets: 2,
        target_reps: null, target_weight_kg: null, target_seconds: 20, rest_seconds: 30 }],
    workout_logs: [{ id: 'L1', member_id: 'm1', activity: 'Leg day', routine_id: 'r1', created_at: new Date(Date.now() - 6 * 60000).toISOString(),
      completed_at: null, duration_minutes: null, performed_on: dstr(0) }],
    workout_sets: [],
    gym_plans: [{ id: 'g1', member_id: 'm1', day_of_week: new Date().getDay(), remind_at: '18:00:00', active: true,
      last_reminded_on: null, routine_id: null, created_at: iso(-5, 9, 0) },
      { id: 'g2', member_id: 'm1', day_of_week: (new Date().getDay() + 2) % 7, remind_at: '18:00:00', active: true,
      last_reminded_on: null, routine_id: null, created_at: iso(-5, 9, 0) }],
    workout_resources: [
      { id: 'w1', title: 'Yoga With Adriene', provider: 'YouTube', url: 'https://youtube.com/x', image_url: null, description: 'Yoga', category: 'Follow-along', level: 'all_levels', is_active: true, sort_order: 1 },
      { id: 'w2', title: 'Bodyweight workouts', provider: 'Darebee', url: 'https://darebee.com', image_url: null, description: 'No equipment', category: 'Bodyweight', level: 'beginner', is_active: true, sort_order: 2 },
      { id: 'w3', title: 'StrongLifts 5x5', provider: 'StrongLifts', url: 'https://stronglifts.com', image_url: null, description: 'Barbell', category: 'Strength programs', level: 'beginner', is_active: true, sort_order: 3 },
    ],
    saved_resources: [],
    // The coach's roster (0082): one trainee.
    my_trainer_members: [{ member_id: 'mb1', name: 'Lea Lorenzana', photo_url: null, experience_level: 'beginner',
      last_visit: iso(-1, 18, 0), visits_last_30: 6 }],
    gym_programs: [
      { id: 'pF', name: 'Starter Strength', description: null, cover_url: null, level: 'beginner', weeks: 2,
        premium: false, published: true, hidden: false, created_at: iso(-5, 9, 0) },
      { id: 'pP', name: 'Advanced Block', description: null, cover_url: null, level: 'advanced', weeks: 1,
        premium: true, published: true, hidden: false, created_at: iso(-4, 9, 0) },
    ],
    gym_settings: [{ id: true, gym_name: 'Core Fitness', address: 'Mamburao', phone: null, email: null,
      opening_time: '06:00', closing_time: '21:00', logo_url: null, short_name: 'CF', tagline: null,
      activity_options: [], updated_at: iso(0, 9, 0), updated_by: null }],
  };
  const FEATURES = ['workout_tracker', 'plan_builder', 'ai_model', 'points_earn', 'points_redeem', 'challenges']
    .map((key) => ({ key, label: key, description: key, enabled: true }));

  // Embeds the fixture understands: routine → its exercises → exercise names;
  // a log → its sets → exercise names.
  const embed = (t, r) => {
    if (t === 'workout_routines') {
      return { ...r, workout_routine_exercises: DB.workout_routine_exercises.filter((x) => x.routine_id === r.id)
        .map((x) => ({ ...x, exercises: EX.find((e) => e.id === x.exercise_id) ?? null })) };
    }
    if (t === 'workout_logs') {
      return { ...r, workout_sets: DB.workout_sets.filter((s) => s.log_id === r.id)
        .map((s) => ({ ...s, exercises: EX.find((e) => e.id === s.exercise_id) ?? null })) };
    }
    return r;
  };
  const match = (rows, params) => rows.filter((r) => params.every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset', 'columns'].includes(k)) return true;
    if (!(k in r)) return true;
    if (v === 'is.null') return r[k] == null;
    if (v === 'not.is.null') return r[k] != null;
    let m = /^eq\.(.*)$/.exec(v); if (m) return String(r[k]) === m[1];
    m = /^gte\.(.*)$/.exec(v); if (m) return String(r[k]) >= m[1];
    m = /^lte\.(.*)$/.exec(v); if (m) return String(r[k]) <= m[1];
    return true;
  }));

  const CALLS = {};
  const FN = {
    shop_catalog: () => [
      { id: 'p1', name: 'Water 500ml', category: 'Drinks', description: null, price: 20, photo_url: null, availability: 'in_stock' },
      { id: 'p2', name: 'Whey scoop', category: 'Supplements', description: 'Chocolate', price: 60, photo_url: null, availability: 'low' },
      { id: 'p4', name: 'Pre-workout', category: 'Supplements', description: null, price: 80, photo_url: null, availability: 'sold_out' },
    ],
  };
  // Off: classes, rooms, chat, shop, quests, the assistant and QR check-in.
  // On: engagement (so Challenges stays) and referrals inside it.
  const MODULES = { front_desk: true, checkin: false, classes: false, coaching: true, engagement: true,
    progress: true, assistant: false, push: true, analytics: true, shop: false, requests: true, chat: false,
    rooms: false, programs: true, photos: true, quests: false, referrals: true };
  const RPC = {
    my_gym_app: [{ gym_id: 'gym-1', gym_name: 'Harbour Strength', slug: 'harbour', short_name: null, logo_url: null,
      accent: '#1F8A70', accent_action: '#FFEE00', points_name: 'Points', points_name_short: 'points',
      welcome_message: null, tagline: null, vocabulary: null, modules: MODULES }],
    refund_quote: [{ percent: 70, amount: 1050, rule_label: 'Pro-rata for the 21 unused days of your term.', days_elapsed: 9,
      has_visited: true, paid_total: 1500, days_total: 30, days_unused: 21, prorata_percent: 70, floor_percent: 50, basis: 'prorata', fee_deducted: 0 }],
    gym_traffic: [1,2,3,4,5,6,0].flatMap((dow) => ['6am','9am','12pm','3pm','6pm','9pm'].map((band, k) =>
      ({ dow, band, visits: [8, 5, 2, 4, 14, 3][k] * 4, weeks: 4 }))),
    my_features: FEATURES, plan_allows: true, member_points_balance: 0,
    member_progression: [{ level: 1, points: 0, next_level_points: 100 }], sync_my_achievements: 0,
    member_commitments: [], my_trainer_ratings: [],
    member_last_sets: [{ exercise_id: 'e1', set_number: 1, reps: 8, weight_kg: 50, duration_seconds: null },
      { exercise_id: 'e1', set_number: 2, reps: 8, weight_kg: 50, duration_seconds: null }],
  };

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const path = qi === -1 ? after : after.slice(0, qi);
    const params = (qi === -1 ? '' : after.slice(qi + 1)).split('&').filter(Boolean).map((kv) => {
      const eq = kv.indexOf('=');
      return eq === -1 ? [decodeURIComponent(kv), ''] : [decodeURIComponent(kv.slice(0, eq)), decodeURIComponent(kv.slice(eq + 1))];
    });
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-9/10', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });

    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : { ...session });
    if (path.startsWith('/rest/v1/rpc/')) { const fn = path.split('/rest/v1/rpc/')[1];
      // One gym (docs/TENANCY.md): my_gym_context answers from this fixture's
      // own profiles, so the sign-in gates see the role they always did.
      if (fn === 'my_gym_context') {
        // Each fixture keeps its rows differently (DB, TABLES, tables()); take
        // whichever exists rather than naming one and crashing the run in the others.
        const rows = (() => {
          try { return DB.profiles; } catch { /* not this fixture */ }
          try { return TABLES.profiles; } catch { /* nor this */ }
          try { return tables().profiles; } catch { /* nor this */ }
          return [];
        })() || [];
        // Who is asking: the `sub` of the bearer token the app just sent. Read
        // from the request rather than a fixture variable, because the fixtures
        // name their session differently and some mint one per role.
        const sub = (() => {
          try {
            const raw = (route.request().headers()['authorization'] || '').split(' ')[1].split('.')[1];
            return JSON.parse(Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()).sub;
          } catch { return null; }
        })();
        const me = rows.find((p) => p.id === sub) || rows[0];
        return json(me ? [{ gym_id: 'gym-1', gym_name: 'Core Fitness', slug: 'core-fitness',
          role: me.role, status: me.status, lock_reason: null, short_name: null, logo_url: null,
          accent: '#1F8A70', accent_action: '#FFEE00', gym_count: 1 }] : []);
      }
      if (fn in FN) { const b = JSON.parse(req.postData() || '{}'); CALLS[fn] = b; return json(FN[fn](b)); }
      return json(fn in RPC ? RPC[fn] : null); }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1].replace('gym_people', 'profiles');
    DB[t] = DB[t] ?? [];
    const method = req.method();
    if (method === 'POST') {
      const body = JSON.parse(req.postData() || '[]');
      const list = (Array.isArray(body) ? body : [body]).map((r) => ({
        id: uid(t), created_at: new Date().toISOString(),
        ...(t === 'workout_logs' ? { performed_on: dstr(0), completed_at: null, duration_minutes: null } : {}),
        ...r,
      }));
      DB[t].push(...list);
      return json(one ? list[0] : list, 201);
    }
    if (method === 'PATCH') {
      const body = JSON.parse(req.postData() || '{}');
      const hit = match(DB[t], params);
      hit.forEach((r) => Object.assign(r, body));
      return json(one ? hit[0] ?? null : hit);
    }
    if (method === 'DELETE') {
      const hit = match(DB[t], params);
      DB[t] = DB[t].filter((r) => !hit.includes(r));
      if (t === 'workout_routines') DB.workout_routine_exercises = DB.workout_routine_exercises.filter((x) => !hit.some((h) => h.id === x.routine_id));
      return json(hit);
    }
    const rows = match(DB[t], params).map((r) => embed(t, r));
    return json(one ? rows[0] ?? null : rows);
  });

  await page.setViewportSize({ width: 393, height: 852 });
  const out = [];
  const shot = async (name) => page.screenshot({ path: `shots/run-${name}.png` });
  const go = async (p) => {
    await page.goto(`http://localhost:5173${p}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#boot', { state: 'detached', timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(1300);
  };



  const text = async () => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');


  const nav = async () => (await page.evaluate(() => document.querySelector('nav[aria-label="Main"]')?.innerText ?? '')).replace(/\s+/g, ' ');

  // ---- the member ------------------------------------------------------------
  await go('/member/home');
  let t = await text();
  const bar = await nav();
  out.push('home loads: ' + (/Today/.test(bar) ? 'yes' : 'MISSING'));
  out.push('check-in block gone with QR check-in: '
    + ((await page.getByRole('button', { name: /Check in\. Show my code|Checked in today/ }).count()) === 0 ? 'yes' : 'STILL SHOWN'));
  out.push('assistant bubble gone with the assistant: '
    + ((await page.getByRole('button', { name: 'Open the AI assistant' }).count()) === 0 ? 'yes' : 'STILL SHOWN'));

  // The colour code, as the phone drew it.
  const colours = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const lum = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    return { primary: v('--color-primary'), text: v('--color-primary-300'), action: v('--color-secondary'),
      actionText: v('--color-secondary-300'),
      // Against the ground of the mode the app is in: the text shade is light on dark, deep on white (0234).
      textRatio: ratio(v('--color-primary-300'), document.documentElement.dataset.mode === 'light' ? '#FFFFFF' : '#0B0B12'),
      actionRatio: ratio(v('--color-secondary-300'), document.documentElement.dataset.mode === 'light' ? '#FFFFFF' : '#0B0B12') };
  });
  out.push('brand colour drawn exactly: ' + (colours.primary.toUpperCase() === '#1F8A70' ? '#1F8A70' : 'MISSING (' + colours.primary + ')'));
  out.push('its text shade reads: ' + (colours.textRatio >= 4.5 ? colours.text + ' ' + colours.textRatio.toFixed(1) + ':1' : 'MISSING readable text ' + colours.textRatio.toFixed(2)));
  out.push('a too-light action colour is darkened for buttons, text still reads: '
    + (colours.action && colours.action.toUpperCase() !== '#FFEE00' && colours.actionRatio >= 4.5
      ? colours.action + ', text ' + colours.actionRatio.toFixed(1) + ':1' : 'MISSING (' + colours.action + ')'));
  await page.screenshot({ path: 'shots/member-switches-home.png' });
  // 2026-10-03: a gym that chose its colours still showed violet and amber in
  // every glow, ring and gradient, because those were hard-coded. Nothing on
  // Today may still paint Core Fitness's own two colours.
  const leaks = await page.evaluate(() => {
    const bad = /rgba?\(124, 58, 237|rgba?\(245, 158, 11|rgba?\(139, 92, 246|rgba?\(196, 181, 253|rgba?\(167, 139, 250/;
    const props = ['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'boxShadow', 'fill', 'stroke', 'outlineColor'];
    const hits = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      for (const p of props) if (bad.test(cs[p])) { hits.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)} ${p} ${cs[p].slice(0, 160)} [${(el.getAttribute('style') || '').slice(0, 160)}]`); break; }
    }
    return hits;
  });
  out.push('no Core Fitness violet or amber left on Today: ' + (leaks.length === 0 ? 'yes' : 'STILL SHOWN ' + leaks.slice(0, 6).join(' | ')));

  // The More sheet.
  await page.getByRole('button', { name: /^More/ }).first().click();
  await page.waitForTimeout(700);
  t = await text();
  const gone = ['Shop', 'Messages', 'Rooms', 'Team', 'My bookings'].filter((l) => new RegExp('\\b' + l + '\\b').test(t));
  // More is ten rows since the simplify (2026-10-28); Challenges and Records live in Rewards.
  const kept = ['Rewards', 'Invite a friend', 'Equipment', 'Settings'].filter((l) => !t.includes(l));
  out.push('More drops what is off: ' + (gone.length ? 'STILL SHOWN ' + gone.join(', ') : 'yes'));
  out.push('More keeps what is on: ' + (kept.length ? 'MISSING ' + kept.join(', ') : 'yes'));
  await page.screenshot({ path: 'shots/member-switches-more.png' });
  await page.keyboard.press('Escape').catch(() => {});

  // Train always opens on Workout (simplify, 2026-10-28); with classes off there is no Classes tab.
  await go('/member/home');
  // Scoped to the tab bar: Today has a "Training plan" link that /^Train/ also matches.
  await page.locator('nav[aria-label="Main"]').getByText('Train', { exact: true }).click();
  await page.waitForTimeout(1000);
  const trainTabs = (await page.getByRole('tab').allInnerTexts()).map((x) => x.trim());
  out.push('Train opens on Workout, with no Classes tab: ' + (page.url().endsWith('/member/book-class') && !trainTabs.includes('Classes') ? 'yes' : 'NO (' + page.url() + ' ' + JSON.stringify(trainTabs) + ')'));

  // A link that outlived the switch.
  for (const [path, name] of [['/member/shop', 'the shop'], ['/member/rooms/rm1', 'coaching rooms']]) {
    await go(path);
    t = await text();
    out.push(path + ' says not at this gym: ' + (/Not at this gym/.test(t) && /Nothing of yours was deleted/.test(t) ? 'yes' : 'MISSING'));
  }
  await page.screenshot({ path: 'shots/member-switches-gate.png' });
  await go('/member/challenges');
  t = await text();
  out.push('a switched-on screen is not gated: ' + (!/Not at this gym/.test(t) ? 'yes' : 'NO, gated'));
  out.push('weekly quests hidden, challenges kept: ' + (!/This week's quests/.test(t) ? 'yes' : 'STILL SHOWN quests'));

  // ---- the trainer -------------------------------------------------------------
  ME.role = 'trainer';
  await page.evaluate(() => localStorage.setItem('__role', 'trainer'));
  // The hub (2026-10-11): no tab bar — rooms on the rail, tools on the profile's toolbar.
  await go('/trainer/home');
  out.push('trainer hub draws no rooms or New group when rooms are off: ' + ((await page.locator('[data-rail-room]').count()) === 0
    && (await page.getByRole('button', { name: 'New group' }).count()) === 0 ? 'yes' : 'STILL SHOWN'));
  out.push('trainer hub keeps Today, Messages and the coach panel: ' + ((await page.locator('[data-rail-home]').count()) === 1
    && (await page.locator('[data-rail-today]').count()) === 1 && (await page.locator('[data-you-button]').count()) === 1 ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/trainer-switches-home.png' });
  // The coach's screens live in the You sheet (2026-10-27).
  await page.locator('[data-you-button]').click();
  await page.waitForTimeout(700);
  const tools = await page.evaluate(() => document.querySelector('[data-you-sheet]')?.innerText.replace(/\s+/g, ' ') ?? '');
  await page.keyboard.press('Escape');
  out.push('trainer tools: ' + tools);
  // Schedule holds 1-on-1 sessions and hours, so it stays with classes off (simplify, 2026-10-28) — only its Classes tab goes.
  out.push('trainer tools keep Schedule with classes off: ' + (/Schedule/.test(tools) && /Settings/.test(tools) ? 'yes' : 'MISSING'));
  await go('/trainer/schedule');
  const schedTabs = (await page.getByRole('tab').allInnerTexts()).map((x) => x.trim());
  out.push('…without its Classes tab: ' + (!schedTabs.includes('Classes') && schedTabs.length > 0 ? 'yes' : 'STILL SHOWN ' + JSON.stringify(schedTabs)));
  // Old room and message links land on Personal training (TrainerOldLink).
  for (const path of ['/trainer/rooms', '/trainer/messages']) {
    await go(path);
    out.push(path + ' lands on Personal training: ' + (/\/trainer\/(home\?view=pt|pt\/)/.test(page.url()) ? 'yes' : 'MISSING ' + page.url()));
  }
  return out.join('\n');
}
