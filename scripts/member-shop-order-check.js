/**
 * The member shop, ordering (0299): in pay mode a member adds products, sees the basket total, and checks out by the
 * gym's QR with a reference; only products and quantities are sent (the database prices them). Their open orders
 * show with a Cancel where allowed, and "Your coach recommends" shows the package coach's pick. Light and dark.
 * Since 2026-12-06 the shop is three screens: home (basket total, your orders stacked), the shelves (?view=browse)
 * and the basket (?view=basket). `globalThis.__accent` / `__mode` pick the theme for screenshots.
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
    localStorage.setItem('user', JSON.stringify({ id: 'm1', name: 'Lea Lorenzana', email: 'lea@corefitness-test.com', role: 'member' }));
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
      { id: 'p2', name: 'Whey scoop', category: 'Supplements', description: 'Chocolate', price: 60, photo_url: 'https://ifwxtekyjgeljerslnzr.supabase.co/storage/v1/object/public/media/gyms/g1/content/whey.jpg', availability: 'low' },
      { id: 'p4', name: 'Pre-workout', category: 'Supplements', description: null, price: 80, photo_url: null, availability: 'sold_out' },
    ],
  };
  const ORDERS = [
    { id: 'o1', status: 'reserved', pay_via: 'desk', method_label: null, reference: null, total: 40, hold_until: iso(1, 9, 0),
      created_at: iso(0, 8, 0), closed_at: null, close_note: null, items: [{ product_id: 'p1', name: 'Water 500ml', qty: 2, unit_price: 20, photo_url: null }] },
    { id: 'o2', status: 'picked_up', pay_via: 'transfer', method_label: 'GCash', reference: 'ABC123', total: 60, hold_until: null,
      created_at: iso(-3, 8, 0), closed_at: iso(-3, 9, 0), close_note: null, items: [{ product_id: 'p2', name: 'Whey scoop', qty: 1, unit_price: 60, photo_url: null }] },
    // Closed two minutes ago: the home still shows it (2026-12-06), the older ones live in Order history.
    { id: 'o6', status: 'declined', pay_via: 'transfer', method_label: 'GCash', reference: 'ZZ1', total: 800, hold_until: null,
      created_at: new Date(Date.now() - 600000).toISOString(), closed_at: new Date(Date.now() - 120000).toISOString(), close_note: 'try again',
      items: [{ product_id: 'p1', name: 'Water 500ml', qty: 1, unit_price: 20, photo_url: null }] },
    { id: 'o7', status: 'cancelled', pay_via: 'desk', method_label: null, reference: null, total: 120, hold_until: null,
      created_at: iso(-12, 8, 0), closed_at: iso(-12, 9, 0), close_note: null, items: [{ product_id: 'p2', name: 'Whey scoop', qty: 2, unit_price: 60, photo_url: null }] },
    { id: 'o8', status: 'picked_up', pay_via: 'desk', method_label: 'Cash', reference: null, total: 40, hold_until: null,
      created_at: iso(-40, 17, 0), closed_at: iso(-40, 18, 10), close_note: null, items: [{ product_id: 'p1', name: 'Water 500ml', qty: 2, unit_price: 20, photo_url: null }] },
  ];
  FN.place_shop_order = (b) => { ORDERS.unshift({ id: 'o9', status: 'pending_confirm', pay_via: 'transfer', method_label: 'GCash',
    reference: b.p_reference, total: 80, hold_until: null, created_at: new Date().toISOString(), closed_at: null, close_note: null,
    items: [{ product_id: 'p1', name: 'Water 500ml', qty: 4, unit_price: 20, photo_url: null }] }); return 'o9'; };
  FN.my_shop_orders = () => ORDERS;
  FN.cancel_shop_order = (b) => { const o = ORDERS.find((x) => x.id === b.p_order); if (o) o.status = 'cancelled'; return 'cancelled'; };
  DB.gym_payment_methods = [{ id: 'gm1', kind: 'gcash', label: 'GCash', account_name: 'Core Fitness', account_number: '09170000000',
    qr_image: null, instructions: null, sort_order: 0, active: true }];
  const RPC = {
    shop_settings: { on: true, mode: 'pay', hold_hours: 24, cancel_paid: false, coach_picks: true, paymongo: false, transfer: true },
    my_coach_picks: [{ product_id: 'p2', note: 'After leg day', coach: 'Tom Reyes' }],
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

  const PHOTO = Buffer.from(await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 600; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 600);
    x.fillStyle = '#3b2a20'; x.beginPath(); x.roundRect(170, 190, 260, 330, 36); x.fill();
    x.fillStyle = '#d9a441'; x.beginPath(); x.roundRect(150, 140, 300, 70, 20); x.fill();
    x.fillStyle = '#f4efe6'; x.fillRect(170, 300, 260, 110);
    x.fillStyle = '#3b2a20'; x.font = 'bold 44px sans-serif'; x.textAlign = 'center'; x.fillText('WHEY', 300, 370);
    return c.toDataURL('image/png').split(',')[1];
  }), 'base64');
  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const path = qi === -1 ? after : after.slice(0, qi);
    // A product photo: a drawn square tub on white, the shape admin now uploads, so the photo side shows something real.
    if (path.startsWith('/storage/v1/object/public/')) return route.fulfill({ status: 200, contentType: 'image/png', body: PHOTO });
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
        return json(me ? [{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab',
          role: me.role, status: me.status, lock_reason: null, short_name: null, logo_url: null,
          accent: globalThis.__accent || 'violet', gym_count: 1 }] : []);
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


  const MODE = globalThis.__mode || 'dark';
  const TAG = (globalThis.__accent || 'violet') + '-' + MODE;
  await page.emulateMedia({ colorScheme: MODE });
  await go('/member/shop');
  let t = await text();
  out.push('pay mode says so: ' + (/Pay in the app, pick it up at the desk/.test(t) ? 'yes' : 'MISSING'));
  out.push('your open order: ' + (/Your orders/.test(t) && /2 × Water 500ml/.test(t) && /Held until/.test(t) ? 'shown' : 'MISSING'));
  out.push('an order closed minutes ago stays on the home: ' + (/Just now/.test(t) && /Not taken/.test(t) && /try again/.test(t) ? 'yes' : 'MISSING'));
  out.push('…and older ones leave it: ' + (!/Picked up/.test(t) && !/Whey scoop/.test(t) ? 'yes' : 'MISSING'));
  out.push('Order history is at the foot, with the count: ' + (/Order history 4 earlier orders/.test(t) ? 'yes' : 'MISSING ' + (t.match(/Order history.{0,30}/) || [''])[0]));
  out.push('no dash in the words: ' + (/[—–]/.test(t) ? 'MISSING ' + (t.match(/.{20}[—–].{20}/) || [''])[0] : 'yes'));
  await page.screenshot({ path: `shots/member-shop-home-${TAG}.png` });

  await page.locator('[data-shop-cat]').first().click();
  await page.waitForTimeout(600);
  t = await text();
  out.push('your coach recommends: ' + (/Your coach recommends/.test(t) && /After leg day/.test(t) && /Tom Reyes, your coach/.test(t) ? 'shown' : 'MISSING'));
  out.push('a sold out product has no Add: ' + ((await page.locator('[data-shop-add="Pre-workout"]').count()) === 0 ? 'yes' : 'MISSING'));
  out.push('no dash on the shelves: ' + (/[—–]/.test(t) ? 'MISSING' : 'yes'));
  await page.screenshot({ path: `shots/member-shop-browse-${TAG}.png` });
  await page.evaluate(() => document.querySelector('main')?.scrollBy(0, 420));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `shots/member-shop-browse-scrolled-${TAG}.png` });
  await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = m.scrollHeight; });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `shots/member-shop-browse-bottom-${TAG}.png` });
  await page.evaluate(() => document.querySelector('main')?.scrollTo(0, 0));

  await page.locator('[data-shop-add="Water 500ml"]').first().click();
  await page.getByRole('button', { name: 'One more Water 500ml' }).first().click();
  await page.getByRole('button', { name: 'One more Water 500ml' }).first().click();
  await page.getByRole('button', { name: 'One more Water 500ml' }).first().click();
  t = await text();
  out.push('the basket adds up: ' + (/4 items · ₱80/.test(t) ? 'yes' : 'MISSING ' + (t.match(/\d+ items? · ₱\d+/) || [''])[0]));
  await page.locator('[data-shop-basket]').getByRole('button', { name: 'Checkout' }).click();
  await page.waitForTimeout(600);
  t = await text();
  out.push('checkout shows the total and the gym QR: ' + (/Total/i.test(t) && /₱80/.test(t) && /GCash/.test(t) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: `shots/member-shop-basket-${TAG}.png` });
  await page.locator('[data-shop-checkout] input').first().fill('REF778899');
  out.push('no dash in the checkout: ' + (/[—–]/.test(await text()) ? 'MISSING' : 'yes'));
  await page.locator('[data-pay-go]').click();
  await page.waitForTimeout(900);
  const sent = CALLS.place_shop_order || {};
  out.push('sends products and quantities, never a price: ' + (sent.p_pay === 'transfer' && sent.p_reference === 'REF778899'
    && JSON.stringify(sent.p_items) === JSON.stringify([{ product_id: 'p1', qty: 4 }]) ? 'yes' : 'MISSING ' + JSON.stringify(sent)));
  t = await text();
  out.push('the new order waits for the desk: ' + (/The desk is checking it/.test(t) && !/4 items · ₱80/.test(t) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: `shots/member-shop-home-after-${TAG}.png` });
  // The new order is in front; the held one peeks behind it until tapped.
  await page.getByRole('button', { name: 'Show 2 × Water 500ml' }).click();
  await page.getByRole('button', { name: 'Cancel', exact: true }).first().click();
  await page.waitForTimeout(700);
  out.push('a held order can be cancelled: ' + (CALLS.cancel_shop_order?.p_order === 'o1' ? 'yes' : 'MISSING'));

  // Order history (2026-12-06): every closed order, laid out like Your sessions → Past.
  await page.evaluate(() => { const m = document.querySelector('main'); if (m) m.scrollTop = m.scrollHeight; });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `shots/member-shop-home-foot-${TAG}.png` });
  await page.locator('[data-shop-history-link]').click();
  await page.waitForTimeout(900);
  t = await text();
  out.push('the history opens on its own page: ' + (/\/member\/shop\/orders/.test(page.url()) && /Order history/.test(t) ? 'yes' : 'MISSING ' + page.url()));
  const rows = await page.locator('[data-shop-history-order]').count();
  out.push('it lists every closed order, newest first, by month: ' + (rows === 5 && (await page.locator('.sessions-month-heading').count()) >= 2 ? 'yes' : 'MISSING ' + rows));
  out.push('picked up is counted from real orders: ' + (/₱100 picked up/.test(t) ? 'yes' : 'MISSING ' + (t.match(/₱\d+ picked up/) || [''])[0]));
  out.push('the reason from the desk is shown: ' + (/"try again"/.test(t) ? 'yes' : 'MISSING'));
  out.push('no dash in the history: ' + (/[—–]/.test(t) ? 'MISSING' : 'yes'));
  await page.screenshot({ path: `shots/member-shop-history-${TAG}.png` });
  await page.getByRole('tab', { name: /Picked up/ }).click();
  await page.waitForTimeout(400);
  out.push('the Picked up tab filters: ' + ((await page.locator('[data-shop-history-order]').count()) === 2 ? 'yes' : 'MISSING'));

  return out.join('\n');
}
