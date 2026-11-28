-- 0295: gym styles phase 6, part 1: drop-in classes and members-only hours (2026-11-29).
--
-- The owner's answers (2026-11-15), every rule a setting, all off at every gym until its owner turns them on:
--
-- Drop-in classes: a class people just come to, with nothing to book.
--   class_dropin   'per_class'  each class (and timetable class) is Booked or Drop-in (default; every class starts Booked)
--                  'all'        timetable only: every class is drop-in
--   dropin_full    'count'      a drop-in class only counts who came (default)
--                  'refuse'     the door turns people away once the class is full (the desk may still let them in)
--   A member's check-in from 30 minutes before a drop-in class until it ends is counted for that class
--   (attendance.class_id, set by a trigger); the count is computed from those rows, never stored. Booking a
--   drop-in class is refused in the database (the app shows "Drop in, no booking needed").
--
-- Members-only hours: windows (days, from, to) for members on certain plans, in an owner-made group, or of a
-- gender as written on their profile.
--   member_hours_door          'refuse'  refuse and say why (default); the desk may let them in when
--                                        member_hours_desk_override (default yes)
--                              'firm'    always refuse
--                              'warn'    let them in; the desk is told
--   member_hours_show          'mine'    a member sees only the windows that keep them out (default)
--                              'all'     a member sees every window
--   The kiosk never lets anyone in past a window: only the desk's explicit Let in anyway does (desk_let_in).
--   The door message names the window's own label, never the person's gender.
--
-- Every table here has RLS on and no policy: definer functions only.

-- ---- 1. the owner's settings ------------------------------------------------------------------------------------
alter table gym_settings add column if not exists class_dropin text not null default 'per_class';
alter table gym_settings add column if not exists dropin_full text not null default 'count';
alter table gym_settings add column if not exists member_hours_door text not null default 'refuse';
alter table gym_settings add column if not exists member_hours_desk_override boolean not null default true;
alter table gym_settings add column if not exists member_hours_show text not null default 'mine';
alter table gym_settings drop constraint if exists gym_settings_phase6_rules_check;
alter table gym_settings add constraint gym_settings_phase6_rules_check check (
  class_dropin in ('per_class', 'all') and dropin_full in ('count', 'refuse')
  and member_hours_door in ('refuse', 'firm', 'warn') and member_hours_show in ('mine', 'all'));

-- "Drop-in classes" is a gym style (0256).
alter table gym_settings drop constraint if exists gym_settings_gym_styles_check;
alter table gym_settings add constraint gym_settings_gym_styles_check
  check (gym_styles is null or gym_styles <@ array['open_gym', 'classes', 'pt_appointments', 'coaching_packages', 'time_slots', 'drop_in']::text[]);

-- ---- 2. drop-in classes -------------------------------------------------------------------------------------------
alter table classes add column if not exists drop_in boolean not null default false;
alter table class_templates add column if not exists drop_in boolean not null default false;
alter table attendance add column if not exists class_id uuid;
alter table attendance drop constraint if exists attendance_class_fkey;
alter table attendance add constraint attendance_class_fkey foreign key (gym_id, class_id)
  references classes (gym_id, id) on delete set null (class_id);
create index if not exists attendance_by_class on attendance (class_id) where class_id is not null;

-- Drop-in: the gym runs every class that way, or this class is marked so.
create or replace function class_is_drop_in(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.drop_in or gs.class_dropin = 'all'
                     from classes c left join gym_settings gs on gs.gym_id = c.gym_id where c.id = p_class), false);
$$;
revoke all on function class_is_drop_in(uuid) from public, anon;
grant execute on function class_is_drop_in(uuid) to authenticated;

-- A class made from a timetable class is drop-in when that one is; changing a timetable class changes its
-- upcoming classes.
create or replace function trg_class_dropin_from_template() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.template_id is not null and not new.drop_in then
    select t.drop_in into new.drop_in from class_templates t where t.id = new.template_id;
    new.drop_in := coalesce(new.drop_in, false);
  end if;
  return new;
end;
$$;
drop trigger if exists class_dropin_from_template on classes;
create trigger class_dropin_from_template before insert on classes for each row execute function trg_class_dropin_from_template();

