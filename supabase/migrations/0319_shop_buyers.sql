-- 0319: who is buying at the counter can be a coach, a desk account or a guest, not only a member (owner, 2026-12-08).
--
-- Before this the till's "Who is buying?" found members only (0133), so a coach buying a drink was a nameless sale
-- and a walk in could not be named at all. Now one sale names at most one buyer:
--   * member_id   a member (unchanged): it shows on their profile and earns shop points (0159 reads member_id only)
--   * buyer_id    a coach, desk or owner account of this gym: named on the sale and its receipt, earns no member points
--   * buyer_name  anybody else, typed in (a walk in, a visitor): kept on the sale and its receipt only, no account
-- None of them is required: an unnamed sale is still a walk in. Every sale is cash in the drawer either way.

alter table shop_sales
  add column if not exists buyer_id uuid references profiles(id) on delete set null,
  add column if not exists buyer_name text;
alter table shop_sales drop constraint if exists shop_sales_buyer_name_check;
alter table shop_sales add constraint shop_sales_buyer_name_check
  check (buyer_name is null or char_length(btrim(buyer_name)) between 1 and 80);
alter table shop_sales drop constraint if exists shop_sales_one_buyer_check;
alter table shop_sales add constraint shop_sales_one_buyer_check
  check (num_nonnulls(member_id, buyer_id, buyer_name) <= 1);

drop function if exists record_sale(jsonb, uuid);
create or replace function record_sale(p_items jsonb, p_member uuid default null, p_buyer uuid default null,
                                       p_buyer_name text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_sale uuid; it record; p shop_products; v_total numeric := 0; a uuid;
        v_name text := nullif(btrim(coalesce(p_buyer_name, '')), '');
begin
  if not is_front_desk() or not gym_writable() then
    raise exception 'Only the front desk records a sale.' using errcode = '42501';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'Add something to the sale.'; end if;
  if num_nonnulls(p_member, p_buyer, v_name) > 1 then raise exception 'Name one buyer only.'; end if;
  if p_member is not null and not exists (select 1 from gym_roles where gym_id = v_gym and user_id = p_member and role = 'member') then
    raise exception 'That person is not a member here.';
  end if;
  if p_buyer is not null and not exists (select 1 from gym_roles where gym_id = v_gym and user_id = p_buyer
                                           and role in ('trainer', 'staff', 'admin') and status = 'active') then
    raise exception 'That person is not a coach or desk account here.';
  end if;
  if v_name is not null and char_length(v_name) > 80 then raise exception 'Keep the name to 80 characters.'; end if;
  insert into shop_sales (gym_id, total, member_id, buyer_id, buyer_name, sold_by)
  values (v_gym, 0, p_member, p_buyer, v_name, auth.uid()) returning id into v_sale;
  for it in select (e->>'product_id')::uuid as product_id, (e->>'qty')::int as qty from jsonb_array_elements(p_items) e loop
    select * into p from shop_products where id = it.product_id and gym_id = v_gym for update;
    if p.id is null or not p.active then raise exception 'A product in the sale is not sold here.'; end if;
    if it.qty is null or it.qty < 1 then raise exception 'Quantities start at 1.'; end if;
    if p.track_stock and p.stock < it.qty then
      raise exception 'Only % % left.', p.stock, p.name;
    end if;
    insert into shop_sale_items (gym_id, sale_id, product_id, qty, unit_price) values (v_gym, v_sale, p.id, it.qty, p.price);
    if p.track_stock then
      insert into stock_moves (gym_id, product_id, change, reason, sale_id, moved_by) values (v_gym, p.id, -it.qty, 'sale', v_sale, auth.uid());
      if p.stock - it.qty <= p.low_stock_at then
        for a in select user_id from gym_roles where gym_id = v_gym and role = 'admin' and status = 'active' loop
          perform notify_once(a, 'system', 'Running low: ' || p.name,
            (p.stock - it.qty) || ' left. Record a delivery in Shop when it arrives.', '/shop',
            'lowstock:' || p.id || ':' || (now() at time zone 'Asia/Manila')::date, v_gym);
        end loop;
      end if;
    end if;
    v_total := v_total + it.qty * p.price;
  end loop;
  update shop_sales set total = v_total where id = v_sale;
  return v_sale;
end;
$$;
revoke all on function record_sale(jsonb, uuid, uuid, text) from public, anon;
grant execute on function record_sale(jsonb, uuid, uuid, text) to authenticated;

create or replace function migration_0319_applied() returns boolean
language sql immutable as $marker$ select true $marker$;
revoke all on function migration_0319_applied() from public, anon;
grant execute on function migration_0319_applied() to authenticated;
comment on function migration_0319_applied() is
  'Marker for scripts/probe-migrations.py. Delete only alongside the probe entry.';
