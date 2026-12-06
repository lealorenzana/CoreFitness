/**
 * Shop -> Orders and Settings -> Shop for members (0299), as the owner, at 1280 and 1600 wide, light and dark:
 * the orders to do (hold, check a reference, paid and ready, refund asked) with the right button on each; confirming
 * a reference, handing over a held order as cash, a refund that needs a note; the screenshot; the setting chips
 * call set_shop_settings with the owner's choice. The rules are proven in scripts/sql/member-shop.mjs.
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
  const exp = Math.floor(Date.now() / 1000) + 36000;
  const session = {
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u1', role: 'authenticated', exp })}.sig`,
    refresh_token: 'r', token_type: 'bearer', expires_at: exp,
    user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'desk@harbour.test', app_metadata: {}, user_metadata: {} },
  };
  await page.addInitScript(([k, s]) => localStorage.setItem(k, JSON.stringify(s)), [KEY, session]);
  const desk = { id: 'u1', role: 'admin', status: 'active', first_name: 'Dee', last_name: 'Desk',
    email: 'desk@harbour.test', phone: null, photo_url: null, created_at: new Date().toISOString() };
  const later = (h) => new Date(Date.now() + h * 3600_000).toISOString();
  const minute = new Date(Date.now() - 3600_000).toISOString();

  const ROLE = 'admin';
  const CALLS = [];
  const PRODUCTS = [
    { id: 'p1', name: 'Water 500ml', category: 'Drinks', description: null, price: 20, photo_url: null, track_stock: true, stock: 24, low_stock_at: 5, shown_in_app: true, active: true },
    { id: 'p2', name: 'Whey scoop', category: 'Supplements', description: null, price: 60, photo_url: null, track_stock: true, stock: 2, low_stock_at: 3, shown_in_app: true, active: true },
    { id: 'p3', name: 'Towel rental', category: 'Other', description: null, price: 15, photo_url: null, track_stock: false, stock: 0, low_stock_at: 5, shown_in_app: false, active: true },
  ];
  const SALES = [{ id: 's0', sale_day: new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10), total: 40, created_at: minute,
    voided_at: null, void_reason: null, member: { first_name: 'Ana', last_name: 'Reyes' }, seller: { first_name: 'Dee', last_name: 'Desk' },
    shop_sale_items: [{ qty: 2, unit_price: 20, shop_products: { name: 'Water 500ml' } }] }];
  const item = (name, qty, price) => ({ product_id: name, name, qty, unit_price: price });
  const base = { hold_until: null, closed_at: null, close_note: null, member_id: 'm1', has_proof: false, method_label: null, reference: null };
  const ORDERS = [
    { ...base, id: 'o1', status: 'reserved', pay_via: 'desk', total: 40, hold_until: later(20), created_at: minute, member: 'Ana Reyes', items: [item('Water 500ml', 2, 20)] },
    { ...base, id: 'o2', status: 'pending_confirm', pay_via: 'transfer', method_label: 'GCash', reference: 'GC778899', total: 120, created_at: minute,
      member: 'Ben Cruz', has_proof: true, items: [item('Whey scoop', 2, 60)] },
    { ...base, id: 'o3', status: 'refund_requested', pay_via: 'paymongo', total: 60, created_at: minute, member: 'Cara Lim',
      close_note: 'The member asked for a refund', items: [item('Whey scoop', 1, 60)] },
  ];
  const SETTINGS = { on: true, mode: 'reserve', hold_hours: 24, cancel_paid: false, coach_picks: false, paymongo: false, transfer: true };
  await page.route(`**://${REF}.supabase.co/**`, async (route) => {
    const req = route.request();
    const after = req.url().replace(/^https?:\/\/[^/]+/, '');
    const path = (after.indexOf('?') === -1 ? after : after.slice(0, after.indexOf('?')));
    const json = (b, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(b),
      headers: { 'Content-Range': '0-9/10', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Content-Range' } });
    const one = req.headers()['accept']?.includes('vnd.pgrst.object');
    if (path.startsWith('/auth/v1/')) return json(path.includes('/user') ? session.user : session);
    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/rest/v1/rpc/')[1];
      const b = JSON.parse(req.postData() || '{}');
      CALLS.push([fn, b]);
      if (fn === 'my_gym_context') return json([{ gym_id: 'gym-b', gym_name: 'Harbour Strength', slug: 'harbour',
        role: ROLE, status: 'active', lock_reason: null, short_name: null, logo_url: null, accent: 'teal',
        gym_count: 1, onboarded: true, onboarding_step: null, gym_state: 'open' }]);
      if (fn === 'shop_orders_desk') return json(ORDERS);
      if (fn === 'shop_order_proof') return json('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
      if (fn === 'shop_order_confirm') { ORDERS.find((o) => o.id === b.p_order).status = 'paid'; return json(null); }
      if (fn === 'shop_order_hand_over') { ORDERS.splice(ORDERS.findIndex((o) => o.id === b.p_order), 1); return json(null); }
      if (fn === 'shop_order_refund') { ORDERS.splice(ORDERS.findIndex((o) => o.id === b.p_order), 1); return json(null); }
      if (fn === 'shop_settings') return json(SETTINGS);
      if (fn === 'set_shop_settings') { Object.assign(SETTINGS, { mode: b.p_mode, hold_hours: b.p_hold_hours, cancel_paid: b.p_cancel_paid, coach_picks: b.p_coach_picks }); return json(null); }
      if (fn === 'record_sale') {
        SALES.unshift({ id: 's9', sale_day: SALES[0].sale_day, total: 55, created_at: new Date().toISOString(), voided_at: null, void_reason: null,
          member: { first_name: 'Ana', last_name: 'Reyes' }, seller: { first_name: 'Dee', last_name: 'Desk' },
          shop_sale_items: [{ qty: 2, unit_price: 20, shop_products: { name: 'Water 500ml' } }, { qty: 1, unit_price: 15, shop_products: { name: 'Towel rental' } }] });
        return json('s9');
      }
      if (fn === 'void_sale') { SALES[0].voided_at = new Date().toISOString(); SALES[0].void_reason = b.p_reason; return json(null); }
      if (fn === 'save_product') return json('p9');
      if (fn === 'move_stock') return json(48);
      if (fn === 'shop_report') return json([{ product_id: 'p1', name: 'Water 500ml', qty: 30, revenue: 600 }, { product_id: 'p2', name: 'Whey scoop', qty: 4, revenue: 240 }]);
      return json(fn === 'my_gym_modules' || fn === 'my_support_grant' ? [] : null);
    }
    if (!path.startsWith('/rest/v1/')) return json([]);
    const t = path.split('/rest/v1/')[1];
    if (t === 'shop_products') return json(PRODUCTS);
    if (t === 'shop_sales') return json(SALES);
    if (t === 'gym_people' && /role=eq\.member/.test(req.url())) return json([{ id: 'm1', first_name: 'Ana', last_name: 'Reyes', email: 'ana@x.ph', photo_url: null }]);
    if (t === 'gym_settings') return json(one ? { gym_name: 'Harbour Strength', address: 'Rizal St', phone: null, email: null, logo_url: null } : []);
    if (t === 'profiles' || t === 'gym_people') return json(one ? desk : [desk]);
    return json(one ? null : []);
  });

  const out = [];
  const text = () => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
  const noPageScroll = () => page.evaluate(() => document.scrollingElement.scrollHeight <= window.innerHeight + 1);
  for (const [w, scheme] of [[1280, 'dark'], [1600, 'light']]) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: w, height: 860 });
    // 1280: the link a shop notice carries (0311) opens Orders by itself; 1600: the tab is clicked and the URL follows.
    const deep = w === 1280;
    await page.goto(`http://localhost:5174/shop${deep ? '?tab=orders' : ''}`, { waitUntil: 'domcontentloaded' });
    await page.locator('[data-tab="orders"]').waitFor({ timeout: 15000 });
    if (!deep) await page.locator('[data-tab="orders"]').click();
    await page.locator('[data-desk-order]').first().waitFor({ timeout: 8000 }).catch(() => {});
    out.push(deep ? '/shop?tab=orders opens on Orders: ' + ((await page.locator('[data-desk-order]').count()) > 0 ? 'yes' : 'MISSING')
      : 'clicking Orders puts it in the URL: ' + (/\/shop\?tab=orders$/.test(page.url()) ? 'yes' : 'MISSING ' + page.url()));
    await page.waitForTimeout(500);
    const seen = await text();
    out.push(`${w} ${scheme}, the orders to do: ` + (/Ana Reyes/.test(seen) && /Hold for pick up/.test(seen) && /Check the payment/.test(seen)
      && /ref GC778899/.test(seen) && /Refund asked/.test(seen) ? 'shown' : 'MISSING'));
    out.push(`${w} ${scheme}, no dash in the words: ` + (/[\u2014\u2013]/.test(seen) ? 'MISSING ' + (seen.match(/.{25}[\u2014\u2013].{25}/) || [''])[0] : 'yes'));
    out.push(`${w} ${scheme}, the page does not scroll: ` + (await noPageScroll() ? 'yes' : 'MISSING'));
    await page.screenshot({ path: `shots/admin-shop-orders-${w}-${scheme}.png` });
  }
  out.push('the right button on each: ' + ((await page.locator('[data-desk-order="reserved"] [data-order-hand-over]').count()) === 1
    && (await page.locator('[data-desk-order="pending_confirm"] [data-order-confirm]').count()) === 1
    && (await page.locator('[data-desk-order="refund_requested"] [data-order-refund]').count()) === 1
    && (await page.locator('[data-desk-order="reserved"] [data-order-refund]').count()) === 0 ? 'yes' : 'MISSING'));
  await page.getByRole('button', { name: 'Screenshot' }).click();
  await page.getByRole('img', { name: /payment screenshot/ }).waitFor({ timeout: 5000 }).catch(() => {});
  out.push('the payment screenshot opens: ' + ((await page.getByRole('img', { name: /payment screenshot/ }).count()) === 1 ? 'yes' : 'MISSING'));
  await page.getByRole('dialog', { name: 'Payment screenshot' }).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('dialog').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('[data-desk-order="pending_confirm"] [data-order-confirm]').click();
  await page.waitForTimeout(600);
  out.push('confirming a reference: ' + (CALLS.some(([f, b]) => f === 'shop_order_confirm' && b.p_order === 'o2') ? 'sent' : 'MISSING'));
  await page.locator('[data-desk-order="reserved"] [data-order-hand-over]').click();
  await page.waitForTimeout(600);
  out.push('a held order handed over: ' + (CALLS.some(([f, b]) => f === 'shop_order_hand_over' && b.p_order === 'o1') ? 'sent' : 'MISSING'));
  await page.locator('[data-desk-order="refund_requested"] [data-order-refund]').click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Refund' });
  out.push('a refund needs a note: ' + (await confirm.isDisabled() ? 'yes' : 'MISSING'));
  await page.locator('#order-note').fill('Refunded in PayMongo');
  await confirm.click();
  await page.waitForTimeout(600);
  out.push('the refund note is sent: ' + (CALLS.some(([f, b]) => f === 'shop_order_refund' && b.p_note === 'Refunded in PayMongo') ? 'yes' : 'MISSING'));

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('http://localhost:5174/settings?tab=shop', { waitUntil: 'domcontentloaded' });
  await page.locator('[data-shop-member-settings]').waitFor({ timeout: 15000 }).catch(() => {});
  if (!(await page.locator('[data-shop-member-settings]').isVisible().catch(() => false))) {
    await page.getByRole('button', { name: 'Shop for members' }).first().click().catch(() => {});
    await page.getByRole('link', { name: 'Shop for members' }).first().click().catch(() => {});
    await page.locator('[data-shop-member-settings]').waitFor({ timeout: 8000 }).catch(() => {});
  }
  const st = await text();
  out.push('settings: how members buy: ' + (/How members buy/.test(st) && /Hold an order for/.test(st) && /Your coach recommends/.test(st) ? 'shown' : 'MISSING'));
  await page.screenshot({ path: 'shots/admin-shop-settings.png' });
  await page.locator('[data-shop-setting="mode-pay"]').click();
  await page.waitForTimeout(600);
  const set = CALLS.filter(([f]) => f === 'set_shop_settings').pop()?.[1];
  out.push('the owner picks pay in the app: ' + (set?.p_mode === 'pay' && set.p_hold_hours === 24 && set.p_coach_picks === false ? 'saved' : 'MISSING ' + JSON.stringify(set)));
  out.push('the paid order cancel rule appears: ' + ((await page.locator('[data-shop-setting="cancel-yes"]').count()) === 1 ? 'yes' : 'MISSING'));
  return out.join('\n');
}
