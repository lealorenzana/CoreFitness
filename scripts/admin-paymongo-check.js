/**
 * 0191 in the admin app: Your plan → Pay online (the plan's month and yearly
 * price, the database's), PayMongo's page opened by the Edge Function with
 * only the purpose sent — never an amount; back from PayMongo it waits for the
 * signed confirmation; and a colour code is offered as a one-time purchase.
 *
 * Fixture from admin-walk-ins-check.js.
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
  let PAID = false;
  let COLOURS_PAID = false;
  let GYM_ACC = null;
  const VISITS = [];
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
    if (path.startsWith('/functions/v1/paymongo-connect')) {
      const b = JSON.parse(req.postData() || '{}');
      CALLS.push(['connect', b]);
      if (b.disconnect) { GYM_ACC = null; return json({ disconnected: true }); }
      GYM_ACC = { connected: true, live: false, key_last4: b.secretKey.slice(-4), connected_at: new Date().toISOString() };
      return json({ connected: true, live: false, key_last4: b.secretKey.slice(-4) });
    }
    if (path.startsWith('/functions/v1/paymongo-checkout')) {
      const b = JSON.parse(req.postData() || '{}');
      if (b.probe) return json({ configured: true });
      CALLS.push(['checkout', b]);
      return json({ configured: true, url: 'https://checkout.paymongo.test/cs_test_1', id: 'co1' });
    }
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : session);
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      const body = JSON.parse(req.postData() || '{}');
      if (fn === 'my_gym_billing') return json([{ plan_key: 'starter', plan_name: 'Starter', blurb: null, price_monthly: '1499', price_yearly: '14990',
        paid_until: ymd(-3), days_left: 3, lock_reason: null, max_members: 100, members: 10, max_staff: 3, staff: 1 }]);
      if (fn === 'my_payment_account') return json(GYM_ACC);
      if (fn === 'gym_online_payments') return json(GYM_ACC ? [{ id: 'gp1', member_name: 'Lea Lorenzana', purpose: 'membership', description: 'Monthly — G Fitness',
        amount: '800', status: 'paid', method: 'gcash', paid_at: new Date().toISOString() }] : []);
      if (fn === 'my_theme_state') return json({ custom_colours: COLOURS_PAID, price: '499' });
      if (fn === 'my_paymongo_checkouts') return json([
        ...(PAID ? [{ id: 'co1', purpose: 'gym_subscription', description: 'Starter plan, 1 month', amount: '1499',
          status: 'paid', method: 'gcash', created_at: new Date().toISOString(), paid_at: new Date().toISOString() }] : []),
        ...(COLOURS_PAID ? [{ id: 'co2', purpose: 'custom_colours', description: 'Custom colours (one-time)', amount: '499',
          status: 'paid', method: 'card', created_at: new Date().toISOString(), paid_at: new Date().toISOString() }] : []),
      ]);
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
      if (fn === 'guest_visits_on') return json(VISITS);
      if (fn === 'find_guest') return json(String(body.p_phone).replace(/\D/g, '').endsWith('9175550101')
        ? [{ id: 'g1', name: 'Ana Cruz', phone: '0917 555 0101', visits_left: 3, visits_this_month: 2, last_visit: null }] : []);
      if (fn === 'record_guest_visit') {
        CALLS.push([fn, body]);
        VISITS.unshift({ id: 'v' + VISITS.length, guest_id: 'g1', name: body.p_name ?? 'Ana Cruz', phone: null, kind: body.p_kind,
          amount: body.p_kind === 'day' ? 150 : 0, method: 'cash', visited_at: new Date().toISOString(), voided: false, visits_left: 2 });
        return json([{ guest_id: 'g1', visits_left: 2, amount: body.p_kind === 'day' ? 150 : 0, visits_this_month: 3, suggest_membership: body.p_kind === 'pack_visit' }]);
      }
      if (fn === 'void_guest_visit') { CALLS.push([fn, body]); VISITS.forEach((v) => { if (v.id === body.p_visit) v.voided = true; }); return json(null); }
      if (fn === 'set_day_pass_settings') { CALLS.push([fn, body]); return json(null); }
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
    if (t === 'coachings') return json(COACHINGS);
    if (t === 'coaching_prices') return json([{ kind: 'pt', months: 3, price: 2400 }]);
    if (t in PEOPLE) return json(PEOPLE[t]);
    if (t === 'gym_settings') {
      const row = { id: true, gym_id: g.gym_id, gym_name: g.gym_name, short_name: g.short_name, logo_url: null, address: 'Mamburao',
        join_approval: 'desk', min_age: 16, day_pass_on: true, day_pass_price: 150, pack5_price: 650, pack10_price: null, guest_nudge_visits: 3,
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
  await page.route('https://checkout.paymongo.test/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>PayMongo checkout</h1>' }));
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.goto('http://localhost:5174/subscription', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-pay-online]').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: /Pay 1 month/ }).waitFor({ timeout: 8000 });
  const t = (await page.locator('[data-pay-online]').innerText()).replace(/\s+/g, ' ');
  out.push('Your plan offers to pay online at the plan\u2019s prices: ' + (/Pay 1 month · ₱1,499/.test(t) && /Yearly[\s\S]*₱14,990/.test(t) ? 'yes' : 'MISSING ' + t));
  // Since 2026-11-23 the periods are rows and one Pay button pays the chosen one.
  await page.getByRole('radio', { name: /Yearly/ }).click();
  await page.getByRole('button', { name: /Pay a year · ₱14,990/ }).click();
  await page.waitForURL('https://checkout.paymongo.test/**', { timeout: 8000 }).catch(() => {});
  const c = CALLS.find((x) => x[0] === 'checkout');
  out.push('only the purpose is sent — the price is the database\u2019s: ' + (c && c[1].purpose === 'gym_subscription' && c[1].details?.months === 12
    && !('amount' in c[1]) && /\/subscription$/.test(c[1].returnUrl) ? 'yes' : 'MISSING ' + JSON.stringify(c)));
  out.push('…and PayMongo\u2019s page opens: ' + (page.url().startsWith('https://checkout.paymongo.test/') ? 'yes' : 'NO ' + page.url()));

  await page.goto('http://localhost:5174/subscription?paid=co1', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-pay-waiting]').waitFor({ timeout: 10000 });
  out.push('back from PayMongo it waits for the confirmation, claiming nothing: yes');
  PAID = true;
  await page.locator('[data-pay-confirmed]').waitFor({ timeout: 10000 }).catch(() => {});
  out.push('…then says it was paid: ' + ((await page.locator('[data-pay-confirmed]').count()) === 1 ? 'yes' : 'MISSING'));

  // The Look tab is four steps since 2026-11-02 and opens on 1 · Colour pair; the two
  // colour pickers (and the purchase) live on 2 · Your own colours.
  const ownColours = async () => { await page.locator('[data-look-step="own"]').click(); await page.waitForTimeout(300); };
  await page.goto('http://localhost:5174/gym-app?tab=look', { waitUntil: 'domcontentloaded' });
  await ownColours();
  await page.locator('[data-buy-colours]').first().waitFor({ timeout: 10000 }).catch(() => {});
  out.push('a colour code is a one-time purchase, presets free: ' + ((await page.locator('[data-buy-colours]').count()) >= 1
    && (await page.locator('[aria-label="Colour code"]').count()) === 0 ? 'yes' : 'MISSING'));
  await page.locator('[data-buy-colours]').first().click();
  await page.waitForTimeout(800);
  out.push('…bought through PayMongo: ' + (CALLS.some((x) => x[0] === 'checkout' && x[1].purpose === 'custom_colours') ? 'yes' : 'MISSING'));

  // ---- back from PayMongo: unlocked in place, no reload ----
  await page.goto('http://localhost:5174/gym-app?tab=look&paid=co2', { waitUntil: 'domcontentloaded' });
  await ownColours();
  await page.locator('[data-colours-confirming]').waitFor({ timeout: 10000 }).catch(() => {});
  out.push('back from PayMongo it says it is confirming: ' + ((await page.locator('[data-colours-confirming]').count()) === 1 ? 'yes' : 'MISSING'));
  COLOURS_PAID = true;
  await page.locator('[aria-label="Colour code"]').first().waitFor({ timeout: 10000 }).catch(() => {});
  out.push('the moment PayMongo confirms, the colour code opens — no reload: ' + ((await page.locator('[aria-label="Colour code"]').count()) >= 1
    && (await page.locator('[data-buy-colours]').count()) === 0 ? 'yes' : 'MISSING'));
  out.push('…and the address loses its ?paid= mark: ' + (!page.url().includes('paid=') ? 'yes' : 'NO ' + page.url()));

  // ---- 0192: the gym connects its own PayMongo account ----
  await page.goto('http://localhost:5174/settings?tab=payments', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-gym-paymongo]').waitFor({ timeout: 10000 });
  const connectBtn = page.getByRole('button', { name: 'Connect PayMongo' });
  // The tab's frame draws before the account's state has loaded; wait for the button itself.
  await connectBtn.waitFor({ timeout: 10000 }).catch(() => {});
  out.push('Your app has an Online payments tab to connect PayMongo: ' + ((await connectBtn.count()) === 1 ? 'yes' : 'MISSING'));
  await page.getByLabel('PayMongo secret key').fill('not-a-key');
  out.push('…which only takes a PayMongo secret key: ' + (await connectBtn.isDisabled() ? 'yes' : 'NO'));
  await page.getByLabel('PayMongo secret key').fill('sk_test_FAKEfakeFAKE1234');
  await connectBtn.click();
  await page.locator('[data-paymongo-connected]').waitFor({ timeout: 10000 }).catch(() => {});
  const cc = CALLS.find((x) => x[0] === 'connect' && !x[1].disconnect);
  out.push('the key goes to the connect function for the gym: ' + (cc && cc[1].kind === 'gym' && cc[1].secretKey === 'sk_test_FAKEfakeFAKE1234' ? 'yes' : 'MISSING'));
  const ct = await page.locator('[data-gym-paymongo]').innerText();
  out.push('connected: test mode and the last four — never the key: ' + (/Test mode: no real money moves yet\.[\s\S]*Key ending 1234/.test(ct) && !ct.includes('sk_test_FAKE') ? 'yes' : 'MISSING ' + ct.slice(0, 200)));
  out.push('…and what members paid in the app is listed: ' + (/Lea Lorenzana/.test(ct) && /₱800/.test(ct) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-gym-paymongo.png', fullPage: true });
  return out.join('\n');
}