create or replace function trg_template_dropin_spreads() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update classes set drop_in = new.drop_in
   where template_id = new.id and scheduled_at > now() and drop_in is distinct from new.drop_in;
  return null;
end;
$$;
drop trigger if exists template_dropin_spreads on class_templates;
create trigger template_dropin_spreads after update of drop_in on class_templates
  for each row when (old.drop_in is distinct from new.drop_in) execute function trg_template_dropin_spreads();

-- Nothing to book: the database says so, whichever screen asks.
create or replace function trg_booking_not_drop_in() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if class_is_drop_in(new.class_id) then
    raise exception 'This class is drop-in: no booking needed, just come.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists booking_not_drop_in on bookings;
create trigger booking_not_drop_in before insert on bookings for each row execute function trg_booking_not_drop_in();

-- The drop-in class a check-in at this time counts for: from 30 minutes before it starts until it ends.
create or replace function dropin_class_at(p_gym uuid, p_at timestamptz) returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from classes c left join gym_settings gs on gs.gym_id = c.gym_id
   where c.gym_id = p_gym and (c.drop_in or gs.class_dropin = 'all') and c.scheduled_at is not null
     and p_at >= c.scheduled_at - interval '30 minutes'
     and p_at < c.scheduled_at + make_interval(mins => c.duration_minutes)
   order by abs(extract(epoch from (c.scheduled_at - p_at))), c.id
   limit 1;
$$;
revoke all on function dropin_class_at(uuid, timestamptz) from public, anon, authenticated;

create or replace function trg_attendance_dropin_class() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.class_id is null then new.class_id := dropin_class_at(new.gym_id, coalesce(new.check_in_time, now())); end if;
  return new;
end;
$$;
drop trigger if exists attendance_dropin_class on attendance;
create trigger attendance_dropin_class before insert on attendance for each row execute function trg_attendance_dropin_class();

-- Who came, per class, for the screens that show a class (the owner, the desk, its coach).
create or replace function dropin_counts(p_classes uuid[]) returns table (class_id uuid, came int)
language sql stable security definer set search_path = public as $$
  select a.class_id, count(*)::int from attendance a
   where a.class_id = any (coalesce(p_classes, '{}')) and a.gym_id = current_gym_id()
     and role_in_gym(current_gym_id()) in ('admin', 'staff', 'trainer')
   group by a.class_id;
$$;
revoke all on function dropin_counts(uuid[]) from public, anon;
grant execute on function dropin_counts(uuid[]) to authenticated;

-- The door, when the owner turns full drop-in classes away.
create or replace function dropin_refusal(p_member uuid, p_gym uuid, p_at timestamptz) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_class uuid; c classes; v_n int;
begin
  if coalesce((select dropin_full from gym_settings where gym_id = p_gym), 'count') <> 'refuse' then return null; end if;
  v_class := dropin_class_at(p_gym, coalesce(p_at, now()));
  if v_class is null then return null; end if;
  select * into c from classes where id = v_class;
  if c.capacity is null or c.capacity <= 0 then return null; end if;
  select count(*)::int into v_n from attendance a where a.class_id = v_class;
  if v_n < c.capacity then return null; end if;
  return c.name || ' at ' || to_char(c.scheduled_at at time zone 'Asia/Manila', 'FMHH12:MI AM') || ' is full (' || v_n || ' of ' || c.capacity || ').';
end;
$$;
revoke all on function dropin_refusal(uuid, uuid, timestamptz) from public, anon, authenticated;

