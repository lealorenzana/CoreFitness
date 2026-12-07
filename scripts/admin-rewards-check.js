/**
 * The admin side of 0092 against fixtures: Ready to collect with Handed over,
 * how many members are saving for each reward, decisions through
 * decide_redemption(), and the member drawer's rewards/saving-for/Export data.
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
  const session = {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_at: exp,
    user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'admin@corefitness.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);

  const now = new Date();
  const iso = (d) => { const x = new Date(now); x.setDate(now.getDate() + d); return x.toISOString(); };
  const day = (d) => iso(d).slice(0, 10);

  const admin = { id: 'u1', role: 'admin', status: 'active', first_name: 'Gabrielle', last_name: 'Facalarin',
    email: 'admin@corefitness.test', phone: null, photo_url: null, created_at: iso(-400) };
  const T1 = { id: 't1', role: 'trainer', status: 'active', first_name: 'Bianca', last_name: 'Soriano',
    email: 'bianca@corefitness-test.com', phone: null, photo_url: null, created_at: iso(-300) };
  const M1 = { id: 'm1', role: 'member', status: 'active', first_name: 'Lea', last_name: 'Lorenzana',
    email: 'lea@corefitness-test.com', phone: null, photo_url: null, created_at: iso(-120) };

  const MEMBER_ROW = { profile_id: 'm1', gym_id: null, qr_code: 'QR-m1', experience_level: 'beginner',
    address: 'Mamburao', date_of_birth: '1998-04-12', gender: 'female', created_at: iso(-120), profiles: M1 };

  const TABLES = {
    profiles: [admin, T1, M1],
    trainer_profiles: [{ profile_id: 't1', specialization: 'Rehab & Injury Prevention',
      bio: 'Physical therapist. Helps members return to training after an injury.', availability: null,
      years_experience: 11, certifications: ['NASM Corrective Exercise Specialist'], focus_areas: ['rehab', 'mobility'],
      achievements: null, profiles: T1 }],
    member_profiles: [{ ...MEMBER_ROW, saving_for_reward: 'rw2', rewards: { name: 'Gym towel' } }],
    workout_resources: [
      { id: 'w1', title: 'Yoga With Adriene', provider: 'YouTube', url: 'https://youtube.com/x', image_url: null,
        description: 'Yoga', category: 'Follow-along', level: 'all_levels', is_active: true, sort_order: 1, created_at: iso(-50), created_by: null },
      { id: 'w2', title: 'Bodyweight workouts', provider: 'Darebee', url: 'https://darebee.com', image_url: null,
        description: 'No equipment', category: 'Bodyweight', level: 'beginner', is_active: true, sort_order: 2, created_at: iso(-50), created_by: null },
    ],
    exercises: [
      { id: 'e1', name: 'Back Squat', muscle_group: 'legs', equipment: 'barbell', is_timed: false, is_active: true, sort_order: 20 },
      { id: 'e2', name: 'Plank', muscle_group: 'core', equipment: 'bodyweight', is_timed: true, is_active: true, sort_order: 50 },
    ],
    gym_plans: [1, 3, 5].map((d) => ({ id: `gp${d}`, member_id: 'm1', day_of_week: d, remind_at: '18:00:00',
      active: true, last_reminded_on: null, routine_id: d === 1 ? 'r1' : null, created_at: iso(-9) })),
    workout_routines: [{ id: 'r1', member_id: 'm1', name: 'Leg day', notes: null, position: 0, updated_at: iso(-2),
      workout_routine_exercises: [{ id: 'x1' }, { id: 'x2' }] }],
    trainer_feedback: [{ id: 'f1', trainer_id: 't1', member_id: 'm1', created_at: iso(-2),
      note: 'Knee tracks well now.', recommendation: 'Add one mobility session a week.',
      seen_at: iso(-1), done_at: null }],
    // A term that started 10 days ago: 3 visit days (two check-ins on one), one
    // class that has happened and one that has not, one finished workout and
    // one still open. Expected: 3 visit days, 1 class, 0 1-on-1, 1 workout.
    memberships: [{ id: 'ms1', member_id: 'm1', plan_id: 'p3', status: 'active', start_date: day(-10), expiry_date: day(20),
      never_expires: false, frozen_at: null, created_at: iso(-10),
      membership_plans: { id: 'p3', name: 'Premium', price: 1500, duration_days: 30, tier: 'premium' } }],
    attendance: [-1, -1, -4, -8].map((d, i) => ({ id: 'a' + i, member_id: 'm1', check_in_time: iso(d), method: 'qr' })),
    bookings: [
      { id: 'b1', member_id: 'm1', class_id: 'c1', status: 'approved', requested_at: iso(-6), classes: { id: 'c1', name: 'HIIT', scheduled_at: iso(-3), duration_minutes: 45 } },
      { id: 'b2', member_id: 'm1', class_id: 'c2', status: 'approved', requested_at: iso(-1), classes: { id: 'c2', name: 'Yoga', scheduled_at: iso(2), duration_minutes: 60 } },
    ],
    workout_logs: [
      { id: 'l1', member_id: 'm1', performed_on: day(-2), activity: 'Leg day', duration_minutes: 50, notes: null, created_at: iso(-2), completed_at: iso(-2) },
      { id: 'l2', member_id: 'm1', performed_on: day(0), activity: 'Arms', duration_minutes: null, notes: null, created_at: iso(0), completed_at: null },
    ],
    payments: [], pt_sessions: [], body_measurements: [], notifications: [],
    rewards: [{ id: 'rw1', name: 'Shaker bottle', description: null, cost_points: 200, stock: 12, is_active: true },
      { id: 'rw2', name: 'Gym towel', description: null, cost_points: 500, stock: 3, is_active: true }],
    reward_redemptions: [
      { id: 'rd1', member_id: 'm1', reward_id: 'rw1', cost_points: 200, status: 'approved', requested_at: iso(-2), decision_note: null,
        fulfilled_at: null, rewards: { name: 'Shaker bottle' }, member_profiles: { profiles: { first_name: 'Lea', last_name: 'Lorenzana' } } },
      { id: 'rd2', member_id: 'm1', reward_id: 'rw2', cost_points: 500, status: 'pending', requested_at: iso(-1), decision_note: null,
        fulfilled_at: null, rewards: { name: 'Gym towel' }, member_profiles: { profiles: { first_name: 'Lea', last_name: 'Lorenzana' } } }],
  };
  const CALLS = {};
  const RPC = {
    reward_wishlist_counts: [{ reward_id: 'rw2', members: 4 }],
    decide_redemption: null, mark_redemption_collected: null,
    resource_save_counts: [{ resource_id: 'w1', saved: 12, done: 5 }],
    exercise_routine_counts: [{ exercise_id: 'e1', routines: 3, members: 2 }],
  };

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const pathname = qi === -1 ? after : after.slice(0, qi);
    const params = (qi === -1 ? '' : after.slice(qi + 1)).split('&').filter(Boolean).map((kv) => {
      const eq = kv.indexOf('=');
      return eq === -1 ? [decodeURIComponent(kv), ''] : [decodeURIComponent(kv.slice(0, eq)), decodeURIComponent(kv.slice(eq + 1))];
    });
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-0/1', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (pathname.startsWith('/auth/v1/')) return json(pathname.includes('/user') ? session.user : { ...session });
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const fn = pathname.split('/rest/v1/rpc/')[1];
      if (fn === 'my_gym_modules') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
        { feature_key: 'engagement', label: 'Points, rewards and challenges', description: 'Points, badges, rewards and challenges.', state: 'on', enabled: true, sort_order: 1, parent_key: null },
        { feature_key: 'points', label: 'Points', description: 'Members earn points.', state: 'on', enabled: true, sort_order: 2, parent_key: 'engagement' },
        { feature_key: 'referrals', label: 'Invite a friend', description: 'Members share a code.', state: 'on', enabled: true, sort_order: 3, parent_key: 'engagement' },
      ]) });
      if (fn === 'my_gym_app') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ points_name: 'CORE Points', points_name_short: 'points', welcome_message: null }]) });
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
      if (['decide_redemption', 'mark_redemption_collected'].includes(fn)) CALLS[fn] = JSON.parse(req.postData() || '{}');
      return json(fn in RPC ? RPC[fn] : []);
    }
    if (pathname.startsWith('/rest/v1/')) {
      const t = pathname.split('/rest/v1/')[1].replace('gym_people', 'profiles');
      let rows = TABLES[t] ?? [];
      for (const [k, v] of params) {
        if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
        const m = /^eq\.(.*)$/.exec(v);
        if (m && rows.length && k in rows[0]) rows = rows.filter((r) => String(r[k]) === m[1]);
      }
      return json(one ? (rows[0] ?? null) : rows);
    }
    return json([]);
  });

  await page.setViewportSize({ width: 1400, height: 900 });
  const out = [];
  const text = async () => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  const grab = (t, from, n = 140) => { const i = t.toLowerCase().indexOf(from.toLowerCase()); return i < 0 ? `MISSING "${from}"` : t.slice(i, i + n); };


  // Rewards: ready queue, demand, decisions through SQL
  await page.goto('http://localhost:5174/rewards', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  let t = await text();
  out.push('ready: ' + grab(t, 'Ready to collect', 90));
  await page.screenshot({ path: 'shots/admin-rewards.png' });
  // The owner's layout (2026-12-08): three totals over the section, the right column's three boxes from the top, no picture, no page scroll.
  const rw = await page.evaluate(() => {
    const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left) }; };
    const m = document.querySelector('main');
    return { tiles: document.querySelectorAll('.rw-tiles > *').length, tilesBox: r('.rw-tiles'), rail: r('.rw-rail'), month: r('[data-rail-month]'), low: r('[data-rail-low]'), list: r('[data-requests]'),
      banner: document.querySelectorAll('.v3-banner').length, scroll: !!m && m.scrollHeight > m.clientHeight + 1 };
  });
  out.push('layout: ' + (rw.tiles === 3 && rw.rail && rw.tilesBox && Math.abs(rw.rail.t - rw.tilesBox.t) < 2 && rw.month && rw.low && rw.list && Math.abs(rw.low.b - rw.list.b) < 3
    && rw.banner === 0 && !rw.scroll ? 'yes' : 'WRONG ' + JSON.stringify(rw)));
  await page.locator('[data-rewards-settings]').click();
  await page.waitForTimeout(500);
  out.push('Settings opens the switches, the points name and the links: ' + (await page.locator('[data-rewards-settings-window] [data-rewards-go]').count() === 3 && await page.locator('[data-rewards-settings-window] [data-module]').count() === 3 && await page.locator('#rw-pn').inputValue() === 'CORE Points' ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-rewards-settings.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.locator('[data-rail-out]').click();
  await page.waitForTimeout(400);
  out.push('out of stock opens the catalogue: ' + (/tab=catalogue/.test(page.url()) ? 'yes' : 'WRONG ' + page.url()));
  await page.locator('[data-catalogue] button', { hasText: /^All/ }).first().click();
  await page.waitForTimeout(200);
  await page.getByRole('tab', { name: 'Requests' }).click();
  await page.waitForTimeout(300);
  // The catalogue is its own tab (2026-10-04); demand shows there.
  await page.getByRole('tab', { name: 'Catalogue' }).click();
  await page.waitForTimeout(400);
  out.push('demand: ' + grab(await text(), 'saving for this', 20));
  await page.getByRole('tab', { name: /Requests/ }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: /Handed over/ }).first().click();
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: /Approve/ }).first().click();
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /^Approve$/ }).last().click().catch(() => {});
  await page.waitForTimeout(800);
  out.push('rpc calls: ' + JSON.stringify(CALLS));

  // Drawer: rewards waiting + saving for + export
  await page.goto('http://localhost:5174/members', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500);
  await page.getByText('Lea Lorenzana').first().click();
  await page.waitForTimeout(1500);
  t = await text();
  // Export is a menu since 2026-11-27: a profile report, or everything held for a data request (RA 10173).
  const exportBtn = page.locator('[data-member-export]').first();
  let exportOk = (await exportBtn.count()) === 1;
  if (exportOk) { await exportBtn.click(); await page.waitForTimeout(300); exportOk = /Everything held/.test(await page.locator('[role="menu"]').innerText().catch(() => '')); await page.keyboard.press('Escape'); }
  out.push('export button: ' + (exportOk ? 'present, with everything held' : 'MISSING'));
  // CORE Points sits on the Overview tab
  out.push('drawer points: ' + grab(t, 'Saving for', 60) + ' || ' + grab(t, 'ready to hand over', 40));
  await page.screenshot({ path: 'shots/admin-drawer-points.png' });
  return out.join('\n');
}
