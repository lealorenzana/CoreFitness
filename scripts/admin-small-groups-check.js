/**
 * Small groups (0296) on the owner's app. Settings → Personal training: Small groups off by default, the rest
 * hidden; On is one call and shows the most, who pays, joining and the usual price. Personal training →
 * Sessions: a coming confirmed session offers Group; its window makes it a group of up to 3 at a price in one
 * call, adds someone found by name in one call, marks who paid in one call, and shows what each owes.
 * Setup from admin-booking-rules-check.js. Admin on :5174.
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
  const now = Date.now();
  const at = (h) => new Date(now + h * 3600_000).toISOString();
  const admin = { id: 'u1', role: 'admin', status: 'active', first_name: 'Gabrielle', last_name: 'Facalarin', email: 'admin@corefitness.test', phone: null, photo_url: null, created_at: at(-9000) };
  const base = { trainer_id: 't1', member_id: 'm1', duration_minutes: 60, notes: null, requested_at: at(-100), approved_at: at(-99), approved_by: null,
    decided_by: null, decided_by_role: 'system', decided_at: at(-99), payment_id: null, gym_id: 'gym-1', attended: null, late_cancel: false, repeat_id: null };
  const PT = [{ ...base, id: 'p-ahead', starts_at: at(30), status: 'approved' }];
  const TABLES = { profiles: [admin], notifications: [], gym_settings: [{ gym_styles: ['pt_appointments'], pt_booking_approval: 'instant' }], pt_sessions: PT };
  let rules = { on: false, max: 4, pay: 'split', join: 'staff', price: null };
  let group = null;
  const CALLS = [];
  const last = (f) => CALLS.filter(([x]) => x === f).at(-1)?.[1];
  const groupOf = (size, price, people) => ({ session_id: 'p-ahead', size, price, pay: rules.pay,
    people: people.map(([id, name, host], _i, all) => ({ member_id: id, name, host, owed: price == null ? null : Math.round((price / all.length) * 100) / 100, paid_at: null })) });

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const pathname = qi === -1 ? after : after.slice(0, qi);
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': `0-${Math.max(0, (Array.isArray(b) ? b.length : 1) - 1)}/${Array.isArray(b) ? b.length : 1}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (pathname.startsWith('/auth/v1/')) return json(pathname.includes('/user') ? session.user : { ...session });
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const fn = pathname.split('/rest/v1/rpc/')[1];
      const body = JSON.parse(req.postData() || '{}');
      CALLS.push([fn, body]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', role: 'admin', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'live' }]);
      if (fn === 'my_gym_app') return json([{ modules: { points: true } }]);
      if (fn === 'small_group_settings') return json(rules);
      if (fn === 'set_small_group_settings') { rules = { ...rules, ...body.p }; return json(null); }
      if (fn === 'session_group') return json(group);
      if (fn === 'set_session_group') { group = groupOf(body.p_size, body.p_price, [['m1', 'Lea Lorenzana', true]]); return json(null); }
      if (fn === 'group_candidates') return json(/ce/i.test(body.p_q) ? [{ member_id: 'm2', name: 'Celia Cruz' }] : []);
      if (fn === 'add_to_group') { group = groupOf(group.size, group.price, [['m1', 'Lea Lorenzana', true], ['m2', 'Celia Cruz', false]]); return json(null); }
      if (fn === 'mark_group_paid') { group = { ...group, people: group.people.map((p) => p.member_id === body.p_member ? { ...p, paid_at: at(0) } : p) }; return json(null); }
      return json([]);
    }
    if (pathname.startsWith('/rest/v1/')) {
      const t = pathname.split('/rest/v1/')[1].replace('gym_people', 'profiles');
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
  const go = async (path) => { await page.goto('about:blank'); await page.goto(`http://localhost:5174${path}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2600); };

  await go('/settings?tab=coaching');
  const st = page.locator('[data-small-group-settings]');
  say('Personal training has Small groups, off', (await st.locator('[data-group-rule="on:false"]').getAttribute('aria-pressed')) === 'true'
    && (await st.locator('[data-group-rule^="pay:"]').count()) === 0);
  await st.locator('[data-group-rule="on:true"]').click();
  await page.waitForTimeout(500);
  say('On is one call and shows the rest', last('set_small_group_settings')?.p.on === true && (await st.locator('[data-group-rule^="pay:"]').count()) === 3
    && (await st.locator('[data-group-rule^="max:"]').count()) === 3 && (await st.locator('[data-group-rule^="join:"]').count()) === 2);
  await st.locator('[data-group-rule="join:members"]').click();
  await page.waitForTimeout(400);
  say('members may join is one call', last('set_small_group_settings')?.p.join === 'members');
  await page.screenshot({ path: 'shots/admin-small-group-settings.png' });

  await go('/personal-training?tab=sessions');
  await page.getByRole('button', { name: 'Next 30 days' }).click().catch(() => {});
  await page.waitForTimeout(800);
  const btn = page.locator('[data-desk-group-btn]');
  say('a coming confirmed session offers Group', (await btn.count()) === 1);
  await btn.click();
  await page.waitForTimeout(500);
  const dlg = page.locator('[data-small-group-dialog]');
  await dlg.locator('[data-group-size="3"]').click();
  await dlg.getByLabel('Price of the session').fill('900');
  await dlg.locator('[data-save-group]').click();
  await page.waitForTimeout(700);
  say('a group of up to 3 at ₱900 is one call', last('set_session_group')?.p_size === 3 && last('set_session_group')?.p_price === 900, JSON.stringify(last('set_session_group')));
  await dlg.getByLabel('Add someone').fill('Cel');
  await page.waitForTimeout(800);
  await dlg.locator('[data-group-hit]').click();
  await page.waitForTimeout(700);
  say('someone found by name is added in one call', last('add_to_group')?.p_member === 'm2' && (await dlg.locator('[data-group-person]').count()) === 2);
  say('…and each owes their share', /₱450/.test(await dlg.innerText()));
  await dlg.locator('[data-group-person="Celia Cruz"] [data-mark-paid]').click();
  await page.waitForTimeout(700);
  say('marking paid is one call', last('mark_group_paid')?.p_member === 'm2' && last('mark_group_paid')?.p_paid === true
    && /Paid/.test(await dlg.locator('[data-group-person="Celia Cruz"]').innerText()));
  await page.screenshot({ path: 'shots/admin-small-group-dialog.png' });
  await page.emulateMedia({ colorScheme: 'light' }); await page.waitForTimeout(500);
  const lum = (c) => { const [r, g, b] = (c.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const chosen = await dlg.locator('[data-group-size="3"]').evaluate((el) => getComputedStyle(el).color);
  say('light mode: the chosen size is dark words', lum(chosen) < 0.35, chosen);
  await page.screenshot({ path: 'shots/admin-small-group-dialog-light.png' });
  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