-- ---- 3. members-only hours -------------------------------------------------------------------------------------
create table if not exists member_groups (
  id         uuid primary key default gen_random_uuid(),
  gym_id     uuid not null references gyms(id) on delete cascade default acting_gym_id(),
  name       text not null check (length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (gym_id, id)
);
create unique index if not exists member_groups_name on member_groups (gym_id, lower(btrim(name)));
alter table member_groups enable row level security;

create table if not exists member_group_people (
  gym_id    uuid not null,
  group_id  uuid not null,
  member_id uuid not null,
  added_at  timestamptz not null default now(),
  primary key (group_id, member_id),
  foreign key (gym_id, group_id) references member_groups (gym_id, id) on delete cascade,
  foreign key (gym_id, member_id) references member_profiles (gym_id, profile_id) on delete cascade
);
alter table member_group_people enable row level security;

create table if not exists member_hour_windows (
  id         uuid primary key default gen_random_uuid(),
  gym_id     uuid not null references gyms(id) on delete cascade default acting_gym_id(),
  label      text not null check (length(btrim(label)) between 1 and 60),
  days       smallint[] not null check (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]::smallint[]),
  starts     time not null,
  ends       time not null,
  who        text not null check (who in ('plans', 'group', 'gender')),
  plan_ids   uuid[] not null default '{}',
  group_id   uuid,
  gender     text check (gender is null or gender in ('female', 'male')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  unique (gym_id, id),
  check (ends > starts),
  check (case who when 'plans' then cardinality(plan_ids) > 0 when 'group' then group_id is not null else gender is not null end),
  foreign key (gym_id, group_id) references member_groups (gym_id, id) on delete cascade
);
alter table member_hour_windows enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('member_groups' = any (l)) then l := array_append(l, 'member_groups'); end if;
  if not ('member_group_people' = any (l)) then l := array_append(l, 'member_group_people'); end if;
  if not ('member_hour_windows' = any (l)) then l := array_append(l, 'member_hour_windows'); end if;
  execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
end $$;

-- Whether a window is for this member.
create or replace function member_in_window(p_member uuid, w member_hour_windows) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare m record;
begin
  if w.who = 'group' then
    return exists (select 1 from member_group_people g where g.group_id = w.group_id and g.member_id = p_member);
  elsif w.who = 'gender' then
    return exists (select 1 from member_profiles mp where mp.profile_id = p_member and mp.gym_id = w.gym_id and mp.gender = w.gender);
  end if;
  perform set_config('cf.acting_gym', w.gym_id::text, true);
  select * into m from current_membership_of(p_member);
  return m.plan_id = any (w.plan_ids) and coalesce(membership_is_usable(m.status, m.expiry_date, m.never_expires), false);
end;
$$;
revoke all on function member_in_window(uuid, member_hour_windows) from public, anon, authenticated;

create or replace function window_times(w member_hour_windows) returns text
language sql immutable as $$
  select to_char(w.starts, 'FMHH12:MI AM') || ' to ' || to_char(w.ends, 'FMHH12:MI AM');
$$;

-- The window open now that this member is not in, as words; whatever the door does with it.
create or replace function member_hours_note(p_member uuid, p_gym uuid, p_at timestamptz) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_local timestamp := coalesce(p_at, now()) at time zone 'Asia/Manila'; w member_hour_windows;
begin
  for w in select * from member_hour_windows x
            where x.gym_id = p_gym and x.active and extract(dow from v_local::date)::smallint = any (x.days)
              and x.starts <= v_local::time and v_local::time < x.ends
            order by x.starts
  loop
    if not member_in_window(p_member, w) then
      return w.label || ' (' || window_times(w) || '): ' || display_name_of(p_member) || ' is not in it.';
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function member_hours_note(uuid, uuid, timestamptz) from public, anon, authenticated;

create or replace function member_hours_refusal(p_member uuid, p_gym uuid, p_at timestamptz) returns text
language sql stable security definer set search_path = public as $$
  select case when coalesce((select member_hours_door from gym_settings where gym_id = p_gym), 'refuse') = 'warn' then null
              else member_hours_note(p_member, p_gym, p_at) end;
$$;
revoke all on function member_hours_refusal(uuid, uuid, timestamptz) from public, anon, authenticated;

-- The desk's warning when the owner lets people in and only warns.
create or replace function checkin_warning(p_member uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) in ('admin', 'staff')
               and coalesce((select member_hours_door from gym_settings where gym_id = current_gym_id()), 'refuse') = 'warn'
              then member_hours_note(p_member, current_gym_id(), now()) end;
$$;
revoke all on function checkin_warning(uuid) from public, anon;
grant execute on function checkin_warning(uuid) to authenticated;

-- 0259's rule (0251's, plus the slots), plus the members-only hours and a full drop-in class.
create or replace function checkin_refusal(p_member uuid, p_gym uuid, p_at timestamptz)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_day date := (coalesce(p_at, now()) at time zone 'Asia/Manila')::date;
  m record;
  v_ok boolean;
