/**
 * Membership transfer (0291) on the owner's and desk's app: Settings → Transfers starts Off and shows only
 * that row; turning it on shows every rule; a chip is one call with that rule; the fee saves with its reason.
 * Members shows a transfer request above the roster; Approve is one call (no account to pick when the receiver
 * is known); a request naming someone new needs an account picked first; Turn down asks why. A desk account
 * where the owner decides sees the request but no Approve. The dashboard's Needs you counts it. 0292: the
 * receiver-accepts chips; a request waiting for the receiver cannot be approved and says why. Admin on :5174.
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
  const tom = { id: 'mem2', role: 'member', status: 'active', first_name: 'Tom', last_name: 'Cruz', email: 'tom@x.test', phone: null, photo_url: null, created_at: iso(-30) };
  const TABLES = { profiles: [admin, lea, tom], notifications: [], memberships: [],
    member_profiles: [lea, tom].map((p) => ({ profile_id: p.id, qr_code: p.id, address: null, experience_level: 'beginner', profiles: p })),
    membership_plans: [
    { id: 'p1', name: 'Premium', tier: 'premium', price: 1500, is_active: true }, { id: 'p0', name: 'Free Plan', tier: 'free', price: 0, is_active: true }] };
  let ROLE = 'admin';
  let rules = { mode: 'off', receiver: 'members', has_plan: 'refuse', plan_ids: null, min_days: 7, max_times: 1, fee: 0, fee_reason: null, approver: 'desk', coach: 'ask', consent: 'ask' };
  const T = (id, receiver, extra = {}) => ({ id, member_id: 'mem1', member_name: 'Lea Lorenzana', receiver_id: receiver ? 'mem2' : null,
    receiver_name: receiver ? 'Tom Cruz' : null, receiver_label: receiver ? null : 'Ana Santos 0918', reason: 'Moving to Manila', with_package: false,
    created_at: iso(-1), plan_name: 'Premium', expiry_date: iso(25).slice(0, 10), days_left: 25, block: null, coach_name: null, ...extra });
  let TRANSFERS = [T('t1', true)];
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
      if (fn === 'membership_transfer_settings') return json(rules);
      if (fn === 'set_membership_transfer_settings') { rules = { ...rules, ...body.p }; return json(null); }
      if (fn === 'open_membership_transfers') return json(TRANSFERS);
      if (fn === 'may_decide_transfers') return json(ROLE === 'admin' || rules.approver === 'desk');
      if (fn === 'approve_membership_transfer') { TRANSFERS = TRANSFERS.filter((t) => t.id !== body.p_id); return json({ days: 25 }); }
      if (fn === 'decline_membership_transfer') { TRANSFERS = TRANSFERS.filter((t) => t.id !== body.p_id); return json(null); }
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
  const go = async (path) => { await page.goto(`http://localhost:5174${path}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2800); };

  // ── Settings → Transfers ──
  await go('/settings?tab=transfers');
  const ts = page.locator('[data-transfer-settings]');
  say('Settings has a Transfers section', (await ts.count()) === 1);
  say('off: only the switch row shows', (await ts.locator('[data-transfer-rule^="mode:"]').count()) === 3 && (await ts.locator('[data-transfer-rule^="receiver:"]').count()) === 0);
  await ts.locator('[data-transfer-rule="mode:days_package"]').click();
  await page.waitForTimeout(600);
  say('turning it on is one call', calls('set_membership_transfer_settings').at(-1)?.[1].p.mode === 'days_package');
  say('…and every rule shows: receiver, a plan already, plans, days, times, approver, coach, fee',
    (await ts.locator('[data-transfer-rule^="receiver:"]').count()) === 2 && (await ts.locator('[data-transfer-rule^="has_plan:"]').count()) === 2
    && (await ts.locator('[data-transfer-rule^="min_days:"]').count()) === 4 && (await ts.locator('[data-transfer-rule^="max_times:"]').count()) === 3
    && (await ts.locator('[data-transfer-rule^="approver:"]').count()) === 2 && (await ts.locator('[data-transfer-rule^="coach:"]').count()) === 2
    && (await ts.locator('[data-transfer-fee]').count()) === 1);
  say('0292: the person receiving: Accepts first or Is told after', (await ts.locator('[data-transfer-rule^="consent:"]').count()) === 2
    && (await ts.locator('[data-transfer-rule="consent:ask"]').getAttribute('aria-pressed')) === 'true');
  say('plans offered are paid ones only', (await ts.getByRole('button', { name: 'Premium' }).count()) === 1 && (await ts.getByRole('button', { name: 'Free Plan' }).count()) === 0);
  await ts.locator('[data-transfer-rule="approver:owner"]').click();
  await page.waitForTimeout(500);
  say('a rule chip is one call with that rule', calls('set_membership_transfer_settings').at(-1)?.[1].p.approver === 'owner');
  await ts.locator('[data-transfer-fee]').fill('200');
  await ts.getByRole('textbox', { name: 'Reason for the fee' }).fill('Paperwork');
  await ts.getByRole('button', { name: 'Save fee' }).click();
  await page.waitForTimeout(600);
  const fee = calls('set_membership_transfer_settings').at(-1)?.[1].p;
  say('the fee saves with its reason', fee?.fee === 200 && fee?.fee_reason === 'Paperwork', JSON.stringify(fee));
  await page.screenshot({ path: 'shots/admin-transfer-settings.png' });

  // ── Members: the queue ──
  TRANSFERS = [T('t1', true), T('t2', false)];
  // Since 2026-12-07 the requests are a Requests tab beside Members, never banners above the roster.
  const openReqs = async () => { await go('/members'); await page.locator('[data-open-requests]').click(); await page.waitForTimeout(400); };
  await go('/members');
  say('Members shows no request above the roster; the Requests tab counts 2', (await page.locator('[data-members-table] [data-transfer-request]').count()) === 0
    && (await page.locator('main [data-transfer-request]:visible').count()) === 0 && /Requests\s*2/.test(await page.locator('[data-open-requests]').innerText()));
  await page.locator('[data-open-requests]').click();
  await page.waitForTimeout(400);
  const reqs = page.locator('[data-requests-window] [data-transfer-request]');
  const first = reqs.first();
  say('…with who, how many days, to whom and why', /Lea Lorenzana asks to transfer 25 days to Tom Cruz/.test(await first.innerText()) && /Moving to Manila/.test(await first.innerText()));
  say('the tab opens both in a window', (await reqs.count()) === 2, `${await reqs.count()}`);
  const second = reqs.nth(1);
  say('someone new: Approve waits for an account to be picked', /not a member here yet/.test(await second.innerText()) && await second.locator('[data-transfer-approve]').isDisabled());
  await page.screenshot({ path: 'shots/admin-transfer-queue.png' });
  await reqs.nth(0).locator('[data-transfer-approve]').click();
  await page.waitForTimeout(900);
  const ap = calls('approve_membership_transfer').at(-1)?.[1];
  say('Approve is one call, with no account to pick', calls('approve_membership_transfer').length === 1 && ap?.p_id === 't1' && ap?.p_receiver === null, JSON.stringify(ap));
  const left = page.locator('[data-requests-window] [data-transfer-request]').first();
  await left.locator('[data-transfer-pick]').selectOption('mem2');
  await left.locator('[data-transfer-approve]').click();
  await page.waitForTimeout(900);
  const ap2 = calls('approve_membership_transfer').at(-1)?.[1];
  say('…and with the picked account for someone new', ap2?.p_id === 't2' && ap2?.p_receiver === 'mem2', JSON.stringify(ap2));
  TRANSFERS = [T('t3', true)];
  await openReqs();
  await page.locator('[data-transfer-request]').getByRole('button', { name: 'Turn down' }).click();
  const send = page.locator('[data-transfer-request]').getByRole('button', { name: 'Send' });
  say('Turn down waits for a reason', await send.isDisabled());
  await page.locator('[data-transfer-request] input').fill('Tom already has a plan');
  await send.click();
  await page.waitForTimeout(800);
  say('…then one call with it', calls('decline_membership_transfer').at(-1)?.[1].p_reason === 'Tom already has a plan');

  // ── 0292: waiting for the receiver ──
  TRANSFERS = [T('t5', true, { waiting: true })];
  await openReqs();
  const wr = page.locator('[data-transfer-request]').first();
  say('0292: a request waiting for the receiver cannot be approved, and says why', await wr.locator('[data-transfer-approve]').isDisabled()
    && /waiting for Tom Cruz to accept/.test(await wr.innerText()));

  // ── A desk account where the owner decides ──
  ROLE = 'staff';
  TRANSFERS = [T('t4', true)];
  await openReqs();
  const dr = page.locator('[data-transfer-request]');
  say('the desk sees the request, no Approve, and why', (await dr.count()) === 1 && (await dr.locator('[data-transfer-approve]').count()) === 0 && /The owner decides/.test(await dr.innerText()));

  // ── Needs you ──
  ROLE = 'admin';
  await go('/dashboard');
  const row = page.locator('[data-task="transfers"]');
  say("the dashboard's Needs you counts it", (await row.count()) === 1 && /1 transfer request/.test(await row.innerText().catch(() => '')));
  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
