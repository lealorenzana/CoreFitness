/**
 * The coach's guided setup (0144): one question at a time, every tap recorded,
 * the profile posted whole, an injury answered with a referral and never a
 * text box, nothing sent to the coach until the setup is finished (then exactly
 * one welcome), Skip hiding it for the visit, and Redo offered only once done.
 *
 * Setup copied from member-coach-check.js.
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
  const COACH_POSTS = [];
  const COACH = { gym_id: 'gym-1', allowed: true, reason: null, used_today: 3, daily_limit: 30,
    used_month: 40, monthly_limit: 1500, consent: true, onboarded: false };
  const SAVED = [];
  const FN = {
    shop_catalog: () => [
      { id: 'p1', name: 'Water 500ml', category: 'Drinks', description: null, price: 20, photo_url: null, availability: 'in_stock' },
      { id: 'p2', name: 'Whey scoop', category: 'Supplements', description: 'Chocolate', price: 60, photo_url: null, availability: 'low' },
      { id: 'p4', name: 'Pre-workout', category: 'Supplements', description: null, price: 80, photo_url: null, availability: 'sold_out' },
    ],
  };
  const RPC = {
    refund_quote: [{ percent: 70, amount: 1050, rule_label: 'Pro-rata for the 21 unused days of your term.', days_elapsed: 9,
      has_visited: true, paid_total: 1500, days_total: 30, days_unused: 21, prorata_percent: 70, floor_percent: 50, basis: 'prorata', fee_deducted: 0 }],
    gym_traffic: [1,2,3,4,5,6,0].flatMap((dow) => ['6am','9am','12pm','3pm','6pm','9pm'].map((band, k) =>
      ({ dow, band, visits: [8, 5, 2, 4, 14, 3][k] * 4, weeks: 4 }))),
    ai_coach_status: () => COACH,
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

    if (path.startsWith('/functions/v1/ai-coach')) {
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS' } });
      const posted = JSON.parse(req.postData() || '{}');
      // The readiness probe (an empty body) is answered as the deployed, configured function does.
      if (!posted.question) return route.fulfill({ status: 400, contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"reason":"bad_question"}' });
      COACH_POSTS.push(posted);
      return route.fulfill({ status: 200, contentType: 'text/event-stream',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: 'data: {"type":"text","text":"Brace like "}\n\ndata: {"type":"text","text":"you are about to be poked."}\n\ndata: {"type":"done"}\n\n' });
    }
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
          accent: 'violet', gym_count: 1 }] : []);
      }
      if (fn in FN) { const b = JSON.parse(req.postData() || '{}'); CALLS[fn] = b; return json(FN[fn](b)); }
      if (fn === 'save_ai_coach_profile') { const b = JSON.parse(req.postData() || '{}'); SAVED.push(b.p); COACH.onboarded = true; return json(null); }
      if (fn === 'set_ai_coach_consent') { const b = JSON.parse(req.postData() || '{}'); CALLS[fn] = b; COACH.consent = b.p_reads_data; return json(null); }
      const r = RPC[fn]; return json(typeof r === 'function' ? r() : fn in RPC ? r : null); }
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
  const go = async (p) => {
    await page.goto(`http://localhost:5173${p}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#boot', { state: 'detached', timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(1300);
  };
  const text = async () => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
  const tap = async (name) => { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(250); };

  await go('/member/chatbot');
  // Since the assistant redesign (2026-12-06) setup opens from this button rather than by itself.
  out.push('setup is offered while not set up: ' + (/Personalize training help/.test(await text()) ? 'yes' : 'MISSING'));
  await tap('Personalize training help');
  let t = await text();
  out.push('the first question shows: ' + (/Let's set you up\. What do you want most from training\?/.test(t) ? 'yes' : 'MISSING'));
  out.push('Skip for now is always there: ' + (/Skip for now/.test(t) ? 'yes' : 'MISSING'));
  out.push('no Redo while not set up: ' + (!/Redo my setup/.test(t) ? 'yes' : 'STILL SHOWN'));

  await tap('Build muscle');
  await tap('Over a year');
  await tap('4');
  await tap('60 min');
  out.push('Done waits for a choice: ' + (await page.getByRole('button', { name: 'Done', exact: true }).isDisabled() ? 'yes' : 'NO, enabled with nothing picked'));
  await tap('Dumbbells');
  await tap('Full gym');
  await tap('Done');
  const hintText = await text();
  await page.getByLabel("I'd rather avoid").fill('running');
  await page.screenshot({ path: 'shots/member-coach-setup.png' });
  await tap('Next');
  t = await text();
  out.push('the injury question shows: ' + (/Does anything hurt at the moment, or do you have an injury\?/.test(t) ? 'yes' : 'MISSING'));
  out.push('no text box for the injury: ' + (await page.getByLabel('Your question').count() === 1 && (await page.locator('input').count()) === 1 ? 'yes' : 'NO, an extra field'));
  out.push('nothing reached the function before the end: ' + (COACH_POSTS.length === 0 && SAVED.length === 0 ? 'yes' : 'NO'));
  await tap('Yes, something hurts');
  t = await text();
  out.push('the referral sentence shows: ' + (/please have a coach at the gym or a physiotherapist look at it first/.test(t) ? 'yes' : 'MISSING'));
  await page.waitForTimeout(2500);
  const p = SAVED[0];
  const eq = (p?.equipment ?? []).slice().sort().join(',');
  out.push('the profile was saved whole: ' + (SAVED.length === 1 && p.goal === 'muscle' && p.experience === 'experienced' && p.days_per_week === 4
    && p.minutes === 60 && eq === 'dumbbells,full_gym' && p.avoid === 'running' && p.likes === null && p.has_injury === true ? 'yes' : 'MISSING ' + JSON.stringify(SAVED)));
  out.push('exactly one message reached the coach, the welcome: ' + (COACH_POSTS.length === 1 && /finished setting up/.test(COACH_POSTS[0].question) ? 'yes' : 'NO ' + JSON.stringify(COACH_POSTS.map((c) => c.question))));
  t = await text();
  out.push('no bubble carries the question the member never typed: ' + (!/finished setting up/.test(t) ? 'yes' : 'STILL SHOWN'));
  out.push('the "Setup finished" note shows: ' + (/Setup finished/.test(t) ? 'yes' : 'MISSING'));
  out.push('the note is not a member bubble: ' + (await page.locator('p', { hasText: /^Setup finished$/ }).count() === 1 ? 'yes' : 'NO, not rendered as a note'));
  const convs = DB.assistant_conversations ?? [];
  out.push('the saved thread is titled "Coach setup": ' + (convs.length === 1 && convs[0].title === 'Coach setup' ? 'yes' : 'NO ' + JSON.stringify(convs.map((c) => c.title))));
  const rows = (DB.assistant_messages ?? []).filter((r) => r.role === 'user');
  out.push('the saved member row is "Setup finished", not the synthetic question: ' + (rows.length === 1 && rows[0].body === 'Setup finished' ? 'yes' : 'NO ' + JSON.stringify(rows.map((r) => r.body))));
  out.push('the "avoid" field points injuries at the next question: ' + (/Injuries: the next question covers that\./.test(hintText) ? 'yes' : 'MISSING'));
  out.push('the setup is gone once done: ' + (!/Skip for now/.test(t) ? 'yes' : 'STILL SHOWN'));
  out.push('Redo is offered once set up: ' + (/Redo my setup/.test(t) ? 'yes' : 'MISSING'));

  // Skip: hides the setup, and a question still goes to the coach.
  COACH.onboarded = false; COACH_POSTS.length = 0; SAVED.length = 0;
  await go('/member/chatbot');
  await tap('Personalize training help');
  out.push('the setup shows again for a member not set up: ' + (/Let's set you up/.test(await text()) ? 'yes' : 'MISSING'));
  await tap('Skip for now');
  t = await text();
  out.push('Skip hides the setup: ' + (!/Let's set you up/.test(t) && !/Skip for now/.test(t) ? 'yes' : 'STILL SHOWN'));
  await page.getByLabel('Your question').fill('How do I stay motivated on cold mornings?');
  await page.getByRole('button', { name: 'Send' }).click();
  await page.waitForTimeout(2000);
  out.push('a question still goes to the coach: ' + (COACH_POSTS.length === 1 && COACH_POSTS[0].question === 'How do I stay motivated on cold mornings?' && SAVED.length === 0 ? 'yes' : 'NO ' + COACH_POSTS.length));

  // Already set up: no setup, and Redo reopens it.
  COACH.onboarded = true;
  await go('/member/chatbot');
  t = await text();
  out.push('no setup when already set up: ' + (!/Let's set you up/.test(t) ? 'yes' : 'STILL SHOWN'));
  out.push('Redo my setup is offered: ' + (/Redo my setup/.test(t) ? 'yes' : 'MISSING'));
  await tap('Redo my setup');
  out.push('Redo reopens the questions: ' + (/Let's set you up/.test(await text()) ? 'yes' : 'MISSING'));
  return out.join('\n');
}
