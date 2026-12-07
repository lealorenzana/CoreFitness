-- 0315: both demo removals on the platform's Controls work again (2026-12-07).
--
-- 1. "Remove seeded people" (remove_demo_data, 0117/0168) stopped on
--    shop_sale_items_gym_id_product_id_fkey: the Lab's seeded shop sales (lab-populate.sql, ids 5eed9005/5eed9006)
--    sell the seeded products (5eed3138), and 0168 deletes those products without their sales. Anything that
--    points at a seeded product (sale lines, stock moves, order lines) now goes first, and a seeded sale or order
--    left with no lines goes with it.
-- 2. "Remove demo gyms" (demo_remove_step, 0238) hit the 8 s statement timeout. Deleting a gym's people made
--    Postgres scan attendance (158k rows), payments and pt_sessions once per deleted row: their columns that point
--    at a person, a membership or a plan had no index. They have one now, which also speeds a member's own
--    history. The step reads pg_catalog instead of information_schema, and it no longer reports a gym removed
--    (and drops it from the list) while its people are still there, and step 1 no longer deletes the gym's own
--    row from demo_gyms (it has a gym_id column, so the sweep took it): together those left Iron Haven Mamburao (demo gym 1)
--    half removed and missing from the list, so the button could never finish. Its list row is put back.

-- ── 1. Indexes on the foreign keys the removals walk ──────────────────────────────────────────────────────────
create index if not exists attendance_member_idx       on attendance (member_id);
create index if not exists attendance_recorded_by_idx  on attendance (recorded_by) where recorded_by is not null;
create index if not exists payments_member_idx         on payments (member_id);
create index if not exists payments_membership_idx     on payments (membership_id) where membership_id is not null;
create index if not exists payments_plan_idx           on payments (plan_id) where plan_id is not null;
create index if not exists payments_recorded_by_idx    on payments (recorded_by) where recorded_by is not null;
create index if not exists memberships_member_idx      on memberships (member_id);
create index if not exists memberships_plan_idx        on memberships (plan_id);
create index if not exists member_profiles_profile_idx on member_profiles (profile_id);
create index if not exists messages_sender_idx         on messages (sender_id);
create index if not exists pt_sessions_trainer_idx     on pt_sessions (trainer_id);
create index if not exists pt_sessions_cancelled_by_idx  on pt_sessions (cancelled_by)  where cancelled_by is not null;
create index if not exists pt_sessions_decided_by_idx    on pt_sessions (decided_by)    where decided_by is not null;
create index if not exists pt_sessions_approved_by_idx   on pt_sessions (approved_by)   where approved_by is not null;
create index if not exists pt_sessions_coach_ok_by_idx   on pt_sessions (coach_ok_by)   where coach_ok_by is not null;
create index if not exists pt_sessions_attended_by_idx   on pt_sessions (attended_by)   where attended_by is not null;
create index if not exists pt_sessions_reassigned_by_idx on pt_sessions (reassigned_by) where reassigned_by is not null;
create index if not exists pt_sessions_prev_trainer_idx  on pt_sessions (previous_trainer_id) where previous_trainer_id is not null;

-- ── 2. remove_demo_data: what points at a seeded product goes first ──────────────────────────────────────────
do $$ begin
  if to_regprocedure('remove_demo_data_0168()') is null then
    alter function remove_demo_data() rename to remove_demo_data_0168;
  end if;
end $$;
revoke all on function remove_demo_data_0168() from public, anon, authenticated;

create or replace function remove_demo_data() returns text
language plpgsql security definer set search_path = public as $fn$
declare
  t text;
  v_products text := '5eed3___-0000-4000-8000-%';
