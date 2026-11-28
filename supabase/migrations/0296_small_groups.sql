-- 0296: gym styles phase 6, part 2: small-group coaching, 2 to 4 people in one session (2026-11-29).
--
-- The owner's answers (2026-11-15), every rule a setting, off at every gym until its owner turns it on:
--   small_group_on     a coach's session can take 2 to 4 people (default off)
--   small_group_max    the most people one session holds, 2 to 4 (default 4)
--   small_group_pay    'split'      the session's price is split between the people (default)
--                      'each_full'  each person pays the full price
--                      'one_payer'  the person who booked pays the whole price, the others nothing
--   small_group_join   'staff'      only the coach or the desk adds people (default)
--                      'members'    members may also join an open group themselves
--   small_group_price  the gym's usual price for a group session (optional); each session may set its own
--
-- A session stays one pt_sessions row (its member_id is the person who booked it, "the host"); the people in a
-- group are pt_session_people (the host too, once it becomes a group). There is no price anywhere else for a
-- session, so a group session's money lives here: what each owes is computed from the rule, never stored, and
-- the coach or desk marks who paid. It is not a membership payment (no points, no referral), so it is not in
-- payments. Adding someone checks their time like a booking does (assert_member_free, repeated here with group
-- sessions counted), and the host cancelling (cancel_booking, unchanged) tells everyone else in the group.
-- RLS on and no policy for the new table: definer functions only.

-- ---- 1. the owner's settings ------------------------------------------------------------------------------------
alter table gym_settings add column if not exists small_group_on boolean not null default false;
alter table gym_settings add column if not exists small_group_max int not null default 4;
alter table gym_settings add column if not exists small_group_pay text not null default 'split';
alter table gym_settings add column if not exists small_group_join text not null default 'staff';
alter table gym_settings add column if not exists small_group_price numeric(10,2);
alter table gym_settings drop constraint if exists gym_settings_small_group_check;
alter table gym_settings add constraint gym_settings_small_group_check check (
  small_group_max between 2 and 4 and small_group_pay in ('split', 'each_full', 'one_payer')
  and small_group_join in ('staff', 'members') and (small_group_price is null or small_group_price >= 0));

alter table gym_settings drop constraint if exists gym_settings_gym_styles_check;
alter table gym_settings add constraint gym_settings_gym_styles_check
  check (gym_styles is null or gym_styles <@ array['open_gym', 'classes', 'pt_appointments', 'coaching_packages', 'time_slots', 'drop_in', 'small_group']::text[]);

-- ---- 2. the session and its people -------------------------------------------------------------------------------
alter table pt_sessions add column if not exists group_size int not null default 1;
alter table pt_sessions add column if not exists group_price numeric(10,2);
alter table pt_sessions drop constraint if exists pt_sessions_group_check;
alter table pt_sessions add constraint pt_sessions_group_check check (group_size between 1 and 4 and (group_price is null or group_price >= 0));

create table if not exists pt_session_people (
  gym_id      uuid not null,
  session_id  uuid not null,
  member_id   uuid not null,
  added_by    uuid references profiles(id) on delete set null,
  added_at    timestamptz not null default now(),
  paid_at     timestamptz,
  paid_amount numeric(10,2) check (paid_amount is null or paid_amount >= 0),
  paid_by     uuid references profiles(id) on delete set null,
  primary key (session_id, member_id),
  foreign key (gym_id, session_id) references pt_sessions (gym_id, id) on delete cascade,
  foreign key (gym_id, member_id) references member_profiles (gym_id, profile_id) on delete cascade
);
create index if not exists pt_session_people_member on pt_session_people (member_id);
alter table pt_session_people enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('pt_session_people' = any (l)) then
    l := array_append(l, 'pt_session_people');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

-- 0068's member guard, with the group sessions a member is in counted as theirs.
create or replace function assert_member_free(
  p_member    uuid,
  p_starts_at timestamptz,
  p_ends_at   timestamptz,
  p_skip_kind text,
  p_skip_id   uuid
) returns void
language plpgsql stable security definer set search_path = public as $fn$
declare
  clash record;