begin
  if p_member is null or p_gym is null then return null; end if;
  if current_user = 'authenticated' and not in_my_gym(p_gym) then return null; end if;  -- RLS refuses it anyway
  perform pg_advisory_xact_lock(hashtext('offline_checkin:' || p_member::text));
  if exists (select 1 from attendance a
              where a.gym_id = p_gym and a.member_id = p_member
                and (a.check_in_time at time zone 'Asia/Manila')::date = v_day) then
    return display_name_of(p_member) || ' already checked in today.';
  end if;
  select ms.status, ms.expiry_date, ms.never_expires into m
    from memberships ms where ms.member_id = p_member and ms.gym_id = p_gym
   order by ms.created_at desc limit 1;
  v_ok := m.status is not null and case m.status::text
    when 'active'    then coalesce(m.never_expires, false) or (m.expiry_date is not null and m.expiry_date >= v_day)
    when 'cancelled' then m.expiry_date is not null and m.expiry_date >= v_day
    else false end;
  if not v_ok then v_ok := coalesce(has_day_pass(p_member, p_gym, v_day), false); end if;
  if not v_ok then
    return display_name_of(p_member) || case when m.status::text = 'frozen' then '''s membership is frozen.'
                when m.status is null then ' has no membership on file.' else '''s membership has expired.' end;
  end if;
  return coalesce(slot_refusal(p_member, p_gym, p_at),             -- 0259: the gym's time slots
                  member_hours_refusal(p_member, p_gym, p_at),     -- 0295: members-only hours
                  dropin_refusal(p_member, p_gym, p_at));          -- 0295: a full drop-in class
end;
$$;
revoke all on function checkin_refusal(uuid, uuid, timestamptz) from public, anon;
grant execute on function checkin_refusal(uuid, uuid, timestamptz) to authenticated;

