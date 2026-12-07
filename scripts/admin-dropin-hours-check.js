/**
 * Drop-in classes and members-only hours (0295) on the owner's app. Settings → Bookings: the two drop-in rules,
 * each chip one call. Settings → Members-only hours: the door rules (the desk row only while the door refuses),
 * Add a window saves a gender window in one call, a group is added and its members picked in one call each.
 * Schedule: Add class offers Booked or Drop-in and sends drop_in. The gym styles list Drop-in classes.
 * Admin on :5174.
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
  await page.addInitScript(([k, s]) => { try { localStorage.setItem(k, JSON.stringify(s)); } catch { /* about:blank */ } }, [KEY, session]);
  const now = new Date().toISOString();
  const admin = { id: 'u1', role: 'admin', status: 'active', first_name: 'Gabrielle', last_name: 'Facalarin', email: 'admin@corefitness.test', phone: null, photo_url: null, created_at: now };
  const lea = { id: 'mem1', role: 'member', status: 'active', first_name: 'Lea', last_name: 'Lorenzana', email: 'lea@x.test', phone: null, photo_url: null, created_at: now };
  const tom = { id: 'mem2', role: 'member', status: 'active', first_name: 'Tom', last_name: 'Cruz', email: 'tom@x.test', phone: null, photo_url: null, created_at: now };
  const TABLES = { profiles: [admin, lea, tom], gym_people: [lea, tom], membership_plans: [{ id: 'p1', name: 'Premium', tier: 'premium', price: 1500, is_active: true }] };
  let rules = { class_dropin: 'per_class', dropin_full: 'count', member_hours_door: 'refuse', member_hours_desk_override: true, member_hours_show: 'mine' };
  let hours = { windows: [], groups: [] };
  const CALLS = [];
  const POSTS = [];
  const calls = (f) => CALLS.filter(([x]) => x === f);

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': `0-${Math.max(0, (Array.isArray(b) ? b.length : 1) - 1)}/${Array.isArray(b) ? b.length : 1}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (pathname.startsWith('/auth/v1/')) return json(pathname.includes('/user') ? session.user : { ...session });
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const fn = pathname.split('/rest/v1/rpc/')[1];
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch { /* none */ }
      CALLS.push([fn, body]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', role: 'admin', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'live' }]);
      if (fn === 'my_gym_app') return json([{ modules: { reels: false } }]);
      if (fn === 'migration_0295_applied') return json(true);
      if (fn === 'door_extras_settings') return json(rules);
      if (fn === 'gym_class_dropin') return json(rules.class_dropin);
      if (fn === 'set_door_extras') { rules = { ...rules, ...body.p }; return json(null); }
      if (fn === 'member_hours_list') return json(hours);
      if (fn === 'save_member_hour_window') { hours = { ...hours, windows: [...hours.windows, { ...body.p, id: 'w1', active: true, group_name: null, plan_ids: body.p.plan_ids ?? [] }] }; return json('w1'); }
      if (fn === 'save_member_group') { hours = { ...hours, groups: [...hours.groups, { id: 'g1', name: body.p_name, member_ids: [] }] }; return json('g1'); }
      if (fn === 'set_group_people') { hours = { ...hours, groups: hours.groups.map((g) => g.id === body.p_group ? { ...g, member_ids: body.p_members } : g) }; return json(body.p_members.length); }
      if (fn === 'cancel_class') return json(2);
      if (fn === 'my_gym_setup_preset' || fn === 'send_due_announcements') return json(null);
      return json([]);
    }
    if (pathname.startsWith('/rest/v1/')) {
      const t = pathname.split('/rest/v1/')[1];
      if (req.method() === 'POST') {
        let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch { /* none */ }
        POSTS.push([t, body]);
        return json(one ? { id: 'new1', ...body } : [{ id: 'new1', ...body }], 201);
      }
      const rows = TABLES[t] ?? [];
      return json(one ? (rows[0] ?? null) : rows);
    }
    return json([]);
  });

  await page.setViewportSize({ width: 1400, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const out = [];
  const say = (label, ok, why = '') => out.push(`${label}: ${ok ? 'yes' : 'MISSING' + (why ? ' ' + why : '')}`);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
  const go = async (path) => { await page.goto(`http://localhost:5174${path}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2800); };

  // ── Settings → Bookings ──
  await go('/settings?tab=bookings');
  const ds = page.locator('[data-dropin-settings]');
  say('Bookings has the drop-in rules', (await ds.count()) === 1 && (await ds.locator('[data-door-rule="class_dropin:per_class"]').getAttribute('aria-pressed')) === 'true');
  await ds.locator('[data-door-rule="dropin_full:refuse"]').click();
  await page.waitForTimeout(500);
  say('a rule is one call', calls('set_door_extras').at(-1)?.[1].p.dropin_full === 'refuse');
  say('the gym styles list Drop-in classes', (await page.getByText('Drop-in classes', { exact: true }).count()) >= 1);

  // ── Settings → Members-only hours ──
  await go('/settings?tab=member-hours');
  const mh = page.locator('[data-member-hours-settings]');
  say('Members-only hours has its own section', (await mh.count()) === 1);
  say('the desk row shows while the door refuses', (await mh.locator('[data-door-rule^="member_hours_desk_override:"]').count()) === 2);
  await mh.locator('[data-door-rule="member_hours_door:firm"]').click();
  await page.waitForTimeout(500);
  say('…and goes when it always refuses', (await mh.locator('[data-door-rule^="member_hours_desk_override:"]').count()) === 0);
  say('no windows yet says so', (await mh.locator('[data-no-windows]').count()) === 1);
  await mh.locator('[data-add-window]').click();
  await page.waitForTimeout(400);
  const f = page.locator('[data-window-form]');
  await f.getByLabel('Name members see').fill('Ladies only');
  say('a gender window says it reads the profile', /blank is not let in/.test(await f.innerText()));
  await page.screenshot({ path: 'shots/admin-member-hours-form.png' });
  await f.locator('[data-save-window]').click();
  await page.waitForTimeout(700);
  const w = calls('save_member_hour_window').at(-1)?.[1].p;
  say('Save window is one call with the window', w?.label === 'Ladies only' && w?.who === 'gender' && w?.gender === 'female' && w?.days.length === 5 && w?.starts === '06:00', JSON.stringify(w));
  say('…and it is listed', (await mh.locator('[data-window="Ladies only"]').count()) === 1);
  await mh.getByLabel('New group name').fill('Seniors');
  await mh.getByRole('button', { name: 'Add group' }).click();
  await page.waitForTimeout(700);
  say('a group is added in one call', calls('save_member_group').at(-1)?.[1].p_name === 'Seniors' && (await mh.locator('[data-group="Seniors"]').count()) === 1);
  await mh.locator('[data-group="Seniors"]').getByRole('button', { name: 'Members' }).click();
  await page.waitForTimeout(400);
  const gp = page.locator('[data-group-people]');
  await gp.getByText('Lea Lorenzana').click();
  await gp.locator('[data-save-people]').click();
  await page.waitForTimeout(700);
  say('picking members is one call', JSON.stringify(calls('set_group_people').at(-1)?.[1].p_members) === '["mem1"]');
  await page.screenshot({ path: 'shots/admin-member-hours.png' });

  // ── Schedule: Add class ──
  await go('/schedule');
  await page.getByRole('button', { name: 'Add class' }).first().click();
  await page.waitForTimeout(500);
  const dlg = page.getByRole('dialog', { name: 'Add class' });
  say('Add class asks Booked or Drop-in, each named alone', (await dlg.getByRole('button', { name: 'Booked', exact: true }).count()) === 1 && (await dlg.getByRole('button', { name: 'Drop-in', exact: true }).count()) === 1);
  await dlg.locator('input').first().fill('Zumba');
  await dlg.locator('[data-template-dropin]').getByRole('button', { name: 'Drop-in', exact: true }).click();
  await dlg.getByRole('button', { name: 'Add class' }).click();
  await page.waitForTimeout(900);
  const tp = POSTS.filter(([t]) => t === 'class_templates').at(-1)?.[1];
  say('…and sends drop_in', tp?.drop_in === true && tp?.name === 'Zumba', JSON.stringify(tp));

  // One time (owner, 2026-12-08): a single class on a date, never a template. The clock is 1 AM so 6 AM is ahead.
  const d = new Date(); d.setHours(1, 0, 0, 0);
  await page.clock.setFixedTime(d);
  await go('/schedule');
  await page.getByRole('button', { name: 'Add class' }).first().click();
  await page.waitForTimeout(500);
  const dlg2 = page.getByRole('dialog', { name: 'Add class' });
  say('Add class asks Every week or One time', (await dlg2.locator('[data-template-often] button').count()) === 2);
  await dlg2.locator('input').first().fill('Saturday bootcamp');
  await dlg2.locator('[data-template-often]').getByRole('button', { name: 'One time' }).click();
  await page.waitForTimeout(300);
  say('...One time asks for a date instead of a weekday', (await dlg2.locator('[data-template-date]').count()) === 1 && (await dlg2.getByRole('group', { name: 'Repeats every' }).count()) === 0);
  await page.screenshot({ path: 'shots/admin-add-class-once.png' });
  const before = POSTS.length;
  await dlg2.getByRole('button', { name: 'Add class' }).click();
  await page.waitForTimeout(900);
  const made = POSTS.slice(before);
  const cls = made.find(([t]) => t === 'classes')?.[1];
  say('...and makes one class, no template', !!cls && cls.name === 'Saturday bootcamp' && !!cls.scheduled_at && !made.some(([t]) => t === 'class_templates'), JSON.stringify(made));
  say('...at 6 AM that day', cls && new Date(cls.scheduled_at).getHours() === 6, cls?.scheduled_at);

  // Cancel this class (0317): one date, a reason the members read; a cancelled date stays on the week, crossed out.
  const at = (h) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x.toISOString(); };
  const cls0 = { gym_id: 'gym-1', trainer_id: null, template_id: null, duration_minutes: 60, capacity: 10, location: null, drop_in: false, level: 'all_levels', created_at: now };
  TABLES.classes = [
    { ...cls0, id: 'cl-live', name: 'Evening HIIT', scheduled_at: at(18), cancelled_at: null, cancel_reason: null },
    { ...cls0, id: 'cl-off', name: 'Noon Yoga', scheduled_at: at(12), cancelled_at: now, cancel_reason: 'Coach is sick' },
  ];
  await go('/schedule');
  say('a cancelled date is drawn crossed out with its reason', (await page.locator('[data-cancelled-class="cl-off"]').count()) === 1
    && /Coach is sick/.test(await page.locator('[data-cancelled-class="cl-off"]').innerText()));
  say('...and is not a class you can open', (await page.locator('[data-event="cl-off"]').count()) === 0);
  await page.locator('[data-event="cl-live"]').click();
  await page.waitForTimeout(600);
  say('a class ahead offers Cancel class', (await page.locator('[data-cancel-class]').count()) === 1);
  await page.locator('[data-cancel-class]').click();
  await page.waitForTimeout(500);
  const cd = page.locator('body');
  say('...which asks for the reason members read', (await page.getByText('Cancel this class', { exact: true }).count()) >= 1 && (await cd.getByText('Reason members read').count()) >= 1);
  await page.locator('#confirm-reason').fill('The coach is sick today');
  await page.screenshot({ path: 'shots/admin-cancel-class.png' });
  await cd.getByRole('button', { name: 'Cancel the class' }).click();
  await page.waitForTimeout(900);
  const cc = calls('cancel_class').at(-1)?.[1];
  say('...and sends cancel_class with that reason', cc?.p_class === 'cl-live' && cc?.p_reason === 'The coach is sick today', JSON.stringify(cc));

  // History (owner, 2026-12-08): every class that ran or was cancelled, with the reason; a Cancelled filter; paged.
  TABLES.classes.push({ ...cls0, id: 'cl-past', name: 'Morning Flow', scheduled_at: new Date(d.getTime() - 3 * 86400000).toISOString(), cancelled_at: null, cancel_reason: null });
  await go('/schedule');
  await page.locator('[data-view="history"]').click();
  await page.waitForTimeout(1200);
  say('History lists the class that ran and the cancelled one', (await page.locator('[data-history-row="ran"]').count()) === 1 && (await page.locator('[data-history-row="cancelled"]').count()) === 1);
  say('...the cancelled one with its reason', /Coach is sick/.test(await page.locator('[data-history-row="cancelled"]').innerText()));
  say('...but not a class still ahead', !/Evening HIIT/.test(await page.locator('[data-history]').innerText()));
  await page.locator('[data-history] [data-chip="cancelled"]').click();
  await page.waitForTimeout(300);
  say('...Cancelled shows only cancelled dates', (await page.locator('[data-history-row]').count()) === 1 && (await page.locator('[data-history-row="cancelled"]').count()) === 1);
  await page.screenshot({ path: 'shots/admin-class-history.png' });
  await page.locator('[data-view="week"], .a-tabs button').first().click();
  await page.waitForTimeout(300);

  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