begin
  if not is_platform_admin() then
    raise exception 'Only Core Fitness can remove the demo data.' using errcode = '42501';
  end if;
  foreach t in array array['shop_sale_items', 'stock_moves', 'shop_order_items', 'shop_sales', 'shop_orders'] loop
    if to_regclass('public.' || t) is not null then execute format('alter table %I disable trigger user', t); end if;
  end loop;
  if to_regclass('public.shop_sale_items') is not null then
    delete from shop_sale_items where product_id::text like v_products;
    delete from shop_sales s where s.id::text like '5eed%' and not exists (select 1 from shop_sale_items i where i.sale_id = s.id);
  end if;
  if to_regclass('public.stock_moves') is not null then
    delete from stock_moves where product_id::text like v_products;
  end if;
  if to_regclass('public.shop_order_items') is not null then
    delete from shop_order_items where product_id::text like v_products;
    delete from shop_orders o where o.id::text like '5eed%' and not exists (select 1 from shop_order_items i where i.order_id = o.id);
  end if;
  foreach t in array array['shop_sale_items', 'stock_moves', 'shop_order_items', 'shop_sales', 'shop_orders'] loop
    if to_regclass('public.' || t) is not null then execute format('alter table %I enable trigger user', t); end if;
  end loop;
  return remove_demo_data_0168();
end;
$fn$;
revoke all on function remove_demo_data() from public, anon;
grant execute on function remove_demo_data() to authenticated;

-- ── 3. demo_remove_step: catalogue reads, and never "done" while the gym is still there ──────────────────────
create or replace function demo_remove_step(p_n int, p_step int) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_gym    uuid := demo_uid(p_n, 0, 0);
  v_people uuid[];
  t        record;
  fk       record;
  v_pass   int;
  v_left   boolean;
  v_tabs   text[] := '{}';
  v_name   text;
  v_err    text;
