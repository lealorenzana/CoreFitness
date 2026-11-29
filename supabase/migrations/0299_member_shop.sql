-- 0299: the shop, part 2: members order from the app (2026-11-29, the owner's answers of 2026-11-15 and today).
--
--   * A switch, `member_shop` (under The shop), ON at every gym: today's menu. Off, members see no shop at all.
--   * The owner picks how members buy (gym_settings.shop_mode):
--       showcase  the menu only, pay at the desk (the default, what 0133 did);
--       reserve   a member reserves, the desk holds it for shop_hold_hours (default 24), they pay at pick up;
--       pay       a member pays in the app, by the gym's PayMongo or by the gym's own GCash, Maya or bank QR
--                 (0167, a reference the desk confirms), and picks it up at the desk.
--   * Stock and revenue change only once a payment is confirmed: the order becomes a shop_sales row (0133) when the
--     desk takes the cash, confirms the reference, or PayMongo says it is paid. Until then the order only HOLDS
--     stock: the menu and new orders count what is left after open orders.
--   * Online sales are not cash, so the drawer (0271 cash_moves) counts only shop_sales.method = 'cash'.
--   * Whether a member may cancel a PAID order before pick up is the owner's (shop_member_cancel_paid, off). On, the
--     member asks and the desk refunds; the sale is voided and the stock comes back.
--   * "Your coach recommends": only the member's PACKAGE coach (an active coachings row) picks products for them;
--     the owner's switch (shop_coach_picks, off); no commission, nothing is paid to the coach.
--   * Elapsed time is a sweep (shop_orders_sweep), run by every list that shows orders: a hold that runs out
--     expires, and so does an unpaid PayMongo order.

-- ---- 1. the switch and the owner's rules ---------------------------------------------------------------------------
insert into platform_features (key, label, description, sort_order, parent_key)
values ('member_shop', 'Shop in the member app',
        'Members see the gym''s products in the app, and can reserve or pay for them when the owner allows it.',
        12, 'shop')
on conflict (key) do nothing;
select sync_platform_plan_features();
update platform_plan_features set enabled = true
 where feature_key = 'member_shop' and to_regprocedure('migration_0299_applied()') is null;

alter table gym_settings
  add column if not exists shop_mode text not null default 'showcase',
  add column if not exists shop_hold_hours int not null default 24,
  add column if not exists shop_member_cancel_paid boolean not null default false,
  add column if not exists shop_coach_picks boolean not null default false;
alter table gym_settings drop constraint if exists gym_settings_shop_mode_check;
alter table gym_settings add constraint gym_settings_shop_mode_check check (shop_mode in ('showcase', 'reserve', 'pay'));
alter table gym_settings drop constraint if exists gym_settings_shop_hold_check;
alter table gym_settings add constraint gym_settings_shop_hold_check check (shop_hold_hours between 1 and 168);

-- ---- 2. a sale says how it was paid ------------------------------------------------------------------------------
alter table shop_sales add column if not exists method text not null default 'cash';
alter table shop_sales drop constraint if exists shop_sales_method_check;
alter table shop_sales add constraint shop_sales_method_check check (method in ('cash', 'paymongo', 'transfer'));
alter table shop_sales add column if not exists order_id uuid;
-- Null = paid online through PayMongo, with nobody at the desk.
alter table shop_sales alter column sold_by drop not null;

-- ---- 3. orders ---------------------------------------------------------------------------------------------------
create table if not exists shop_orders (
  id           uuid primary key default gen_random_uuid(),
  gym_id       uuid not null default acting_gym_id() references gyms(id) on delete cascade,
  member_id    uuid references profiles(id) on delete set null,
  status       text not null check (status in ('reserved', 'awaiting_payment', 'pending_confirm', 'paid', 'picked_up',
                                               'cancelled', 'expired', 'declined', 'refund_requested', 'refunded')),
  pay_via      text check (pay_via is null or pay_via in ('desk', 'paymongo', 'transfer')),
  method_id    uuid,
  method_label text check (method_label is null or length(method_label) <= 60),
  reference    text check (reference is null or length(btrim(reference)) between 4 and 60),
  proof        text check (proof is null or (proof like 'data:image/%' and length(proof) <= 400000)),
  total        numeric(12, 2) not null check (total > 0),
  hold_until   timestamptz,
  sale_id      uuid,
  created_at   timestamptz not null default now(),
  closed_at    timestamptz,
  closed_by    uuid references profiles(id) on delete set null,
  close_note   text check (close_note is null or length(close_note) <= 300),
  unique (gym_id, id)
);
create index if not exists shop_orders_gym_idx on shop_orders (gym_id, status, created_at desc);
create index if not exists shop_orders_member_idx on shop_orders (member_id, created_at desc);
-- A reference is claimed once per gym while its order stands.
create unique index if not exists shop_orders_reference_once on shop_orders (gym_id, upper(btrim(reference)))
  where reference is not null and status in ('pending_confirm', 'paid', 'picked_up', 'refund_requested');

create table if not exists shop_order_items (
  id         uuid primary key default gen_random_uuid(),
  gym_id     uuid not null default acting_gym_id() references gyms(id) on delete cascade,
  order_id   uuid not null,
  product_id uuid not null,
  qty        int not null check (qty between 1 and 20),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  unique (gym_id, id),
  foreign key (gym_id, order_id) references shop_orders (gym_id, id) on delete cascade,
  foreign key (gym_id, product_id) references shop_products (gym_id, id)
);
create index if not exists shop_order_items_order_idx on shop_order_items (order_id);

create table if not exists shop_coach_picks (
  gym_id     uuid not null references gyms(id) on delete cascade,
  member_id  uuid not null,
  product_id uuid not null,
  coach_id   uuid not null references profiles(id) on delete cascade,
  note       text check (note is null or length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (gym_id, member_id, product_id),
  foreign key (gym_id, product_id) references shop_products (gym_id, id) on delete cascade
);

-- No policy on any of the three: definer functions only.
alter table shop_orders      enable row level security;
alter table shop_order_items enable row level security;
alter table shop_coach_picks enable row level security;
revoke all on shop_orders, shop_order_items, shop_coach_picks from anon;

do $$
declare l text[] := tenancy_gym_tables(); t text;
begin
  foreach t in array array['shop_orders', 'shop_order_items', 'shop_coach_picks'] loop
    if not (t = any (l)) then l := array_append(l, t); end if;
  end loop;
  execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
end $$;

-- ---- 4. helpers (internal) ----------------------------------------------------------------------------------------
create or replace function shop_rules(p_gym uuid) returns gym_settings
language sql stable security definer set search_path = public as $$
  select * from gym_settings where gym_id = p_gym;
$$;
revoke all on function shop_rules(uuid) from public, anon, authenticated;

-- Units held by orders not yet paid (they lower what is left, never the stock).
create or replace function shop_held(p_product uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(i.qty), 0)::int from shop_order_items i join shop_orders o on o.id = i.order_id
   where i.product_id = p_product and o.status in ('reserved', 'awaiting_payment', 'pending_confirm');
$$;
revoke all on function shop_held(uuid) from public, anon, authenticated;

-- An order becomes a sale: stock goes down and revenue is recorded. Prices are the order's (what the member was
-- shown). A paid online order is never refused for stock, the money is already taken: the owner is told instead.
create or replace function shop_sale_from_order(p_order uuid, p_method text) returns uuid
language plpgsql security definer set search_path = public as $$
declare o shop_orders; v_sale uuid; it record; a uuid;
begin
  select * into o from shop_orders where id = p_order for update;
  insert into shop_sales (gym_id, total, member_id, sold_by, method, order_id)
  values (o.gym_id, o.total, o.member_id, auth.uid(), p_method, o.id) returning id into v_sale;
  for it in select i.product_id, i.qty, i.unit_price, p.name, p.track_stock, p.stock, p.low_stock_at
              from shop_order_items i join shop_products p on p.id = i.product_id
             where i.order_id = o.id for update of p loop
    insert into shop_sale_items (gym_id, sale_id, product_id, qty, unit_price) values (o.gym_id, v_sale, it.product_id, it.qty, it.unit_price);
    if it.track_stock then
      insert into stock_moves (gym_id, product_id, change, reason, sale_id, moved_by) values (o.gym_id, it.product_id, -it.qty, 'sale', v_sale, auth.uid());
      if it.stock - it.qty <= it.low_stock_at then
        for a in select user_id from gym_roles where gym_id = o.gym_id and role = 'admin' and status = 'active' loop
          perform notify_once(a, 'system', case when it.stock - it.qty < 0 then 'Sold more than the shelf: ' else 'Running low: ' end || it.name,
            case when it.stock - it.qty < 0 then 'An order paid online took more than the stock. Record the delivery or refund the order in Shop.'
                 else (it.stock - it.qty) || ' left. Record a delivery in Shop when it arrives.' end, '/shop',
            'lowstock:' || it.product_id || ':' || manila_today(), o.gym_id);
        end loop;
      end if;
    end if;
  end loop;
  update shop_orders set sale_id = v_sale where id = o.id;
  return v_sale;
end;
$$;
revoke all on function shop_sale_from_order(uuid, text) from public, anon, authenticated;

create or replace function shop_tell_desk(p_gym uuid, p_title text, p_body text, p_key text) returns void
language sql security definer set search_path = public as $$
  select notify_once(r.user_id, 'system', p_title, p_body, '/shop', p_key || ':' || r.user_id, p_gym)
    from gym_roles r where r.gym_id = p_gym and r.role in ('admin', 'staff') and r.status = 'active';
$$;
revoke all on function shop_tell_desk(uuid, text, text, text) from public, anon, authenticated;

-- Holds that ran out, and PayMongo orders never paid, expire. Re-runnable; every order list runs it first.
create or replace function shop_orders_sweep(p_gym uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update shop_orders set status = 'expired', closed_at = now(), close_note = 'The hold ran out'
   where gym_id = p_gym and status in ('reserved', 'awaiting_payment') and hold_until < now();
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function shop_orders_sweep(uuid) from public, anon, authenticated;

create or replace function shop_order_json(o shop_orders, p_desk boolean) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', o.id, 'status', o.status, 'pay_via', o.pay_via, 'method_label', o.method_label,
    'reference', o.reference, 'total', o.total, 'hold_until', o.hold_until, 'created_at', o.created_at,
    'closed_at', o.closed_at, 'close_note', o.close_note,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', p.name, 'qty', i.qty,
                         'unit_price', i.unit_price, 'photo_url', p.photo_url) order by p.name)
                         from shop_order_items i join shop_products p on p.id = i.product_id where i.order_id = o.id), '[]'::jsonb))
    || case when p_desk then jsonb_build_object('member_id', o.member_id, 'member', display_name_of(o.member_id),
                                                'has_proof', o.proof is not null) else '{}'::jsonb end;
