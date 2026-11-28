/**
 * Membership transfer (0291) on the phone: Pause or cancel shows "Transfer to someone" only when the gym
 * allows transfers; the page shows the gym's own rules (days left, fee and its reason, who can receive,
 * who decides); the package box appears with a coach; sending is one RPC with the receiver, reason and
 * package; the open ask shows with Withdraw; a block (too few days) replaces the form; with transfers off,
 * no row and the page says so. Light mode words readable. 0292: the open ask says it waits for the
 * receiver; an incoming offer shows who and how many days, with Accept and Decline. Member dev server on :5173.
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
  const sessionFor = (id, email) => ({
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {} },
  });
  const now = new Date();
  const dstr = (d) => { const x = new Date(now); x.setDate(now.getDate() + d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const MEMBER = 'a3f92b00-0000-4000-8000-000000000021';
  const ME = { id: MEMBER, first_name: 'Lea', last_name: 'Lorenzana', email: 'lea@transfer-test.com', role: 'member', status: 'active', phone: null, photo_url: null, created_at: now.toISOString() };
  const PREMIUM = { id: 'p3', name: 'Premium', tier: 'premium', price: 1500, duration_days: 30, is_active: true, description: 'All',
    can_book_classes: true, can_book_pt: true, class_bookings_per_week: null, pt_sessions_per_month: null };
  const DB = {
    profiles: [ME],
    member_profiles: [{ profile_id: MEMBER, experience_level: 'beginner', qr_code: MEMBER, created_at: now.toISOString(), profiles: ME }],
    membership_plans: [PREMIUM],
    memberships: [{ id: 'ms1', member_id: MEMBER, plan_id: 'p3', status: 'active', start_date: dstr(-5), expiry_date: dstr(25), never_expires: false, frozen_at: null, created_at: now.toISOString(), membership_plans: PREMIUM }],
  };
  const RULES = { mode: 'days_package', receiver: 'members', has_plan: 'refuse', min_days: 7, max_times: 1, fee: 200, fee_reason: 'Paperwork', approver: 'desk', coach: 'ask', consent: 'ask' };
  let state = { rules: RULES, days_left: 25, block: null, package: { coach: 'Gabby Coach', ends_on: dstr(40) }, request: null };
  const CALLS = [];

  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const path = qi === -1 ? after : after.slice(0, qi);
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, status = 200) => {
      const n = Array.isArray(b) ? b.length : 1;
      return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b),
        headers: { 'Content-Range': `0-${Math.max(n - 1, 0)}/${n}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    };
    if (path.startsWith('/storage/')) return route.fulfill({ status: 404, body: '' });
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? sessionFor(ME.id, ME.email).user : sessionFor(ME.id, ME.email));
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch { /* none */ }
      CALLS.push([fn, body]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', role: 'member', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1 }]);
      if (fn === 'my_gym_app') return json([{ gym_id: 'gym-1', gym_name: 'Core Fitness Lab', slug: 'lab', short_name: null, logo_url: null, accent: 'violet',
        points_name: null, points_name_short: null, welcome_message: null, tagline: null, vocabulary: null, modules: { reels: false } }]);
      if (fn === 'my_transfer_state') return json(state);
      if (fn === 'request_membership_transfer') {
        state = { ...state, request: { id: 'tr1', status: 'open', reason: body.p_reason, receiver: 'Tom Cruz', with_package: body.p_with_package, created_at: now.toISOString(), closed_at: null, close_note: null, days_moved: null, receiver_ok: false } };
        return json({ id: 'tr1', receiver: 'Tom Cruz', found: true });
      }
      if (fn === 'answer_membership_transfer') { state = { ...state, incoming: [] }; return json(null); }
      if (fn === 'withdraw_membership_transfer') { state = { ...state, request: { ...state.request, status: 'withdrawn' } }; return json(null); }
      if (fn === 'my_features') return json(['workout_tracker'].map((key) => ({ key, label: key, description: key, enabled: true })));
      if (fn === 'my_membership_request' || fn === 'my_coachings') return json([]);
      return json(null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1].replace('gym_people', 'profiles');
    if (req.method() !== 'GET') return json([], 201);
    const rows = DB[t] ?? [];
    return json(one ? (rows[0] ?? null) : rows);
  });

  const out = [];
  const say = (label, ok, extra = '') => out.push(`${label}: ${ok ? 'yes' : 'MISSING ' + extra}`);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)));
  await page.setViewportSize({ width: 393, height: 852 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(([k, s]) => { try { if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify(s)); window.__CF_NO_TOURS = true; } catch { /* another frame */ } }, [KEY, sessionFor(MEMBER, ME.email)]);
  const go = async (p) => {
    await page.goto(`http://localhost:5173${p}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#boot', { state: 'detached', timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(2200);
  };
  const calls = (f) => CALLS.filter(([x]) => x === f);
  const lum = (s) => { const [r, g, b] = (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };

  await go('/member/pause-or-cancel');
  const row = page.getByText('Transfer to someone');
  say('Pause or cancel offers Transfer to someone', (await row.count()) === 1);
  await row.click();
  await page.waitForTimeout(1500);
  const pg = page.locator('[data-transfer-page]');
  const text = await pg.innerText().catch(() => '');
  say('it opens the transfer page', /\/member\/transfer/.test(page.url()) && (await pg.count()) === 1, page.url());
  say("the page shows the gym's rules: 25 days, the ₱200 fee and its reason, members only, the minimum",
    /25 days left/.test(text) && /₱200/.test(text) && /Paperwork/.test(text) && /already be a member/.test(text) && /At least 7 days/.test(text), text.slice(0, 300));
  say('the package box names the coach', /Gabby Coach/.test(await page.locator('label', { has: page.locator('[data-transfer-package]') }).innerText().catch(() => '')));
  say('Send waits for a person and a reason', await page.getByRole('button', { name: 'Send to the desk' }).isDisabled());
  await page.screenshot({ path: 'shots/member-transfer.png' });
  await page.locator('[data-transfer-who]').fill('tom_u');
  await page.locator('[data-transfer-reason]').fill('Moving to Manila');
  await page.locator('[data-transfer-package]').check();
  await page.getByRole('button', { name: 'Send to the desk' }).click();
  await page.waitForTimeout(1500);
  const sent = calls('request_membership_transfer').at(-1)?.[1];
  say('Send is one call with the person, the reason and the package', calls('request_membership_transfer').length === 1
    && sent?.p_receiver === 'tom_u' && sent?.p_reason === 'Moving to Manila' && sent?.p_with_package === true, JSON.stringify(sent));
  say('0292: the open ask says it waits for Tom to accept', /Waiting for Tom Cruz to accept/.test(await page.locator('[data-transfer-waiting]').innerText().catch(() => '')));
  say('the open ask shows, with Withdraw', /To Tom Cruz, with your coaching/.test(await pg.innerText()) && (await page.getByRole('button', { name: 'Withdraw this' }).count()) === 1);
  await page.getByRole('button', { name: 'Withdraw this' }).click();
  await page.waitForTimeout(1200);
  say('Withdraw is one call, and the form is back', calls('withdraw_membership_transfer').length === 1 && (await page.locator('[data-transfer-who]').count()) === 1);

  state = { ...state, request: null, days_left: 4, block: 'A transfer needs at least 7 days left. You have 4.' };
  await go('/member/transfer');
  say('a block replaces the form, in the database\'s words', /at least 7 days left/.test(await page.locator('[data-transfer-block]').innerText().catch(() => ''))
    && (await page.locator('[data-transfer-who]').count()) === 0);

  await page.emulateMedia({ colorScheme: 'light' });
  state = { ...state, block: null, days_left: 25 };
  await go('/member/transfer');
  const c = await page.locator('[data-transfer-page]').getByText(/days left move to them/).first().evaluate((el) => getComputedStyle(el).color).catch(() => 'not found');
  say('light: the words are dark', lum(c) < 0.5, c);
  await page.screenshot({ path: 'shots/member-transfer-light.png' });

  // ── 0292: an offer to me ──
  state = { ...state, incoming: [{ id: 'in1', from: 'Ana Reyes', days_left: 18, plan: 'Premium', with_package: false, coach: null, created_at: now.toISOString() }] };
  await go('/member/transfer');
  const offer = page.locator('[data-transfer-incoming]');
  say('0292: an offer shows who and how many days, with Accept and Decline', /Ana Reyes offers you 18 days of Premium/.test(await offer.innerText().catch(() => ''))
    && (await offer.getByRole('button', { name: 'Decline' }).count()) === 1);
  await offer.getByRole('button', { name: 'Accept' }).click();
  await page.waitForTimeout(1200);
  const an = calls('answer_membership_transfer').at(-1)?.[1];
  say('0292: Accept is one call with yes', an?.p_id === 'in1' && an?.p_accept === true, JSON.stringify(an));

  await page.emulateMedia({ colorScheme: 'dark' });
  state = { ...state, rules: { ...RULES, mode: 'off' } };
  await go('/member/pause-or-cancel');
  say('transfers off: no Transfer row', (await page.getByText('Transfer to someone').count()) === 0);
  await go('/member/transfer');
  say('transfers off: the page says so', (await page.locator('[data-transfer-off]').count()) === 1);
  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