-- The desk's "Let in anyway": for a slot (0259, the owner's slot switch), members-only hours (only when the
-- door refuses rather than holds firm, and the owner's switch allows) or a full drop-in class. Every other
-- rule still holds. The kiosk never calls this.
create or replace function desk_let_in(p_member uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id(); v_why text; v_id uuid; gs gym_settings; v_what text;
begin
  if role_in_gym(v_gym) is null or role_in_gym(v_gym) not in ('admin', 'staff') then
    raise exception 'Only the owner or the front desk lets someone in.' using errcode = '42501';
  end if;
  select * into gs from gym_settings where gym_id = v_gym;
  v_why := checkin_refusal(p_member, v_gym, now());
  if v_why is not null then
    if v_why is not distinct from slot_refusal(p_member, v_gym, now()) then
      if not coalesce(gs.slot_desk_override, true) then
        raise exception 'At this gym the slots are firm — the desk cannot let someone in past them.';
      end if;
      v_what := 'the time slot';
    elsif v_why is not distinct from member_hours_refusal(p_member, v_gym, now()) then
      if gs.member_hours_door = 'firm' or not coalesce(gs.member_hours_desk_override, true) then
        raise exception 'At this gym the members-only hours are firm: the desk cannot let someone in during them.';
      end if;
      v_what := 'the members-only hours';
    elsif v_why is not distinct from dropin_refusal(p_member, v_gym, now()) then
      v_what := 'a full drop-in class';
    else
      raise exception '%', v_why;
    end if;
  end if;
  insert into attendance (member_id, gym_id, method, recorded_by, source) values (p_member, v_gym, 'manual', auth.uid(), 'desk')
  returning id into v_id;
  if v_why is not null then
    perform log_activity('checkin.override', 'attendance', v_id, p_member,
      display_name_of(p_member) || ' let in past ' || v_what, jsonb_build_object('why', v_why), v_gym);
  end if;
  return v_id;
end;
$$;
revoke all on function desk_let_in(uuid) from public, anon;
grant execute on function desk_let_in(uuid) to authenticated;

-- ---- 4. the owner's and desk's screens --------------------------------------------------------------------------
create or replace function door_extras_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) in ('admin', 'staff') then (
    select jsonb_build_object('class_dropin', gs.class_dropin, 'dropin_full', gs.dropin_full,
             'member_hours_door', gs.member_hours_door, 'member_hours_desk_override', gs.member_hours_desk_override,
             'member_hours_show', gs.member_hours_show)
      from gym_settings gs where gs.gym_id = current_gym_id()) end;
$$;
revoke all on function door_extras_settings() from public, anon;
grant execute on function door_extras_settings() to authenticated;

-- Whether this gym runs every class drop-in, for the member and coach screens (no other setting leaks).
create or replace function gym_class_dropin() returns text
language sql stable security definer set search_path = public as $$
  select case when current_gym_id() is not null then
    coalesce((select class_dropin from gym_settings where gym_id = current_gym_id()), 'per_class') end;
$$;
revoke all on function gym_class_dropin() from public, anon;
grant execute on function gym_class_dropin() to authenticated;

create or replace function set_door_extras(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if role_in_gym(current_gym_id()) is distinct from 'admin' or not gym_writable(current_gym_id()) then
    raise exception 'Only the owner changes these rules.' using errcode = '42501';
  end if;
  update gym_settings gs set
    class_dropin               = coalesce(p->>'class_dropin', gs.class_dropin),
    dropin_full                = coalesce(p->>'dropin_full', gs.dropin_full),
    member_hours_door          = coalesce(p->>'member_hours_door', gs.member_hours_door),
    member_hours_desk_override = coalesce((p->>'member_hours_desk_override')::boolean, gs.member_hours_desk_override),
    member_hours_show          = coalesce(p->>'member_hours_show', gs.member_hours_show),
    updated_at = now()
  where gs.gym_id = current_gym_id();
  if not found then raise exception 'This gym has no settings row yet.'; end if;
end;
$$;
revoke all on function set_door_extras(jsonb) from public, anon;
grant execute on function set_door_extras(jsonb) to authenticated;

-- The windows and the groups, for the owner and the desk.
create or replace function member_hours_list() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) not in ('admin', 'staff') then null else jsonb_build_object(
    'windows', coalesce((select jsonb_agg(to_jsonb(w) || jsonb_build_object('group_name', g.name) order by w.days[1], w.starts)
                           from member_hour_windows w left join member_groups g on g.id = w.group_id
                          where w.gym_id = current_gym_id()), '[]'::jsonb),
    'groups', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name,
                         'member_ids', coalesce((select jsonb_agg(p.member_id) from member_group_people p where p.group_id = g.id), '[]'::jsonb))
                         order by g.name)
                          from member_groups g where g.gym_id = current_gym_id()), '[]'::jsonb)) end;
$$;
revoke all on function member_hours_list() from public, anon;
grant execute on function member_hours_list() to authenticated;

create or replace function owner_only_here() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := current_gym_id();
begin
  if role_in_gym(v_gym) is distinct from 'admin' or not gym_writable(v_gym) then
    raise exception 'Only the owner sets members-only hours.' using errcode = '42501';
  end if;
  return v_gym;
end;
$$;
revoke all on function owner_only_here() from public, anon, authenticated;

-- p: {id?, label, days[], starts, ends, who, plan_ids[], group_id, gender, active}
create or replace function save_member_hour_window(p jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := owner_only_here();
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_who text := p->>'who';
  v_plans uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p->'plan_ids', '[]')) x), '{}');
  v_days smallint[] := coalesce((select array_agg(distinct x::smallint) from jsonb_array_elements_text(coalesce(p->'days', '[]')) x), '{}');
  v_group uuid := nullif(p->>'group_id', '')::uuid;
