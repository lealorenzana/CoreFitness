/**
 * The gym chat (0246) on the owner's and desk's app, against fixtures:
 *   the sidebar row and the page, the chat inside one box (the page never
 *   scrolls); the owner's message menu has Pin and Remove, and removing someone
 *   else's asks for a reason (one RPC with it); the flag opens members' reports
 *   (Keep the message → dismiss); People lets the owner stop a member posting
 *   with a reason and switch announcements-only; the dashboard's Needs you row
 *   counts reported messages and opens the reports; a front-desk account
 *   moderates but has no announcements switch; light mode; switched off, a note.
 *   0289 (task 5): the chat's name and photo, an Announcement post, a link card,
 *   the one-tap emoji, a person's box (View profile, Send a message directly,
 *   Mention) from a photo and from an @name, the timed mute, Chat settings,
 *   nicknames, and an announcement sent to the gym chat only. Before 0289 (the
 *   fields absent) the screen above still works.
 * Setup copied from admin-reels-check.js. Admin dev server on :5174.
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
  await page.addInitScript(([k, s]) => { try { localStorage.setItem(k, JSON.stringify(s)); } catch { /* about:blank has no storage */ } }, [KEY, session]);

  const now = new Date();
  const iso = (d) => { const x = new Date(now); x.setDate(now.getDate() + d); return x.toISOString(); };
  const admin = { id: 'u1', role: 'admin', status: 'active', first_name: 'Gabrielle', last_name: 'Facalarin',
    email: 'admin@corefitness.test', phone: null, photo_url: null, created_at: iso(-400) };
  const TABLES = { profiles: [admin], notifications: [] };
  const ago = (mins) => new Date(Date.now() - mins * 60000).toISOString();
  // One message, in gym_chat_sync's own shape (0246).
  const M = (id, sender, name, role, body, mins, extra = {}) => ({ id, sender_id: sender, name, photo: null, role, body, photo_path: null, mentions: [],
    created_at: ago(mins), updated_at: ago(mins), removed: false, removed_by_gym: false, pinned: false, mine: sender === 'u1', reply: null, reactions: [], ...extra });
  const MESSAGES = [
    M('m1', 'u1', 'Gabrielle Facalarin', 'admin', 'Gym closes at 8pm on Friday', 50),
    M('m2', 'mem1', 'Lea Lorenzana', 'member', 'Anyone selling protein?', 20),
    M('m3', 'c1', 'Mia Santos', 'trainer', 'Leg day tomorrow', 10),
  ];
  let ROLE = 'admin';
  let V289 = false;
  const LOOK = { chat_name: 'Lab crew', chat_photo: 'https://example.com/crew.jpg', quick_emoji: '🔥', my_nickname: null, muted_until: null };
  const MORE = [
    M('m2b', 'mem1', 'Lea Lorenzana', 'member', 'Thanks @Mia for the program', 15, { mentions: ['c1'] }),
    M('m3b', 'c1', 'Mia Santos', 'trainer', 'Read this https://example.com/legs', 8,
      { link: { url: 'https://example.com/legs', title: 'Leg day guide', site: 'Example', image: 'https://example.com/legs.jpg' } }),
    M('m4', 'u1', 'Gabrielle Facalarin', 'admin', 'Closed on Sunday for cleaning', 5, { kind: 'announcement', title: 'Closed this Sunday' }),
  ];
  let modules = { gym_chat: true };
  let REPORTS = [{ report_id: 'rp1', message_id: 'm2', reported_at: ago(5), reason: 'This is an ad', reporter: 'Mia Santos',
    sender_id: 'mem1', sender: 'Lea Lorenzana', body: 'Anyone selling protein?', has_photo: false, sent_at: ago(20), reports: 1 }];
  const CALLS = [];
  const calls = (f) => CALLS.filter(([x]) => x === f);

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
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch { /* none */ }
      CALLS.push([fn, body]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'G Fitness', slug: 'g-fitness', role: ROLE, status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'live' }]);
      if (fn === 'my_gym_app') return json([{ modules: { reels: false, ...modules } }]);
      if (fn === 'gym_chat_sync') return json({
        open: true, now: new Date().toISOString(), me: 'u1', role: ROLE, can_post: true, why_not: null, can_moderate: true,
        announce_only: false, muted: false, emojis: ['👍', '❤️', '😂', '😮', '😢', '🔥', '💪'],
        messages: body.p_since ? [] : (V289 ? [...MESSAGES, ...MORE] : MESSAGES), pinned: [], typing: [],
        seen: { message_id: 'm3', count: 0, people: [] }, unread: 0, ...(V289 ? LOOK : {}) });
      if (fn === 'migration_0289_applied' || fn === 'migration_0290_applied') return json(V289);
      if (fn === 'gym_chat_send_poll') { const pm = M(body.p_id, 'u1', 'Gabrielle Facalarin', 'admin', body.p_question, 0,
        { kind: 'poll', poll: { options: body.p_options.map((t) => ({ text: t, count: 0 })), mine: null, total: 0 } }); MORE.push(pm); return json(pm); }
      if (fn === 'gym_chat_vote') return json(null);
      if (fn === 'gym_chat_send') return json(M(body.p_id, 'u1', 'Gabrielle Facalarin', 'admin', body.p_body, 0));
      if (fn === 'gym_chat_announce') return json(M(body.p_id, 'u1', 'Gabrielle Facalarin', 'admin', body.p_body, 0, { kind: 'announcement', title: body.p_title }));
      if (['gym_chat_mute_until', 'set_gym_chat_look', 'gym_chat_set_nickname'].includes(fn)) return json(null);
      if (fn === 'gym_chat_open_reports') return json(REPORTS);
      if (fn === 'gym_chat_dismiss_report') { REPORTS = []; return json(null); }
      if (fn === 'gym_chat_members') return json([
        { user_id: 'u1', name: 'Gabrielle Facalarin', photo: null, role: 'admin', silenced: false, silenced_reason: null },
        { user_id: 'c1', name: 'Mia Santos', photo: null, role: 'trainer', silenced: false, silenced_reason: null },
        { user_id: 'mem1', name: 'Lea Lorenzana', photo: null, role: 'member', silenced: false, silenced_reason: null, nickname: null, full_name: 'Lea Lorenzana' }]);
      if (['gym_chat_remove', 'gym_chat_pin', 'gym_chat_silence', 'set_gym_chat_announce_only', 'gym_chat_history'].includes(fn)) return json(fn === 'gym_chat_history' ? [] : null);
      return json([]);
    }
    if (pathname.startsWith('/rest/v1/')) {
      const t = pathname.split('/rest/v1/')[1].replace('gym_people', 'profiles');
      const rows = (TABLES[t] ?? []).map((r) => (t === 'profiles' ? { ...r, role: ROLE } : r));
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
  const lum = (s) => { const [r, g, b] = (s.match(/\d+(\.\d+)?/g) || []).slice(0, 3).map(Number); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  const noScroll = () => page.evaluate(() => document.scrollingElement.scrollHeight - window.innerHeight);
  const closeLayer = async (sel) => { await page.locator(sel).click({ position: { x: 6, y: 6 } }); await page.waitForTimeout(300); };

  // ── The page ──
  await go('/gym-chat');
  say('the sidebar has a Gym chat row', (await page.locator('a[href="/gym-chat"]').count()) >= 1);
  say('the chat opens with its three messages', (await page.locator('[data-gym-chat="open"]').count()) === 1 && (await page.locator('[data-chat-message]').count()) === 3);
  say('the bar names the gym', /G Fitness/.test(await page.locator('.gc-bar-title').innerText()));
  say('the page does not scroll', (await noScroll()) <= 0, `(scrolls ${await noScroll()}px)`);
  const box = await page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('[data-mid="m2"] .gc-bubble'));
    return { pad: parseFloat(s.paddingLeft), bg: s.backgroundColor, c: s.color };
  });
  say('a bubble is padded, filled, and its words are light in dark mode', box.pad >= 8 && !/rgba\(0, 0, 0, 0\)|transparent/.test(box.bg) && lum(box.c) > 0.7, JSON.stringify(box));
  await page.screenshot({ path: 'shots/admin-gym-chat.png' });

  // ── A mouse: the react button shows on hover; a right-click opens the menu ──
  await page.locator('[data-mid="m3"] .gc-bubble').hover();
  await page.waitForTimeout(250);
  say('hovering a message shows its react button', (await page.locator('[data-mid="m3"] [data-chat-react-btn]').evaluate((b) => getComputedStyle(b).opacity)) === '1');
  await page.locator('[data-mid="m3"] .gc-bubble').click({ button: 'right' });
  await page.waitForTimeout(300);
  say('a right-click opens the menu', (await page.locator('[data-chat-menu]').count()) === 1);
  await closeLayer('[data-chat-menu]');
  // ── The owner's menu on a member's message ──
  await page.locator('[data-mid="m2"] .gc-bubble').click({ delay: 650 });
  await page.waitForTimeout(400);
  const items = (await page.locator('[data-chat-menu] .gc-menu button').allInnerTexts()).map((x) => x.trim());
  say("the owner's menu: Reply, Copy, Pin, Report, Remove", items.join('|') === 'Reply|Copy the words|Pin for everyone|Report to the gym|Remove this message', items.join('|'));
  await page.locator('[data-chat-menu]').getByRole('button', { name: 'Pin for everyone' }).click();
  await page.waitForTimeout(600);
  say('Pin: one call, pinned', calls('gym_chat_pin').length === 1 && calls('gym_chat_pin')[0][1].p_message === 'm2' && calls('gym_chat_pin')[0][1].p_pinned === true);
  await page.locator('[data-mid="m2"] .gc-bubble').click({ delay: 650 });
  await page.locator('[data-chat-menu]').getByRole('button', { name: 'Remove this message' }).click();
  await page.waitForTimeout(300);
  const removeBtn = page.locator('[data-chat-reason]').getByRole('button', { name: 'Remove it' });
  say("removing someone else's message asks why, and waits for it", (await removeBtn.isDisabled()) === true && calls('gym_chat_remove').length === 0);
  await page.locator('[data-chat-reason]').getByRole('textbox', { name: 'Reason' }).fill('No selling in the chat');
  await removeBtn.click();
  await page.waitForTimeout(700);
  say('…then one call with the reason', calls('gym_chat_remove').length === 1 && calls('gym_chat_remove')[0][1].p_message === 'm2' && calls('gym_chat_remove')[0][1].p_reason === 'No selling in the chat');
  await page.locator('[data-mid="m1"] .gc-bubble').click({ delay: 650 });
  await page.locator('[data-chat-menu]').getByRole('button', { name: 'Remove my message' }).click();
  await page.waitForTimeout(700);
  say('removing my own needs no reason', calls('gym_chat_remove').length === 2 && calls('gym_chat_remove')[1][1].p_reason === null && (await page.locator('[data-chat-reason]').count()) === 0);

  // ── Reports ──
  await page.locator('[data-chat-reports]').click();
  await page.waitForTimeout(600);
  const rs = page.locator('[data-chat-reports-sheet]');
  say('Reports shows who reported whom, the words and the reason', /Mia Santos reported Lea Lorenzana[\s\S]*Anyone selling protein\?[\s\S]*This is an ad/.test(await rs.innerText()));
  await rs.getByRole('button', { name: 'Keep the message' }).click();
  await page.waitForTimeout(700);
  say('Keep the message closes the report (one call) and the list empties', calls('gym_chat_dismiss_report').length === 1
    && calls('gym_chat_dismiss_report')[0][1].p_report === 'rp1' && /No open reports/.test(await rs.innerText()));
  await closeLayer('[data-chat-reports-sheet]');

  // ── People: stop a member posting; announcements-only ──
  await page.locator('[data-chat-people]').click();
  await page.waitForTimeout(600);
  const ps = page.locator('[data-chat-people-sheet]');
  say('People: Stop posting on the member and the coach, never on the owner', (await ps.locator('[data-chat-silence]').count()) === 2);
  await ps.locator('.gc-person', { hasText: 'Lea Lorenzana' }).locator('[data-chat-silence]').click();
  await page.waitForTimeout(300);
  await page.locator('[data-chat-reason]').getByRole('textbox', { name: 'Reason' }).fill('Repeated ads');
  await page.locator('[data-chat-reason]').getByRole('button', { name: 'Stop them posting' }).click();
  await page.waitForTimeout(700);
  const sil = calls('gym_chat_silence');
  say('Stop posting: one call with the person and the reason', sil.length === 1 && sil[0][1].p_user === 'mem1' && sil[0][1].p_silenced === true && sil[0][1].p_reason === 'Repeated ads', JSON.stringify(sil.map((c) => c[1])));
  say('the owner has the announcements-only switch', (await ps.locator('[data-chat-announce]').count()) === 1);
  await ps.locator('[data-chat-announce]').click();
  await page.waitForTimeout(600);
  say('…one call to switch it on', calls('set_gym_chat_announce_only').length === 1 && calls('set_gym_chat_announce_only')[0][1].p_on === true);
  await closeLayer('[data-chat-people-sheet]');
  say('the page still does not scroll', (await noScroll()) <= 0);

  // ── The dashboard's Needs you ──
  REPORTS = [{ report_id: 'rp2', message_id: 'm3', reported_at: ago(2), reason: 'Rude', reporter: 'Lea Lorenzana',
    sender_id: 'c1', sender: 'Mia Santos', body: 'Leg day tomorrow', has_photo: false, sent_at: ago(10), reports: 1 }];
  await go('/dashboard');
  const row = page.locator('[data-task="chatreports"]');
  say('the dashboard says one chat message is reported', (await row.count()) === 1 && /1 chat message reported/.test(await row.innerText().catch(() => '')), `${await row.count()} rows`);
  await row.getByRole('button', { name: 'Review' }).click();
  await page.waitForTimeout(2500);
  say('…and it opens the chat on the reports', /\/gym-chat\?reports=1/.test(page.url()) && (await page.locator('[data-chat-reports-sheet]').count()) === 1, page.url());

  // ── The front desk ──
  ROLE = 'staff';
  await go('/gym-chat');
  say('a front-desk account sees the row and the chat', (await page.locator('a[href="/gym-chat"]').count()) >= 1 && (await page.locator('[data-chat-message]').count()) === 3);
  await page.locator('[data-chat-people]').click();
  await page.waitForTimeout(600);
  say('…moderates people, but has no announcements switch', (await page.locator('[data-chat-people-sheet] [data-chat-silence]').count()) === 2
    && (await page.locator('[data-chat-people-sheet] [data-chat-announce]').count()) === 0);

  // ── Light ──
  ROLE = 'admin';
  await page.emulateMedia({ colorScheme: 'light' });
  await go('/gym-chat');
  const light = await page.evaluate(() => {
    const cs = (sel) => { const s = getComputedStyle(document.querySelector(sel)); return { c: s.color, b: s.backgroundColor }; };
    return { mode: document.documentElement.dataset.mode, other: cs('[data-mid="m2"] .gc-bubble'), mine: cs('[data-mid="m1"] .gc-bubble'), title: cs('.gc-bar-title b'), input: cs('.gc-input') };
  });
  say('light: the app is light', light.mode === 'light', String(light.mode));
  say("light: another's bubble, the title and the box are dark words", lum(light.other.c) < 0.45 && lum(light.title.c) < 0.45 && lum(light.input.c) < 0.45, JSON.stringify(light));
  say('light: my bubble is white words on a solid, dark-enough fill', lum(light.mine.c) > 0.9 && lum(light.mine.b) < 0.6, JSON.stringify(light.mine));
  say('light: the page does not scroll', (await noScroll()) <= 0);
  await page.screenshot({ path: 'shots/admin-gym-chat-light.png' });

  // ── 0289: the look, announcements, links, a person's box, mute, settings, nicknames ──
  V289 = true;
  await page.emulateMedia({ colorScheme: 'dark' });
  await go('/gym-chat');
  say('0289: the bar shows the chat name and photo', (await page.locator('[data-chat-name]').innerText()) === 'Lab crew' && (await page.locator('[data-chat-photo]').count()) === 1);
  const ann = page.locator('[data-mid="m4"]');
  say('0289: an announcement is a marked post with its title', (await ann.getAttribute('data-kind')) === 'announcement'
    && /Announcement[\s\S]*Closed this Sunday[\s\S]*Closed on Sunday/i.test(await ann.innerText()));
  const lc = page.locator('[data-mid="m3b"] ~ * [data-chat-link], [data-mid="m3b"] [data-chat-link]');
  say('0289: a link shows its title and site, opening in a new tab', (await lc.count()) === 1 && /Leg day guide/.test(await lc.innerText())
    && (await lc.getAttribute('href')) === 'https://example.com/legs' && (await lc.getAttribute('target')) === '_blank');
  await page.locator('[data-chat-quick-send]').click();
  await page.waitForTimeout(600);
  say('0289: with nothing typed, one tap sends the quick emoji', calls('gym_chat_send').some((c) => c[1].p_body === '🔥'), JSON.stringify(calls('gym_chat_send').map((c) => c[1].p_body)));
  await page.locator('[data-mid="m2b"] [data-chat-avatar]').click();
  await page.waitForTimeout(300);
  const pb = page.locator('[data-chat-person]');
  const pbItems = (await pb.locator('.gc-menu button').allInnerTexts()).map((x) => x.trim()).join('|');
  say("0289: a member's photo opens View profile, Send a message directly, Mention", pbItems === 'View profile|Send a message directly|Mention', pbItems);
  await pb.getByRole('button', { name: 'Mention' }).click();
  await page.waitForTimeout(200);
  say('0289: Mention puts @Lea in the message box', /@Lea $/.test(await page.locator('.gc-input').inputValue()));
  await page.locator('.gc-input').fill('');
  await page.locator('[data-mid="m2b"] [data-chat-avatar]').click();
  await page.locator('[data-chat-person]').getByRole('button', { name: 'View profile' }).click();
  await page.waitForTimeout(800);
  say("0289: View profile opens the member's details", /\/members\?open=mem1$/.test(page.url()), page.url());
  await go('/gym-chat');
  await page.locator('[data-mid="m2b"] [data-chat-at]').click();
  await page.waitForTimeout(700);
  say('0289: an @name opens that person (the coach), with View profile', /Mia Santos/.test(await page.locator('[data-chat-person]').innerText().catch(() => ''))
    && (await page.locator('[data-chat-person] [data-chat-view-profile]').count()) === 1);
  await page.locator('[data-chat-person] [data-chat-message-directly]').click();
  await page.waitForTimeout(2500);
  const modal = page.getByRole('dialog', { name: 'Send an announcement' });
  say('0289: Send a message directly opens Send an announcement, Pick people preset', /\/notifications/.test(page.url()) && (await modal.count()) === 1
    && (await modal.getByRole('button', { name: /Pick people/ }).getAttribute('aria-pressed')) === 'true' && /1 selected/.test(await modal.innerText()), `${page.url()} dialogs=${await modal.count()} ${(await page.locator('[role=dialog]').allInnerTexts()).join('/').slice(0, 300)}`);
  await go('/gym-chat');
  await page.locator('[data-chat-mute]').click();
  await page.waitForTimeout(250);
  say('0289: the bell offers 1 hour, 8 hours, tomorrow and until turned back on', (await page.locator('[data-chat-mute-sheet] [data-mute]').count()) === 4);
  await page.locator('[data-chat-mute-sheet] [data-mute="1h"]').click();
  await page.waitForTimeout(600);
  const mu = calls('gym_chat_mute_until').at(-1)?.[1].p_until;
  say('0289: For 1 hour sends a time about an hour away', !!mu && Math.abs(new Date(mu).getTime() - Date.now() - 3600_000) < 120_000, String(mu));
  await page.locator('[data-chat-settings]').click();
  await page.waitForTimeout(250);
  const ss = page.locator('[data-chat-settings-sheet]');
  say('0289: Chat settings has the name, a photo field and the emoji', (await ss.locator('[data-chat-name-input]').inputValue()) === 'Lab crew'
    && (await ss.locator('[data-chat-emoji-grid] [aria-checked="true"]').innerText()) === '🔥');
  say('0290: the quick emoji is picked from a list, never typed', (await ss.locator('[data-chat-emoji-grid] button').count()) === 16
    && (await ss.locator('input[data-chat-emoji-input]').count()) === 0);
  await ss.locator('[data-chat-name-input]').fill('Lab family');
  await ss.locator('[data-chat-settings-save]').click();
  await page.waitForTimeout(600);
  const lk = calls('set_gym_chat_look').at(-1)?.[1];
  say('0289: Save sends the name, photo and emoji', lk?.p_name === 'Lab family' && lk?.p_photo === 'https://example.com/crew.jpg' && lk?.p_emoji === '🔥', JSON.stringify(lk));
  // ── 0290: the + menu and polls ──
  await page.locator('[data-chat-add]').click();
  const addItems = (await page.locator('[data-chat-add-menu] button').allInnerTexts()).map((x) => x.trim()).join('|');
  say('0290: + offers Take a photo, Choose a photo, Poll', addItems === 'Take a photo|Choose a photo|Poll', addItems);
  await page.locator('[data-chat-new-poll]').click();
  const ps2 = page.locator('[data-chat-poll-sheet]');
  await ps2.locator('[data-poll-question]').fill('Which day for the run?');
  await ps2.locator('[data-poll-option]').nth(0).fill('Saturday');
  say('0290: a poll needs two answers before it sends', await ps2.locator('[data-poll-send]').isDisabled());
  await ps2.locator('[data-poll-option]').nth(1).fill('Sunday');
  await ps2.locator('[data-poll-send]').click();
  await page.waitForTimeout(900);
  const sp = calls('gym_chat_send_poll').at(-1)?.[1];
  say('0290: Send the poll sends the question and the answers', sp?.p_question === 'Which day for the run?' && sp?.p_options.join('|') === 'Saturday|Sunday', JSON.stringify(sp));
  await go('/gym-chat');
  const pollRow = page.locator('[data-chat-poll]').last();
  say('0290: the poll shows its answers', (await pollRow.locator('[data-poll-pick]').count()) === 2);
  await pollRow.locator('[data-poll-pick="1"]').click();
  await page.waitForTimeout(600);
  const vt = calls('gym_chat_vote').at(-1)?.[1];
  say('0290: a tap votes for that answer', vt?.p_option === 1, JSON.stringify(vt));

  await page.locator('[data-chat-people]').click();
  await page.waitForTimeout(600);
  say('0289: People has my own nickname row', (await page.locator('[data-chat-my-nickname]').count()) === 1);
  await page.locator('[data-chat-people-sheet] .gc-person', { hasText: 'Lea Lorenzana' }).locator('[data-chat-nickname]').click();
  await page.locator('[data-chat-nick-sheet] input').fill('Lea L');
  await page.locator('[data-chat-nick-sheet]').getByRole('button', { name: 'Save' }).click();
  await page.waitForTimeout(600);
  const nk = calls('gym_chat_set_nickname').at(-1)?.[1];
  say("0289: the owner sets a member's nickname", nk?.p_user === 'mem1' && nk?.p_nickname === 'Lea L', JSON.stringify(nk));
  // An announcement for everyone, to the gym chat only.
  const inboxPosts = [];
  page.on('request', (r) => { if (r.method() === 'POST' && /\/rest\/v1\/(notifications|rpc\/broadcast)/.test(r.url())) inboxPosts.push(r.url()); });
  await go('/notifications');
  await page.getByRole('button', { name: 'Send announcement' }).first().click();
  await page.waitForTimeout(400);
  const dlg = page.getByRole('dialog', { name: 'Send an announcement' });
  await dlg.getByRole('button', { name: /^Everyone/ }).click();
  await dlg.getByRole('button', { name: 'Next' }).click();
  await dlg.getByRole('textbox', { name: 'Title' }).fill('Open late Friday');
  await dlg.getByRole('textbox', { name: 'Message' }).fill('We close at 11 PM this Friday.');
  await dlg.getByRole('button', { name: 'Next' }).click();
  await page.waitForTimeout(300);
  say('0289: an announcement for everyone offers Inbox only, Gym chat only, Both', (await dlg.locator('[data-where]').count()) === 3);
  await dlg.locator('[data-where="chat"]').click();
  await dlg.getByRole('button', { name: 'Post in the gym chat', exact: true }).click();
  await page.waitForTimeout(900);
  const an = calls('gym_chat_announce').at(-1)?.[1];
  say('0289: Gym chat only posts one Announcement and sends no inbox rows', an?.p_title === 'Open late Friday' && an?.p_body === 'We close at 11 PM this Friday.'
    && inboxPosts.length === 0, JSON.stringify(an) + inboxPosts.join(' '));
  V289 = false;

  // ── Off ──
  modules = { gym_chat: false };
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('about:blank');
  const syncsBefore = calls('gym_chat_sync').length;
  await go('/gym-chat');
  say('switched off: the page says so, links to Your app, and does not poll', (await page.locator('[data-gym-chat-off]').count()) === 1
    && (await page.locator('[data-gym-chat-off] a[href="/gym-app?tab=runs"]').count()) === 1 && calls('gym_chat_sync').length === syncsBefore);
  say('…and the sidebar row is gone', (await page.locator('a[href="/gym-chat"]').count()) === 0);
  say('no page errors', errs.length === 0, errs.join(' | '));
  return out.join(String.fromCharCode(10));
}