begin
  select * into clash
    from (
      select 'class'::text as source, b.id as ref_id, c.scheduled_at as starts_at,
             c.scheduled_at + make_interval(mins => c.duration_minutes) as ends_at,
             c.name as label
        from bookings b
        join classes c on c.id = b.class_id
       where b.member_id = p_member and b.status in ('pending', 'approved')
      union all
      select 'pt'::text, s.id, s.starts_at,
             s.starts_at + make_interval(mins => s.duration_minutes),
             'Personal training'
        from pt_sessions s
       where s.member_id = p_member and s.status in ('pending', 'approved')
      union all
      select 'pt'::text, s.id, s.starts_at,
             s.starts_at + make_interval(mins => s.duration_minutes),
             'A small-group session'
        from pt_session_people p join pt_sessions s on s.id = p.session_id
       where p.member_id = p_member and s.status in ('pending', 'approved')
    ) held
   where not (held.source = p_skip_kind and held.ref_id is not distinct from p_skip_id)
     and (held.starts_at, held.ends_at) overlaps (p_starts_at, p_ends_at)
   limit 1;

  if found then
    raise exception
      'This clashes with % on % at %. Cancel that first, then book this.',
      clash.label,
      to_char(clash.starts_at at time zone 'Asia/Manila', 'FMDay FMDD FMMonth'),
      to_char(clash.starts_at at time zone 'Asia/Manila', 'FMHH12:MI am');
  end if;
end;
$fn$;
revoke all on function assert_member_free(uuid, timestamptz, timestamptz, text, uuid) from public, anon, authenticated;

-- ---- 3. what each person owes --------------------------------------------------------------------------------
create or replace function group_owed(p_session uuid, p_member uuid) returns numeric
language plpgsql stable security definer set search_path = public as $$
declare s pt_sessions; v_rule text; v_n int;
begin
  select * into s from pt_sessions where id = p_session;
  if s.group_price is null then return null; end if;
  select coalesce(small_group_pay, 'split') into v_rule from gym_settings where gym_id = s.gym_id;
  select count(*)::int into v_n from pt_session_people where session_id = p_session;
  return case v_rule
    when 'each_full' then s.group_price
    when 'one_payer' then case when p_member = s.member_id then s.group_price else 0 end
    else round(s.group_price / greatest(v_n, 1), 2) end;
end;
$$;
revoke all on function group_owed(uuid, uuid) from public, anon, authenticated;

-- Who may run a session's group: its coach, the owner, the desk (with the bookings area).
create or replace function may_run_group(p_session uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select s.gym_id = current_gym_id() and (
                     s.trainer_id = auth.uid()
                     or (role_in_gym(s.gym_id) in ('admin', 'staff') and staff_may('bookings')))
                     from pt_sessions s where s.id = p_session), false);
$$;
revoke all on function may_run_group(uuid) from public, anon, authenticated;

-- ---- 4. the owner's switches -----------------------------------------------------------------------------------
create or replace function small_group_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) is not null then (
    select jsonb_build_object('on', gs.small_group_on, 'max', gs.small_group_max, 'pay', gs.small_group_pay,
             'join', gs.small_group_join, 'price', gs.small_group_price)
      from gym_settings gs where gs.gym_id = current_gym_id()) end;
$$;
revoke all on function small_group_settings() from public, anon;
grant execute on function small_group_settings() to authenticated;