$$;
revoke all on function shop_order_json(shop_orders, boolean) from public, anon, authenticated;

-- ---- 5. what everyone at the gym reads ------------------------------------------------------------------------------
create or replace function shop_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) is null then null else jsonb_build_object(
    'on', gym_module_on(current_gym_id(), 'member_shop'),
    'mode', coalesce(s.shop_mode, 'showcase'),
    'hold_hours', coalesce(s.shop_hold_hours, 24),
    'cancel_paid', coalesce(s.shop_member_cancel_paid, false),
    'coach_picks', coalesce(s.shop_coach_picks, false),
    'paymongo', payment_account_of(current_gym_id()) is not null,
    'transfer', gym_module_on(current_gym_id(), 'online_pay')
                and exists (select 1 from gym_payment_methods m where m.gym_id = current_gym_id() and m.active)) end
    from (select 1) one left join gym_settings s on s.gym_id = current_gym_id();
$$;
revoke all on function shop_settings() from public, anon;
grant execute on function shop_settings() to authenticated;

-- The member's menu (0133), now honest about what is left after open orders, and empty when the shop is off.
create or replace function shop_catalog()
returns table (id uuid, name text, category text, description text, price numeric, photo_url text, availability text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.category, p.description, p.price, p.photo_url,
         case when not p.track_stock then 'in_stock' when p.stock - shop_held(p.id) <= 0 then 'sold_out'
              when p.stock - shop_held(p.id) <= p.low_stock_at then 'low' else 'in_stock' end
    from shop_products p
   where p.gym_id = current_gym_id() and p.active and p.shown_in_app and gym_module_on(current_gym_id(), 'member_shop')
   order by p.category, p.name;
$$;

-- ---- 6. the owner ---------------------------------------------------------------------------------------------------
create or replace function set_shop_settings(p_mode text, p_hold_hours int, p_cancel_paid boolean, p_coach_picks boolean)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if role_in_gym(current_gym_id()) is distinct from 'admin' or not gym_writable(current_gym_id()) then
    raise exception 'Only the owner decides how members buy from the shop.' using errcode = '42501';
  end if;
  if p_mode not in ('showcase', 'reserve', 'pay') then raise exception 'Pick showcase, reserve or pay in the app.'; end if;
  if p_hold_hours is null or p_hold_hours not between 1 and 168 then raise exception 'Hold an order for 1 to 168 hours.'; end if;
  update gym_settings set shop_mode = p_mode, shop_hold_hours = p_hold_hours,
         shop_member_cancel_paid = coalesce(p_cancel_paid, false), shop_coach_picks = coalesce(p_coach_picks, false),
         updated_at = now()
   where gym_id = current_gym_id();
  if not found then raise exception 'This gym has no settings row yet.'; end if;
  perform log_activity('shop.settings', 'gym_settings', current_gym_id(), null,
    'Shop for members: ' || case p_mode when 'showcase' then 'menu only' when 'reserve' then 'reserve, held ' || p_hold_hours || ' h'
                                  else 'pay in the app' end, null, current_gym_id());
end;
$$;
revoke all on function set_shop_settings(text, int, boolean, boolean) from public, anon;
grant execute on function set_shop_settings(text, int, boolean, boolean) to authenticated;

-- ---- 7. the member ----------------------------------------------------------------------------------------------------
-- p_items: [{"product_id": "...", "qty": 2}]. p_pay: null (reserve), 'paymongo' or 'transfer' (pay mode).
create or replace function place_shop_order(p_items jsonb, p_pay text default null, p_method uuid default null,
  p_reference text default null, p_proof text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid(); v_gym uuid := current_gym_id(); s gym_settings; v_id uuid; it record; p shop_products;
  v_total numeric := 0; v_status text; v_m_id uuid; v_m_label text; v_m_active boolean; v_name text; v_seen uuid[] := '{}';
begin
  if v_me is null or v_gym is null or storage_role_here() is distinct from 'member'
     or not exists (select 1 from member_profiles where profile_id = v_me and gym_id = v_gym) then
    raise exception 'Only members order from the shop.' using errcode = '42501';
  end if;
  if not gym_module_on(v_gym, 'member_shop') or not gym_writable(v_gym) then
    raise exception 'The shop is not open in the app.';
  end if;
  s := shop_rules(v_gym);
  if coalesce(s.shop_mode, 'showcase') = 'showcase' then
    raise exception 'This gym sells at the desk. Ask there.';
  elsif s.shop_mode = 'reserve' and p_pay is not null then
    raise exception 'This gym holds orders for you to pay at the desk.';
  elsif s.shop_mode = 'pay' and coalesce(p_pay, '') not in ('paymongo', 'transfer') then
    raise exception 'Choose how to pay.';
  end if;
  if (select count(*) from shop_orders where gym_id = v_gym and member_id = v_me
        and status in ('reserved', 'awaiting_payment', 'pending_confirm')) >= 3 then
    raise exception 'You have 3 orders waiting. Pick them up or cancel one first.';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Add something to the order.';
  end if;
  if jsonb_array_length(p_items) > 10 then raise exception 'An order has at most 10 products.'; end if;

  if p_pay = 'paymongo' and payment_account_of(v_gym) is null then
    raise exception 'This gym does not take PayMongo payments. Choose another way to pay.';
  end if;
  if p_pay = 'transfer' then
    if not gym_module_on(v_gym, 'online_pay') then raise exception 'This gym does not take transfers in the app.'; end if;
    select id, label, active into v_m_id, v_m_label, v_m_active from gym_payment_methods where id = p_method and gym_id = v_gym;
    if v_m_id is null or not v_m_active then raise exception 'That way to pay is not offered any more.'; end if;
    if length(btrim(coalesce(p_reference, ''))) < 4 then raise exception 'Type the reference number from your receipt.'; end if;
    if exists (select 1 from shop_orders where gym_id = v_gym and reference is not null
                and upper(btrim(reference)) = upper(btrim(p_reference))
                and status in ('pending_confirm', 'paid', 'picked_up', 'refund_requested')) then
      raise exception 'That reference number has already been sent.';
    end if;
  end if;

  v_status := case when p_pay is null then 'reserved' when p_pay = 'paymongo' then 'awaiting_payment' else 'pending_confirm' end;
  insert into shop_orders (gym_id, member_id, status, pay_via, method_id, method_label, reference, proof, total, hold_until)
  values (v_gym, v_me, v_status, coalesce(p_pay, 'desk'), v_m_id, v_m_label,
          case when p_pay = 'transfer' then upper(btrim(p_reference)) end,
          case when p_pay = 'transfer' then nullif(p_proof, '') end, 1,
          case when v_status in ('reserved', 'awaiting_payment') then now() + make_interval(hours => s.shop_hold_hours) end)
  returning id into v_id;

  for it in select (e->>'product_id')::uuid as product_id, (e->>'qty')::int as qty from jsonb_array_elements(p_items) e loop
    select * into p from shop_products where id = it.product_id and gym_id = v_gym for update;
    if p.id is null or not p.active or not p.shown_in_app then raise exception 'A product in the order is not sold here.'; end if;
    if p.id = any (v_seen) then raise exception 'Each product once; change the quantity instead.'; end if;
    v_seen := v_seen || p.id;
    if it.qty is null or it.qty not between 1 and 20 then raise exception 'Quantities are 1 to 20.'; end if;
    if p.track_stock and p.stock - shop_held(p.id) < it.qty then
      raise exception 'Only % % left.', greatest(p.stock - shop_held(p.id), 0), p.name;
    end if;
    insert into shop_order_items (gym_id, order_id, product_id, qty, unit_price) values (v_gym, v_id, p.id, it.qty, p.price);
    v_total := v_total + it.qty * p.price;
  end loop;
  if v_total <= 0 then raise exception 'There is nothing to pay for in this order.'; end if;
  update shop_orders set total = v_total where id = v_id;

  v_name := coalesce(display_name_of(v_me), 'A member');
  if v_status = 'reserved' then
    perform shop_tell_desk(v_gym, 'Shop order to hold', v_name || ' reserved ₱' || to_char(v_total, 'FM999,999,990.00')
      || ' of products. Keep them at the desk.', 'shop-order:' || v_id);
  elsif v_status = 'pending_confirm' then
    perform shop_tell_desk(v_gym, 'Shop payment to confirm', v_name || ' sent ₱' || to_char(v_total, 'FM999,999,990.00')
      || ' by ' || v_m_label || ' (ref ' || upper(btrim(p_reference)) || ').', 'shop-order:' || v_id);
  end if;
  return v_id;
end;
$$;
revoke all on function place_shop_order(jsonb, text, uuid, text, text) from public, anon;
grant execute on function place_shop_order(jsonb, text, uuid, text, text) to authenticated;

create or replace function my_shop_orders() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_gym_id() is null then return '[]'::jsonb; end if;
  perform shop_orders_sweep(current_gym_id());
  return coalesce((select jsonb_agg(shop_order_json(o, false) order by o.created_at desc) from shop_orders o
                     where o.id in (select x.id from shop_orders x where x.gym_id = current_gym_id() and x.member_id = auth.uid()
                                     order by x.created_at desc limit 30)), '[]'::jsonb);
end;
$$;
revoke all on function my_shop_orders() from public, anon;
grant execute on function my_shop_orders() to authenticated;

-- The member cancels what is not paid; a paid order only when the owner allows it, and then the desk refunds.
create or replace function cancel_shop_order(p_order uuid, p_reason text default null) returns text
language plpgsql security definer set search_path = public as $$
declare o shop_orders;
begin
  select * into o from shop_orders where id = p_order and gym_id = current_gym_id() and member_id = auth.uid() for update;
  if o.id is null then raise exception 'That order is not yours.'; end if;
  if o.status in ('reserved', 'awaiting_payment') then
    update shop_orders set status = 'cancelled', closed_at = now(), closed_by = auth.uid(),
           close_note = coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Cancelled by the member') where id = o.id;
    if o.status = 'reserved' then
      perform shop_tell_desk(o.gym_id, 'Shop order cancelled', coalesce(display_name_of(o.member_id), 'A member')
        || ' cancelled a held order. Put the products back.', 'shop-cancel:' || o.id);
    end if;
    return 'cancelled';
  elsif o.status = 'pending_confirm' then
    raise exception 'The desk is checking your payment. Ask them to cancel it.';
  elsif o.status = 'paid' then
    if not coalesce((shop_rules(o.gym_id)).shop_member_cancel_paid, false) then
      raise exception 'A paid order is cancelled at the desk. Ask there.';
    end if;
    update shop_orders set status = 'refund_requested', close_note = coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'The member asked for a refund')
     where id = o.id;
    perform shop_tell_desk(o.gym_id, 'Shop refund asked', coalesce(display_name_of(o.member_id), 'A member')
      || ' cancelled a paid order of ₱' || to_char(o.total, 'FM999,999,990.00') || '. Refund it in Shop.', 'shop-refund:' || o.id);
    return 'refund_requested';
  end if;
  raise exception 'This order is already closed.';
end;
$$;
revoke all on function cancel_shop_order(uuid, text) from public, anon;
grant execute on function cancel_shop_order(uuid, text) to authenticated;

-- ---- 8. the desk ------------------------------------------------------------------------------------------------------
create or replace function shop_desk_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(is_front_desk() and staff_may('shop') and gym_writable(current_gym_id()), false);
$$;
revoke all on function shop_desk_ok() from public, anon, authenticated;

create or replace function shop_orders_desk(p_open_only boolean default true) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(is_front_desk() and staff_may('shop'), false) then
    raise exception 'Only the front desk sees shop orders.' using errcode = '42501';
  end if;
  perform shop_orders_sweep(current_gym_id());
  return coalesce((select jsonb_agg(shop_order_json(o, true) order by o.created_at desc) from shop_orders o
    where o.id in (select x.id from shop_orders x where x.gym_id = current_gym_id()
                     and (not p_open_only or x.status in ('reserved', 'pending_confirm', 'paid', 'refund_requested'))
                   order by x.created_at desc limit 100)), '[]'::jsonb);
end;
$$;
revoke all on function shop_orders_desk(boolean) from public, anon;
grant execute on function shop_orders_desk(boolean) to authenticated;

create or replace function shop_order_proof(p_order uuid) returns text
language sql stable security definer set search_path = public as $$
  select o.proof from shop_orders o where o.id = p_order and o.gym_id = current_gym_id() and is_front_desk() and staff_may('shop');
$$;
revoke all on function shop_order_proof(uuid) from public, anon;
grant execute on function shop_order_proof(uuid) to authenticated;

-- A transfer reference checked: the payment is confirmed, so the sale is recorded now.
create or replace function shop_order_confirm(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o shop_orders;
begin
  if not shop_desk_ok() then raise exception 'Only the front desk confirms a payment.' using errcode = '42501'; end if;
  select * into o from shop_orders where id = p_order and gym_id = current_gym_id() for update;
  if o.id is null then raise exception 'That order is not in this gym.'; end if;
  if o.status <> 'pending_confirm' then raise exception 'That order has no payment waiting.'; end if;
  perform shop_sale_from_order(o.id, 'transfer');
  update shop_orders set status = 'paid', closed_by = auth.uid() where id = o.id;
  perform notify_once(o.member_id, 'payment', 'Payment confirmed',
    'Your shop order is paid. Pick it up at the desk.', '/member/shop', 'shop-paid:' || o.id, o.gym_id);
end;
$$;
revoke all on function shop_order_confirm(uuid) from public, anon;
grant execute on function shop_order_confirm(uuid) to authenticated;

-- The member is at the desk: a held order is paid in cash now; a paid order is handed over.
create or replace function shop_order_hand_over(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o shop_orders; it record;
begin
  if not shop_desk_ok() then raise exception 'Only the front desk hands over an order.' using errcode = '42501'; end if;
  perform shop_orders_sweep(current_gym_id());
  select * into o from shop_orders where id = p_order and gym_id = current_gym_id() for update;
  if o.id is null then raise exception 'That order is not in this gym.'; end if;
  if o.status = 'reserved' then
    for it in select p.name, p.stock, i.qty from shop_order_items i join shop_products p on p.id = i.product_id
               where i.order_id = o.id and p.track_stock loop
      if it.stock < it.qty then raise exception 'Only % % left.', greatest(it.stock, 0), it.name; end if;
    end loop;
    perform shop_sale_from_order(o.id, 'cash');
  elsif o.status not in ('paid', 'refund_requested') then
    raise exception 'That order cannot be handed over (%).', o.status;
  end if;
  update shop_orders set status = 'picked_up', closed_at = now(), closed_by = auth.uid() where id = o.id;
end;
$$;
revoke all on function shop_order_hand_over(uuid) from public, anon;
grant execute on function shop_order_hand_over(uuid) to authenticated;

-- Not paid: the desk declines a reference it cannot find, or releases a hold.
create or replace function shop_order_decline(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare o shop_orders;
begin
  if not shop_desk_ok() then raise exception 'Only the front desk declines an order.' using errcode = '42501'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Say why, so the member knows.'; end if;
  select * into o from shop_orders where id = p_order and gym_id = current_gym_id() for update;
  if o.id is null then raise exception 'That order is not in this gym.'; end if;
  if o.status not in ('reserved', 'awaiting_payment', 'pending_confirm') then
    raise exception 'A paid order is refunded, not declined.';
  end if;
  update shop_orders set status = 'declined', closed_at = now(), closed_by = auth.uid(), close_note = btrim(p_reason) where id = o.id;
  perform notify_once(o.member_id, 'system', 'Shop order not taken', btrim(p_reason), '/member/shop', 'shop-declined:' || o.id, o.gym_id);
end;
$$;
revoke all on function shop_order_decline(uuid, text) from public, anon;
grant execute on function shop_order_decline(uuid, text) to authenticated;

-- A paid order not yet picked up is refunded: the sale is voided, the stock comes back. The money goes back outside
-- the system (the desk, or the owner in PayMongo), and the note says how.
create or replace function shop_order_refund(p_order uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare o shop_orders; it record;
begin
  if not shop_desk_ok() then raise exception 'Only the front desk refunds an order.' using errcode = '42501'; end if;
  if coalesce(btrim(p_note), '') = '' then raise exception 'Say how the money went back.'; end if;
  select * into o from shop_orders where id = p_order and gym_id = current_gym_id() for update;
  if o.id is null then raise exception 'That order is not in this gym.'; end if;
  if o.status not in ('paid', 'refund_requested') or o.sale_id is null then
    raise exception 'Only a paid order not yet picked up is refunded here.';
  end if;
  update shop_sales set voided_at = now(), voided_by = auth.uid(), void_reason = 'Refunded: ' || btrim(p_note) where id = o.sale_id;
  for it in select i.product_id, i.qty from shop_sale_items i join shop_products p on p.id = i.product_id
             where i.sale_id = o.sale_id and p.track_stock loop
    insert into stock_moves (gym_id, product_id, change, reason, sale_id, note, moved_by)
    values (o.gym_id, it.product_id, it.qty, 'void', o.sale_id, left('Refunded: ' || btrim(p_note), 200), auth.uid());
  end loop;
  update shop_orders set status = 'refunded', closed_at = now(), closed_by = auth.uid(), close_note = btrim(p_note) where id = o.id;
  perform notify_once(o.member_id, 'payment', 'Shop order refunded', btrim(p_note), '/member/shop', 'shop-refunded:' || o.id, o.gym_id);
end;
$$;
revoke all on function shop_order_refund(uuid, text) from public, anon;
grant execute on function shop_order_refund(uuid, text) to authenticated;

-- ---- 9. "Your coach recommends" -------------------------------------------------------------------------------------
create or replace function shop_pick_coach_ok(p_member uuid, p_coach uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_coach is not null and gym_module_on(current_gym_id(), 'member_shop')
    and coalesce((shop_rules(current_gym_id())).shop_coach_picks, false)
    and exists (select 1 from coachings c where c.gym_id = current_gym_id() and c.member_id = p_member
                  and c.trainer_id = p_coach and c.status = 'active'), false);
$$;
revoke all on function shop_pick_coach_ok(uuid, uuid) from public, anon, authenticated;

create or replace function recommend_product(p_member uuid, p_product uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not shop_pick_coach_ok(p_member, auth.uid()) or not gym_writable(current_gym_id()) then
    raise exception 'Only the member''s package coach recommends products, when the gym allows it.' using errcode = '42501';
  end if;
  if not exists (select 1 from shop_products where id = p_product and gym_id = current_gym_id() and active and shown_in_app) then
    raise exception 'That product is not on the gym''s menu.';
  end if;
  insert into shop_coach_picks (gym_id, member_id, product_id, coach_id, note)
  values (current_gym_id(), p_member, p_product, auth.uid(), nullif(btrim(coalesce(p_note, '')), ''))
  on conflict (gym_id, member_id, product_id) do update set coach_id = excluded.coach_id, note = excluded.note, created_at = now();
end;
$$;
revoke all on function recommend_product(uuid, uuid, text) from public, anon;
grant execute on function recommend_product(uuid, uuid, text) to authenticated;

create or replace function unrecommend_product(p_member uuid, p_product uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not shop_pick_coach_ok(p_member, auth.uid()) then
    raise exception 'Only the member''s package coach changes their picks.' using errcode = '42501';
  end if;
  delete from shop_coach_picks where gym_id = current_gym_id() and member_id = p_member and product_id = p_product;
end;
$$;
revoke all on function unrecommend_product(uuid, uuid) from public, anon;
grant execute on function unrecommend_product(uuid, uuid) to authenticated;

-- The coach's view for one trainee: null unless they are this member's package coach and picks are allowed.
create or replace function trainee_shop_picks(p_member uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not shop_pick_coach_ok(p_member, auth.uid()) then null else coalesce((
    select jsonb_agg(jsonb_build_object('product_id', k.product_id, 'name', p.name, 'price', p.price, 'note', k.note) order by p.name)
      from shop_coach_picks k join shop_products p on p.id = k.product_id
     where k.gym_id = current_gym_id() and k.member_id = p_member and p.active), '[]'::jsonb) end;
$$;
revoke all on function trainee_shop_picks(uuid) from public, anon;
grant execute on function trainee_shop_picks(uuid) to authenticated;

-- The member's picks: only from a coach who is still their package coach.
create or replace function my_coach_picks() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce((
    select jsonb_agg(jsonb_build_object('product_id', k.product_id, 'note', k.note, 'coach', display_name_of(k.coach_id)) order by k.created_at desc)
      from shop_coach_picks k join shop_products p on p.id = k.product_id
     where k.gym_id = current_gym_id() and k.member_id = auth.uid() and p.active and p.shown_in_app
       and shop_pick_coach_ok(auth.uid(), k.coach_id)), '[]'::jsonb);
$$;
revoke all on function my_coach_picks() from public, anon;
grant execute on function my_coach_picks() to authenticated;

-- ---- 10. PayMongo: a shop order is one more thing a member pays for --------------------------------------------------
-- 0243's two functions are kept under new names and called for every other purpose, so their bodies are not copied.
do $$
begin
  if to_regprocedure('paymongo_prepare_member_0243(text, jsonb)') is null then
    alter function paymongo_prepare_member(text, jsonb) rename to paymongo_prepare_member_0243;
  end if;
  if to_regprocedure('paymongo_settle_0243(text, text, int, text)') is null then
    alter function paymongo_settle(text, text, int, text) rename to paymongo_settle_0243;
  end if;
end $$;
revoke all on function paymongo_prepare_member_0243(text, jsonb) from public, anon, authenticated;
revoke all on function paymongo_settle_0243(text, text, int, text) from public, anon, authenticated;

alter table paymongo_checkouts drop constraint if exists paymongo_checkouts_purpose_check;
alter table paymongo_checkouts add constraint paymongo_checkouts_purpose_check
  check (purpose in ('gym_subscription', 'ai_topup', 'custom_colours', 'membership', 'day_pass', 'coaching', 'application', 'shop'));

/** shop  details: {order_id}   (the member's own order, waiting for payment) */
create or replace function paymongo_prepare_member(p_purpose text, p_details jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_me uuid := auth.uid(); o shop_orders; v_account uuid; v_id uuid;
begin
  if p_purpose is distinct from 'shop' then return paymongo_prepare_member_0243(p_purpose, p_details); end if;
  if v_me is null or storage_role_here() is distinct from 'member' then raise exception 'Only members pay for an order.'; end if;
  perform shop_orders_sweep(v_gym);
  select * into o from shop_orders where id = (p_details->>'order_id')::uuid and gym_id = v_gym and member_id = v_me;
  if o.id is null then raise exception 'That order is not yours.'; end if;
  if o.status <> 'awaiting_payment' then raise exception 'That order is not waiting for a payment.'; end if;
  v_account := payment_account_of(v_gym);
  if v_account is null then raise exception 'This gym does not take PayMongo payments.'; end if;
  -- One open checkout per order: a second tap reuses nothing stale, the old one simply never settles.
  insert into paymongo_checkouts (account, gym_id, member_id, purpose, details, amount, description)
  values (v_account::text, v_gym, v_me, 'shop', jsonb_build_object('order_id', o.id), o.total,
          'Shop order, ' || (select string_agg(i.qty || ' × ' || p.name, ', ' order by p.name)
                               from shop_order_items i join shop_products p on p.id = i.product_id where i.order_id = o.id))
  returning id into v_id;
  return jsonb_build_object('id', v_id);
end;
$$;
revoke all on function paymongo_prepare_member(text, jsonb) from public, anon;
grant execute on function paymongo_prepare_member(text, jsonb) to authenticated;

create or replace function paymongo_settle(p_session text, p_payment text, p_amount_centavos int, p_method text default null)
returns text
language plpgsql security definer set search_path = public as $$
declare c paymongo_checkouts; o shop_orders; v_sale uuid;
begin
  select * into c from paymongo_checkouts where checkout_session_id = p_session for update;
  if c.id is null or c.purpose is distinct from 'shop' then
    return paymongo_settle_0243(p_session, p_payment, p_amount_centavos, p_method);
  end if;
  if c.status = 'paid' then return 'already settled'; end if;
  if exists (select 1 from paymongo_checkouts where payment_id = p_payment) then return 'payment already used'; end if;
  if p_amount_centavos is distinct from (c.amount * 100)::int then
    update paymongo_checkouts set status = 'failed' where id = c.id;
    perform platform_log(c.gym_id, 'paymongo.amount_mismatch',
      'A PayMongo payment did not match its checkout (' || p_amount_centavos || ' centavos for ' || c.amount || ')',
      jsonb_build_object('checkout', c.id, 'payment', p_payment));
    return 'amount mismatch';
  end if;
  perform act_as_gym(c.gym_id);
  select * into o from shop_orders where id = (c.details->>'order_id')::uuid and gym_id = c.gym_id for update;
  -- Paid even if the hold ran out or the member cancelled meanwhile: the money is taken, so the order stands.
  if o.id is not null and o.sale_id is null then
    v_sale := shop_sale_from_order(o.id, 'paymongo');
    update shop_orders set status = 'paid', pay_via = 'paymongo', closed_at = null, close_note = null where id = o.id;
  end if;
  update paymongo_checkouts set status = 'paid', payment_id = p_payment, method = p_method, paid_at = now(), result_id = coalesce(v_sale, o.sale_id)
   where id = c.id;
  perform notify_once(c.member_id, 'payment', 'Payment received', 'Your shop order is paid. Pick it up at the desk.',
    '/member/shop', 'paymongo-' || c.id, c.gym_id);
  perform shop_tell_desk(c.gym_id, 'Shop order paid online',
    display_name_of(c.member_id) || ' paid ₱' || c.amount || ' online: ' || c.description || '. Keep it for pick up.', 'paymongo-' || c.id);
  perform act_as_gym(null);
  return 'settled';
end;
$$;
revoke all on function paymongo_settle(text, text, int, text) from public, anon, authenticated;
grant execute on function paymongo_settle(text, text, int, text) to service_role;

-- ---- 11. the drawer counts cash sales only (0271's function, one filter added) ------------------------------------
create or replace function cash_moves(p_gym uuid, p_from date, p_to date)
returns table (cash_in numeric, payment_count int, refunds_out numeric, handed_over numeric, paid_out numeric)
language sql stable security definer set search_path = public as $$
  select
    (select coalesce(sum(p.amount), 0) from payments p
      where p.gym_id = p_gym and p.status = 'completed' and lower(p.method) = 'cash'
        and coalesce(p.paid_on, (p.created_at at time zone 'Asia/Manila')::date) between p_from and p_to)
    + (select coalesce(sum(s.total), 0) from shop_sales s
        where s.gym_id = p_gym and s.sale_day between p_from and p_to and s.voided_at is null and s.method = 'cash')
    + (select coalesce(sum(v.amount), 0) from guest_visits v
        where v.gym_id = p_gym and v.visit_day between p_from and p_to and v.voided_at is null and v.method = 'cash'),
    ((select count(*) from payments p
       where p.gym_id = p_gym and p.status = 'completed' and lower(p.method) = 'cash'
         and coalesce(p.paid_on, (p.created_at at time zone 'Asia/Manila')::date) between p_from and p_to)
     + (select count(*) from shop_sales s
         where s.gym_id = p_gym and s.sale_day between p_from and p_to and s.voided_at is null and s.method = 'cash')
     + (select count(*) from guest_visits v
         where v.gym_id = p_gym and v.visit_day between p_from and p_to and v.voided_at is null and v.method = 'cash' and v.amount > 0))::int,
    (select coalesce(sum(e.refund_amount), 0) from membership_events e
      where e.gym_id = p_gym and e.refund_amount is not null
        and (e.created_at at time zone 'Asia/Manila')::date between p_from and p_to),
    (select coalesce(sum(o.amount), 0) from cash_outs o
      where o.gym_id = p_gym and o.kind = 'handed_over' and o.voided_at is null and o.day between p_from and p_to),
    (select coalesce(sum(o.amount), 0) from cash_outs o
      where o.gym_id = p_gym and o.kind = 'paid_out' and o.voided_at is null and o.day between p_from and p_to);
$$;
revoke all on function cash_moves(uuid, date, date) from public, anon, authenticated;

-- ---- 12. erasing an account (0225) removes the payment screenshots and the coach's picks -------------------------
create or replace function trg_erase_shop_orders() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('corefitness.erasing', true), '') = 'on' and new.first_name = 'Deleted' then
    update shop_orders set proof = null where member_id = new.id and proof is not null;
    delete from shop_coach_picks where member_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function trg_erase_shop_orders() from public, anon, authenticated;
drop trigger if exists erase_shop_orders on profiles;
create trigger erase_shop_orders after update of first_name on profiles for each row execute function trg_erase_shop_orders();

create or replace function migration_0299_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0299_applied() to anon, authenticated;
