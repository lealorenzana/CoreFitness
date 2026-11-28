/**
 * Announcements (0294) on the owner's and desk's app: Settings → Announcements starts with the four auto
 * switches off and hides the mode and audience rows until one is on; a chip is one call. Notifications'
 * rail lists what waits (three, then See all in a window); Skip and Stop are one call each; Edit opens the
 * composer on that announcement and saves it by id. A new one: Later schedules it at the time picked,
 * Repeat sends weekly, Now with a pin sends and pins in one call. A desk account the owner keeps off
 * repeats is not offered Repeat. Admin on :5174.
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
  const now = new Date();
  const iso = (d) => { const x = new Date(now); x.setDate(now.getDate() + d); return x.toISOString(); };
  const admin = { id: 'u1', role: 'admin', status: 'active', first_name: 'Gabrielle', last_name: 'Facalarin', email: 'admin@corefitness.test', phone: null, photo_url: null, created_at: iso(-400) };
  const lea = { id: 'mem1', role: 'member', status: 'active', first_name: 'Lea', last_name: 'Lorenzana', email: 'lea@x.test', phone: null, photo_url: null, created_at: iso(-90) };
  const TABLES = { profiles: [admin, lea], notifications: [], gym_people: [lea] };
  let ROLE = 'admin';
  let rules = { auto_hours: false, auto_classes: false, auto_coach_hours: false, auto_slots: false, auto_mode: 'ask', auto_audience: 'all_members', pin_hideable: true, desk_repeat: true };
  const W = (id, extra) => ({ id, title: 'T ' + id, message: 'M', type: 'system', image_url: null, action_url: null, audience: 'all_members', plan_ids: [], user_ids: [],
    channel: 'inbox', status: 'scheduled', send_at: iso(2), repeat: 'once', source: 'owner', pin: false, pin_until: null, pinned_at: null, pinned_now: false,
    last_sent_at: null, sent_count: 0, by: 'Gabrielle', ...extra });
  let WAITING = [
    W('w1', { status: 'draft', source: 'hours', send_at: null, title: 'Our opening hours changed' }),
    W('w2', { repeat: 'weekly', title: 'Leg day Monday' }),
    W('w3', { status: 'done', pinned_at: iso(-1), pinned_now: true, title: 'Closed on Sunday' }),
    W('w4', { title: 'Fourth one' }),
  ];
  const CALLS = [];
  const calls = (f) => CALLS.filter(([x]) => x === f);

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': `0-${Math.max(0, (Array.isArray(b) ? b.length : 1) - 1)}/${Array.isArray(b) ? b.length : 1}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (pathname.startsWith('/auth/v1/')) return json(pathname.includes('/user') ? session.user : { ...session });
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const fn = pathname.split('/rest/v1/rpc/')[1];
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch { /* none */ }
      CALLS.push([fn, body]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', role: ROLE, status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'live' }]);
      if (fn === 'my_gym_app') return json([{ modules: { reels: false } }]);
      if (fn === 'migration_0294_applied') return json(true);
      if (fn === 'announcement_settings') return json(rules);
      if (fn === 'set_announcement_settings') { rules = { ...rules, ...body.p }; return json(null); }
      if (fn === 'list_announcements') return json(WAITING);
      if (fn === 'announcement_action') { if (body.p_action !== 'unpin') WAITING = WAITING.filter((a) => a.id !== body.p_id); return json(null); }
      if (fn === 'save_announcement') return json(W(body.p.id ?? 'new', { repeat: body.p.repeat }));
      if (fn === 'send_due_announcements') return json(0);
      return json([]);
    }
    if (pathname.startsWith('/rest/v1/')) {
      const t = pathname.split('/rest/v1/')[1];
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

  // ── Settings → Announcements ──
  await go('/settings?tab=announcements');
  const st = page.locator('[data-announce-settings]');
  say('Settings has an Announcements section', (await st.count()) === 1);
  say('the four switches start off', (await st.locator('[aria-pressed="true"][data-announce-rule$=":false"]').count()) === 4);
  say('…and the mode and audience rows wait until one is on', (await st.locator('[data-announce-rule^="auto_mode:"]').count()) === 0);
  await st.locator('[data-announce-rule="auto_classes:true"]').click();
  await page.waitForTimeout(500);
  say('turning one on is one call', calls('set_announcement_settings').at(-1)?.[1].p.auto_classes === true);
  say('…and Ask me first or Send at once shows, Ask me first chosen', (await st.locator('[data-announce-rule="auto_mode:ask"]').getAttribute('aria-pressed')) === 'true');
  say('pin and repeat settings show', (await st.locator('[data-announce-rule^="pin_hideable:"]').count()) === 2 && (await st.locator('[data-announce-rule^="desk_repeat:"]').count()) === 2);

  // ── Notifications: what waits ──
  await go('/notifications');
  const wc = page.locator('[data-waiting-card]');
  say('the rail lists what waits, three of four', (await wc.locator('[data-waiting-id]').count()) === 3);
  say('…drafts first', (await wc.locator('[data-waiting-id]').first().getAttribute('data-waiting')) === 'draft');
  await wc.getByRole('button', { name: 'See all 4' }).click();
  await page.waitForTimeout(300);
  say('See all opens every one in a window', (await page.locator('[data-waiting-all] [data-waiting-id]').count()) === 4);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/admin-announcements-rail.png' });
  await wc.locator('[data-waiting-id="w1"]').getByRole('button', { name: 'Skip' }).click();
  await page.waitForTimeout(600);
  say('Skip is one call', calls('announcement_action').at(-1)?.[1].p_action === 'skip' && calls('announcement_action').at(-1)?.[1].p_id === 'w1');
  await page.locator('[data-waiting-id="w2"]').getByRole('button', { name: 'Edit' }).click();
  await page.waitForTimeout(500);
  const dlg = page.getByRole('dialog', { name: 'Edit a waiting announcement' });
  say('Edit opens the composer on it', (await dlg.count()) === 1 && (await dlg.getByLabel('Title').inputValue()) === 'Leg day Monday');
  await dlg.getByRole('button', { name: 'Next' }).click();
  await page.waitForTimeout(300);
  say('…with Repeat chosen', (await dlg.locator('[data-when="repeat"]').getAttribute('aria-pressed')) === 'true');
  await dlg.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(800);
  const ed = calls('save_announcement').at(-1)?.[1].p;
  say('…and saves it by id, weekly', ed?.id === 'w2' && ed?.repeat === 'weekly' && ed?.send_now === false, JSON.stringify(ed));

  // ── a new one, later ──
  const compose = async () => {
    await page.getByRole('button', { name: 'Send announcement' }).first().click();
    await page.waitForTimeout(400);
    const d = page.getByRole('dialog', { name: 'Send an announcement' });
    await d.getByRole('button', { name: 'Next' }).click();
    await d.getByLabel('Title').fill('Pool closed');
    await d.getByLabel('Message').fill('The pool is closed for cleaning.');
    await d.getByRole('button', { name: 'Next' }).click();
    await page.waitForTimeout(300);
    return d;
  };
  let d = await compose();
  say('the last step asks when it goes: Now, Later, Repeat', (await d.locator('[data-when]').count()) === 3);
  await d.locator('[data-when="later"]').click();
  await page.waitForTimeout(400);
  const bg = await d.locator('[data-when]').evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  say('…and only Later looks chosen once the colours settle', /0\.22\)/.test(bg[1]) && !/0\.22\)/.test(bg[0]), JSON.stringify(bg));
  say('…choosing Later marks Later, not Now', (await d.locator('[data-when="later"]').getAttribute('aria-pressed')) === 'true' && (await d.locator('[data-when="now"]').getAttribute('aria-pressed')) === 'false');
  const day = new Date(now); day.setDate(now.getDate() + 3);
  const pad = (n) => String(n).padStart(2, '0');
  const local = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T07:30`;
  await d.locator('[data-send-at]').fill(local);
  await page.screenshot({ path: 'shots/admin-announcements-when.png' });
  await d.getByRole('button', { name: 'Schedule it' }).click();
  await page.waitForTimeout(800);
  const sc = calls('save_announcement').at(-1)?.[1].p;
  say('Later schedules it once at the time picked', !sc?.id && sc?.repeat === 'once' && sc?.send_now === false
    && new Date(sc?.send_at).getTime() === new Date(local).getTime(), JSON.stringify(sc));

  d = await compose();
  await d.locator('[data-announce-pin] input[type=checkbox]').check();
  await d.getByRole('button', { name: /^Send to / }).click();
  await page.waitForTimeout(800);
  const pn = calls('save_announcement').at(-1)?.[1].p;
  say('Now with a pin sends and pins in one call', pn?.send_now === true && pn?.pin === true && pn?.send_at === null, JSON.stringify(pn));

  // ── the desk, kept off repeats ──
  ROLE = 'staff'; rules = { ...rules, desk_repeat: false };
  await go('/notifications');
  d = await compose();
  say('a desk account the owner keeps off repeats sees Now and Later only', (await d.locator('[data-when]').count()) === 2 && (await d.locator('[data-when="repeat"]').count()) === 0);

  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
