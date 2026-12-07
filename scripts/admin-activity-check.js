/**
 * The Activity log after 0165: the shop, coaching, rewards and the team are
 * logged by triggers, and each has its own filter chip — a chip asks the
 * database for its prefixes, and a row links to the screen that owns it.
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
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u2', role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: exp,
    user: { id: 'u2', aud: 'authenticated', role: 'authenticated', email: 'ana@anafitness.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);
  const g = { gym_id: 'gym-a', gym_name: 'Ana Gymanigga', slug: 'ana-gym', short_name: 'anafitness', accent: 'violet' };
  const iso = (d) => new Date(Date.now() - d * 86400000).toISOString();

  const ROWS = [
    { id: 5, occurred_at: iso(0), action: 'shop.sale_voided', subject_type: 'shop_sale', summary: 'Voided a ₱150.00 sale: Rang up twice' },
    { id: 4, occurred_at: iso(0), action: 'shop.sale', subject_type: 'shop_sale', summary: 'Sold ₱150.00 to Mara Cruz', actor_role: 'staff', actor_name: 'Ben Desk' },
    { id: 3, occurred_at: iso(0), action: 'classwork.posted', subject_type: 'room_assignment', summary: 'Posted "Leg day" to Mara Cruz' },
    // Not the team's (owner, 2026-12-08): a member's own action, a sweep's automatic send and a system milestone.
    { id: 7, occurred_at: iso(0), action: 'classwork.turned_in', subject_type: 'room_assignment', summary: 'Mara Cruz turned in "Arm day"', actor_role: 'member', actor_name: 'Mara Cruz' },
    { id: 100, occurred_at: iso(0), action: 'winback.sent', subject_type: 'member', summary: 'Sent Member 1 a win-back message (no visit 14)', actor_id: null, actor_role: null, actor_name: null },
    { id: 6, occurred_at: iso(1), action: 'streak.milestone', subject_type: 'member', summary: 'Mara Cruz reached a 12-week streak', actor_id: null, actor_role: null, actor_name: null },
    { id: 2, occurred_at: iso(1), action: 'reward.adjusted', subject_type: 'member', summary: 'Gave Mara Cruz 50 points for the gym clean up' },
    { id: 1, occurred_at: iso(1), action: 'credential.verified', subject_type: 'trainer_credential', summary: "Verified Carlo Cruz's \"First Aid\"" },
  ].map((r) => ({ subject_id: null, detail: null, reconstructed: false, actor_id: 'u2', actor_role: 'admin', actor_name: 'Ana Lisa',
    actor_photo_url: null, member_id: null, member_name: null, ...r }));
  const ROLES = [];
  const ASKED = [];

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
      const b = JSON.parse(req.postData() || '{}');
      if (fn === 'my_gym_context') return json([{ gym_id: g.gym_id, gym_name: g.gym_name, slug: g.slug, role: 'admin',
        status: 'active', lock_reason: null, short_name: g.short_name, logo_url: null, accent: g.accent, gym_count: 1,
        onboarded: true, onboarding_step: null, gym_state: 'open' }]);
      if (fn === 'my_gym_app') return json([{ gym_id: g.gym_id, gym_name: g.gym_name, slug: g.slug, short_name: g.short_name,
        logo_url: null, accent: g.accent, accent_action: null, tagline: null, points_name: 'Points',
        points_name_short: 'points', welcome_message: null, vocabulary: {}, join_policy: 'open', join_code: null, modules: {} }]);
      return json(fn === 'my_gym_modules' || fn === 'my_support_grant' || fn === 'my_gyms' ? [] : null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1];
    if (t === 'activity_feed') {
      const u = new URL(req.url());
      const or = u.searchParams.get('or');
      ASKED.push(or ?? '');
      const prefixes = or ? [...or.matchAll(/action\.ilike\.([a-z_.]+)%/g)].map((m) => m[1]) : null;
      const role = u.searchParams.get('actor_role');   // in.(admin,staff): the team only
      ROLES.push(role ?? '');
      const inRoles = role && role.startsWith('in.(') ? role.slice(4, -1).split(',') : null;
      const byAct = inRoles ? ROWS.filter((r) => inRoles.includes(r.actor_role)) : ROWS;
      const all = prefixes ? byAct.filter((r) => prefixes.some((p) => r.action.startsWith(p))) : byAct;
      // One page, as PostgREST answers range(): offset/limit honoured, the total in Content-Range.
      const off = Number(u.searchParams.get('offset') ?? 0);
      const lim = Number(u.searchParams.get('limit') ?? all.length);
      const rows = all.slice(off, off + lim);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows),
        headers: { 'Content-Range': `${off}-${Math.max(off, off + rows.length - 1)}/${all.length}`, 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    }
    if (t === 'gym_settings') {
      const row = { id: true, gym_id: g.gym_id, gym_name: g.gym_name, short_name: g.short_name, logo_url: null, address: 'Brgy Bunot' };
      return json(one ? row : [row]);
    }
    if (t === 'profiles' || t === 'gym_people') {
      const p = { id: 'u2', role: 'admin', status: 'active', first_name: 'Ana', last_name: 'Lisa',
        email: 'ana@anafitness.test', phone: null, photo_url: null, created_at: iso(30) };
      return json(one ? p : [p]);
    }
    return json(one ? null : []);
  });

  const out = [];
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  await page.setViewportSize({ width: 1280, height: 1500 });
  await page.goto('http://localhost:5174/activity', { waitUntil: 'domcontentloaded' });
  await page.getByText('Sold ₱150.00 to Mara Cruz').waitFor({ timeout: 15000 });
  // Under a full run the rows arrive in more than one paint; wait for the last
  // ones this reads rather than for the first.
  await page.getByText(/First Aid/).first().waitFor({ timeout: 10000 }).catch(() => {});
  let t = await text();
  out.push('the team\'s actions are listed: ' + (/Posted "Leg day"/.test(t) && /50 points/.test(t) && /First Aid/.test(t) && /Ben Desk \(front desk\)/.test(t) ? 'yes' : 'MISSING'));
  out.push('only an admin or the front desk, asked of the database: ' + (ROLES.length > 0 && ROLES.every((r) => r === 'in.(admin,staff)') ? 'yes' : 'MISSING ' + JSON.stringify(ROLES)));
  out.push('members\' own actions, automatic sends and milestones stay out: ' + (!/Arm day/.test(t) && !/win-back/.test(t) && !/12-week streak/.test(t) ? 'yes' : 'MISSING'));
  out.push('Recorded live only is still in the rail: ' + ((await page.getByRole('button', { name: 'Recorded live only' }).count()) === 1 ? 'yes' : 'MISSING'));
  out.push('who did it is admins or front desk only: ' + ((await page.locator('[data-activity-filters] .grid button').allInnerTexts()).join('|') === 'Admins|Front desk' ? 'yes' : 'MISSING'));
  const [lb, rb] = [await page.locator('[data-activity-list]').boundingBox(), await page.locator('[data-activity-filters]').boundingBox()];
  out.push('the rail is as tall as the list: ' + (lb && rb && Math.abs(lb.y - rb.y) < 2 && Math.abs((lb.y + lb.height) - (rb.y + rb.height)) < 2 ? 'yes' : 'MISSING ' + JSON.stringify([lb, rb])));
  out.push('the new chips: ' + (['Shop', 'Coaching', 'Rewards & streaks', 'Team & settings'].every((c) => t.includes(c)) ? 'all four' : 'MISSING'));

  await page.getByRole('button', { name: 'Shop', exact: true }).click();
  await page.waitForTimeout(900);
  t = await text();
  out.push('Shop asks the database for shop.%: ' + (/action\.ilike\.shop\.%/.test(ASKED[ASKED.length - 1]) ? 'yes' : 'MISSING ' + ASKED[ASKED.length - 1]));
  out.push('…and shows only the shop: ' + (/Sold ₱150\.00/.test(t) && /Rang up twice/.test(t) && !/Leg day/.test(t) && !/50 points/.test(t) ? 'yes' : 'MISSING'));

  await page.getByRole('button', { name: 'Coaching', exact: true }).click();
  await page.waitForTimeout(900);
  t = await text();
  out.push('Coaching shows the classwork: ' + (/Leg day/.test(t) && !/Sold ₱150/.test(t) ? 'yes' : 'MISSING'));
  await page.getByText('Posted "Leg day" to Mara Cruz').click();
  await page.waitForTimeout(800);
  out.push('a coaching row opens Rooms: ' + (new URL(page.url()).pathname === '/rooms' ? 'yes' : 'MISSING ' + page.url()));
  await page.goto('http://localhost:5174/activity', { waitUntil: 'domcontentloaded' });
  await page.getByText('Sold ₱150.00 to Mara Cruz').waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: 'Rewards & streaks', exact: true }).click();
  await page.waitForTimeout(900);
  t = await text();
  out.push('Rewards & streaks: ' + (/50 points/.test(t) && !/Leg day/.test(t) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-activity.png' });

  // The flicker the owner filmed (2026-10-12): every click flashed the skeleton
  // and the rows in turn, because re-measuring a row changed the page size and
  // the query loaded again. After the first page: no skeleton, ever, and one
  // fetch per click — the rows stay on screen, dimmed, while the next arrives.
  await page.evaluate(() => {
    window.__skeletons = 0; window.__emptied = 0;
    new MutationObserver(() => {
      if (document.querySelector('[data-activity-skeleton]')) window.__skeletons++;
      const list = document.querySelector('[data-activity-list]');
      if (list && !list.querySelector('[data-activity-row], [data-rd-empty]')) window.__emptied++;
    }).observe(document.body, { childList: true, subtree: true });
  });
  const before = ASKED.length;
  for (const g of ['Payments', 'Shop', 'Coaching', 'Everything', 'Rewards & streaks', 'Shop']) {
    await page.getByRole('button', { name: g, exact: true }).click();
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1200);
  const flick = await page.evaluate(() => ({ skeletons: window.__skeletons, emptied: window.__emptied }));
  out.push('clicking filters never flashes the skeleton or empties the list: ' + (flick.skeletons === 0 && flick.emptied === 0 ? 'yes' : 'MISSING ' + JSON.stringify(flick)));
  const fetches = ASKED.length - before;
  out.push('one fetch per click, no reload loop: ' + (fetches <= 8 ? `yes (${fetches} requests for 6 clicks)` : 'MISSING ' + fetches));
  return out.join(String.fromCharCode(10));
}