create or replace function set_small_group_settings(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if role_in_gym(current_gym_id()) is distinct from 'admin' or not gym_writable(current_gym_id()) then
    raise exception 'Only the owner changes the small-group rules.' using errcode = '42501';
  end if;
  update gym_settings gs set
    small_group_on    = coalesce((p->>'on')::boolean, gs.small_group_on),
    small_group_max   = coalesce((p->>'max')::int, gs.small_group_max),
    small_group_pay   = coalesce(p->>'pay', gs.small_group_pay),
    small_group_join  = coalesce(p->>'join', gs.small_group_join),
    small_group_price = case when p ? 'price' then nullif(p->>'price', '')::numeric else gs.small_group_price end,
    updated_at = now()
  where gs.gym_id = current_gym_id();
  if not found then raise exception 'This gym has no settings row yet.'; end if;
end;
$$;
revoke all on function set_small_group_settings(jsonb) from public, anon;
grant execute on function set_small_group_settings(jsonb) to authenticated;

-- ---- 5. running a group ----------------------------------------------------------------------------------------
-- Make a coming session a group of up to p_size, at p_price (null: the gym's usual price). Size 1 makes it
-- 1-on-1 again, only while nobody else is in it.
create or replace function set_session_group(p_session uuid, p_size int, p_price numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare s pt_sessions; gs gym_settings; v_n int;
begin
  if not may_run_group(p_session) or not gym_writable(current_gym_id()) then
    raise exception 'The coach of the session or the front desk runs its group.' using errcode = '42501';
  end if;
  select * into s from pt_sessions where id = p_session for update;
  select * into gs from gym_settings where gym_id = s.gym_id;
  if not coalesce(gs.small_group_on, false) and p_size > 1 then raise exception 'This gym does not run small groups.'; end if;
  if s.status not in ('pending', 'approved') or s.starts_at <= now() then raise exception 'Only a coming session can change.'; end if;
  if p_size < 1 or p_size > coalesce(gs.small_group_max, 4) then
    raise exception 'A group here holds up to % people.', coalesce(gs.small_group_max, 4);
  end if;
  select count(*)::int into v_n from pt_session_people where session_id = p_session;
  if p_size < greatest(v_n, 1) then raise exception '% people are already in it.', v_n; end if;
  if p_price is not null and p_price < 0 then raise exception 'A price cannot be below zero.'; end if;
  update pt_sessions set group_size = p_size,
         group_price = case when p_size = 1 then null else coalesce(p_price, gs.small_group_price) end
   where id = p_session;
  if p_size > 1 then
    insert into pt_session_people (gym_id, session_id, member_id, added_by) values (s.gym_id, s.id, s.member_id, auth.uid())
    on conflict do nothing;
  else
    delete from pt_session_people where session_id = p_session;
  end if;
end;
$$;
revoke all on function set_session_group(uuid, int, numeric) from public, anon;
grant execute on function set_session_group(uuid, int, numeric) to authenticated;

-- Add someone: the coach or desk adds anyone at the gym; a member adds only themselves, and only when the
-- owner lets members join.
create or replace function add_to_group(p_session uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s pt_sessions; v_n int; v_self boolean := p_member = auth.uid();
begin
  select * into s from pt_sessions where id = p_session for update;
  if s.id is null or s.gym_id is distinct from current_gym_id() then raise exception 'That session is not here.'; end if;
  if not may_run_group(p_session) then
    if not v_self or role_in_gym(s.gym_id) is distinct from 'member'
       or coalesce((select small_group_join from gym_settings where gym_id = s.gym_id), 'staff') <> 'members' then
      raise exception 'The coach or the front desk adds people to a group here.' using errcode = '42501';
    end if;
  end if;
  if not gym_writable(s.gym_id) then raise exception 'This gym is paused.'; end if;
  if s.group_size < 2 then raise exception 'That session is 1-on-1.'; end if;
  if s.status not in ('pending', 'approved') or s.starts_at <= now() then raise exception 'Only a coming session takes people.'; end if;
  if not exists (select 1 from gym_roles r where r.gym_id = s.gym_id and r.user_id = p_member and r.role = 'member' and r.status = 'active') then
    raise exception 'Only an active member of this gym can join.';
  end if;
  if exists (select 1 from pt_session_people where session_id = p_session and member_id = p_member) then return; end if;
  select count(*)::int into v_n from pt_session_people where session_id = p_session;
  if v_n >= s.group_size then raise exception 'That group is full (% of %).', v_n, s.group_size; end if;
  perform assert_member_free(p_member, s.starts_at, s.starts_at + make_interval(mins => s.duration_minutes), 'pt', s.id);
  insert into pt_session_people (gym_id, session_id, member_id, added_by) values (s.gym_id, s.id, p_member, auth.uid());
  if not v_self then
    perform notify_once(p_member, 'booking', 'You are in a small-group session',
      'With ' || display_name_of(s.trainer_id) || ' on ' || to_char(s.starts_at at time zone 'Asia/Manila', 'Dy FMDD Mon, FMHH12:MI AM') || '.',
      '/member/sessions', 'group-add:' || s.id || ':' || p_member);
  end if;
end;
$$;
revoke all on function add_to_group(uuid, uuid) from public, anon;
grant execute on function add_to_group(uuid, uuid) to authenticated;

create or replace function remove_from_group(p_session uuid, p_member uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s pt_sessions;
begin
  select * into s from pt_sessions where id = p_session;
  if s.id is null or s.gym_id is distinct from current_gym_id() then raise exception 'That session is not here.'; end if;
  if not may_run_group(p_session) and p_member is distinct from auth.uid() then
    raise exception 'The coach or the front desk removes people from a group.' using errcode = '42501';
  end if;
  if p_member = s.member_id then raise exception 'The person who booked it cancels the session instead.'; end if;
  delete from pt_session_people where session_id = p_session and member_id = p_member;
  if not found then raise exception 'They are not in that group.'; end if;
end;
$$;
revoke all on function remove_from_group(uuid, uuid) from public, anon;
grant execute on function remove_from_group(uuid, uuid) to authenticated;

create or replace function mark_group_paid(p_session uuid, p_member uuid, p_paid boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not may_run_group(p_session) or not gym_writable(current_gym_id()) then
    raise exception 'The coach or the front desk marks who paid.' using errcode = '42501';
  end if;
  update pt_session_people set
    paid_at = case when p_paid then now() end,
    paid_amount = case when p_paid then group_owed(p_session, p_member) end,
    paid_by = case when p_paid then auth.uid() end
   where session_id = p_session and member_id = p_member;
  if not found then raise exception 'They are not in that group.'; end if;
end;
$$;
revoke all on function mark_group_paid(uuid, uuid, boolean) from public, anon;
grant execute on function mark_group_paid(uuid, uuid, boolean) to authenticated;

-- The group, for its coach, the owner and desk (with what each owes and paid), and for the people in it
-- (names and their own share only).
create or replace function session_group(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s pt_sessions; v_staff boolean; v_in boolean;
begin
  select * into s from pt_sessions where id = p_session;
  if s.id is null or s.gym_id is distinct from current_gym_id() then return null; end if;
  v_staff := may_run_group(p_session);
  v_in := exists (select 1 from pt_session_people where session_id = p_session and member_id = auth.uid());
  if not v_staff and not v_in then return null; end if;
  return jsonb_build_object('session_id', s.id, 'size', s.group_size, 'price', s.group_price,
    'pay', (select small_group_pay from gym_settings where gym_id = s.gym_id),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'member_id', p.member_id, 'name', display_name_of(p.member_id), 'host', p.member_id = s.member_id,
        'owed', case when v_staff or p.member_id = auth.uid() then group_owed(s.id, p.member_id) end,
        'paid_at', case when v_staff or p.member_id = auth.uid() then p.paid_at end) order by p.added_at)
      from pt_session_people p where p.session_id = s.id), '[]'::jsonb));
end;
$$;
revoke all on function session_group(uuid) from public, anon;
grant execute on function session_group(uuid) to authenticated;

-- Members the coach or desk may add, by name (a coach reads only their own trainees elsewhere, so this is the
-- one place they see other members' names, and only to add someone).
create or replace function group_candidates(p_session uuid, p_q text) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not may_run_group(p_session) or length(btrim(coalesce(p_q, ''))) < 2 then '[]'::jsonb else coalesce((
    select jsonb_agg(jsonb_build_object('member_id', x.user_id, 'name', x.name) order by x.name) from (
      select r.user_id, display_name_of(r.user_id) as name from gym_roles r
       where r.gym_id = current_gym_id() and r.role = 'member' and r.status = 'active'
         and display_name_of(r.user_id) ilike '%' || btrim(p_q) || '%'
         and not exists (select 1 from pt_session_people p where p.session_id = p_session and p.member_id = r.user_id)
       order by 2 limit 20) x), '[]'::jsonb) end;
$$;
revoke all on function group_candidates(uuid, text) from public, anon;
grant execute on function group_candidates(uuid, text) to authenticated;

-- The member's group sessions they did not book (theirs as host are already their own pt_sessions).
create or replace function my_group_sessions() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'duration_minutes', s.duration_minutes,
           'status', s.status, 'trainer_id', s.trainer_id, 'coach', display_name_of(s.trainer_id),
           'size', s.group_size, 'people', (select count(*) from pt_session_people x where x.session_id = s.id),
           'owed', group_owed(s.id, auth.uid()), 'paid_at', p.paid_at) order by s.starts_at), '[]'::jsonb)
    from pt_session_people p join pt_sessions s on s.id = p.session_id
   where p.member_id = auth.uid() and s.member_id <> auth.uid() and s.gym_id = current_gym_id();
$$;
revoke all on function my_group_sessions() from public, anon;
grant execute on function my_group_sessions() to authenticated;

-- Open groups a member may join themselves (only when the owner lets members join).
create or replace function open_small_groups() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) = 'member'
               and coalesce((select small_group_join from gym_settings where gym_id = current_gym_id()), 'staff') = 'members'
              then coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'duration_minutes', s.duration_minutes,
                     'coach', display_name_of(s.trainer_id), 'trainer_id', s.trainer_id, 'size', s.group_size, 'people', n.people,
                     'price', s.group_price, 'pay', (select small_group_pay from gym_settings where gym_id = s.gym_id)) order by s.starts_at)
                     from pt_sessions s
                     cross join lateral (select count(*)::int people from pt_session_people x where x.session_id = s.id) n
                    where s.gym_id = current_gym_id() and s.group_size > 1 and s.status in ('pending', 'approved')
                      and s.starts_at > now() and n.people < s.group_size
                      and not exists (select 1 from pt_session_people x where x.session_id = s.id and x.member_id = auth.uid())), '[]'::jsonb)
              else '[]'::jsonb end;
