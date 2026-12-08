/**
 * Coaching house rules (0235) on the owner's app, in light and dark:
 * Settings → Personal training asks the three questions and saves exactly what
 * is chosen — the share stays locked unless coaches are paid directly, and a
 * share or dues are saved only once a real number is typed; Trainers → Coach
 * pay shows each coach's share and dues, marks the share paid, records dues and
 * flags a coach behind; Dashboard → Needs you counts them. Judged as
 * admin-light-check.js in light.
 *
 * Fixture from admin-light-check.js; the new database answers are stateful.
 * Admin dev server on :5174.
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
    user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'lea@corefitness.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);

  const now = new Date();
  const iso = (d, h = 9) => { const x = new Date(now); x.setDate(now.getDate() + d); x.setHours(h, 5, 0, 0); return x.toISOString(); };
  const day = (d) => { const x = new Date(now.getTime() + 8 * 3600000); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
  const admin = { id: 'u1', role: 'admin', status: 'active', first_name: 'Lea', last_name: 'Lorenzana',
    email: 'lea@corefitness.test', phone: null, photo_url: null, created_at: iso(-400) };
  const NAMES = [['Aileen', 'Lopez'], ['Aileen', 'Navarro'], ['Ana', 'Andrada'], ['Ana', 'Iturralde'], ['Ana', 'Par'], ['Ana', 'Ramos'],
    ['Angelica', 'Lopez'], ['Angelica', 'Reyes'], ['Angelica', 'Rivera'], ['Ben', 'Cruz'], ['Carla', 'Diaz'], ['Dino', 'Santos']];
  const STATUSES = ['cancelled', 'active', 'active', 'pending', 'active', 'active', 'expired', 'active', 'frozen', 'active', 'active', 'expired'];
  const members = NAMES.map(([f, l], i) => ({ id: `m${i}`, role: 'member', status: i === 0 ? 'suspended' : i === 11 ? 'pending_approval' : 'active',
    first_name: f, last_name: l, email: `${f.toLowerCase()}.${l.toLowerCase()}@seed.corefitness-test.com`, phone: `+63 9${String(10 + i)}0 080 54${String(10 + i)}`,
    photo_url: null, created_at: iso(-200 + i) }));
  const T = [['Bianca', 'Soriano', 'Rehab & Injury Prevention'], ['Dante', 'Evangelista', 'Powerlifting'], ['Jen', 'Lacsamana', 'HIIT & Fat Loss']]
    .map(([f, l, sp], i) => ({ id: `t${i}`, role: 'trainer', status: 'active', first_name: f, last_name: l, email: `coach.${f.toLowerCase()}@seed.corefitness-test.com`,
      phone: null, photo_url: null, created_at: iso(-300), _sp: sp }));
  const PLANS = [
    { id: 'p1', name: 'Premium', price: 1500, duration_days: 30, tier: 'premium', is_active: true },
    { id: 'p2', name: 'Free Plan', price: 0, duration_days: null, tier: 'free', is_active: true },
    { id: 'p3', name: 'Free Trial', price: 0, duration_days: 30, tier: 'freemium', is_active: true },
  ];
  const TABLES = {
    profiles: [admin, ...members, ...T],
    member_profiles: members.map((m, i) => ({ profile_id: m.id, gym_id: 'gym-1', qr_code: `QR-${m.id}`, experience_level: ['beginner', 'intermediate', 'advanced'][i % 3],
      address: 'Mamburao', date_of_birth: '1998-04-12', gender: 'female', created_at: m.created_at, profiles: m })),
    trainer_profiles: T.map((t) => ({ profile_id: t.id, specialization: t._sp, bio: null, availability: null, years_experience: 5,
      certifications: [], focus_areas: [], achievements: null, profiles: t })),
    membership_plans: PLANS,
    memberships: members.map((m, i) => {
      const plan = PLANS[i % 3];
      return { id: `ms${i}`, member_id: m.id, plan_id: plan.id, status: STATUSES[i], start_date: day(-20), expiry_date: plan.duration_days ? day(i === 2 ? 1 : 10 + i) : null,
        never_expires: !plan.duration_days, frozen_at: null, created_at: iso(-20), membership_plans: plan };
    }),
    attendance: [
      { id: 'a1', member_id: 'm1', check_in_time: iso(0, 7), method: 'qr', activity: 'Weight Training' },
      { id: 'a2', member_id: 'm2', check_in_time: iso(0, 8), method: 'manual', activity: null },
      { id: 'a3', member_id: 'm4', check_in_time: iso(-2, 18), method: 'qr', activity: 'Cardio' },
      { id: 'a4', member_id: 'm1', check_in_time: iso(-5, 18), method: 'qr', activity: 'Strength Training' },
    ],
    gym_invitations: [], payments: [], notifications: [], bookings: [], pt_sessions: [],
    gym_settings: [{ id: true, gym_id: 'gym-1', gym_name: 'G Fitness', activity_options: ['Weight Training', 'Cardio', 'Strength Training'],
      day_pass_on: true, day_pass_price: 150, pack5_price: 650, pack10_price: 1200, guest_nudge_visits: 3 }],
  };
  const RPC_CALLS = [];
  const RPC = { guest_visits_on: [], my_gym_modules: [], my_gyms: [], my_announcements: [], my_gym_features: [], list_invitations: [],
    // A frozen member whose coach has not said yet, and one already answered (0235).
    my_coaching_pauses: [
      { id: 'zp1', coaching_id: 'k1', member_id: 'm1', member_name: 'Rina Cruz', trainer_id: 't1', trainer_name: 'Rae Santos', frozen_on: '2026-12-01', decision: 'pending', decided_at: null, resumed_on: null, days_credited: null, ends_on: '2027-03-01' },
      { id: 'zp2', coaching_id: 'k2', member_id: 'm2', member_name: 'Old Answer', trainer_id: 't1', trainer_name: 'Rae Santos', frozen_on: '2026-11-01', decision: 'keep', decided_at: null, resumed_on: null, days_credited: null, ends_on: '2027-01-01' },
    ] };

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
      headers: { 'Content-Range': `0-0/${Array.isArray(b) ? b.length : 1}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (pathname.startsWith('/auth/v1/')) return json(pathname.includes('/user') ? session.user : { ...session });
    if (pathname.startsWith('/rest/v1/rpc/')) {
      const fn = pathname.split('/rest/v1/rpc/')[1];
      try { RPC_CALLS.push([fn, JSON.parse(req.postData() || '{}')]); } catch { RPC_CALLS.push([fn, {}]); }
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'G Fitness', slug: 'g-fitness', role: 'admin', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'live' }]);
      return json(fn in RPC ? RPC[fn] : []);
    }
    if (pathname.startsWith('/rest/v1/')) {
      const t = pathname.split('/rest/v1/')[1].replace('gym_people', 'profiles');
      if (req.method() !== 'GET') return json([]);
      let rows = TABLES[t] ?? [];
      for (const [k, v] of params) {
        if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
        let m = /^eq\.(.*)$/.exec(v);
        if (m && rows.length && k in rows[0]) rows = rows.filter((r) => String(r[k]) === m[1]);
        m = /^gte\.(.*)$/.exec(v);
        if (m && rows.length && k in rows[0]) rows = rows.filter((r) => String(r[k]) >= m[1]);
        m = /^lte?\.(.*)$/.exec(v);
        if (m && rows.length && k in rows[0]) rows = rows.filter((r) => String(r[k]) <= m[1] + (k.endsWith('_time') ? 'T23:59:59Z' : ''));
      }
      return json(one ? (rows[0] ?? null) : rows);
    }
    return json([]);
  });

  // What the owner asked for (2026-11-03, 2026-11-06): in light every word is plainly seen, fills are
  // solid with white words, the lines dark mode draws are drawn too, and nothing dark is left behind.
  // Each finding is walked up to the first painted background:
  //   words (or a field's typed value) under 3:1 against what is behind them;
  //   a gradient behind words — light mode's fills are solid (a photo's scrim is exempt);
  //   dark words on a coloured fill — a filled thing carries white words;
  //   a line that disappears into what is behind it (dark mode's white hairlines on white);
  //   a near-black block bigger than a dot — a dark-mode fill that never turned light.
  const faint = () => page.evaluate(() => {
    const rgb = (s) => {
      const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s);
      if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
      // color-mix() computes to color(srgb r g b / a), 0–1 — unread, every tinted ground passed as see-through (2026-11-07).
      const c = /color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+))?\)/.exec(s);
      return c ? [+c[1] * 255, +c[2] * 255, +c[3] * 255, c[4] === undefined ? 1 : +c[4]] : null;
    };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
    const sat = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
    const kept = (el) => !!el.closest('.keep-dark, img, video, canvas, svg, [data-photo-viewer], [data-tv-preview], [data-light-exempt]');
    // A colour, or { grad } when words sit on a gradient, or 'photo' when a picture is behind them.
    const bgOf = (el, ignoreImage) => {
      const layers = [];
      for (let n = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        const img = cs.backgroundImage;
        if (!ignoreImage && img && img !== 'none') return img.includes('url(') ? 'photo' : { grad: `${n.tagName.toLowerCase()}.${String(n.className).split(' ').slice(0, 2).join('.')} ${img.slice(0, 70)}` };
        const c = rgb(cs.backgroundColor);
        if (c && c[3] > 0.6) return layers.reduceRight((under, top) => over(top, under), c);
        // A see-through fill is blended with what is behind it, never skipped — a 55% near-black
        // row read as "the page" and passed while it showed grey.
        if (c && c[3] >= 0.12) layers.push(c);
      }
      return layers.reduceRight((under, top) => over(top, under), [246, 246, 249, 1]);
    };
    const tag = (el) => `<${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').filter(Boolean).slice(0, 2).join('.') : ''}>`;
    const label = (el) => `"${String(/^(INPUT|TEXTAREA)$/.test(el.tagName) ? el.value : el.textContent ?? '').trim().slice(0, 24)}"`;
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || +cs.opacity < 0.5 || kept(el)) continue;
      // Lines: a drawn border must stand off what is behind it.
      for (const side of ['Top', 'Bottom', 'Left', 'Right']) {
        if (parseFloat(cs[`border${side}Width`]) < 1 || cs[`border${side}Style`] === 'none') continue;
        const bc = rgb(cs[`border${side}Color`]); if (!bc || bc[3] < 0.02) continue; // transparent on purpose
        const behind = bgOf(el.parentElement ?? el, true);
        if (!Array.isArray(behind)) continue;
        const own = rgb(cs.backgroundColor);
        const ground = own && own[3] > 0.6 ? own : behind;
        if (ratio(over(bc, ground), ground) < 1.06 && ratio(over(bc, behind), behind) < 1.06) { bad.push(`invisible line ${tag(el)} ${side.toLowerCase()} (${cs[`border${side}Color`]} on rgb(${ground.slice(0, 3).map(Math.round).join(', ')}))`); break; }
      }
      const field = /^(INPUT|TEXTAREA)$/.test(el.tagName) && !/checkbox|radio|range|color|file|hidden/.test(el.type) && el.value?.trim();
      const words = el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      if (field || words) {
        const fg = rgb(cs.color); const bg = bgOf(el, !!field);
        if (bg && bg.grad) { bad.push(`gradient behind ${label(el)} [${bg.grad}]`); continue; }
        if (!fg || !Array.isArray(bg) || fg[3] < 0.5) continue;
        const c = ratio(fg, bg);
        if (c < 3) { bad.push(`${label(el)} ${c.toFixed(1)}:1`); continue; }
        // A coloured fill (saturated, not a pale tint) or a dark one carries light words.
        // Amber kept amber in light (owner, 2026-12-06) carries dark words when they read at 4.5:1: white on it is 2.1:1.
        const amberFill = bg[0] > 200 && bg[2] < 90 && bg[0] - bg[2] > 150 && c >= 4.5;
        if (!field && !amberFill && ((sat(bg) > 0.45 && lum(bg) < 0.5) || lum(bg) < 0.2) && lum(fg) < lum(bg)) bad.push(`dark words on a fill ${label(el)}`);
        continue;
      }
      const c = rgb(cs.backgroundColor);
      if (c && c[3] > 0.8 && lum(c) < 0.05 && r.width * r.height > 900 && !el.querySelector('video, canvas')) bad.push(`dark block ${tag(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      // A dark gradient is a dark block too (owner, 2026-11-07: Equipment's #2a2050→#14323a squares passed as "an image").
      const gi = cs.backgroundImage;
      if (gi && gi.includes('gradient') && !gi.includes('url(') && r.width * r.height > 900) {
        const stops = [...gi.matchAll(/rgba?\([^)]*\)/g)].map((m) => rgb(m[0])).filter((s) => s && s[3] > 0.6);
        if (stops.length && stops.every((s) => lum(s) < 0.05)) bad.push(`dark gradient block ${tag(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    return [...new Set(bad)].slice(0, 10);
  });

  const H2 = { 'Access-Control-Allow-Origin': '*' };
  const ok = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', headers: H2, body: JSON.stringify(b) });
  const argsOf = (r) => { try { return JSON.parse(r.request().postData() || '{}'); } catch { return {}; } };
  const manila = new Date(Date.now() + 8 * 3600000);
  const monthKey = (back) => new Date(Date.UTC(manila.getUTCFullYear(), manila.getUTCMonth() - back, 1)).toISOString().slice(0, 10);
  const THIS = monthKey(0), LAST = monthKey(1);
  let feeMode = 'included';
  const rules = { pause: 'never', cut_on: false, cut_percent: 0, dues_on: false, dues_amount: 0, dues_since: null };
  const settled = new Set(); const duesPaid = new Map();
  const calls = [];
  await page.route('**/rest/v1/rpc/coaching_settings', (r) => ok(r, [{ modes: ['pick_pt', 'desk_assigns', 'coach_invites'], lengths: [1, 3, 6], fee_mode: feeMode }]));
  await page.route('**/rest/v1/rpc/set_coaching_settings', (r) => { feeMode = argsOf(r).p_fee_mode; ok(r, null); });
  await page.route('**/rest/v1/rpc/coaching_prices', (r) => ok(r, []));
  await page.route('**/rest/v1/rpc/coaching_house_rules', (r) => ok(r, [rules]));
  await page.route('**/rest/v1/rpc/set_coaching_house_rules', (r) => {
    const a = argsOf(r); calls.push(['rules', a]);
    rules.pause = a.p_pause; rules.cut_on = a.p_cut_on; if (a.p_cut_on) rules.cut_percent = a.p_cut_percent;
    // As the database does on switching dues on — here two months back, so a coach can be behind.
    if (a.p_dues_on && !rules.dues_on) rules.dues_since = monthKey(2);
    rules.dues_on = a.p_dues_on; if (a.p_dues_on) rules.dues_amount = a.p_dues_amount;
    ok(r, null);
  });
  const PAID = { t0: { [THIS]: [6000, 2], [LAST]: [3000, 1] }, t1: { [THIS]: [4000, 1], [LAST]: [0, 0] } };
  const COACH_NAMES = { t0: 'Bianca Soriano', t1: 'Dante Evangelista' };
  await page.route('**/rest/v1/rpc/coach_earnings', (r) => ok(r, rules.cut_on ? ['t0', 't1'].flatMap((t) => [THIS, LAST].map((m) => ({
    trainer_id: t, trainer_name: COACH_NAMES[t], month: m, paid_total: PAID[t][m][0], packages: PAID[t][m][1], percent: rules.cut_percent,
    owed: Math.round(PAID[t][m][0] * rules.cut_percent) / 100, settled: settled.has(`${t}|${m}`), settled_at: null,
  }))) : []));
  await page.route('**/rest/v1/rpc/settle_coach_cut', (r) => { const a = argsOf(r); calls.push(['settle', a]); settled.add(`${a.p_trainer}|${a.p_month}`); ok(r, null); });
  await page.route('**/rest/v1/rpc/coach_dues', (r) => ok(r, rules.dues_on ? ['t0', 't1'].flatMap((t) => [THIS, LAST, monthKey(2)].map((m) => {
    // Dante paid the two earlier months; Bianca paid none — so she is behind by two.
    const p = duesPaid.get(`${t}|${m}`) ?? (t === 't1' && m !== THIS ? { amount: rules.dues_amount, method: 'gcash' } : null);
    return { trainer_id: t, trainer_name: COACH_NAMES[t], month: m, due: rules.dues_amount, paid: p?.amount ?? null, method: p?.method ?? null, recorded_at: p ? new Date().toISOString() : null };
  })) : []));
  await page.route('**/rest/v1/rpc/record_coach_dues', (r) => { const a = argsOf(r); calls.push(['dues', a]); duesPaid.set(`${a.p_trainer}|${a.p_month}`, { amount: a.p_amount, method: a.p_method }); ok(r, null); });
  // 0321: the gym's share of single sessions. Bianca held two yesterday; Dante's yesterday is already given.
  const single = { share_on: false, amount: 0, group_mode: 'per_session', since: null };
  const dayKey = (back) => new Date(manila.getTime() - back * 86400000).toISOString().slice(0, 10);
  const singleGiven = new Set();
  await page.route('**/rest/v1/rpc/single_session_share', (r) => ok(r, [single]));
  await page.route('**/rest/v1/rpc/set_single_session_share', (r) => {
    const a = argsOf(r); calls.push(['single', a]);
    if (a.p_on && !single.share_on) single.since = dayKey(10);
    single.share_on = a.p_on; if (a.p_on) single.amount = a.p_amount; single.group_mode = a.p_group;
    ok(r, null);
  });
  await page.route('**/rest/v1/rpc/single_session_shares', (r) => ok(r, single.share_on ? [
    { trainer_id: 't0', trainer_name: COACH_NAMES.t0, day: dayKey(1), sessions: 2, open_sessions: singleGiven.has('t0') ? 0 : 2,
      owed: singleGiven.has('t0') ? 0 : 2 * single.amount, paid: singleGiven.has('t0') ? 2 * single.amount : 0, paid_at: null },
    { trainer_id: 't1', trainer_name: COACH_NAMES.t1, day: dayKey(1), sessions: 1, open_sessions: 0, owed: 0, paid: single.amount, paid_at: new Date().toISOString() },
  ] : []));
  await page.route('**/rest/v1/rpc/settle_single_shares', (r) => { const a = argsOf(r); calls.push(['settleSingle', a]); singleGiven.add(a.p_trainer); ok(r, 200); });
  await page.route('**/rest/v1/rpc/my_color_mode', (r) => ok(r, 'system'));

  await page.setViewportSize({ width: 1600, height: 1000 });
  const out = [];
  const say = (label, good, extra = '') => out.push(`${label}: ${good ? 'yes' : 'MISSING ' + extra}`);
  const go = async (p) => { await page.goto('http://localhost:5174' + p, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2200); };
  const lastRules = () => [...calls].reverse().find((c) => c[0] === 'rules')?.[1];
  await page.emulateMedia({ colorScheme: 'light' });

  // ---- Settings → Personal training: the three questions ----
  await go('/settings?tab=coaching');
  const box = page.locator('[data-coaching-rules]');
  say('Settings asks the three coaching questions', (await box.count()) === 1
    && (await box.locator('[data-pause-rule]').count()) === 3 && (await box.locator('[data-cut-rule]').count()) === 1 && (await box.locator('[data-dues-rule]').count()) === 1);
  say('the share is locked, and says why, while the gym is paid', (await box.locator('[data-cut-locked]').count()) === 1
    && await box.locator('[data-cut-rule] [role="radio"]').last().isDisabled());
  await box.locator('[data-pause-rule="with_membership"]').click();
  await page.waitForTimeout(500);
  say('choosing "pauses with the membership" saves exactly that', lastRules()?.p_pause === 'with_membership', JSON.stringify(lastRules()));
  await page.locator('[data-fee-mode="trainer_direct"]').click();
  await page.waitForTimeout(800);
  say('paid to the coach: the share unlocks', (await box.locator('[data-cut-locked]').count()) === 0);
  const before = calls.length;
  await box.locator('[data-cut-rule] [role="radio"]').last().click();
  await page.waitForTimeout(400);
  say('"Yes" alone saves nothing — the app never invents a percent', calls.length === before && (await box.locator('[data-cut-percent]').count()) === 1);
  await box.locator('[data-cut-percent]').fill('5');
  await box.locator('[data-cut-percent]').blur();
  await page.waitForTimeout(500);
  say('typing 5% saves the share at 5%', lastRules()?.p_cut_on === true && lastRules()?.p_cut_percent === 5, JSON.stringify(lastRules()));
  await box.locator('[data-dues-rule] [role="radio"]').last().click();
  await box.locator('[data-dues-amount]').fill('500');
  await box.locator('[data-dues-amount]').blur();
  await page.waitForTimeout(500);
  say('typing 500 saves dues of 500 a month, keeping the share', lastRules()?.p_dues_on === true && lastRules()?.p_dues_amount === 500 && lastRules()?.p_cut_on === true, JSON.stringify(lastRules()));
  const lastSingle = () => [...calls].reverse().find((c) => c[0] === 'single')?.[1];
  const sBox = box.locator('[data-single-rule]');
  say('Settings asks about single sessions too', (await sBox.count()) === 1);
  const sBefore = calls.length;
  await sBox.locator('[role="radio"]').nth(1).click();
  await page.waitForTimeout(400);
  say('"Yes" alone saves no single session amount', calls.length === sBefore && (await sBox.locator('[data-single-amount]').count()) === 1);
  await sBox.locator('[data-single-amount]').fill('100');
  await sBox.locator('[data-single-amount]').blur();
  await page.waitForTimeout(500);
  say('typing 100 saves ₱100 a session, once per session', lastSingle()?.p_on === true && lastSingle()?.p_amount === 100 && lastSingle()?.p_group === 'per_session', JSON.stringify(lastSingle()));
  await sBox.locator('[data-single-group="per_member"]').click();
  await page.waitForTimeout(500);
  say('choosing once for each person saves that, keeping ₱100', lastSingle()?.p_group === 'per_member' && lastSingle()?.p_amount === 100 && lastSingle()?.p_on === true, JSON.stringify(lastSingle()));
  await sBox.locator('[data-single-group="per_session"]').click();
  await page.waitForTimeout(500);
  let f = await faint();
  say('the questions are right in light (words, fills, lines)', f.length === 0, f.join(' | '));
  await box.screenshot({ path: 'shots/coaching-rules-light.png' });

  // ---- Dashboard → Needs you, before the desk marks anything ----
  await go('/dashboard');
  await page.waitForTimeout(800);
  const needs0 = await page.locator('body').innerText();
  say('Needs you lists Bianca owing ₱200 for single sessions', /1 coach owes for single sessions/.test(needs0) && /Bianca · ₱200/.test(needs0), (needs0.match(/.{0,40}single sessions.{0,40}/) ?? ['(not shown)'])[0]);

  // ---- Trainers → Coach pay ----
  await go('/trainers?view=pay');
  const share = page.locator('[data-coach-share]');
  const bianca = share.locator('[data-share-row="t0"]');
  const bText = (await bianca.count()) ? await bianca.innerText() : '(no row)';
  say("Coach pay shows Bianca's month: 6,000 paid to her, the gym's 5% is 300", /₱6,000/.test(bText) && /₱300/.test(bText), bText);
  if (await bianca.count()) {
    await bianca.getByRole('button', { name: 'Mark paid' }).click();
    await page.waitForTimeout(800);
  }
  say("the desk marks Bianca's share paid, for this month", calls.some((c) => c[0] === 'settle' && c[1].p_trainer === 't0' && c[1].p_month === THIS)
    && (await share.locator('[data-share-row="t0"]').count()) === 1 && /Paid to the gym/.test(await share.locator('[data-share-row="t0"]').innerText()));
  const sg = page.locator('[data-single-share]');
  const sRow = sg.locator(`[data-single-row="t0${dayKey(1)}"]`);
  const sText = (await sRow.count()) ? await sRow.innerText() : '(no row)';
  say("Single sessions shows Bianca's yesterday: 2 sessions, ₱200 owed", /₱200/.test(sText) && /	2	/.test(sText), sText);
  say("…and Dante's yesterday reads given", /Paid to the gym/.test(await sg.locator(`[data-single-row="t1${dayKey(1)}"]`).innerText().catch(() => '')));
  if (await sRow.count()) { await sRow.getByRole('button', { name: 'Mark paid' }).click(); await page.waitForTimeout(800); }
  const ss = calls.find((c) => c[0] === 'settleSingle');
  say("the desk marks Bianca's yesterday paid", ss?.[1]?.p_trainer === 't0' && ss?.[1]?.p_day === dayKey(1)
    && /Paid to the gym/.test(await sg.locator(`[data-single-row="t0${dayKey(1)}"]`).innerText().catch(() => '')), JSON.stringify(ss));
  const dues = page.locator('[data-coach-dues]');
  const t0row = dues.locator('[data-dues-row="t0"]');
  say('Bianca is flagged behind on dues (2 months); Dante is not',
    (await t0row.locator('[data-dues-behind]').count()) === 1 && /2 months/.test(await t0row.innerText())
    && (await dues.locator('[data-dues-row="t1"] [data-dues-behind]').count()) === 0, (await t0row.count()) ? await t0row.innerText() : '(no row)');
  if (await t0row.count()) {
    await t0row.getByRole('button', { name: 'Record' }).click();
    await dues.locator('[data-dues-form] select').selectOption('gcash');
    await dues.locator('[data-dues-form]').getByRole('button', { name: 'Save' }).click();
    await page.waitForTimeout(800);
  }
  const rec = calls.find((c) => c[0] === 'dues');
  say("recording Bianca's dues sends 500 by GCash for this month", !!rec && rec[1].p_trainer === 't0' && rec[1].p_amount === 500 && rec[1].p_method === 'gcash' && rec[1].p_month === THIS, JSON.stringify(rec));
  f = await faint();
  say('Coach pay is right in light (words, fills, lines)', f.length === 0, f.join(' | '));
  await page.screenshot({ path: 'shots/coach-pay-light.png' });

  // ---- Dashboard → Needs you ----
  await go('/dashboard');
  await page.waitForTimeout(800);
  const needs = await page.locator('body').innerText();
  say('Needs you no longer lists single sessions once Bianca has given', !/for single sessions/.test(needs));
  say('Needs you counts the coach still behind on dues', /1 coach behind on dues/.test(needs), (needs.match(/.{0,30}behind on dues.{0,30}/) ?? ['(not shown)'])[0]);

  // ---- Personal training → To decide: a frozen member's coaching waits on the coach; the owner may answer ----
  await go('/personal-training');
  const pz = await page.locator('[data-coaching-pauses]').innerText().catch(() => '');
  say('To decide lists the coaching pause still waiting, and only that one', /Rina Cruz/.test(pz) && /waiting for Rae Santos/.test(pz) && !/Old Answer/.test(pz), pz.replace(/\s+/g, ' ').slice(0, 200));
  // The page's first-visit tour covers it; the click itself is what is tested.
  await page.locator('[data-pause-yes]').dispatchEvent('click');
  await page.waitForTimeout(600);
  const dp = RPC_CALLS.find(([f]) => f === 'decide_coaching_pause');
  say('the owner answers for the coach: pause too', dp?.[1]?.p_id === 'zp1' && dp?.[1]?.p_pause === true, JSON.stringify(dp));

  // ---- the same screens in dark, to look at ----
  await page.emulateMedia({ colorScheme: 'dark' });
  await go('/settings?tab=coaching');
  await page.locator('[data-coaching-rules]').screenshot({ path: 'shots/coaching-rules-dark.png' });
  await go('/trainers?view=pay');
  await page.screenshot({ path: 'shots/coach-pay-dark.png' });
  return out.join(String.fromCharCode(10));
}
