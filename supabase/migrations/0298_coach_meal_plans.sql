-- 0298: coach meal plans (2026-11-29, the owner's answers of 2026-11-15 and today).
--
--   * A switch, `meal_plans` (What you run, under Coaches), OFF at every gym until its owner turns it on.
--   * Optional for the coach: a coach writes a plan only if they choose; nothing asks them to. A member with no plan
--     sees nothing.
--   * Only the member's package coach: a coach may write or change a member's plan only while they have an active
--     coaching package together (coachings, 0181). A single-session coach cannot, nor any other coach. When the
--     package ends the member keeps reading the last plan; nobody can edit it until a new package starts.
--   * Written meals per day, no numbers, by default: meal_text_ok() (0146) refuses calorie, macro and weight
--     figures in every name and line. The owner may allow numbers (gym_settings.meal_numbers, off): then a meal may
--     carry calories and protein, carbs and fat in grams, and the screens add up the day. The gym Terms say that
--     choice is the gym's responsibility.
--   * The gym keeps templates (the owner writes them; coaches start from one).
--   * Always shown to the member as "your coach's guidance, not medical advice".
--   * One plan per member per gym. Members read their own row (RLS, so the data export reads it); every write is a
--     definer function. Erasing an account (0225) removes it.

-- ---- 1. the switch and the owner's rule ---------------------------------------------------------------------------
insert into platform_features (key, label, description, sort_order, parent_key)
values ('meal_plans', 'Meal plans from coaches',
        'A member''s package coach can write them a simple meal plan: meals per day, the coach''s guidance, not medical advice.',
        86, 'coaching')
on conflict (key) do nothing;
update platform_features set default_on = false where key = 'meal_plans' and to_regprocedure('migration_0298_applied()') is null;
select sync_platform_plan_features();
update platform_plan_features set enabled = true
 where feature_key = 'meal_plans' and to_regprocedure('migration_0298_applied()') is null;

alter table gym_settings add column if not exists meal_numbers boolean not null default false;

-- ---- 2. the tables ------------------------------------------------------------------------------------------------
-- days: [{ "day": "Every day" | "Monday" | …, "meals": [{ "slot": "Breakfast", "text": "…",
--          "kcal"?: n, "protein"?: n, "carbs"?: n, "fat"?: n }] }]
create table if not exists member_meal_plans (
  gym_id     uuid not null references gyms(id) on delete cascade,
  member_id  uuid not null,
  coach_id   uuid references profiles(id) on delete set null,
  days       jsonb not null default '[]'::jsonb,
  note       text check (note is null or length(note) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (gym_id, member_id),
  foreign key (gym_id, member_id) references member_profiles (gym_id, profile_id) on delete cascade
);
alter table member_meal_plans enable row level security;
drop policy if exists member_meal_plans_own on member_meal_plans;
create policy member_meal_plans_own on member_meal_plans for select to authenticated using (member_id = auth.uid());

create table if not exists meal_plan_templates (
  id         uuid primary key default gen_random_uuid(),
  gym_id     uuid not null references gyms(id) on delete cascade default acting_gym_id(),
  name       text not null check (length(btrim(name)) between 1 and 60),
  days       jsonb not null default '[]'::jsonb,
  note       text check (note is null or length(note) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (gym_id, id)
);
alter table meal_plan_templates enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('member_meal_plans' = any (l)) then l := array_append(l, 'member_meal_plans'); end if;
  if not ('meal_plan_templates' = any (l)) then l := array_append(l, 'meal_plan_templates'); end if;
  execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
end $$;

-- ---- 3. checking a plan -------------------------------------------------------------------------------------------
-- The days, cleaned: at most 7 days of at most 8 meals, words checked, numbers only when the gym allows them.
create or replace function meal_days_clean(p_days jsonb, p_numbers boolean) returns jsonb
language plpgsql immutable set search_path = public as $$
declare
  d jsonb; m jsonb; c jsonb; v_out jsonb := '[]'::jsonb; v_meals jsonb;
  v_day text; v_slot text; v_text text; k text; v_raw text; v_num numeric;
begin
  if p_days is null or jsonb_typeof(p_days) <> 'array' then raise exception 'A meal plan is a list of days.'; end if;
  if jsonb_array_length(p_days) = 0 then raise exception 'Add at least one day.'; end if;
  if jsonb_array_length(p_days) > 7 then raise exception 'A meal plan has at most 7 days.'; end if;
  for d in select * from jsonb_array_elements(p_days) loop
    v_day := btrim(coalesce(d->>'day', ''));
    if v_day = '' or length(v_day) > 30 then raise exception 'Each day needs a name, like Every day or Monday.'; end if;
    if jsonb_typeof(d->'meals') is distinct from 'array' or jsonb_array_length(d->'meals') = 0 then
      raise exception '% needs at least one meal.', v_day;
    end if;
    if jsonb_array_length(d->'meals') > 8 then raise exception '% has more than 8 meals.', v_day; end if;
    v_meals := '[]'::jsonb;
    for m in select * from jsonb_array_elements(d->'meals') loop
      v_slot := btrim(coalesce(m->>'slot', ''));
      v_text := btrim(coalesce(m->>'text', ''));
      if v_slot = '' or length(v_slot) > 30 then raise exception 'Each meal needs a name, like Breakfast.'; end if;
      if v_text = '' or length(v_text) > 400 then raise exception '% on % needs what to eat (up to 400 letters).', v_slot, v_day; end if;
      if not p_numbers and not (meal_text_ok(v_slot) and meal_text_ok(v_text) and meal_text_ok(v_day)) then
        raise exception 'This gym''s meal plans carry no calorie, macro or gram figures. Say it in portions instead, like a palm of chicken or a cup of rice.';
      end if;
      c := jsonb_build_object('slot', v_slot, 'text', v_text);
      -- Numbers only when the gym allows them; otherwise any sent are dropped.
      if p_numbers then
        foreach k in array array['kcal', 'protein', 'carbs', 'fat'] loop
          v_raw := nullif(btrim(coalesce(m->>k, '')), '');
          continue when v_raw is null;
          if v_raw !~ '^[0-9]+([.][0-9]+)?$' then raise exception 'Calories and grams are numbers.'; end if;
          v_num := round(v_raw::numeric);
          if v_num > (case k when 'kcal' then 5000 else 500 end) then
            raise exception 'A % figure of % is not one meal''s.', case k when 'kcal' then 'calorie' else k end, v_num;
          end if;
          c := c || jsonb_build_object(k, v_num);
        end loop;
      end if;
      v_meals := v_meals || c;
    end loop;
    v_out := v_out || jsonb_build_object('day', v_day, 'meals', v_meals);
  end loop;
  return v_out;
end;
$$;
revoke all on function meal_days_clean(jsonb, boolean) from public, anon, authenticated;

-- The package coach of this member, now, at this gym (or null).
create or replace function meal_plan_coach_ok(p_member uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.uid() is not null and current_gym_id() is not null
    and gym_module_on(current_gym_id(), 'meal_plans') and gym_writable(current_gym_id())
    and exists (select 1 from coachings c
                 where c.gym_id = current_gym_id() and c.member_id = p_member and c.trainer_id = auth.uid()
                   and c.status = 'active'), false);
$$;
revoke all on function meal_plan_coach_ok(uuid) from public, anon, authenticated;

create or replace function gym_meal_numbers() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select meal_numbers from gym_settings where gym_id = current_gym_id()), false);
$$;
revoke all on function gym_meal_numbers() from public, anon;
grant execute on function gym_meal_numbers() to authenticated;

-- ---- 4. the coach ---------------------------------------------------------------------------------------------------
create or replace function save_meal_plan(p_member uuid, p_days jsonb, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_days jsonb;
begin
  if not meal_plan_coach_ok(p_member) then
    raise exception 'Only the member''s package coach writes their meal plan.' using errcode = '42501';
  end if;
  v_days := meal_days_clean(p_days, gym_meal_numbers());
  if p_note is not null and not gym_meal_numbers() and not meal_text_ok(p_note) then
    raise exception 'This gym''s meal plans carry no calorie, macro or gram figures.';
  end if;
  insert into member_meal_plans (gym_id, member_id, coach_id, days, note)
  values (v_gym, p_member, auth.uid(), v_days, nullif(btrim(coalesce(p_note, '')), ''))
  on conflict (gym_id, member_id) do update
     set coach_id = auth.uid(), days = excluded.days, note = excluded.note, updated_at = now();
  perform notify_once(p_member, 'system', 'Your coach updated your meal plan',
    'Open it from your coach. It is your coach''s guidance, not medical advice.', '/member/meal-plan',
    'meal-plan:' || p_member || ':' || to_char(now(), 'YYYYMMDDHH24MI'));
end;
$$;
revoke all on function save_meal_plan(uuid, jsonb, text) from public, anon;
grant execute on function save_meal_plan(uuid, jsonb, text) to authenticated;

create or replace function delete_meal_plan(p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not meal_plan_coach_ok(p_member) then
    raise exception 'Only the member''s package coach changes their meal plan.' using errcode = '42501';
  end if;
  delete from member_meal_plans where gym_id = current_gym_id() and member_id = p_member;
end;
$$;
revoke all on function delete_meal_plan(uuid) from public, anon;
grant execute on function delete_meal_plan(uuid) to authenticated;

-- What the coach sees for a trainee: the plan (if any) and whether they may edit it. Null when meal plans are off
-- or the caller is not this member's package coach (nor ever wrote the plan).
create or replace function trainee_meal_plan(p_member uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when not gym_module_on(current_gym_id(), 'meal_plans') then null
    when not meal_plan_coach_ok(p_member) then null
    else jsonb_build_object(
      'can_edit', true, 'numbers', gym_meal_numbers(),
      'plan', (select jsonb_build_object('days', p.days, 'note', p.note, 'updated_at', p.updated_at, 'coach_id', p.coach_id)
                 from member_meal_plans p where p.gym_id = current_gym_id() and p.member_id = p_member))
  end;
$$;
revoke all on function trainee_meal_plan(uuid) from public, anon;
grant execute on function trainee_meal_plan(uuid) to authenticated;

-- ---- 5. the member --------------------------------------------------------------------------------------------------
create or replace function my_meal_plan() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not gym_module_on(current_gym_id(), 'meal_plans') then null else (
    select jsonb_build_object('days', p.days, 'note', p.note, 'updated_at', p.updated_at,
             'coach', display_name_of(p.coach_id), 'numbers', gym_meal_numbers())
      from member_meal_plans p where p.gym_id = current_gym_id() and p.member_id = auth.uid()) end;
$$;
revoke all on function my_meal_plan() from public, anon;
grant execute on function my_meal_plan() to authenticated;

-- ---- 6. the owner -------------------------------------------------------------------------------------------------
create or replace function meal_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) in ('admin', 'staff', 'trainer') then jsonb_build_object(
    'on', gym_module_on(current_gym_id(), 'meal_plans'), 'numbers', gym_meal_numbers(),
    'templates', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'days', t.days, 'note', t.note) order by t.name)
                             from meal_plan_templates t where t.gym_id = current_gym_id()), '[]'::jsonb),
    'plans', case when role_in_gym(current_gym_id()) in ('admin', 'staff') then coalesce((
      select jsonb_agg(jsonb_build_object('member_id', p.member_id, 'member', display_name_of(p.member_id),
               'coach', display_name_of(p.coach_id), 'updated_at', p.updated_at) order by p.updated_at desc)
        from member_meal_plans p where p.gym_id = current_gym_id()), '[]'::jsonb) end) end;