begin
  if not is_platform_admin() then
    raise exception 'Only the platform can remove demo gyms.' using errcode = '42501';
  end if;
  if p_step not between 1 and 2 then raise exception 'Removal has two steps.'; end if;
  -- Only ever a gym 0238 made, and marked as a demo.
  if not exists (select 1 from gyms where id = v_gym and is_demo) then
    delete from demo_gyms where n = p_n;
    return format('Demo gym %s is already gone.', p_n);
  end if;
  select name into v_name from gyms where id = v_gym;
  select coalesce(array_agg(id), '{}') into v_people from profiles where id::text like 'de3a' || lpad(p_n::text, 4, '0') || '-0001-%';

  -- Pause the user triggers of every table holding this gym's rows (refusals, logs, points).
  for t in
    select c.relname as table_name from pg_class c join pg_attribute a on a.attrelid = c.oid
     where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attname = 'gym_id' and not a.attisdropped
  loop
    execute format('select exists (select 1 from public.%I where gym_id = $1)', t.table_name) into v_left using v_gym;
    if v_left then v_tabs := v_tabs || t.table_name::text; end if;
  end loop;
  v_tabs := v_tabs || array['profiles', 'member_profiles', 'trainer_profiles', 'gym_roles', 'gyms'];
  for t in select distinct unnest(v_tabs) as tbl loop
    execute format('alter table public.%I disable trigger user', t.tbl);
  end loop;

  if p_step = 1 then
    for v_pass in 1 .. 12 loop
      v_left := false;
      for t in
        select c.relname as table_name from pg_class c join pg_attribute a on a.attrelid = c.oid
         where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attname = 'gym_id' and not a.attisdropped
           and c.relname not in ('profiles', 'member_profiles', 'trainer_profiles', 'gym_roles', 'gyms', 'demo_gyms')
           and c.relname = any (v_tabs)
      loop
        begin
          execute format('delete from public.%I where gym_id = $1', t.table_name) using v_gym;
        exception when foreign_key_violation or restrict_violation then v_left := true; v_err := sqlerrm;
        end;
      end loop;
      exit when not v_left;
    end loop;
    if v_left then
      raise exception 'Demo gym % (%): its rows could not all be removed: %', p_n, v_name, v_err;
    end if;
  else
    for v_pass in 1 .. 12 loop
      v_left := false;
      -- Anything still pointing at the gym by another column (a person's current gym): cleared.
      for fk in
        select c.conrelid::regclass::text as tbl, a.attname as col, a.attnotnull as notnull
          from pg_constraint c
          cross join lateral unnest(c.conkey, c.confkey) as k(att, fatt)
          join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.att
         where c.contype = 'f' and c.connamespace = 'public'::regnamespace
           and c.confrelid = 'public.gyms'::regclass
      loop
        begin
          if fk.notnull then execute format('delete from %s where %I = $1', fk.tbl, fk.col) using v_gym;
          else execute format('update %s set %I = null where %I = $1', fk.tbl, fk.col, fk.col) using v_gym; end if;
        exception when foreign_key_violation or restrict_violation or not_null_violation or check_violation then
          v_left := true; v_err := sqlerrm;
        end;
      end loop;
      -- Every row pointing at one of its people: gone, or a nullable "recorded by" cleared.
      for fk in
        select c.conrelid::regclass::text as tbl, a.attname as col, a.attnotnull as notnull
          from pg_constraint c
          cross join lateral unnest(c.conkey, c.confkey) as k(att, fatt)
          join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = k.att
          join pg_attribute fa on fa.attrelid = c.confrelid and fa.attnum = k.fatt
         where c.contype = 'f' and c.connamespace = 'public'::regnamespace
           and c.confrelid in ('public.profiles'::regclass, 'public.member_profiles'::regclass,
                               'public.trainer_profiles'::regclass, 'auth.users'::regclass)
           and fa.attname in ('id', 'profile_id')
           and c.conrelid not in ('public.profiles'::regclass, 'public.member_profiles'::regclass, 'public.trainer_profiles'::regclass)
      loop
        begin
          if fk.notnull then execute format('delete from %s where %I = any ($1)', fk.tbl, fk.col) using v_people;
          else execute format('update %s set %I = null where %I = any ($1)', fk.tbl, fk.col, fk.col) using v_people; end if;
        exception when foreign_key_violation or restrict_violation or not_null_violation or check_violation then
          v_left := true; v_err := sqlerrm;
        end;
      end loop;
      begin delete from member_profiles  where profile_id = any (v_people); exception when foreign_key_violation or restrict_violation then v_left := true; v_err := sqlerrm; end;
      begin delete from trainer_profiles where profile_id = any (v_people); exception when foreign_key_violation or restrict_violation then v_left := true; v_err := sqlerrm; end;
      begin delete from gym_roles        where user_id = any (v_people) or gym_id = v_gym; exception when foreign_key_violation or restrict_violation then v_left := true; v_err := sqlerrm; end;
      begin delete from profiles         where id = any (v_people); exception when foreign_key_violation or restrict_violation then v_left := true; v_err := sqlerrm; end;
      begin delete from gyms             where id = v_gym; exception when foreign_key_violation or restrict_violation then v_left := true; v_err := sqlerrm; end;
      exit when not v_left;
    end loop;
    -- Only a gym that is really gone leaves the list: otherwise Remove could never come back to it.
    if exists (select 1 from gyms where id = v_gym) or exists (select 1 from profiles where id = any (v_people)) then
      raise exception 'Demo gym % (%) could not be removed: %', p_n, v_name, coalesce(v_err, 'something still points at it');
    end if;
    delete from auth.users where id = any (v_people);
    delete from demo_gyms where n = p_n;
  end if;

  for t in select distinct unnest(v_tabs) as tbl loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('alter table public.%I enable trigger user', t.tbl);
    end if;
  end loop;
  return format('Demo gym %s (%s): removal step %s of 2 done.', p_n, coalesce(v_name, '?'), p_step);
end;
$$;
revoke execute on function demo_remove_step(int, int) from public, anon;
grant execute on function demo_remove_step(int, int) to authenticated;

-- ── 4. A demo gym that lost its list row comes back on the list, so Remove reaches it ───────────────────────
insert into demo_gyms (n, gym_id, name, town)
select s.n, g.id, g.name, d.t[1] || ', ' || d.t[2]
  from generate_series(1, 99) as s(n)
  join gyms g on g.id = demo_uid(s.n, 0, 0) and g.is_demo
  cross join lateral demo_town(s.n) as d(t)
 where not exists (select 1 from demo_gyms x where x.n = s.n)
on conflict (n) do nothing;

create or replace function migration_0315_applied() returns boolean
language sql immutable as $marker$ select true $marker$;
revoke all on function migration_0315_applied() from public, anon;
grant execute on function migration_0315_applied() to authenticated;
comment on function migration_0315_applied() is
  'Marker for scripts/probe-migrations.py. Delete only alongside the probe entry.';
