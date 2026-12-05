// Member onboarding. Run with a Playwright page against localhost:5173.
// All Supabase requests are intercepted; no live gym data is used.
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
  let metadata = { signup_goal: 'build-muscle', signup_experience: 'beginner' };
  let member = { profile_id: MEMBER, experience_level: null, interests: [], onboarding_completed_at: null };
  let missingRow = false,
    failLoad = false,
    failMeta = false,
    failMember = false,
    zeroRows = false,
    failPhoto = false;
  let gymStatus = 'active',
    gymId = 'lab-gym',
    activeUserId = MEMBER;
  let savedPhoto = null;
  let metaWrites = 0,
    memberWrites = 0,
    photoWrites = 0,
    completedWrites = 0;
  const user = () => ({ ...sessionFor(activeUserId, ME.email).user, user_metadata: metadata });
  const json = (r, body, status = 200) =>
    r.fulfill({
      status,
      contentType: 'application/json',
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Expose-Headers': 'Content-Range',
        'Content-Range': '0-0/1',
      },
      body: JSON.stringify(body),
    });
  await page.route('**/auth/v1/**', async (r) => {
    if (r.request().method() === 'PUT') {
      metaWrites++;
      if (failMeta) return json(r, { msg: 'Mock preference save failed' }, 400);
      const patch = JSON.parse(r.request().postData() || '{}').data || {};
      metadata = { ...metadata, ...patch };
    }
    if (r.request().url().includes('/logout')) return json(r, {});
    return json(
      r,
      r.request().url().includes('/token') ? { ...sessionFor(activeUserId, ME.email), user: user() } : user(),
    );
  });
  await page.route('**/rest/v1/rpc/**', (r) => {
    const fn = new URL(r.request().url()).pathname.split('/').pop();
    if (fn === 'my_gym_context')
      return json(r, [
        {
          gym_id: gymId,
          gym_name: 'Core Fitness Lab',
          slug: 'lab',
          role: 'member',
          status: gymStatus,
          lock_reason: null,
          accent: 'emerald',
          accent_action: 'lime',
          gym_count: 1,
        },
      ]);
    if (fn === 'my_color_mode') return json(r, 'dark');
    return r.fallback();
  });
  await page.route(/\/rest\/v1\/profiles\?/, (r) => {
    if (failLoad && r.request().method() === 'GET')
      return json(r, { message: 'Mock profile read failed' }, 500);
    if (r.request().method() === 'PATCH') {
      savedPhoto = JSON.parse(r.request().postData() || '{}').photo_url ?? savedPhoto;
      return json(r, [{ id: MEMBER, photo_url: savedPhoto }]);
    }
    const profile = { ...ME, photo_url: savedPhoto, status: 'suspended' };
    return json(
      r,
      (r.request().headers()['accept'] || '').includes('vnd.pgrst.object') ? profile : [profile],
    );
  });
  await page.route(/\/rest\/v1\/member_profiles\?/, (r) => {
    if (r.request().method() === 'PATCH') {
      memberWrites++;
      if (failMember) return json(r, { message: 'Mock member save failed' }, 400);
      if (zeroRows) return json(r, []);
      const patch = JSON.parse(r.request().postData() || '{}');
      member = { ...member, ...patch };
      if (patch.onboarding_completed_at) completedWrites++;
      return json(r, [{ profile_id: MEMBER }]);
    }
    return json(
      r,
      (r.request().headers()['accept'] || '').includes('vnd.pgrst.object')
        ? missingRow
          ? null
          : member
        : missingRow
          ? []
          : [member],
    );
  });
  const pixel = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z4yAAAAAASUVORK5CYII=',
    'base64',
  );
  await page.route('**/storage/v1/**', (r) => {
    if (r.request().method() === 'POST') {
      photoWrites++;
      return failPhoto
        ? json(r, { message: 'Mock photo upload failed', error: 'Upload failed' }, 400)
        : json(r, { Key: 'avatars/mock-photo.jpg' });
    }
    if (r.request().method() === 'GET')
      return r.fulfill({ status: 200, contentType: 'image/png', body: pixel });
    return json(r, []);
  });
  const goSetup = async () => {
    await go('/onboarding', ME);
    await page.locator('.ob-step h1, .ob-state h1').waitFor();
  };
  const text = async () => {
    await page.waitForFunction(
      () => !document.querySelector('.ob-workspace')?.hasAttribute('data-transitioning'),
    );
    return page.locator('.ob-content').innerText();
  };
  const clickNext = async () => {
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.waitForFunction(
      () => !document.querySelector('.ob-workspace')?.hasAttribute('data-transitioning'),
    );
  };
  const shot = async (index) => {
    await page.waitForFunction(
      () => !document.querySelector('.ob-workspace')?.hasAttribute('data-transitioning'),
    );
    if (process.env.SKIP_VISUAL) return;
    for (const mode of ['dark', 'light']) {
      await page.evaluate(
        async (mode) => (await import('/src/lib/colorMode.ts')).previewColorMode(mode),
        mode,
      );
      for (const [width, height] of [
        [393, 852],
        [320, 640],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        await page.screenshot({ path: '.tmp-shots/onboarding-' + index + '-' + mode + '-' + width + '.png' });
        check(
          'Step ' + index + ' ' + mode + ' ' + width + 'px fits screen',
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <= innerWidth &&
              document.querySelector('.ob-page').scrollHeight <=
                document.querySelector('.ob-page').clientHeight + 1,
          ),
        );
        check(
          'Step ' + index + ' ' + mode + ' ' + width + 'px footer is visible',
          await page.locator('.ob-footer').evaluate((el) => {
            const r = el.getBoundingClientRect();
            return r.top >= 0 && r.bottom <= innerHeight + 1;
          }),
        );
        if (index === 1) {
          check(
            'Endurance icon, text and checkbox align at ' + mode + ' ' + width + 'px',
            await page.locator('.ob-goal:last-child').evaluate((el) => {
              const icon = el.querySelector('.ob-choice-icon').getBoundingClientRect();
              const title = el.querySelector('strong').getBoundingClientRect();
              const description = el.querySelector('small').getBoundingClientRect();
              const tick = el.querySelector('.ob-check').getBoundingClientRect();
              return title.left > icon.right && tick.left > title.right && description.left === title.left;
            }),
          );
        }
      }
    }
    await page.setViewportSize({ width: 393, height: 852 });
  };
  await goSetup();
  check(
    'signup goal starts selected',
    (await page.getByRole('button', { name: /Build muscle/ }).getAttribute('aria-pressed')) === 'true',
  );
  await page.getByRole('button', { name: /Stay fit/ }).click();
  await shot(1);
  await clickNext();
  check(
    'step heading receives focus',
    await page.locator('.ob-step h1').evaluate((el) => el === document.activeElement),
  );
  await page.locator('.ob-level').filter({ hasText: 'Intermediate' }).click();
  await shot(2);
  await clickNext();
  await page.locator('.ob-rhythm').filter({ hasText: '1 day' }).click();
  await shot(3);
  await clickNext();
  check(
    'activities are required for Continue',
    await page.getByRole('button', { name: 'Continue', exact: true }).isDisabled(),
  );
  await page.getByRole('button', { name: 'Yoga', exact: true }).click();
  await shot(4);
  await clickNext();
  await shot(5);
  await page
    .getByLabel('Upload profile photo', { exact: true })
    .setInputFiles({ name: 'bad.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not an image') });
  check(
    'invalid photo type is explained before upload',
    /Choose a JPEG/.test(await text()) && photoWrites === 0,
  );
  await page
    .getByLabel('Upload profile photo', { exact: true })
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: pixel });
  await page.locator('[data-crop-use]').click();
  await page.getByText('Ready to upload when you finish setup', { exact: true }).waitFor();
  check('choosing and cropping a photo does not upload it', photoWrites === 0);
  await page.getByRole('button', { name: 'Undo new photo', exact: true }).click();
  check(
    'undoing a staged photo restores initials without a write',
    photoWrites === 0 && (await text()).includes('Your initials'),
  );
  await page
    .getByLabel('Upload profile photo', { exact: true })
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: pixel });
  await page.locator('[data-crop-use]').click();
  await page.getByRole('button', { name: 'Review my setup', exact: true }).click();
  await shot(6);
  check(
    'review shows chosen goal, level and rhythm',
    /Build muscle/.test(await text()) &&
      /Intermediate/.test(await text()) &&
      /1 day per week/.test(await text()),
  );
  await page.getByRole('button', { name: 'Edit Goals', exact: true }).click();
  check(
    'review edits restore selected answers',
    (await page.getByRole('button', { name: /Stay fit/ }).getAttribute('aria-pressed')) === 'true',
  );
  await page.getByRole('button', { name: 'Back to review', exact: true }).click();
  await page.context().setOffline(true);
  await page
    .getByText('You are offline. You can keep choosing; connect before saving.', { exact: true })
    .waitFor();
  check(
    'offline status keeps choices but prevents Finish',
    await page.getByRole('button', { name: 'Finish setup', exact: true }).isDisabled(),
  );
  await page.context().setOffline(false);
  activeUserId = '00000000-0000-4000-8000-000000000999';
  await page.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: /sign-in has changed/ })
    .waitFor();
  check(
    'account switch blocks photo and preference writes',
    photoWrites === 0 && metaWrites === 0 && memberWrites === 0,
  );
  activeUserId = MEMBER;
  gymId = 'different-gym';
  await page.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: /gym has changed/ })
    .waitFor();
  check(
    'gym switch blocks photo and preference writes',
    photoWrites === 0 && metaWrites === 0 && memberWrites === 0,
  );
  gymId = 'lab-gym';
  failPhoto = true;
  await page.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: /photo upload failed|Upload failed/ })
    .waitFor();
  check('photo failure does not mark setup complete', completedWrites === 0);
  failPhoto = false;
  failMeta = true;
  await page.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: /preference save failed/ })
    .waitFor();
  check('metadata failure is visible and does not mark complete', completedWrites === 0 && photoWrites === 2);
  const photoWritesAfterUpload = photoWrites;
  failMeta = false;
  failMember = true;
  await page.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: /member save failed/ })
    .waitFor();
  check(
    'member write failure keeps review and photo is not uploaded twice',
    completedWrites === 0 && photoWrites === photoWritesAfterUpload,
  );
  failMember = false;
  zeroRows = true;
  await page.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: /setup was not saved/ })
    .waitFor();
  check('zero-row update is refused', completedWrites === 0);
  zeroRows = false;
  await page.getByRole('button', { name: 'Finish setup', exact: true }).click();
  await page.getByRole('heading', { name: 'Your starting point is set.', exact: true }).waitFor();
  check(
    'all preferences save to the account before completion',
    metadata.fitness_preferences?.goals?.includes('stay-fit') &&
      metadata.fitness_preferences?.schedule === '1' &&
      member.experience_level === 'intermediate' &&
      member.interests.includes('yoga') &&
      completedWrites === 1,
  );
  check(
    'legacy browser-only preference blob is not written',
    (await page.evaluate(() => localStorage.getItem('fitness_preferences'))) === null,
  );
  await page.getByRole('button', { name: 'Open my gym', exact: true }).click();
  check(
    'active gym membership wins over legacy suspended profile status',
    page.url().includes('/member/home'),
  );
  await goSetup();
  check(
    'returning member sees saved goals',
    (await page.getByRole('button', { name: /Stay fit/ }).getAttribute('aria-pressed')) === 'true',
  );
  await clickNext();
  check(
    'returning member sees saved experience',
    await page.locator('input[value="intermediate"]').isChecked(),
  );
  await clickNext();
  check(
    'returning member sees saved rhythm',
    await page.locator('input[name="rhythm"][value="1"]').isChecked(),
  );
  await clickNext();
  check(
    'returning member sees saved activities',
    (await page.getByRole('button', { name: 'Yoga', exact: true }).getAttribute('aria-pressed')) === 'true',
  );
  await page.getByRole('button', { name: 'Cancel changes', exact: true }).click();
  await page.getByRole('button', { name: 'Keep setting up', exact: true }).click();
  check('cancel discard keeps the setup open', page.url().endsWith('/onboarding'));
  await page.getByRole('button', { name: 'Cancel changes', exact: true }).click();
  check(
    'leave dialog moves keyboard focus inside',
    await page.getByRole('dialog').evaluate((el) => el.contains(document.activeElement)),
  );
  await page.keyboard.press('Escape');
  check('Escape closes the leave dialog', (await page.getByRole('dialog').count()) === 0);
  await page.getByRole('button', { name: 'Cancel changes', exact: true }).click();
  await page.getByRole('button', { name: 'Discard changes', exact: true }).click();
  check('discard returns to account settings', page.url().includes('section=account'));

  metadata = {};
  member = { profile_id: MEMBER, experience_level: null, interests: [], onboarding_completed_at: null };
  savedPhoto = null;
  await goSetup();
  await page.getByRole('button', { name: 'Decide later', exact: true }).click();
  check('goals can be deferred', /Meet yourself/.test(await text()));
  check(
    'experience must be chosen',
    await page.getByRole('button', { name: 'Continue', exact: true }).isDisabled(),
  );
  await page.getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('heading', { name: 'Start when you’re ready.', exact: true }).waitFor();
  check(
    'set up later records completion without replacing preferences',
    !!member.onboarding_completed_at &&
      member.experience_level === null &&
      metadata.fitness_preferences === undefined,
  );

  member.onboarding_completed_at = null;
  gymStatus = 'pending_approval';
  await goSetup();
  await page.getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('heading', { name: 'Start when you’re ready.', exact: true }).waitFor();
  check(
    'pending member gets an approval explanation before leaving',
    /approve your membership/.test(await text()) &&
      (await page.getByRole('button', { name: 'Return to sign-in', exact: true }).isVisible()),
  );
  await page.getByRole('button', { name: 'Return to sign-in', exact: true }).click();
  await page.waitForURL('**/login');
  check('pending member returns to sign-in explicitly', page.url().endsWith('/login'));

  gymStatus = 'active';
  failLoad = true;
  await goSetup();
  check(
    'read errors do not become empty saved answers',
    /Mock profile read failed/.test(await text()) &&
      (await page.getByRole('button', { name: 'Try again', exact: true }).isVisible()),
  );
  failLoad = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await page.getByRole('heading', { name: 'What brings you in?', exact: true }).waitFor();
  check('read failure can be retried', await page.locator('.ob-goals').isVisible());
  missingRow = true;
  metadata = {};
  await goSetup();
  await page.getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Set up later', exact: true }).click();
  await page.getByRole('heading', { name: 'Start when you’re ready.', exact: true }).waitFor();
  check('member without a profile row parks completion on the account', !!metadata.onboarding_completed_at);
  metadata = {};
  failMeta = true;
  const saveParked = () =>
    page.evaluate(async () => {
      const service = await import('/src/services/onboardingService.ts');
      const snap = await service.loadSetup();
      try {
        await service.saveSetup(snap, {
          goals: ['stay-fit'],
          experience: 'beginner',
          schedule: '2-3',
          interests: ['yoga'],
        });
        return null;
      } catch (e) {
        return e.message;
      }
    });
  check(
    'failed parking does not claim completion',
    /preference save failed/.test(await saveParked()) && !metadata.onboarding_completed_at,
  );
  failMeta = false;
  await saveParked();
  check(
    'complete answers park successfully without a member row',
    metadata.experience_level === 'beginner' &&
      metadata.interests.includes('yoga') &&
      metadata.fitness_preferences.schedule === '2-3' &&
      !!metadata.onboarding_completed_at,
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await goSetup();
  check(
    'reduced motion disables step animation',
    await page.locator('.ob-step').evaluate((el) => getComputedStyle(el).animationName === 'none'),
  );
  const sampleTransition = (back = false) =>
    page.evaluate(async (back) => {
      const footer = document.querySelector('.ob-footer').getBoundingClientRect();
      const samples = [];
      const button = document.querySelector(back ? '.ob-back' : '.ob-footer .ob-primary');
      button.click();
      await new Promise((resolve) => {
        const start = performance.now();
        const sample = () => {
          const el = document.querySelector('.ob-step');
          const style = el ? getComputedStyle(el) : null;
          const rect = document.querySelector('.ob-footer').getBoundingClientRect();
          samples.push({
            title: el?.querySelector('h1')?.textContent,
            x: !style || style.transform === 'none' ? 0 : new DOMMatrixReadOnly(style.transform).m41,
            opacity: style ? Number(style.opacity) : 1,
            footerMoved: Math.abs(rect.top - footer.top) > 1,
          });
          if (performance.now() - start < 650) requestAnimationFrame(sample);
          else resolve();
        };
        requestAnimationFrame(sample);
      });
      return samples;
    }, back);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await goSetup();
  const forward = await sampleTransition();
  check(
    'Transitions: forward fades out left and enters from the right',
    forward.some((f) => f.x < -0.5 && f.opacity < 1) && forward.some((f) => f.x > 0.5),
  );
  check(
    'Transitions: footer stays still while advancing',
    forward.every((f) => !f.footerMoved),
  );
  const backward = await sampleTransition(true);
  check(
    'Transitions: Back reverses the slide direction',
    backward.some((f) => f.x > 0.5 && f.opacity < 1) && backward.some((f) => f.x < -0.5),
  );
  check(
    'Transitions: footer stays still when returning',
    backward.every((f) => !f.footerMoved),
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await goSetup();
  const reduced = await sampleTransition();
  check(
    'Transitions: reduced motion has no slide or fade',
    reduced.every((f) => Math.abs(f.x) < 0.1 && f.opacity === 1),
  );
  check(
    'Transitions: navigation unlocks after reduced-motion change',
    (await page.locator('.ob-workspace').getAttribute('data-transitioning')) === null,
  );
  return { passed: results.filter((r) => r.passed).length, total: results.length, failures, errors: errs };
};