$$;
revoke all on function open_small_groups() from public, anon;
grant execute on function open_small_groups() to authenticated;

-- The host cancelling ends the session for everyone in it: each is told.
create or replace function trg_group_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' and new.group_size > 1 then
    for p in select member_id from pt_session_people where session_id = new.id and member_id <> new.member_id loop
      perform notify_once(p.member_id, 'booking', 'A small-group session was cancelled',
        'With ' || display_name_of(new.trainer_id) || ' on ' || to_char(new.starts_at at time zone 'Asia/Manila', 'Dy FMDD Mon, FMHH12:MI AM') || '.',
        '/member/sessions', 'group-cancel:' || new.id || ':' || p.member_id);
    end loop;
  end if;
  return null;
end;
$$;
drop trigger if exists group_cancelled on pt_sessions;
create trigger group_cancelled after update of status on pt_sessions for each row execute function trg_group_cancelled();

-- ---- 6. "Small-group coaching" in the gym styles (0295's two functions, with the small-group row) ---------------
create or replace function gym_style_changes(p_styles text[])
returns table (setting text, label text, now_value text, next_value text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_gym uuid := acting_gym_id();
  v_classes boolean; v_coaching boolean; v_class text; v_pt text; v_modes text[]; v_slots boolean; v_drop text; w_drop text; v_sg boolean; w_sg boolean;
  w_classes boolean; w_coaching boolean; w_class text; w_pt text; w_pick boolean; w_slots boolean;
begin
  if get_my_role() is distinct from 'admin' then
    raise exception 'Only the gym owner sets how the gym works.' using errcode = '42501';
  end if;
  if p_styles is null or cardinality(p_styles) = 0 then
    raise exception 'Pick at least one way your gym works.';
  end if;
  if not (p_styles <@ array['open_gym', 'classes', 'pt_appointments', 'coaching_packages', 'time_slots', 'drop_in', 'small_group']::text[]) then
    raise exception 'That is not one of the gym styles.';
  end if;

  v_classes  := gym_module_on(v_gym, 'classes');
  v_coaching := gym_module_on(v_gym, 'coaching');
  v_class    := booking_approval_mode(v_gym, 'class');
  v_pt       := booking_approval_mode(v_gym, 'pt');
  select cs.modes into v_modes from coaching_settings(v_gym) cs;
  v_slots    := gym_module_on(v_gym, 'slots');
  v_drop     := coalesce((select class_dropin from gym_settings where gym_id = v_gym), 'per_class');
  v_sg       := coalesce((select small_group_on from gym_settings where gym_id = v_gym), false);
  w_sg       := 'small_group' = any(p_styles);

  w_classes  := 'classes' = any(p_styles) or 'drop_in' = any(p_styles);
  w_coaching := 'pt_appointments' = any(p_styles) or 'coaching_packages' = any(p_styles) or 'small_group' = any(p_styles);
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
  if w_sg is distinct from v_sg then
    setting := 'small_group'; label := 'Small groups of 2 to 4 in a coaching session';
    now_value := case when v_sg then 'Yes' else 'No' end; next_value := case when w_sg then 'Yes' else 'No' end; return next;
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
    elsif r.setting = 'small_group' then
      update gym_settings set small_group_on = (r.next_value = 'Yes') where gym_id = v_gym;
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

create or replace function migration_0296_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0296_applied() to anon, authenticated;
