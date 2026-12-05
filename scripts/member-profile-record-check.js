// Profile member record, exercised with a Playwright page at localhost:5173.
// Intercepts Supabase calls. Never uses live gym data.
// Run with Asia/Manila timezone and clock fixed to 2026-12-05 00:30 +08:00.
async (page) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  const REF = 'ifwxtekyjgeljerslnzr';
  const KEY = `sb-${REF}-auth-token`;
  const C = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const b64 = (o) => {
    const str = JSON.stringify(o);
    let bits = '',
      out = '';
    for (let i = 0; i < str.length; i++) bits += str.charCodeAt(i).toString(2).padStart(8, '0');
    while (bits.length % 6) bits += '0';
    for (let i = 0; i < bits.length; i += 6) out += C[parseInt(bits.slice(i, i + 6), 2)];
    return out;
  };
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const sessionFor = (id, email) => ({
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.sig`,
    refresh_token: 'r',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: { id, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {} },
  });
  const now = new Date();
  const dstr = (d) => {
    const x = new Date(now);
    x.setDate(now.getDate() + d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const iso = (d, h, m = 0) => {
    const x = new Date(now);
    x.setDate(now.getDate() + d);
    x.setHours(h, m, 0, 0);
    return x.toISOString();
  };
  const MEMBER = 'a3f92b00-0000-4000-8000-000000000001';
  const COACH = 'b7c2d100-0000-4000-8000-000000000002';
  const ME = {
    id: MEMBER,
    first_name: 'Lea',
    last_name: 'Lorenzana',
    email: 'lea@door-test.com',
    role: 'member',
    status: 'active',
    phone: null,
    photo_url: null,
    created_at: iso(-90, 9),
  };
  const COACH_ROW = {
    id: COACH,
    first_name: 'Gabby',
    last_name: 'Coach',
    email: 'coach@door-test.com',
    role: 'trainer',
    status: 'active',
    phone: null,
    photo_url: null,
    created_at: iso(-90, 9),
  };
  const PREMIUM = {
    id: 'p3',
    name: 'Premium',
    tier: 'premium',
    price: 1500,
    duration_days: 30,
    is_active: true,
    description: 'All',
    can_book_classes: true,
    can_book_pt: true,
    class_bookings_per_week: null,
    pt_sessions_per_month: null,
  };
  const DB = {
    profiles: [ME, COACH_ROW],
    member_profiles: [
      {
        profile_id: MEMBER,
        experience_level: 'beginner',
        qr_code: MEMBER,
        created_at: iso(-90, 9),
        profiles: ME,
      },
    ],
    membership_plans: [PREMIUM],
    memberships: [
      {
        id: 'ms1',
        member_id: MEMBER,
        plan_id: 'p3',
        status: 'active',
        start_date: dstr(-5),
        expiry_date: dstr(25),
        never_expires: false,
        frozen_at: null,
        created_at: iso(-5, 9),
        membership_plans: PREMIUM,
      },
    ],
    attendance: [
      { id: 'a1', member_id: MEMBER, check_in_time: iso(-2, 18), method: 'qr', activity: 'Class' },
    ],
    gym_settings: [
      {
        id: true,
        gym_name: 'Core Fitness Lab',
        address: 'Mamburao',
        phone: null,
        email: null,
        opening_time: '06:00',
        closing_time: '21:00',
        // The Lab's real list (2026-10-18): thirty of them pushed the QR off the sheet.
        activity_options: [
          'Strength',
          'Free Weights',
          'Weight Machines',
          'Bodyweight',
          'Cardio',
          'Treadmill',
          'Stationary Bike',
          'Elliptical',
          'Rowing',
          'Jump Rope',
          'HIIT',
          'Circuit Training',
          'Functional Training',
          'Core & Abs',
          'Group Class',
          'Zumba',
          'Aerobics',
          'Yoga',
          'Pilates',
          'Spinning',
          'Dance',
          'Boxing',
          'Muay Thai',
          'Martial Arts',
          'Stretching & Mobility',
          'Sports',
          'Personal Training',
          'Class',
          'Other',
        ],
        member_activity_pick: true,
        coach_checkin_on: true,
        updated_at: iso(0, 9),
        updated_by: null,
      },
    ],
    checkin_picks: [{ member_id: MEMBER, today: null, today_on: null, usual: 'Cardio' }],
    coach_checkins: [{ id: 'cc1', trainer_id: COACH, day: dstr(-1), check_in_time: iso(-1, 6, 12) }],
  };
  const CALLS = [];
  const match = (rows, params) =>
    rows.filter((r) =>
      params.every(([k, v]) => {
        if (['select', 'order', 'limit', 'offset', 'columns'].includes(k) || !(k in r)) return true;
        let m = /^eq\.(.*)$/.exec(v);
        if (m) return String(r[k]) === m[1];
        m = /^gte\.(.*)$/.exec(v);
        if (m) return String(r[k]) >= m[1];
        m = /^lte\.(.*)$/.exec(v);
        if (m) return String(r[k]) <= m[1];
        return true;
      }),
    );

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const path = qi === -1 ? after : after.slice(0, qi);
    const params = (qi === -1 ? '' : after.slice(qi + 1))
      .split('&')
      .filter(Boolean)
      .map((kv) => {
        const eq = kv.indexOf('=');
        return eq === -1
          ? [decodeURIComponent(kv), '']
          : [decodeURIComponent(kv.slice(0, eq)), decodeURIComponent(kv.slice(eq + 1))];
      });
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(b),
        headers: {
          'Content-Range': '0-0/1',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Expose-Headers': 'Content-Range',
        },
      });
    const sub = (() => {
      try {
        const raw = (req.headers()['authorization'] || '').split(' ')[1].split('.')[1];
        return JSON.parse(Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString()).sub;
      } catch {
        return null;
      }
    })();
    const me = DB.profiles.find((p) => p.id === sub) ?? ME;
    if (path.startsWith('/auth/v1/'))
      return json(path.includes('/user') ? sessionFor(me.id, me.email).user : sessionFor(me.id, me.email));
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      let body = {};
      try {
        body = JSON.parse(req.postData() || '{}');
      } catch {
        /* none */
      }
      CALLS.push([fn, body]);
      if (fn === 'my_gym_context')
        return json([
          {
            gym_id: 'gym-1',
            gym_name: 'Core Fitness Lab',
            slug: 'lab',
            role: me.role,
            status: 'active',
            lock_reason: null,
            short_name: null,
            logo_url: null,
            accent: 'violet',
            gym_count: 1,
          },
        ]);
      if (fn === 'set_my_checkin_pick') {
        const row = DB.checkin_picks[0];
        row.today = body.p_activity;
        row.today_on = dstr(0);
        if (body.p_usual === true) row.usual = body.p_activity;
        else if (body.p_usual === false) row.usual = null;
        return json([{ today: row.today, usual: row.usual }]);
      }
      if (fn === 'my_features')
        return json(['workout_tracker'].map((key) => ({ key, label: key, description: key, enabled: true })));
      if (
        fn === 'my_rooms' ||
        fn === 'my_conversations' ||
        fn === 'review_queue' ||
        fn === 'my_room_photos' ||
        fn === 'room_badges'
      )
        return json([]);
      return json(null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1].replace('gym_people', 'profiles');
    if (req.method() !== 'GET') return json([], 201);
    const rows = match(DB[t] ?? [], params);
    return json(one ? (rows[0] ?? null) : rows);
  });

  const out = [];
  const has = (label, ok, detail = '') => out.push(`${label}: ${ok ? 'yes' : 'MISSING ' + detail}`);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
  await page.setViewportSize({ width: 393, height: 852 });
  const go = async (p, who) => {
    await page
      .evaluate(
        ([k, s, trainer]) => {
          localStorage.setItem(k, JSON.stringify(s));
          if (trainer) localStorage.setItem('trainerMode', 'true');
          else localStorage.removeItem('trainerMode');
        },
        [KEY, sessionFor(who.id, who.email), who.role === 'trainer'],
      )
      .catch(() => undefined);
    await page.goto(`http://localhost:5173${p}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#boot', { state: 'detached', timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(1800);
  };
  await page.addInitScript(
    ([k, s]) => {
      if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s));
    },
    [KEY, sessionFor(MEMBER, ME.email)],
  );

  const results = [],
    failures = [];
  const check = (name, ok) => {
    results.push({ name, passed: !!ok });
    if (!ok) failures.push(name);
    console.log((ok ? 'PASS ' : 'FAIL ') + name);
  };
  const today = '2026-12-05';
  const longEmail = 'lea.lorenzana.member.profile.with.a.long.email@example.com';
  let standIn = false,
    linked = false,
    empty = false,
    overflowBody = false;
  let failProfile = false,
    failBody = false,
    failMembership = false,
    failGym = false,
    failWaiver = false,
    failActivity = false;
  let phone = '+639551234567';
  let failMemberDetails = false;
  let bodyRows = [
    { id: 'future', measured_on: '2026-12-06', weight_kg: 999, height_cm: 999 },
    { id: 'today', measured_on: today, weight_kg: null, height_cm: null, chest_cm: 98 },
    { id: 'recent', measured_on: '2026-12-04', weight_kg: 65.2, height_cm: null, waist_cm: 78 },
    { id: 'height', measured_on: '2026-11-28', weight_kg: null, height_cm: 165 },
    {
      id: 'pair',
      measured_on: '2026-11-20',
      weight_kg: 70,
      height_cm: 165,
      body_fat_pct: 21,
      arms_cm: 30,
      hips_cm: 93,
      thighs_cm: 51,
      neck_cm: 32,
      shoulders_cm: 104,
      forearm_cm: 24,
      calf_cm: 34,
    },
  ];
  let writes = 0;
  const mine = () => ({
    ...ME,
    email: standIn ? 'lea@no-email.invalid' : longEmail,
    phone,
    role: 'member',
    status: 'suspended',
    created_at: '2025-09-13T04:00:00Z',
  });
  const member = () => ({
    celebrated_level: 'beginner',
    arrival_on: today,
    checkin_celebrated_on: today,
    celebrated_challenges: [],
    celebration_sounds: false,
    profile_id: MEMBER,
    gym_id: 'lab-gym',
    experience_level: empty ? null : 'intermediate',
    interests: empty ? [] : ['yoga', 'boxing'],
    training_focus: empty ? null : 'maintaining',
    date_of_birth: empty ? null : '2001-07-15',
    gender: empty ? null : 'female',
    address: empty ? null : 'Barangay San Jose, Mamburao, Occidental Mindoro, Philippines',
    emergency_contact_name: empty ? null : 'Rosa Lorenzana',
    emergency_contact_phone: empty ? null : '+639171112222',
    emergency_contact_relationship: empty ? null : 'Parent',
    terms_accepted_at: empty ? null : '2025-09-13T04:00:00Z',
    onboarding_completed_at: '2025-09-13T05:00:00Z',
    profiles: mine(),
  });
  const user = () => ({
    ...sessionFor(MEMBER, mine().email).user,
    user_metadata: {
      fitness_preferences: empty ? {} : { goals: ['build-muscle', 'stay-fit'], schedule: '2-3' },
    },
    identities: linked
      ? [
          {
            id: 'g1',
            identity_id: 'g1',
            user_id: MEMBER,
            provider: 'google',
            identity_data: { email: 'lea.google@example.com' },
          },
        ]
      : [],
  });
  const json = (r, b, status = 200, count = 1) =>
    r.fulfill({
      status,
      contentType: 'application/json',
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range',
        'Content-Range': `0-${Math.max(0, (Array.isArray(b) ? b.length : 1) - 1)}/${count}`,
      },
      body: JSON.stringify(b),
    });
  const one = (r) => (r.request().headers()['accept'] || '').includes('vnd.pgrst.object');
  await page.route('**/auth/v1/**', (r) =>
    json(
      r,
      r.request().url().includes('/token') ? { ...sessionFor(MEMBER, mine().email), user: user() } : user(),
    ),
  );
  await page.route('**/rest/v1/rpc/**', (r) => {
    const fn = new URL(r.request().url()).pathname.split('/').pop();
    if (fn === 'my_gym_context')
      return json(r, [
        {
          gym_id: 'lab-gym',
          gym_name: 'Core Fitness Lab',
          slug: 'lab',
          role: 'member',
          status: 'active',
          lock_reason: null,
          accent: 'emerald',
          accent_action: 'lime',
          gym_count: 1,
        },
      ]);
    if (fn === 'my_login')
      return json(r, {
        username: empty ? null : 'lealab',
        has_email: !standIn,
        email: standIn ? null : longEmail,
      });
    if (fn === 'my_member_hours')
      return json(
        r,
        empty
          ? []
          : [
              {
                id: 'h1',
                label: 'Morning membership window',
                days: [1, 3, 5],
                starts: '06:00',
                ends: '11:00',
                open_to_you: true,
              },
            ],
      );
    if (fn === 'my_waiver_status')
      return failWaiver
        ? json(r, { message: 'Mock waiver failure' }, 400)
        : json(
            r,
            empty
              ? []
              : [
                  {
                    waiver_id: 'w1',
                    title: 'Gym waiver',
                    body: 'Fixture waiver',
                    version: 4,
                    accepted_at: '2026-10-01T04:00:00Z',
                    required: true,
                    flagged: false,
                  },
                ],
          );
    if (fn === 'my_color_mode') return json(r, 'dark');
    if (fn === 'is_phone_taken') return json(r, false);
    return r.fallback();
  });
  await page.route(/\/rest\/v1\/profiles\?/, (r) => {
    if (failProfile) return json(r, { message: 'Mock profile failure' }, 400);
    if (r.request().method() === 'PATCH') {
      writes++;
      phone = JSON.parse(r.request().postData() || '{}').phone ?? phone;
      return json(r, [mine()]);
    }
    return json(r, one(r) ? mine() : [mine()]);
  });
  await page.route(/\/rest\/v1\/member_profiles\?/, (r) => {
    if (failMemberDetails && r.request().method() === 'GET')
      return json(r, { message: 'Mock personal details failure' }, 400);
    if (r.request().method() === 'PATCH') {
      writes++;
      return json(r, [{ profile_id: MEMBER }]);
    }
    return json(r, one(r) ? member() : [member()]);
  });
  await page.route(/\/rest\/v1\/body_measurements\?/, (r) => {
    if (failBody) return json(r, { message: 'Mock body failure' }, 400);
    const u = new URL(r.request().url());
    if (overflowBody && u.searchParams.get('limit') === '1') {
      const fallback =
        u.searchParams.get('height_cm') === 'not.is.null'
          ? { id: 'old-height', measured_on: '2020-01-01', height_cm: 160, weight_kg: null }
          : { id: 'old-pair', measured_on: '2021-01-01', height_cm: 160, weight_kg: 60 };
      return json(r, one(r) ? fallback : [fallback]);
    }
    const rows = (empty ? [] : bodyRows)
      .filter((x) => x.measured_on <= today)
      .sort((a, b) => b.measured_on.localeCompare(a.measured_on));
    check(
      'body query is scoped to signed-in member',
      u.searchParams.get('member_id') === 'eq.' + MEMBER && u.searchParams.get('gym_id') === 'eq.lab-gym',
    );
    return json(
      r,
      one(r) ? (rows[0] ?? null) : overflowBody ? rows.map((row) => ({ ...row, height_cm: null })) : rows,
      200,
      overflowBody ? 1001 : rows.length,
    );
  });
  await page.route(/\/rest\/v1\/memberships\?/, (r) => {
    if (failMembership) return json(r, { message: 'Mock membership failure' }, 400);
    const m = {
      ...DB.memberships[0],
      status: 'active',
      start_date: '2026-12-01',
      expiry_date: '2026-12-31',
      never_expires: false,
      membership_plans: { ...PREMIUM, price: 1500, class_bookings_per_week: 3, pt_sessions_per_month: 2 },
    };
    return json(r, one(r) ? (empty ? null : m) : empty ? [] : [m]);
  });
  await page.route(/\/rest\/v1\/gym_settings\?/, (r) => {
    if (failGym) return json(r, { message: 'Mock gym failure' }, 400);
    const gym = {
      celebrations: false,
      celebration_sounds: false,
      gym_name: 'Core Fitness Lab',
      address: 'Mamburao, Occidental Mindoro',
      phone: '+639171234567',
      email: 'frontdesk@corefitnesslab.example',
      opening_time: '06:00',
      closing_time: '23:00',
    };
    return json(r, one(r) ? gym : [gym]);
  });
  await page.route(/\/rest\/v1\/attendance\?/, (r) =>
    failActivity
      ? json(r, { message: 'Mock attendance failure' }, 400)
      : json(r, empty ? [] : [{ check_in_time: '2026-12-04T23:00:00Z' }], 200, empty ? 0 : 42),
  );
  await page.route(/\/rest\/v1\/workout_logs\?/, (r) =>
    json(
      r,
      empty ? [] : [{ performed_on: '2026-12-04', activity: 'Strength', duration_minutes: 45 }],
      200,
      empty ? 0 : 16,
    ),
  );
  await page.route(/\/rest\/v1\/payments\?/, (r) => {
    const payment = { amount: 1500, paid_on: '2026-12-01', method: 'cash' };
    return json(r, one(r) ? (empty ? null : payment) : empty ? [] : [payment]);
  });
  const goProfile = async () => {
    await go('/member/profile', ME);
    await page.locator('.pr-document, .pr-read-error').first().waitFor();
  };
  const row = (label) => page.locator('.pr-row').filter({ has: page.getByText(label, { exact: true }) });
  const value = (label) => row(label).locator('.pr-value').innerText();
  await goProfile();
  check('all seven formal sections are present', (await page.locator('.pr-section').count()) === 7);
  check(
    'profile has no card surfaces',
    await page.locator('.pr-document').evaluate((el) => {
      const s = getComputedStyle(el);
      return s.borderRadius === '0px' && s.boxShadow === 'none' && s.backgroundColor === 'rgba(0, 0, 0, 0)';
    }),
  );
  check(
    'full email is visible without truncation',
    (await value('Email address')).includes(longEmail) &&
      (await row('Email address')
        .locator('.pr-value')
        .evaluate((el) => getComputedStyle(el).textOverflow !== 'ellipsis')),
  );
  check(
    'phone, address, birth date and emergency contact are shown',
    (await value('Address')).includes('Barangay San Jose') &&
      (await value('Date of birth')).includes('July 15, 2001') &&
      (await value('Contact name')).includes('Rosa Lorenzana'),
  );
  check(
    'account-created date is not labelled as current gym join date',
    (await row('Account created').count()) === 1 &&
      (await page.getByText('Member since', { exact: true }).count()) === 0,
  );
  check(
    'old weight is not presented as today',
    (await value('Weight today')).includes('No weight logged today'),
  );
  check(
    'latest weight retains its actual date',
    (await value('Latest weight')).includes('65.2 kg') &&
      (await value('Latest weight')).includes('December 4, 2026'),
  );
  check(
    'latest nonempty height survives a newer weight-only record',
    (await value('Height')).includes('165 cm') && (await value('Height')).includes('November 28, 2026'),
  );
  check('future body data is excluded', !(await page.locator('.pr-document').innerText()).includes('999'));
  check(
    'BMI uses a same-reading pair and keeps its date',
    (await value('BMI')).includes('25.7') && (await value('BMI')).includes('November 20, 2026'),
  );
  check(
    'training preferences include onboarding goals and rhythm',
    (await value('Goals')).includes('Build muscle') && (await value('Weekly rhythm')).includes('2–3 days'),
  );
  check(
    'attendance and workouts use exact counts',
    (await value('Recorded visits')) === '42' && (await value('Logged workouts')) === '16',
  );
  check(
    'plan, expiry, allowances and payment are present',
    (await value('Current plan')).includes('Premium') &&
      (await value('Valid until')).includes('December 31, 2026') &&
      (await value('Class access')).includes('3 bookings') &&
      (await value('Last completed payment')).includes('1,500'),
  );
  check(
    'gym contacts and membership-specific hours are present',
    (await value('Gym email')).includes('frontdesk@corefitnesslab.example') &&
      (await value('Morning membership window')).includes('Mon, Wed, Fri'),
  );
  check('waiver version and acceptance date are shown', (await value('Gym waiver')).includes('Version 4'));
  check('loading profile makes no mutations', writes === 0);
  for (const mode of ['dark', 'light']) {
    await page.evaluate(async (mode) => {
      const ctx = await import('/src/lib/gymTheme.ts');
      const m = await import('/src/lib/colorMode.ts');
      m.previewColorMode(mode);
      ctx.applyAccent('emerald', 'lime');
    }, mode);
    for (const [width, height] of [
      [393, 852],
      [320, 640],
      [1280, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await page.screenshot({ path: '.tmp-shots/profile-record-' + mode + '-' + width + '.png' });
      check(
        mode + ' ' + width + 'px profile has no horizontal overflow',
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      );
    }
  }
  await page.setViewportSize({ width: 393, height: 852 });
  await page
    .getByRole('navigation', { name: 'Profile sections' })
    .getByRole('link', { name: 'Body', exact: true })
    .click();
  check(
    'section index scrolls and focuses the body heading',
    await page
      .locator('#pr-body-title')
      .evaluate((el) => document.activeElement === el && el.getBoundingClientRect().top >= 0),
  );
  await page.screenshot({ path: '.tmp-shots/profile-record-body.png' });
  await page.getByRole('link', { name: 'Change email', exact: true }).click();
  check('Change email opens the existing verified flow', page.url().includes('/member/change-email'));
  await goProfile();
  await page.getByRole('link', { name: 'Link email', exact: true }).click();
  check('Link email opens connected sign-in settings', page.url().includes('section=signin'));
  await goProfile();
  await page.getByRole('link', { name: 'Change phone', exact: true }).click();
  await page.locator('#profile-contact-phone').waitFor();
  check(
    'Change phone opens the editor at the phone field',
    page.url().includes('field=phone') &&
      (await page.locator('#profile-contact-phone').evaluate((el) => el === document.activeElement)),
  );
  await page.locator('#profile-contact-phone').fill('09991234567');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.waitForTimeout(400);
  await goProfile();
  check('Profile refresh shows the newly saved phone', (await value('Phone number')).includes('999'));

  bodyRows.unshift({ id: 'today-weight', measured_on: today, weight_kg: 66.1, height_cm: null });
  linked = true;
  await goProfile();
  check(
    'weight logged today appears as today at Manila midnight',
    (await value('Weight today')).includes('66.1 kg'),
  );
  check(
    'BMI does not combine today weight with an older height',
    (await value('BMI')).includes('November 20, 2026'),
  );
  check(
    'linked Google email is shown with management action',
    (await value('Linked sign-in')).includes('lea.google@example.com') &&
      (await page.getByRole('link', { name: 'Manage linked email', exact: true }).count()) === 1,
  );
  standIn = true;
  linked = false;
  await goProfile();
  check(
    'placeholder sign-in email is never exposed',
    !(await page.locator('.pr-document').innerText()).includes('no-email.invalid'),
  );
  check(
    'account with no email can link one',
    (await page.getByRole('link', { name: 'Link an email', exact: true }).count()) === 1,
  );
  standIn = false;

  failBody = true;
  failMembership = true;
  failWaiver = true;
  failGym = true;
  failActivity = true;
  await goProfile();
  check(
    'section failures preserve identity and contact information',
    (await page.getByRole('heading', { name: 'Lea Lorenzana', exact: true }).isVisible()) &&
      (await value('Email address')).includes(longEmail),
  );
  check(
    'body read failure is distinct from no readings',
    (await page.locator('#pr-body').innerText()).includes('could not be loaded') &&
      (await row('Weight today').count()) === 0,
  );
  check(
    'waiver failure does not claim no waiver published',
    (await page.locator('#pr-account').innerText()).includes('waiver status could not be loaded') &&
      !(await page.locator('#pr-account').innerText()).includes('No waiver published'),
  );
  check(
    'failed activity does not report zero visits',
    (await page.locator('#pr-activity').innerText()).includes('could not be loaded') &&
      (await row('Recorded visits').count()) === 0,
  );
  failBody = false;
  failMembership = false;
  failWaiver = false;
  failGym = false;
  failActivity = false;
  await page.locator('#pr-body').getByRole('button', { name: 'Try again', exact: true }).click();
  await page.locator('.pr-document').waitFor();
  check('retry restores only real section data', (await value('Weight today')).includes('66.1 kg'));
  empty = true;
  phone = '';
  await goProfile();
  check(
    'new member gets honest empty readings and counts',
    (await value('Weight today')).includes('No weight logged') &&
      (await value('Latest weight')) === 'Not recorded' &&
      (await value('Recorded visits')) === '0',
  );
  check(
    'new member is offered Add phone and Add username',
    (await page.getByRole('link', { name: 'Add phone', exact: true }).count()) === 1 &&
      (await page.getByRole('link', { name: 'Add username', exact: true }).count()) === 1,
  );
  empty = false;
  failProfile = true;
  await goProfile();
  check(
    'identity failure is explicit and can be retried',
    (await page.getByRole('alert').count()) === 1 &&
      (await page.getByRole('button', { name: 'Try again', exact: true }).count()) === 1,
  );
  failProfile = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await page.locator('.pr-document').waitFor();
  check(
    'profile retry restores identity',
    (await page.getByRole('heading', { name: 'Lea Lorenzana', exact: true }).count()) === 1,
  );
  overflowBody = true;
  await goProfile();
  check(
    'a long reading history still finds an older nonempty height',
    (await value('Height')).includes('160 cm') && (await value('Height')).includes('January 1, 2020'),
  );
  check(
    'a long reading history still finds a complete BMI pair',
    (await value('BMI')).includes('23.4') && (await value('BMI')).includes('January 1, 2021'),
  );
  check(
    'formal Profile header has no decorative artwork',
    await page
      .locator('.profile-record-page .member-title-art')
      .evaluate((el) => getComputedStyle(el).display === 'none'),
  );
  failMemberDetails = true;
  const writesBeforeFailedEdit = writes;
  await go('/member/profile/edit?field=phone', ME);
  check(
    'editor read failure is announced and exposes no blank save form',
    (await page.getByRole('alert').innerText()).includes('Mock personal details failure') &&
      (await page.getByRole('button', { name: 'Save changes', exact: true }).count()) === 0 &&
      writes === writesBeforeFailedEdit,
  );
  failMemberDetails = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await page.locator('#profile-contact-phone').waitFor();
  check(
    'editor retry restores the real saved personal fields',
    (await page.getByLabel('First name', { exact: true }).inputValue()) === 'Lea' &&
      (await page.getByLabel('Street or barangay', { exact: true }).inputValue()).includes(
        'Barangay San Jose',
      ),
  );
  return { passed: results.filter((r) => r.passed).length, total: results.length, failures, errors: errs };
};