begin
  if v_who = 'plans' and exists (select 1 from unnest(v_plans) x where not exists (select 1 from membership_plans mp where mp.id = x and mp.gym_id = v_gym)) then
    raise exception 'That plan is not one of this gym''s.';
  end if;
  if v_who = 'group' and not exists (select 1 from member_groups g where g.id = v_group and g.gym_id = v_gym) then
    raise exception 'Pick one of your groups.';
  end if;
  if v_id is null then
    insert into member_hour_windows (gym_id, label, days, starts, ends, who, plan_ids, group_id, gender, active)
    values (v_gym, btrim(p->>'label'), v_days, (p->>'starts')::time, (p->>'ends')::time, v_who,
            case when v_who = 'plans' then v_plans else '{}' end, case when v_who = 'group' then v_group end,
            case when v_who = 'gender' then p->>'gender' end, coalesce((p->>'active')::boolean, true))
    returning id into v_id;
  else
    update member_hour_windows set label = btrim(p->>'label'), days = v_days, starts = (p->>'starts')::time, ends = (p->>'ends')::time,
           who = v_who, plan_ids = case when v_who = 'plans' then v_plans else '{}' end,
           group_id = case when v_who = 'group' then v_group end, gender = case when v_who = 'gender' then p->>'gender' end,
           active = coalesce((p->>'active')::boolean, active)
     where id = v_id and gym_id = v_gym;
    if not found then raise exception 'That window is not here.'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function save_member_hour_window(jsonb) from public, anon;
grant execute on function save_member_hour_window(jsonb) to authenticated;