$$;
revoke all on function meal_settings() from public, anon;
grant execute on function meal_settings() to authenticated;

create or replace function set_meal_numbers(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if role_in_gym(current_gym_id()) is distinct from 'admin' or not gym_writable(current_gym_id()) then
    raise exception 'Only the owner decides whether meal plans carry numbers.' using errcode = '42501';
  end if;
  update gym_settings set meal_numbers = p_on, updated_at = now() where gym_id = current_gym_id();
  if not found then raise exception 'This gym has no settings row yet.'; end if;
end;
$$;
revoke all on function set_meal_numbers(boolean) from public, anon;
grant execute on function set_meal_numbers(boolean) to authenticated;

create or replace function save_meal_template(p_id uuid, p_name text, p_days jsonb, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_id uuid := p_id; v_days jsonb;
begin
  if role_in_gym(v_gym) is distinct from 'admin' or not gym_writable(v_gym) then
    raise exception 'Only the owner keeps the gym''s meal templates.' using errcode = '42501';
  end if;
  v_days := meal_days_clean(p_days, gym_meal_numbers());
  if v_id is null then
    insert into meal_plan_templates (gym_id, name, days, note) values (v_gym, btrim(p_name), v_days, nullif(btrim(coalesce(p_note, '')), ''))
    returning id into v_id;
  else
    update meal_plan_templates set name = btrim(p_name), days = v_days, note = nullif(btrim(coalesce(p_note, '')), ''), updated_at = now()
     where id = v_id and gym_id = v_gym;
    if not found then raise exception 'That template is not here.'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function save_meal_template(uuid, text, jsonb, text) from public, anon;
grant execute on function save_meal_template(uuid, text, jsonb, text) to authenticated;

create or replace function delete_meal_template(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if role_in_gym(current_gym_id()) is distinct from 'admin' then
    raise exception 'Only the owner keeps the gym''s meal templates.' using errcode = '42501';
  end if;
  delete from meal_plan_templates where id = p_id and gym_id = current_gym_id();
  if not found then raise exception 'That template is not here.'; end if;
end;
$$;
revoke all on function delete_meal_template(uuid) from public, anon;
grant execute on function delete_meal_template(uuid) to authenticated;

-- ---- 7. erasing an account (0225) removes the plan -----------------------------------------------------------------
create or replace function trg_erase_meal_plans() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('corefitness.erasing', true), '') = 'on' and new.first_name = 'Deleted' then
    delete from member_meal_plans where member_id = new.id;
  end if;
  return null;
end;
$$;
drop trigger if exists erase_meal_plans on profiles;
create trigger erase_meal_plans after update of first_name on profiles for each row execute function trg_erase_meal_plans();

create or replace function migration_0298_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0298_applied() to anon, authenticated;
