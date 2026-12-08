/**
 * People, in steps (2026-10-04):
 *   - Add member: four steps, the address from the Philippine place list, a
 *     readable password made for you, chips for known answers, a plan card,
 *     and a done screen with the login to hand over and "Record their first payment";
 *   - Add trainer: "Trains for" chips that say where members will find the coach;
 *     years and certifications saved onto the profile;
 *   - Credentials: issuer and expiry on a card, an Expiring filter;
 *   - Staff accounts: clear sign-in status, a narrowed account's areas, and
 *     changing them goes to set_staff_permissions().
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
  const person = (id, role, first, status = 'active') => ({ id, role, status, first_name: first, last_name: 'Test', email: `${first.toLowerCase()}@gym.test`, phone: null, photo_url: null, created_at: iso(-100) });
  const TABLES = {
    profiles: [person('u1', 'admin', 'Olga'), person('s1', 'staff', 'Dina'), person('s2', 'staff', 'Cora', 'suspended'), person('t1', 'trainer', 'Tess')],
    membership_plans: [{ id: 'p1', name: 'Monthly', tier: 'premium', price: 1500, duration_days: 30, is_active: true }, { id: 'p2', name: 'Free Plan', tier: 'free', price: 0, duration_days: null, is_active: true }],
    member_profiles: [], memberships: [], payments: [], trainer_profiles: [{ profile_id: 't1', specialization: 'Strength', bio: null, availability: null, years_experience: 5, certifications: [], focus_areas: ['Strength'], achievements: null, profiles: person('t1', 'trainer', 'Tess') }],
    trainer_credentials: [
      { id: 'c1', trainer_id: 't1', title: 'First Aid / CPR', file_path: 't1/a.pdf', mime_type: 'application/pdf', size_bytes: 1000, status: 'verified', uploaded_at: iso(-300), reviewed_at: iso(-290), review_note: null,
        issuer: 'Philippine Red Cross', credential_number: 'PRC-1', issued_on: day(-300), expires_on: day(10), trainer_profiles: { profiles: { first_name: 'Tess', last_name: 'Test', photo_url: null } } },
      // Waiting for the owner: the card says "Needs review" (Trainers and Credentials are one page, 2026-10-10).
      { id: 'c2', trainer_id: 't1', title: 'Kettlebell Level 1', file_path: 't1/b.pdf', mime_type: 'application/pdf', size_bytes: 2000, status: 'pending', uploaded_at: iso(-2), reviewed_at: null, review_note: null,
        issuer: 'StrongFirst', credential_number: null, issued_on: day(-30), expires_on: null, trainer_profiles: { profiles: { first_name: 'Tess', last_name: 'Test', photo_url: null } } }],
    staff_permissions: [{ user_id: 's1', areas: ['checkins', 'shop'] }],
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
    if (path.startsWith('/functions/v1/')) {
      const fn = path.split('/functions/v1/')[1];
      CALLS.push(['fn', fn, JSON.parse(req.postData() || '{}')]);
      // 0236: the server makes the one-time password and returns it for the slip.
      return json({ id: fn === 'create-trainer' ? 't9' : fn === 'create-staff' ? 's9' : 'm9', email: 'x@gym.test', username: null, password: 'ONETM-pass9' });
    }
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      CALLS.push(['rpc', fn, JSON.parse(req.postData() || '{}')]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-1', gym_name: 'Harbour Strength', slug: 'harbour', role: 'admin', status: 'active',
        lock_reason: null, short_name: null, logo_url: null, accent: 'violet', gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'open' }]);
      if (fn === 'is_email_taken' || fn === 'is_phone_taken') return json(false);
      return json(fn === 'my_gym_modules' || fn === 'my_support_grant' ? [] : null);
    }
    if (path.startsWith('/rest/v1/')) {
      const t = path.split('/rest/v1/')[1].replace('gym_people', 'profiles');
      if (req.method() !== 'GET') { CALLS.push([req.method(), t, req.postData() ? JSON.parse(req.postData()) : null, query]); return json([{ id: 'x', profile_id: 'x' }]); }
      let rows = TABLES[t] ?? [];
      const st = /(?:^|&)status=eq\.(\w+)/.exec(query);
      if (t === 'trainer_credentials' && st) rows = rows.filter((r) => r.status === st[1]);
      if (t === 'profiles' && /role=in\.\(admin,staff\)/.test(query)) rows = rows.filter((r) => r.role === 'admin' || r.role === 'staff');
      if (t === 'profiles' && /role=eq\.trainer/.test(query)) rows = rows.filter((r) => r.role === 'trainer');
      return json(one ? (rows[0] ?? null) : rows);
    }
    return json([]);
  });

  const out = [];
  await page.setViewportSize({ width: 1400, height: 900 });
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const next = () => page.getByRole('button', { name: 'Next', exact: true }).click();

  // ---- Add member ---------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/members', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Add member/i }).first().click();
  await page.locator('[aria-label="Sections"]').getByText('Who they are').waitFor({ timeout: 15000 });
  // One floating page (2026-11-27): the four parts on one scrolling form, a mascot per part, no Next.
  out.push('one page: four parts listed, every field on the form at once, a mascot: ' + ((await page.locator('.am-parts li').count()) === 4
    && (await page.getByLabel('Email', { exact: true }).count()) === 1 && (await page.locator('.am-buddy img').count()) === 1
    && (await page.getByRole('button', { name: 'Next', exact: true }).count()) === 0 ? 'yes' : 'MISSING'));
  for (const [w, h] of [[1600, 1000], [1280, 800]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300); await page.screenshot({ path: `shots/admin-add-member-${w}.png` }); }
  await page.emulateMedia({ colorScheme: 'light' }); await page.waitForTimeout(300); await page.screenshot({ path: 'shots/admin-add-member-light-1400.png' }); await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(300); await page.screenshot({ path: 'shots/admin-add-member-dark-1400.png' }); await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.getByLabel('First name').fill('Ana');
  await page.getByLabel('Last name').fill('Reyes');
  await page.getByRole('radio', { name: 'Female' }).click();
  await page.waitForFunction(() => document.querySelectorAll('select[aria-label="Province"] option').length > 50, null, { timeout: 10000 });
  await page.getByLabel('Province').selectOption('Occidental Mindoro');
  await page.getByLabel('City or municipality').selectOption('Mamburao');
  await page.getByLabel('Street or barangay').fill('Brgy. Payompon');
  await page.getByLabel('Email', { exact: true }).fill('ana@x.ph');
  // 0236: the desk never types a password — a one-time one is made on the server and shown on the slip.
  out.push('no password to type; a one-time one is made for them: ' + ((await page.getByRole('textbox', { name: 'Password' }).count()) === 0
    && /one-time password is made for them/.test(await text()) ? 'yes' : 'NO'));
  await page.getByRole('radio', { name: 'Beginner' }).click();
  await page.getByLabel('Emergency contact name').fill('Rosa Reyes');
  await page.getByRole('radio', { name: 'Parent' }).click();
  await page.locator('.am-parts button', { hasText: 'Membership' }).click(); await page.waitForTimeout(900);
  out.push('the mascot follows the part in view: ' + (/mascot-coin/.test(await page.locator('.am-buddy img').getAttribute('data-art')) ? 'yes' : 'NO'));
  out.push('plans as cards with price: ' + (/Monthly 30 days ₱1,500/.test(await text()) ? 'yes' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-add-member-plan.png' });
  await page.getByRole('button', { name: 'Add member', exact: true }).last().click();
  await page.getByText('Hand them their login').waitFor({ timeout: 8000 });
  const cm = CALLS.find((c) => c[1] === 'create-member');
  out.push('created with every answer: ' + (cm && cm[2].address === 'Brgy. Payompon, Mamburao, Occidental Mindoro' && cm[2].gender === 'female' && cm[2].experienceLevel === 'beginner'
    && cm[2].emergencyContactRelationship === 'Parent' && cm[2].planId === 'p1' ? 'yes' : 'MISSING ' + JSON.stringify(cm?.[2])));
  const slip = (await page.locator('[data-login-slip]').count()) ? await page.locator('[data-login-slip]').innerText() : '';
  out.push('done screen: the login slip with the one-time password, and the first payment next: ' + (/ONETM-pass9/.test(slip) && (await page.getByRole('button', { name: 'Record their first payment' }).count()) === 1 ? 'yes' : 'MISSING ' + slip.slice(0, 120)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'shots/admin-add-member-done.png' });

  // ---- Add trainer -----------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/trainers', { waitUntil: 'domcontentloaded' });
  await page.getByText('Tess Test').first().waitFor({ timeout: 15000 });
  await page.emulateMedia({ colorScheme: 'dark' }); await page.setViewportSize({ width: 1400, height: 900 }); await page.waitForTimeout(500);
  await page.screenshot({ path: 'shots/admin-trainers-page.png' });
  await page.getByText('Tess Test').first().click(); await page.waitForTimeout(1500);
  await page.screenshot({ path: 'shots/admin-coach-drawer-profile.png' });
  out.push('the coach drawer has a Notes tab and no scrollbar: ' + ((await page.getByRole('button', { name: 'Notes', exact: true }).count()) >= 1
    && (await page.locator('.td-body').evaluate((el) => el.offsetWidth - el.clientWidth)) === 0 ? 'yes' : 'MISSING'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  await page.emulateMedia({ colorScheme: 'light' });
  out.push('a verified, expiring credential shows on the card: ' + (/1 verified · 1 expiring/.test(await text()) ? 'yes' : 'MISSING'));
  out.push('a certificate waiting for a decision says so on the card: ' + (/Needs review · 1/.test(await text()) ? 'yes' : 'MISSING'));
  out.push('the sidebar has no separate Credentials page: ' + ((await page.locator("aside a[href=\"/credentials\"], .cf-tabs a[href=\"/credentials\"]").count()) === 0 ? 'yes' : 'STILL SHOWN'));
  await page.getByText('Tess Test').first().click();
  await page.locator('[data-credential-review="trainer"] button', { hasText: /Verify/ }).first().waitFor({ timeout: 10000 }).catch(() => {});
  const drawer = await text();
  out.push("the coach's drawer shows their certificates to decide on: " + (/Kettlebell Level 1/.test(drawer) && (await page.locator('[data-credential-review="trainer"] button', { hasText: /Verify/ }).count()) > 0 ? 'yes' : 'MISSING ' + drawer.slice(drawer.indexOf('Tess'), drawer.indexOf('Tess') + 400)));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  // 2026-11-28 (owner): Add trainer is one scrolling page like Add member, so there is no Next between parts.
  await page.getByRole('button', { name: /Add trainer/ }).first().click();
  await page.getByLabel('First name').fill('Ben');
  await page.getByLabel('Last name').fill('Cruz');
  // Years coaching is an exact number now, with quick picks (2026-10-20) — the same control as Edit.
  await page.locator('[data-years-field] button', { hasText: /^5$/ }).click();
  await page.screenshot({ path: 'shots/admin-add-trainer.png' });
  await page.getByRole('button', { name: 'Boxing Coach' }).click();
  await page.getByRole('button', { name: 'Boxing', exact: true }).click();
  await page.getByRole('button', { name: 'Weight loss' }).click();
  out.push('says where members will find them: ' + (/Members will find them under: .*Sport & fight/.test(await text()) && /Lose fat/.test(await text()) ? 'yes' : 'MISSING'));
  await page.getByRole('button', { name: 'First Aid / CPR' }).click();
  await page.getByRole('button', { name: 'Mon–Sat' }).click();
  await page.getByLabel('Email', { exact: true }).fill('ben@x.ph');
  await page.getByRole('button', { name: 'Add trainer' }).last().click();
  await page.getByText('is on the team').first().waitFor({ timeout: 8000 });
  const up = CALLS.find((c) => c[0] === 'PATCH' && c[1] === 'trainer_profiles');
  out.push('coaching details saved onto the profile: ' + (up && up[2].years_experience === 5 && up[2].focus_areas.includes('Boxing') && up[2].certifications.includes('First Aid / CPR') ? 'yes' : 'MISSING ' + JSON.stringify(up?.[2])));

  // ---- Edit trainer (2026-10-20): the same sections as Add, as tabs; years is the same exact-number control.
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.goto('http://localhost:5174/trainers', { waitUntil: 'domcontentloaded' });
  await page.getByText('Tess Test').first().waitFor({ timeout: 15000 });
  await page.locator('[data-trainer-row]', { hasText: 'Tess Test' }).getByRole('button', { name: /^Edit$/ }).first().click();
  await page.locator('[aria-label="Sections"]').waitFor({ timeout: 8000 });
  out.push('Edit has the four sections Add has, all open: ' + ((await page.locator('[aria-label="Sections"] [role="tab"]').count()) === 4
    && (await page.locator('[aria-label="Sections"] [role="tab"]:disabled').count()) === 0 ? 'yes' : 'MISSING'));
  out.push('…and years coaching is the same control: ' + ((await page.locator('[data-years-field]').count()) === 1 ? 'yes' : 'MISSING'));
  await page.locator('[data-years-field] button', { hasText: /^8$/ }).click();
  await page.screenshot({ path: 'shots/admin-edit-trainer.png' });
  await page.locator('[aria-label="Sections"] [role="tab"]', { hasText: 'What they coach' }).click();
  out.push('…what they coach, with where members find them: ' + ((await page.locator('[data-found-under]').count()) === 1 ? 'yes' : 'MISSING'));
  CALLS.length = 0;
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.waitForTimeout(800);
  const ed = CALLS.find((c) => c[0] === 'PATCH' && c[1] === 'trainer_profiles');
  out.push('Save writes the exact years: ' + (ed && ed[2].years_experience === 8 ? 'yes' : 'MISSING ' + JSON.stringify(ed?.[2])));

  // ---- Credentials ------------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/credentials', { waitUntil: 'domcontentloaded' });
  await page.getByText('First Aid / CPR').first().waitFor({ timeout: 15000 });
  out.push('an old /credentials link lands on the Trainers credentials view: ' + (/\/trainers\?view=credentials$/.test(page.url()) ? 'yes' : 'MISSING ' + page.url()));
  const t = await text();
  out.push('issuer and expiry on the card: ' + (/Philippine Red Cross · expires in 10 days/.test(t) ? 'yes' : 'MISSING'));
  out.push('an expiring count: ' + (/Expiring\s*1\b/i.test(t) && /Expiring or lapsed\s*1\b/i.test(t) ? 'yes' : 'MISSING ' + (t.match(/Expiring[^A-Z]{0,30}/i) || [''])[0]));
  out.push('the expiry sweep runs on open: ' + (CALLS.some((c) => c[1] === 'credential_expiry_sweep') ? 'yes' : 'MISSING'));
  out.push('the view keeps the Trainers tabs, a search and the by-coach panel: ' + ((await page.locator('[data-credentials-view] .a-tabs a').count()) === 4
    && (await page.getByLabel('Search credentials').count()) === 1 && (await page.locator('[data-by-coach]').count()) === 1 ? 'yes' : 'MISSING'));
  out.push('…with a reminder to renew what is running out: ' + ((await page.locator('[data-ask-renew]').count()) >= 1 ? 'yes' : 'MISSING'));
  await page.waitForTimeout(900); await page.screenshot({ path: 'shots/admin-credentials.png' });

  // ---- Staff accounts -----------------------------------------------------------------------------------
  await page.goto('http://localhost:5174/settings', { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /Staff accounts/i }).first().click();
  await page.getByText('Front-desk staff').waitFor({ timeout: 10000 });
  // The areas are a second read after the list: wait for them rather than racing it.
  await page.getByText('Check-ins', { exact: true }).first().waitFor({ timeout: 6000 }).catch(() => {});
  const st = await text();
  out.push('status said plainly: ' + (/Can sign in/.test(st) && /Suspended: cannot sign in/.test(st) && (await page.getByRole('button', { name: /Let them sign in again/ }).count()) === 1 ? 'yes' : 'MISSING'));
  out.push('a narrowed account shows its areas: ' + (/Check-ins Shop/.test(st) && /The whole front desk/.test(st) ? 'yes' : 'MISSING ' + st.slice(st.indexOf('Front-desk staff'), st.indexOf('Front-desk staff') + 700) + ' | whole=' + /The whole front desk/.test(st)));
  await page.getByRole('button', { name: 'Change' }).first().click();
  await page.getByRole('checkbox', { name: 'Payments' }).first().check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForTimeout(600);
  const sp = CALLS.find((c) => c[1] === 'set_staff_permissions');
  out.push('changing it goes to the database: ' + (sp && sp[2].p_user === 's1' && sp[2].p_areas.includes('payments') && sp[2].p_areas.includes('shop') ? 'yes' : 'MISSING ' + JSON.stringify(sp?.[2])));
  await page.screenshot({ path: 'shots/admin-staff.png', fullPage: true });

  // Adding staff ends on the login slip with the one-time password. The list's reload once unmounted the
  // window and threw the password away before anyone saw it (2026-12-09).
  await page.getByRole('button', { name: /Add staff/ }).first().click();
  const dlg = page.getByRole('dialog').last();
  await dlg.getByLabel('First name').fill('Nina');
  await dlg.getByLabel('Last name').fill('Desk');
  await page.getByRole('button', { name: 'Next' }).click();
  await dlg.getByLabel('Email').fill('nina@gym.test');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Add staff' }).last().click();
  await page.locator('[data-slip-line="slip-password"]').first().waitFor({ timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const staffSlip = await text();
  out.push('adding staff shows the one-time password, and it stays: ' + (CALLS.some((c) => c[1] === 'create-staff') && /ONETM-pass9/.test(staffSlip) ? "yes" : "MISSING " + staffSlip.slice(0, 200)));
  return out.join('\n');
}