create or replace function delete_member_hour_window(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := owner_only_here();
begin
  delete from member_hour_windows where id = p_id and gym_id = v_gym;
  if not found then raise exception 'That window is not here.'; end if;
end;
$$;
revoke all on function delete_member_hour_window(uuid) from public, anon;
grant execute on function delete_member_hour_window(uuid) to authenticated;

-- Groups: the owner names them; the owner and the desk (with the members area) choose who is in one.
create or replace function save_member_group(p_id uuid, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := owner_only_here(); v_id uuid := p_id;
begin
  if v_id is null then
    insert into member_groups (gym_id, name) values (v_gym, btrim(p_name)) returning id into v_id;
  else
    update member_groups set name = btrim(p_name) where id = v_id and gym_id = v_gym;
    if not found then raise exception 'That group is not here.'; end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'You already have a group with that name.';
end;
$$;
revoke all on function save_member_group(uuid, text) from public, anon;
grant execute on function save_member_group(uuid, text) to authenticated;

create or replace function delete_member_group(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := owner_only_here();
begin
  delete from member_groups where id = p_id and gym_id = v_gym;
  if not found then raise exception 'That group is not here.'; end if;
end;
$$;
revoke all on function delete_member_group(uuid) from public, anon;
grant execute on function delete_member_group(uuid) to authenticated;

create or replace function set_group_people(p_group uuid, p_members uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_n int;
begin
  if role_in_gym(v_gym) not in ('admin', 'staff') or not staff_may('members') or not gym_writable(v_gym) then
    raise exception 'The owner and the front desk choose who is in a group.' using errcode = '42501';
  end if;
  if not exists (select 1 from member_groups g where g.id = p_group and g.gym_id = v_gym) then
    raise exception 'That group is not here.';
  end if;
  delete from member_group_people where group_id = p_group and not (member_id = any (coalesce(p_members, '{}')));
  insert into member_group_people (gym_id, group_id, member_id)
  select v_gym, p_group, r.user_id from gym_roles r
   where r.gym_id = v_gym and r.role = 'member' and r.user_id = any (coalesce(p_members, '{}'))
  on conflict do nothing;
  select count(*)::int into v_n from member_group_people where group_id = p_group;
  return v_n;
end;
$$;
revoke all on function set_group_people(uuid, uuid[]) from public, anon;
grant execute on function set_group_people(uuid, uuid[]) to authenticated;

-- ---- 5. the member's own view ------------------------------------------------------------------------------------
-- Each window with whether it is open to this member; 'mine' shows only the ones that keep them out.
create or replace function my_member_hours() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_show text; w member_hour_windows; v_out jsonb := '[]'::jsonb; v_in boolean;
begin
  if auth.uid() is null or v_gym is null or role_in_gym(v_gym) is null then return '[]'::jsonb; end if;
  select coalesce(member_hours_show, 'mine') into v_show from gym_settings where gym_id = v_gym;
  for w in select * from member_hour_windows where gym_id = v_gym and active order by days[1], starts loop
    v_in := member_in_window(auth.uid(), w);
    if v_show = 'all' or not v_in then
      v_out := v_out || jsonb_build_object('id', w.id, 'label', w.label, 'days', to_jsonb(w.days),
                                           'starts', w.starts, 'ends', w.ends, 'open_to_you', v_in);
    end if;
  end loop;
  return v_out;
end;
$$;
revoke all on function my_member_hours() from public, anon;
grant execute on function my_member_hours() to authenticated;

-- ---- 6. "Drop-in classes" in the gym styles (0259's two functions, with the drop-in row) ----------------------
create or replace function gym_style_changes(p_styles text[])
returns table (setting text, label text, now_value text, next_value text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_gym uuid := acting_gym_id();
  v_classes boolean; v_coaching boolean; v_class text; v_pt text; v_modes text[]; v_slots boolean; v_drop text; w_drop text;
  w_classes boolean; w_coaching boolean; w_class text; w_pt text; w_pick boolean; w_slots boolean;
begin
  if get_my_role() is distinct from 'admin' then
    raise exception 'Only the gym owner sets how the gym works.' using errcode = '42501';
  end if;
  if p_styles is null or cardinality(p_styles) = 0 then
    raise exception 'Pick at least one way your gym works.';
  end if;
  if not (p_styles <@ array['open_gym', 'classes', 'pt_appointments', 'coaching_packages', 'time_slots', 'drop_in']::text[]) then
    raise exception 'That is not one of the gym styles.';
  end if;

  v_classes  := gym_module_on(v_gym, 'classes');
  v_coaching := gym_module_on(v_gym, 'coaching');
  v_class    := booking_approval_mode(v_gym, 'class');
  v_pt       := booking_approval_mode(v_gym, 'pt');
  select cs.modes into v_modes from coaching_settings(v_gym) cs;
  v_slots    := gym_module_on(v_gym, 'slots');
  v_drop     := coalesce((select class_dropin from gym_settings where gym_id = v_gym), 'per_class');

  w_classes  := 'classes' = any(p_styles) or 'drop_in' = any(p_styles);
  w_coaching := 'pt_appointments' = any(p_styles) or 'coaching_packages' = any(p_styles);
  -- A booking that is on keeps the gym's own approval choice; one that was off starts at the usual default.
  w_class := case when 'classes' = any(p_styles) and w_classes then (case when v_class = 'off' then 'instant' else v_class end) else 'off' end;
  w_pt    := case when 'pt_appointments' = any(p_styles) then (case when v_pt = 'off' then 'coach' else v_pt end) else 'off' end;
  w_pick  := 'coaching_packages' = any(p_styles);
  w_slots := 'time_slots' = any(p_styles);
  -- 0295: drop-in alone is a timetable with nothing to book; with classes, each class says which it is.
  w_drop := case when 'drop_in' = any(p_styles) and not ('classes' = any(p_styles)) then 'all' else 'per_class' end;
  if w_slots and not gym_plan_allows(v_gym, 'slots') then w_slots := v_slots; end if;
  -- A part the gym's Core Fitness plan does not include cannot be switched on; it stays as it is.
  if w_classes and not gym_plan_allows(v_gym, 'classes') then w_classes := v_classes; end if;
  if w_coaching and not gym_plan_allows(v_gym, 'coaching') then w_coaching := v_coaching; end if;

  if w_classes is distinct from v_classes then
    setting := 'classes'; label := 'Classes'; now_value := gym_style_words(case when v_classes then 'on' else 'offpart' end);
    next_value := gym_style_words(case when w_classes then 'on' else 'offpart' end); return next;
  end if;
  if w_class is distinct from v_class then
    setting := 'class_booking'; label := 'Booking a class in the app'; now_value := gym_style_words(v_class);
    next_value := gym_style_words(w_class); return next;
  end if;
  if w_coaching is distinct from v_coaching then
    setting := 'coaching'; label := 'Coaches'; now_value := gym_style_words(case when v_coaching then 'on' else 'offpart' end);
    next_value := gym_style_words(case when w_coaching then 'on' else 'offpart' end); return next;
  end if;
  if w_pt is distinct from v_pt then
    setting := 'pt_booking'; label := 'Booking a 1-on-1 session in the app'; now_value := gym_style_words(v_pt);
    next_value := gym_style_words(w_pt); return next;
  end if;
  if w_pick is distinct from ('pick_pt' = any(coalesce(v_modes, '{}'))) then
    setting := 'pick_pt'; label := 'Members pick their own coach for a package';
    now_value := case when w_pick then 'No' else 'Yes' end; next_value := case when w_pick then 'Yes' else 'No' end; return next;
  end if;
  if w_slots is distinct from v_slots then
    setting := 'slots'; label := 'Time slots and crowd limit'; now_value := gym_style_words(case when v_slots then 'on' else 'offpart' end);
    next_value := gym_style_words(case when w_slots then 'on' else 'offpart' end); return next;
  end if;
  if w_classes and w_drop is distinct from v_drop then
    setting := 'class_dropin'; label := 'Drop-in classes';
    now_value := case v_drop when 'all' then 'Every class' else 'Class by class' end;
    next_value := case w_drop when 'all' then 'Every class' else 'Class by class' end; return next;
  end if;
  return;
end;
$$;
revoke all on function gym_style_changes(text[]) from public, anon;
grant execute on function gym_style_changes(text[]) to authenticated;

create or replace function apply_gym_styles(p_styles text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := acting_gym_id();
  r record;
  v_class text; v_pt text; v_modes text[]; v_lengths int[]; v_fee text;
begin
  if get_my_role() is distinct from 'admin' then
    raise exception 'Only the gym owner sets how the gym works.' using errcode = '42501';
  end if;
  v_class := booking_approval_mode(v_gym, 'class');
  v_pt    := booking_approval_mode(v_gym, 'pt');
  select cs.modes, cs.lengths, cs.fee_mode into v_modes, v_lengths, v_fee from coaching_settings(v_gym) cs;

  for r in select * from gym_style_changes(p_styles) loop
    if r.setting = 'classes' then perform set_gym_module('classes', r.next_value = 'On');
    elsif r.setting = 'coaching' then perform set_gym_module('coaching', r.next_value = 'On');
    elsif r.setting = 'slots' then perform set_gym_module('slots', r.next_value = 'On');
    elsif r.setting = 'class_dropin' then
      update gym_settings set class_dropin = case r.next_value when 'Every class' then 'all' else 'per_class' end where gym_id = v_gym;
    elsif r.setting = 'class_booking' then
      v_class := case r.next_value when 'Instant' then 'instant' when 'Coach approves' then 'coach' when 'Desk approves' then 'desk'
                                   when 'Coach, then desk' then 'coach_desk' else 'off' end;
    elsif r.setting = 'pt_booking' then
      v_pt := case r.next_value when 'Instant' then 'instant' when 'Coach approves' then 'coach' when 'Desk approves' then 'desk'
                                when 'Coach, then desk' then 'coach_desk' else 'off' end;
    elsif r.setting = 'pick_pt' then
      v_modes := case when r.next_value = 'Yes'
        then array(select distinct m from unnest(coalesce(v_modes, '{}') || array['pick_pt']) m)
        else array(select m from unnest(coalesce(v_modes, '{}')) m where m <> 'pick_pt') end;
      perform set_coaching_settings(v_modes, v_lengths, v_fee);
    end if;
  end loop;
  perform set_booking_approval(v_class, v_pt);

  update gym_settings set gym_styles = (select array_agg(distinct s order by s) from unnest(p_styles) s)
   where gym_id = v_gym;
  perform log_activity('gym.styles', 'gym_settings', null, null,
    'How the gym works: ' || array_to_string(p_styles, ', '), jsonb_build_object('styles', p_styles), v_gym);
end;
$$;
revoke all on function apply_gym_styles(text[]) from public, anon;
grant execute on function apply_gym_styles(text[]) to authenticated;

create or replace function migration_0295_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0295_applied() to anon, authenticated;
