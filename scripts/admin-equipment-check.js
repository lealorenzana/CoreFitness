/**
 * 0184 on the gym's side: members' problem reports with Under repair / Fixed,
 * the equipment list with each item's status, and the owner adding an item
 * with where it is and the exercises that use it.
 *
 * Fixture from admin-coaching-check.js.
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
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u2', role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id: 'u2', aud: 'authenticated', role: 'authenticated', email: 'gabby@x.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const g = { gym_id: 'gym-a', gym_name: 'gabby pogi 123', slug: 'gabby-pogi-123', short_name: 'gabby', accent: 'violet' };
  const ymd = (d) => new Date(Date.now() + 8 * 3600000 - d * 86400000).toISOString().slice(0, 10);
  const CALLS = [];
  const SETTINGS = { modes: ['classes', 'pick_pt', 'desk_assigns', 'coach_invites'], lengths: [1, 3, 6], fee: 'gym_priced' };
  const COACHINGS = [
    { id: 'k1', member_id: 'm1', trainer_id: 't1', kind: 'pt', months: 3, status: 'payment_sent', fee_mode: 'gym_priced', price: 2400,
      pay_reference: 'GC-1234', starts_on: null, ends_on: null, started_by: 'member', created_at: new Date().toISOString() },
    { id: 'k2', member_id: 'm2', trainer_id: 't1', kind: 'pt', months: 1, status: 'active', fee_mode: 'gym_priced', price: 900,
      pay_reference: null, starts_on: ymd(5), ends_on: ymd(-25), started_by: 'desk', created_at: new Date().toISOString() },
  ];
  const PEOPLE = {
    member_profiles: [{ profile_id: 'm1', profiles: { id: 'm1', first_name: 'Lea', last_name: 'Lorenzana', status: 'active', role: 'member' } },
      { profile_id: 'm2', profiles: { id: 'm2', first_name: 'Ana', last_name: 'Reyes', status: 'active', role: 'member' } }],
    trainer_profiles: [{ profile_id: 't1', specialization: 'Strength', profiles: { id: 't1', first_name: 'Rae', last_name: 'Santos', status: 'active', role: 'trainer' } }],
  };
  const CLAIMS = [];

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const path = (after.indexOf('?') === -1 ? after : after.slice(0, after.indexOf('?')));
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-0/1', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    const one = req.headers()['accept']?.includes('vnd.pgrst.object');
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : session);
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      const body = JSON.parse(req.postData() || '{}');
      if (fn === 'my_gym_context') return json([{ gym_id: g.gym_id, gym_name: g.gym_name, slug: g.slug, role: 'admin',
        status: 'active', lock_reason: null, short_name: g.short_name, logo_url: null, accent: g.accent, gym_count: 1,
        onboarded: true, onboarding_step: null, gym_state: 'live' }]);
      if (fn === 'my_gym_app') return json([{ gym_id: g.gym_id, gym_name: g.gym_name, slug: g.slug, short_name: g.short_name,
        logo_url: null, accent: 'emerald', accent_action: 'lime', tagline: null, points_name: 'Points',
        points_name_short: 'points', welcome_message: null, join_policy: 'code',
        vocabulary: { member: 'member', members: 'members', trainer: 'coach', trainers: 'coaches', class: 'class', classes: 'classes' }, join_code: 'PPDSSJ', modules: {} }]);
      if (fn === 'my_gym_subscription') return json([{ plan_name: 'Standard', price_monthly: '999', paid_until: ymd(-3), days_left: 3, grace_days: 7,
        read_only_on: ymd(-11), lock_reason: null, max_members: 150, members: 38, max_staff: 3, staff: 2, on_trial: false }]);
      if (fn === 'my_gym_payments') return json([]);
      if (fn === 'platform_payment_options') return json([{ id: 'pm1', kind: 'gcash', label: 'GCash', account_name: 'J. Dela Cruz',
        account_number: '0917 555 0101', qr_image: PNG, instructions: 'Send the exact amount.' }]);
      if (fn === 'my_gym_payment_claims') return json(CLAIMS);
      if (fn === 'open_equipment_reports') return json([{ id: 'r1', equipment_id: 'q1', equipment_name: 'Leg press', location_note: '2nd floor',
        status: 'available', note: 'The seat pin is stuck', member_name: 'Lea Lorenzana', created_at: new Date().toISOString() }]);
      if (fn === 'set_equipment_status') { CALLS.push([fn, body]); return json(null); }
      if (fn === 'coaching_settings') return json([{ modes: SETTINGS.modes, lengths: SETTINGS.lengths, fee_mode: SETTINGS.fee }]);
      if (fn === 'set_coaching_settings') { CALLS.push([fn, body]); SETTINGS.modes = body.p_modes; SETTINGS.lengths = body.p_lengths; SETTINGS.fee = body.p_fee_mode; return json(null); }
      if (fn === 'set_coaching_price') { CALLS.push([fn, body]); return json(null); }
      if (fn === 'confirm_coaching_payment' || fn === 'assign_coaching' || fn === 'end_coaching') { CALLS.push([fn, body]); return json('ok'); }
      if (fn === 'coaching_sweep') return json(0);
      if (fn === 'set_booking_approval') { CALLS.push([fn, body]); return json(null); }
      if (fn === 'set_join_settings') { CALLS.push([fn, body]); return json('PPDSSJ'); }
      if (fn === 'set_join_policy') { CALLS.push([fn, body]); return json('PPDSSJ'); }
      if (fn === 'submit_gym_payment') { CALLS.push(body); CLAIMS.push({ id: 'c1', amount: String(body.p_amount), paid_on: body.p_paid_on,
        method_label: 'GCash', reference: body.p_reference, months: body.p_months, status: 'pending', reason: null, created_at: new Date().toISOString(), decided_at: null }); return json('c1'); }
      return json(['my_gym_modules', 'my_support_grant', 'my_gyms', 'my_announcements', 'my_gym_features'].includes(fn) ? [] : null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1];
    if (t === 'gym_equipment' && req.method() === 'POST') { CALLS.push(['insert:gym_equipment', JSON.parse(req.postData() || '{}')]); return json({ id: 'new1' }); }
    if (t === 'equipment_exercises' && req.method() === 'POST') { CALLS.push(['insert:equipment_exercises', JSON.parse(req.postData() || '[]')]); return json([]); }
    if (t === 'gym_equipment') return json([{ id: 'q1', name: 'Leg press', category: 'machines', photo_url: null, quantity: 2, location_note: '2nd floor',
      status: 'available', notes: null, sort_order: 0, equipment_exercises: [] }]);
    if (t === 'exercises') return json([{ id: 'e1', name: 'Back Squat' }, { id: 'e2', name: 'Leg Press' }]);
    // 0284: a place in the gym is picked from the gym's own list of areas.
    if (t.startsWith('gym_choices')) return json([{ id: 'a1', kind: 'area', name: 'Ground floor, cardio', retired_at: null, sort_order: 0 }]);
    if (t === 'coachings') return json(COACHINGS);
    if (t === 'coaching_prices') return json([{ kind: 'pt', months: 3, price: 2400 }]);
    if (t in PEOPLE) return json(PEOPLE[t]);
    if (t === 'gym_settings') {
      const row = { id: true, gym_id: g.gym_id, gym_name: g.gym_name, short_name: g.short_name, logo_url: null, address: 'Mamburao',
        join_approval: 'desk', min_age: 16,
        class_booking_approval: 'coach', pt_booking_approval: 'coach' };
      return json(one ? row : [row]);
    }
    if (t === 'profiles' || t === 'gym_people') {
      const p = { id: 'u2', role: 'admin', status: 'active', first_name: 'Gabby', last_name: 'Owner',
        email: 'gabby@x.test', phone: null, photo_url: null, created_at: new Date().toISOString() };
      return json(one ? p : [p]);
    }
    return json(one ? null : []);
  });

  const out = [];
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  await page.setViewportSize({ width: 1400, height: 950 });
  await page.goto('http://localhost:5174/equipment', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-equipment-reports]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  let t = await text();
  out.push('the report, with what is wrong and who said so: ' + (/The seat pin is stuck/.test(t) && /Lea Lorenzana/.test(t) ? 'yes' : 'MISSING'));
  await page.locator('[data-equipment-reports]').getByRole('button', { name: /^Fixed$/ }).click();
  await page.waitForTimeout(700);
  let c = CALLS.find(([f]) => f === 'set_equipment_status');
  out.push('Fixed marks the item available: ' + (c && c[1].p_item === 'q1' && c[1].p_status === 'available' ? 'yes' : 'MISSING'));
  await page.getByRole('button', { name: /Add equipment/ }).click();
  await page.locator('[data-equipment-form]').waitFor({ timeout: 5000 });
  await page.getByPlaceholder('Leg press').fill('Rowing machine');
  await page.locator('[data-equipment-form]').getByRole('combobox', { name: 'Where in the gym' }).click();
  await page.getByRole('option', { name: 'Ground floor, cardio' }).click();
  await page.getByLabel('Find an exercise').fill('squat');
  await page.getByRole('button', { name: /^Back Squat$/ }).click();
  await page.getByRole('button', { name: /^Save$/ }).click();
  await page.waitForTimeout(900);
  c = CALLS.find(([f]) => f === 'insert:gym_equipment');
  out.push('the owner adds an item with where it is: ' + (c && c[1].name === 'Rowing machine' && c[1].location_note === 'Ground floor, cardio' ? 'yes' : 'MISSING ' + JSON.stringify(CALLS)));
  c = CALLS.find(([f]) => f === 'insert:equipment_exercises');
  out.push('…and links the exercise that uses it: ' + (c && JSON.stringify(c[1]).includes('"exercise_id":"e1"') && JSON.stringify(c[1]).includes('"equipment_id":"new1"') ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-equipment.png' });
  // List, Tiles and Details (owner, 2026-12-08), and any item opens in its own window.
  const firstName = await page.locator('[data-equipment-row]').first().getAttribute('data-equipment-row');
  await page.locator('[data-equipment-row]').first().click();
  await page.locator('[data-equipment-view]').waitFor({ timeout: 5000 });
  out.push('a details row opens the item: ' + ((await page.getByRole('dialog').innerText()).includes(firstName) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-equipment-view.png' });
  await page.keyboard.press('Escape');
  await page.locator('[data-equipment-view]').waitFor({ state: 'detached', timeout: 5000 });
  await page.locator('[data-view="tiles"]').click();
  out.push('tiles view: ' + ((await page.locator('[data-equipment-tiles-view] [data-equipment-row]').count()) > 0 ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-equipment-tiles.png' });
  await page.locator('[data-view="list"]').click();
  out.push('list view: ' + ((await page.locator('[data-equipment-list-view] [data-equipment-row]').count()) > 0 ? 'yes' : 'MISSING'));
  await page.locator('[data-equipment-list-view] [data-equipment-row]').first().click();
  out.push('a list row opens the item too: ' + ((await page.locator('[data-equipment-view]').count()) === 1 ? 'yes' : 'MISSING'));
  return out.join('\n');
}
