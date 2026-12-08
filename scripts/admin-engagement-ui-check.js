/**
 * Engagement, redesigned (2026-10-04):
 *   - Rewards in tabs: a reward edited and restocked; approving an out-of-stock
 *     request is blocked and says why; declining needs a reason;
 *   - "How members earn" adds a way to earn only from the rules the database pays;
 *   - Challenges explain themselves with an example, a preset fills the form,
 *     and the form reads back the sentence members will see;
 *   - New achievement is three steps, the requirement written from the rule;
 *   - Send an announcement is three steps, a template's [brackets] must be filled,
 *     and the review step sends; several announcements are recalled at once;
 *   - New event is three steps with quick picks; several events deleted at once.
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
    user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'owner@gym.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);
  const iso = (d) => new Date(Date.now() + d * 86400000).toISOString();
  const day = (d) => new Date(Date.now() + 8 * 3600000 + d * 86400000).toISOString().slice(0, 10);
  const admin = { id: 'u1', role: 'admin', status: 'active', first_name: 'Olga', last_name: 'Owner', email: 'owner@gym.test', phone: null, photo_url: null, created_at: iso(-300) };

  const TABLES = {
    profiles: [admin, { id: 'm1', role: 'member', status: 'active', first_name: 'Lea', last_name: 'Lorenzana', email: 'lea@x.ph', phone: null, photo_url: null, created_at: iso(-90) }],
    rewards: [{ id: 'rw1', name: 'Shaker bottle', description: null, cost_points: 200, stock: 0, is_active: true },
      { id: 'rw2', name: 'Gym towel', description: null, cost_points: 500, stock: 3, is_active: true }],
    reward_redemptions: [
      { id: 'rd1', member_id: 'm1', reward_id: 'rw1', cost_points: 200, status: 'pending', requested_at: iso(-1), decision_note: null, fulfilled_at: null,
        rewards: { name: 'Shaker bottle' }, member_profiles: { profiles: { first_name: 'Lea', last_name: 'Lorenzana' } } },
      { id: 'rd2', member_id: 'm1', reward_id: 'rw2', cost_points: 500, status: 'pending', requested_at: iso(-1), decision_note: null, fulfilled_at: null,
        rewards: { name: 'Gym towel' }, member_profiles: { profiles: { first_name: 'Lea', last_name: 'Lorenzana' } } }],
    point_rules: [
      { key: 'checkin', label: 'Checked in at the gym', points: 10, is_active: true, sort_order: 1 },
      { key: 'shop_purchase', label: 'Points for every ₱100 spent at the counter', points: 5, is_active: false, sort_order: 40 },
      { key: 'membership_paid', label: 'Paid for a membership', points: 50, is_active: false, sort_order: 41 }],
    achievement_metrics: [
      { key: 'training_days', audience: 'member', label: 'Training days', unit: 'days', is_boolean: false, sort_order: 1, challengeable: true },
      { key: 'weekend_days', audience: 'member', label: 'Weekend days', unit: 'days', is_boolean: false, sort_order: 2, challengeable: true }],
    challenges: [], challenge_participants: [], achievements: [{ key: 'early_bird', audience: 'member', title: 'Early bird', description: 'You trained before 7.', requirement: 'Train before 7 once.', icon: 'sunrise', tier: 'bronze', category: 'General', rule_kind: 'manual', metric: null, threshold: null, metric2: null, threshold2: null, active: true, builtin: false, sort_order: 1, created_at: '2026-12-01T00:00:00Z', created_by: null }], achievement_unlocks: [],
    events: [
      { id: 'e1', title: 'Old fun run', description: null, starts_at: iso(-20), duration_minutes: 60, location: null, capacity: 30, cancelled: false, image_url: null, is_featured: false },
      { id: 'e2', title: 'Old yoga', description: null, starts_at: iso(-10), duration_minutes: 60, location: null, capacity: 30, cancelled: false, image_url: null, is_featured: false },
      { id: 'e3', title: 'Next week boxing', description: null, starts_at: iso(7), duration_minutes: 60, location: null, capacity: 30, cancelled: false, image_url: null, is_featured: false }],
    event_registrations: [{ id: 'er1', event_id: 'e1', member_id: 'm1', created_at: iso(-21) }],
    notifications: [
      { id: 'n1', title: 'Closed Sunday', message: 'We are closed', type: 'system', created_at: iso(-3), read: true, image_url: null },
      { id: 'n2', title: 'Closed Sunday', message: 'We are closed', type: 'system', created_at: iso(-3), read: false, image_url: null },
      { id: 'n3', title: 'New class', message: 'Boxing', type: 'event', created_at: iso(-2), read: false, image_url: null }],
  };
  const CALLS = [];
  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const qi = after.indexOf('?');
    const path = qi === -1 ? after : after.slice(0, qi);
    const query = qi === -1 ? '' : decodeURIComponent(after.slice(qi + 1));
    const one = (req.headers()['accept'] || '').includes('vnd.pgrst.object');
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-0/1', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : session);
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      const body = JSON.parse(req.postData() || '{}');
      CALLS.push(['rpc', fn, body]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Harbour Strength', slug: 'harbour', role: 'admin', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'open' }]);
      if (fn === 'count_audience' || fn === 'broadcast_audience_count') return json(12);
      // Challenge settings (2026-12-08): the three switches the page depends on; any other switch reads as on.
      if (fn === 'my_gym_modules') return json([
        { feature_key: 'engagement', label: 'Points, rewards and challenges', description: 'Points, badges, rewards and challenges.', state: 'on', enabled: true, sort_order: 1, parent_key: null },
        { feature_key: 'points', label: 'Points', description: 'Members earn points.', state: 'on', enabled: true, sort_order: 2, parent_key: 'engagement' },
        { feature_key: 'quests', label: 'Weekly quests', description: 'Small repeating challenges.', state: 'not_sold', enabled: false, sort_order: 3, parent_key: 'engagement' },
        { feature_key: 'events', label: 'Events', description: 'One-off events members sign up for.', state: 'on', enabled: true, sort_order: 4, parent_key: null },
        { feature_key: 'gym_chat', label: 'Gym chat', description: 'One chat for the whole gym.', state: 'on', enabled: true, sort_order: 5, parent_key: null },
      ]);
      if (fn === 'set_gym_module') return json(null);
      if (fn === 'announcement_settings') return json({ auto_hours: false, auto_classes: true, auto_coach_hours: false, auto_slots: false, auto_mode: 'ask', auto_audience: 'all_members', pin_hideable: true, desk_repeat: false });
      return json(fn === 'my_support_grant' ? [] : null);
    }
    if (path.startsWith('/rest/v1/')) {
      const t = path.split('/rest/v1/')[1].replace('gym_people', 'profiles');
      const m = req.method();
      if (m !== 'GET') {
        const body = req.postData() ? JSON.parse(req.postData()) : null;
        CALLS.push([m, t, body, query]);
        const ids = (/id=in\.\(([^)]*)\)/.exec(query)?.[1] ?? /id=eq\.([^&]+)/.exec(query)?.[1] ?? '').split(',').filter(Boolean).map((x) => x.replace(/"/g, ''));
        if (m === 'DELETE') { TABLES[t] = (TABLES[t] ?? []).filter((r) => !ids.includes(r.id)); return json(ids.map((id) => ({ id }))); }
        if (m === 'PATCH') { (TABLES[t] ?? []).forEach((r) => { if (ids.includes(r.id) || (/key=eq\./.test(query) && query.includes(`key=eq.${r.key}`))) Object.assign(r, body); }); return json(ids.length ? ids.map((id) => ({ id })) : [{ id: 'x' }]); }
        const row = { id: `new-${CALLS.length}`, ...(Array.isArray(body) ? body[0] : body) };
        (TABLES[t] ??= []).push(row);
        return json(one ? row : [row]);
      }
      let rows = TABLES[t] ?? [];
      if (/challengeable=eq\.true/.test(query)) rows = rows.filter((r) => r.challengeable);
      return json(one ? (rows[0] ?? null) : rows);
    }
    return json([]);
  });

  const out = [];
  await page.setViewportSize({ width: 1400, height: 900 });
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));

  // ---- Rewards ----------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/rewards', { waitUntil: 'domcontentloaded' });
  await page.getByRole('tab', { name: 'Catalogue' }).waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  let t = await text();
  // Five tabs since 0275 removed the monthly season; the count is a stat tile (number and label in either order).
  const rewardTabs = await page.getByRole('tab').allInnerTexts();
  out.push('rewards in tabs, out-of-stock counted: ' + (['Requests', 'Catalogue', 'How members earn', 'Referrals', 'History'].every((n) => rewardTabs.some((x) => x.includes(n)))
    && /Out of stock 1\b|\b1 Out of stock/i.test(t) ? 'yes' : 'MISSING ' + JSON.stringify(rewardTabs)));
  out.push('approving the out-of-stock one is blocked and explained: ' + (/Out of stock: restock it under Catalogue, or decline/.test(t)
    && await page.getByRole('button', { name: /Approve/ }).first().isDisabled() ? 'yes' : 'MISSING'));
  await page.getByRole('button', { name: /Decline/ }).first().click();
  out.push('declining needs a reason: ' + (await page.getByRole('button', { name: 'Decline', exact: true }).last().isDisabled() ? 'yes' : 'NO'));
  await page.getByPlaceholder(/Out of stock this month/).fill('Sold out — back next month.');
  await page.getByRole('button', { name: 'Decline', exact: true }).last().click();
  await page.waitForTimeout(500);
  out.push('declined with it: ' + (CALLS.some((c) => c[1] === 'decide_redemption' && c[2].p_status === 'rejected' && /Sold out/.test(c[2].p_note)) ? 'yes' : 'MISSING'));
  await page.getByRole('tab', { name: 'Catalogue' }).click();
  // A reward card shows its stock and Edit buttons under the pointer (2026-11 redesign).
  await page.locator('[data-reward-card="Shaker bottle"]').hover();
  await page.getByRole('button', { name: 'Add 5 to Shaker bottle' }).click();
  await page.waitForTimeout(500);
  out.push('restock adds to the shelf: ' + (CALLS.some((c) => c[0] === 'PATCH' && c[1] === 'rewards' && c[2]?.stock === 5) ? '0 → 5' : 'MISSING'));
  // A reward card shows its stock and Edit buttons under the pointer (2026-11 redesign).
  await page.locator('[data-reward-card="Gym towel"]').hover();
  await page.getByRole('button', { name: 'Edit Gym towel' }).click();
  await page.locator('input[placeholder="500"]').fill('450');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(500);
  out.push('a reward can be edited: ' + (CALLS.some((c) => c[0] === 'PATCH' && c[1] === 'rewards' && c[2]?.cost_points === 450) ? 'price 500 → 450' : 'MISSING'));
  await page.getByRole('tab', { name: 'How members earn' }).click();
  await page.locator('[data-rule-off]').first().waitFor({ timeout: 10000 });   // switched-off rules are listed, no picker (2026-10-25)
  t = await text();
  out.push('only rules the database pays are offered: ' + (/Points for every ₱100 spent at the counter/.test(t) && /Paid for a membership/.test(t) ? 'shop + membership' : 'MISSING'));
  await page.getByRole('button', { name: /Points for every ₱100/ }).click();
  await page.getByLabel('Points', { exact: true }).fill('4');
  out.push('…with a worked example: ' + (/A ₱450 sale would earn 16 points/.test(await text()) ? 'yes' : 'MISSING'));
  await page.getByRole('button', { name: 'Switch it on' }).click();
  await page.waitForTimeout(500);
  out.push('…and switched on: ' + (CALLS.some((c) => c[0] === 'PATCH' && c[1] === 'point_rules' && c[2]?.is_active === true && c[2]?.points === 4) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-earning-rules.png' });

  // ---- Challenges ---------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/challenges', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-challenge-new]').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'shots/admin-challenges.png' });
  t = await text();
  // The owner's layout (2026-12-08): three containers the same height, no photo banner.
  const cbox = await page.evaluate(() => ['.ch-side', '[data-challenge-list]', '[data-challenge-new]'].map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? [Math.round(r.top), Math.round(r.bottom), Math.round(r.left)] : null; }));
  out.push('three containers side by side, the same height, no banner: ' + (cbox.every(Boolean) && new Set(cbox.map((b) => b[0])).size === 1 && new Set(cbox.map((b) => b[1])).size === 1
    && cbox[0][2] < cbox[1][2] && cbox[1][2] < cbox[2][2] && (await page.locator('.v3-banner').count()) === 0 ? 'yes' : 'MISSING ' + JSON.stringify(cbox)));
  await page.locator('[data-challenge-settings]').click();
  await page.locator('[data-challenge-settings-window] [data-module]').first().waitFor({ timeout: 5000 }).catch(() => {});
  out.push('Settings opens the switches this page depends on: ' + ((await page.locator('[data-challenge-settings-window] [data-module]').count()) === 3
    && (await page.locator('[data-challenge-settings-window] [data-module="quests"] button').count()) === 0 ? 'yes' : 'MISSING'));
  await page.locator('[data-challenge-settings-window] [data-module="points"] button').click();
  await page.waitForTimeout(400);
  out.push('...and a switch saves through set_gym_module: ' + (CALLS.some((c) => c[1] === 'set_gym_module') ? 'yes' : 'MISSING ' + JSON.stringify(CALLS.slice(-3))));
  await page.screenshot({ path: 'shots/admin-challenge-settings.png' });
  await page.keyboard.press('Escape');
  // Since 2026-11-23 the ideas are a list down the left and only the open one's explanation leads the page.
  // Two since teams (0273) and members' own goals (0274) were removed: challenges and the gym goal.
  out.push('the two ideas listed, the open one explained: ' + ((await page.locator('[data-idea]').count()) === 2 && /dates that members join/.test(t) ? 'yes' : 'MISSING'));
  out.push('completions settle on open: ' + (CALLS.some((c) => c[1] === 'settle_challenges') ? 'yes' : 'MISSING'));
  await page.locator('[data-challenge-new]').getByRole('button', { name: 'Weekend warrior' }).click();
  out.push('a preset fills the sentence: ' + ((await page.getByLabel('Target', { exact: true }).inputValue()) === '6' && (await page.getByLabel('What is counted').inputValue()) === 'weekend_days'
    && (await page.getByLabel('Name members see').inputValue()) === 'Weekend warrior' && /You: 0 of 6 weekend days/.test(await text()) ? 'yes' : 'MISSING'));
  await page.locator('[data-start-challenge]').click();
  await page.waitForTimeout(600);
  const ch = CALLS.find((c) => c[0] === 'POST' && c[1] === 'challenges');
  out.push('…and starts it as written: ' + (ch && ch[2].metric_key === 'weekend_days' && ch[2].target === 6 && ch[2].reward_points === 200 && ch[2].title === 'Weekend warrior' ? 'yes' : 'MISSING ' + JSON.stringify(ch?.[2])));
  await page.screenshot({ path: 'shots/admin-challenge-new.png' });
  for (const [k, sel] of [['gg', '[data-goal-new]']]) {
    await page.locator(`[data-idea="${k}"]`).click();
    await page.locator(sel).waitFor({ timeout: 10000 }).catch(() => {});
    out.push(`the ${k} tab opens: ` + ((await page.locator(sel).count()) === 1 ? 'yes' : 'MISSING'));
    await page.waitForTimeout(800);
    await page.screenshot({ path: `shots/admin-challenges-${k}.png` });
  }
  // Teams (0273) and members' own goals (0274) were removed: an old ?tab=sq or ?tab=gp link opens Challenges.
  for (const old of ['sq', 'gp']) {
    await page.goto(`http://localhost:5174/challenges?tab=${old}`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-challenge-new]').waitFor({ timeout: 15000 }).catch(() => {});
    out.push(`an old ?tab=${old} link opens Challenges: ` + ((await page.locator('[data-idea]').count()) === 2
      && (await page.locator(`[data-idea="${old}"]`).count()) === 0 && (await page.locator('[data-challenge-new]').count()) === 1 ? 'yes' : 'MISSING'));
  }

  // ---- Achievements --------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/achievements', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'shots/admin-achievements.png' });
  // Two equal halves (owner, 2026-12-08): tile 2 ends where the catalogue ends, tile 3 starts where the maker starts.
  const halves = await page.evaluate(() => { const t = [...document.querySelectorAll('[data-badge-tiles] > *')].map((e) => e.getBoundingClientRect());
    const c = document.querySelector('[data-catalogue]')?.getBoundingClientRect(); const m = document.querySelector('[data-badge-maker]')?.getBoundingClientRect();
    return t.length === 4 && c && m ? [Math.round(t[1].right - c.right), Math.round(t[2].left - m.left)] : null; });
  await page.locator('[data-badge]').first().click();
  await page.waitForTimeout(300);
  const choice = await page.locator('[data-badge-choice]').count();
  await page.locator('[data-badge-details]').click().catch(() => {});
  await page.waitForTimeout(400);
  const details = await page.getByRole('dialog').count();
  await page.screenshot({ path: 'shots/admin-achievement-details.png' });
  out.push('a badge click asks Edit or View details, and details opens: ' + (choice === 1 && details > 0 ? 'yes' : 'MISSING ' + choice + '/' + details));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.locator('[data-badge]').first().click();
  await page.locator('[data-badge-edit]').click();
  await page.waitForTimeout(300);
  out.push('Edit opens it, and New achievement is in the header: ' + (await page.locator('.a-head [data-new-achievement]').count() === 1 ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-achievement-edit.png' });
  out.push('achievements in two equal halves under the totals: ' + (halves && Math.abs(halves[0]) < 2 && Math.abs(halves[1]) < 2 ? 'yes' : 'MISSING ' + JSON.stringify(halves)));
  // One-screen maker beside the catalogue (2026-10-20); the form is already open, so New achievement shows only while editing (2026-11-23).
  if (await page.getByRole('button', { name: /New achievement/ }).count()) await page.getByRole('button', { name: /New achievement/ }).click();
  await page.locator('[data-badge-maker]').waitFor({ timeout: 10000 });
  await page.getByLabel('What it counts').selectOption('training_days');
  await page.getByLabel('How many').fill('10');
  await page.getByLabel('Name', { exact: true }).fill('Ten-Day Club');
  await page.getByLabel('What it says when earned').fill('You trained ten days.');
  const req = await page.getByLabel(/What it says while locked/).inputValue();
  out.push('the requirement writes itself: ' + (req === 'Reach 10 training days.' ? 'yes' : 'MISSING ' + req));
  t = await text();
  out.push('the badge is previewed as it is made: ' + (/Ten-Day Club/.test(await page.locator('[data-preview]').innerText()) && /While locked, members read: Reach 10 training days\./.test(t) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-achievement-new.png' });
  await page.locator('[data-badge-save]').click();
  await page.waitForTimeout(600);
  const made = CALLS.find((c) => c[0] === 'POST' && c[1] === 'achievements');
  out.push('created with the key made from the name: ' + (made && made[2].key === 'ten_day_club' && made[2].metric === 'training_days' && Number(made[2].threshold) === 10 ? 'yes' : 'MISSING ' + JSON.stringify(made?.[2])));

  // ---- Announcements ---------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/notifications', { waitUntil: 'domcontentloaded' });
  await page.getByText('Sent announcements').waitFor({ timeout: 15000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'shots/admin-announcements.png' });
  // The owner's layout (2026-12-08): four figures in the header, the sends and the picked one side by side, no tip card.
  const an = await page.evaluate(() => {
    const L = document.querySelector('[data-sent]')?.getBoundingClientRect(); const D = document.querySelector('[data-sent-detail]')?.getBoundingClientRect();
    const m = document.querySelector('main');
    return { stats: document.querySelectorAll('[data-rd-header] [data-head-stat]').length, halves: L && D ? Math.round(L.width - D.width) : null,
      top: L && D ? Math.round(L.top - D.top) : null, who: !!document.querySelector('[data-detail-recipients]'), tipCard: /Inbox and phone/.test(document.querySelector('aside')?.textContent ?? ''),
      tip: !!document.querySelector('[data-announce-tip][data-tip*="Inbox and phone"]'), scroll: !!m && m.scrollHeight > m.clientHeight + 1 };
  });
  out.push('announcements in the owner layout: ' + (an.stats === 4 && an.halves !== null && Math.abs(an.halves) < 2 && an.top === 0 && an.who && !an.tipCard && an.tip && !an.scroll ? 'yes' : 'WRONG ' + JSON.stringify(an)));
  await page.locator('[data-announce-settings]').click();
  await page.waitForTimeout(600);
  out.push('announcement settings: the Events and gym chat switches and the announcement rules: ' + (await page.locator('[data-announce-settings-window] [data-module]').count() === 2
    && await page.locator('[data-announce-settings-window] [data-announce-rule]').count() > 4 ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-announce-settings.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: /Select all 2/ }).click();
  await page.getByRole('button', { name: 'Recall 2' }).click();
  out.push('recall several, with the count: ' + (/Recall 2 announcements/.test(await text()) && /3 inboxes in all/.test(await text()) ? 'yes' : 'MISSING'));
  await page.locator('#confirm-reason').fill('Made by mistake');
  await page.getByRole('button', { name: 'Recall all of them' }).click();
  await page.waitForTimeout(600);
  const del = CALLS.find((c) => c[0] === 'DELETE' && c[1] === 'notifications');
  out.push('…all their rows go: ' + (del && /n1/.test(del[3]) && /n2/.test(del[3]) && /n3/.test(del[3]) ? 'yes' : 'MISSING'));
  await page.getByRole('button', { name: /Send|New announcement/ }).first().click();
  await page.locator('[aria-label="Steps"]').getByText('Who gets it').waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Closed for a day', exact: true }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  out.push('a template must be filled in first: ' + (/Fill in the \[brackets\]/.test(await text()) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-announce-step2.png' });

  // ---- Events ----------------------------------------------------------------------------------------------
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto('http://localhost:5174/events', { waitUntil: 'domcontentloaded' });
  await page.getByText('All events').waitFor({ timeout: 15000 }).catch(async (e) => { await page.screenshot({ path: 'shots/admin-events-fail.png' }); console.log('BODY', (await page.locator('body').innerText()).slice(0, 600)); throw e; });
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'shots/admin-events.png' });
  const ev = await page.evaluate(() => {
    const m = document.querySelector('main');
    return { stats: document.querySelectorAll('[data-rd-header] [data-head-stat]').length, next: !!document.querySelector('[data-next-up]'),
      fill: !!document.querySelector('[data-filling-up]'), quiet: !!document.querySelector('[data-needs-signups]'),
      tip: !!document.querySelector('[data-cancel-tip]'), scroll: !!m && m.scrollHeight > m.clientHeight + 1 };
  });
  out.push('events in the owner layout: ' + (ev.stats === 4 && ev.next && ev.fill && ev.quiet && ev.tip && !ev.scroll ? 'yes' : 'WRONG ' + JSON.stringify(ev)));
  // The Announcements layout (owner, 2026-12-08): the list, the picked event in the middle, the cards on the right.
  const cols = await page.evaluate(() => {
    const r = (q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect() : null; };
    const l = r('[data-event-list]'), d = r('[data-event-detail]'), n = r('[data-next-up]');
    return { ok: !!(l && d && n && l.right <= d.left && d.right <= n.left), title: document.querySelector('[data-event-detail] h2')?.textContent ?? '' };
  });
  out.push('events: list, picked event, then the side cards, left to right: ' + (cols.ok ? 'yes' : 'WRONG ' + JSON.stringify(cols)));
  out.push('the middle starts on the next event: ' + (/Next week boxing/.test(cols.title) ? 'yes' : 'WRONG ' + cols.title));
  await page.locator('[data-event-row]', { hasText: 'Old fun run' }).click();
  await page.waitForTimeout(300);
  out.push('a row click shows that event in the middle: ' + (/Old fun run/.test(await page.locator('[data-event-detail] h2').innerText()) ? 'yes' : 'WRONG'));
  await page.screenshot({ path: 'shots/admin-events-picked.png' });
  await page.getByRole('button', { name: 'Select', exact: true }).click();
  await page.getByRole('button', { name: 'Past events' }).click();
  await page.getByRole('button', { name: 'Delete 2' }).click();
  out.push('delete past events, warned about sign-ups: ' + (/Delete 2 events/.test(await text()) && /removes 1 sign-up/.test(await text()) ? 'yes' : 'MISSING'));
  // Deleting events asks why (0219).
  await page.locator('[data-reason-dialog]').getByLabel('Reason').fill('Old events');
  await page.locator('[data-reason-confirm]').click();
  await page.waitForTimeout(600);
  const dev = CALLS.find((c) => c[0] === 'DELETE' && c[1] === 'events');
  out.push('…both deleted, the upcoming one kept: ' + (dev && /e1/.test(dev[3]) && /e2/.test(dev[3]) && !/e3/.test(dev[3]) ? 'yes' : 'MISSING'));
  await page.getByRole('button', { name: /New event/i }).first().click();
  await page.locator('[aria-label="Steps"]').getByText('What and when').waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: '1 h 30' }).click();
  out.push('quick picks for duration: ' + ((await page.getByLabel('Minutes').inputValue()) === '90' ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-event-new.png' });
  await page.locator('[aria-label="Steps"]').getByText('Where and who').click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/admin-event-new-2.png' });
  return out.join('\n');
}
