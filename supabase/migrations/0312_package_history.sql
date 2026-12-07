-- 0312: package history (owner, 2026-12-07).
--
--   * A meal plan belongs to the package. When a package that was running ends, its coach's plan is copied into
--     coaching_meal_plans (one row per package) and the live row goes, so the next coach starts clean and a member
--     with no package sees no plan. Members and the package coach read the copy, read only. A stand-in never does
--     (coachings is readable by a stand-in, so the copy is NOT a column on coachings).
--   * my_meal_plan() answers only while the member has a package running with the plan's coach (0298 had no check,
--     while trainee_meal_plan() did, so the two sides disagreed).
--   * past_package(id): one read for a finished package (ended or cancelled), for its member or its coach: the
--     dates the room is filtered by, the sessions done in them, the meal plan copy and how it ended.
--     A pt room is reused for every package with the same coach (0181 `on conflict do nothing`), so the screens
--     show only what falls between `from` and `to`.

-- ---- 1. the copy ------------------------------------------------------------------------------------------------
create table if not exists coaching_meal_plans (
  coaching_id uuid primary key,
  gym_id      uuid not null,
  member_id   uuid not null references profiles(id) on delete cascade,
  coach_id    uuid references profiles(id) on delete set null,
  days        jsonb not null,
  note        text,
  updated_at  timestamptz not null,
  saved_at    timestamptz not null default now(),
  foreign key (gym_id, coaching_id) references coachings (gym_id, id) on delete cascade
);
alter table coaching_meal_plans enable row level security;
-- The member's own rows (the data export reads them); the coach reads through past_package().
drop policy if exists coaching_meal_plans_own on coaching_meal_plans;
create policy coaching_meal_plans_own on coaching_meal_plans for select to authenticated using (member_id = (select auth.uid()));

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('coaching_meal_plans' = any (l)) then
    l := array_append(l, 'coaching_meal_plans');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

-- Copy the plan its coach wrote, then remove the live one. A plan another coach wrote is left alone.
create or replace function snapshot_package_meal_plan(c coachings) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into coaching_meal_plans (coaching_id, gym_id, member_id, coach_id, days, note, updated_at)
  select c.id, p.gym_id, p.member_id, p.coach_id, p.days, p.note, p.updated_at
    from member_meal_plans p
   where p.gym_id = c.gym_id and p.member_id = c.member_id and p.coach_id = c.trainer_id
  on conflict (coaching_id) do nothing;
  delete from member_meal_plans
   where gym_id = c.gym_id and member_id = c.member_id and coach_id = c.trainer_id;
end;
$$;
revoke all on function snapshot_package_meal_plan(coachings) from public, anon, authenticated;

create or replace function trg_coaching_meal_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'active' and new.status in ('ended', 'cancelled') then
    perform snapshot_package_meal_plan(new);
  end if;
  return null;
end;
$$;
revoke all on function trg_coaching_meal_snapshot() from public, anon, authenticated;
drop trigger if exists coaching_meal_snapshot on coachings;
create trigger coaching_meal_snapshot after update of status on coachings
  for each row execute function trg_coaching_meal_snapshot();

-- Packages that ended before this migration: the plan goes to the latest finished package with its coach, when
-- the member has no package running with that coach.
do $$
declare p record; c coachings;
begin
  for p in select * from member_meal_plans loop
    continue when exists (select 1 from coachings x where x.gym_id = p.gym_id and x.member_id = p.member_id
                            and x.trainer_id = p.coach_id and x.status = 'active');
    select * into c from coachings x
     where x.gym_id = p.gym_id and x.member_id = p.member_id and x.trainer_id = p.coach_id and x.status = 'ended'
     order by x.ended_at desc nulls last, x.created_at desc limit 1;
    continue when c.id is null;
    perform snapshot_package_meal_plan(c);
  end loop;
end $$;

-- ---- 2. the member's plan only while its package runs -------------------------------------------------------------
create or replace function my_meal_plan() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when auth.uid() is null or not gym_module_on(current_gym_id(), 'meal_plans') then null else (
    select jsonb_build_object('days', p.days, 'note', p.note, 'updated_at', p.updated_at,
             'coach', display_name_of(p.coach_id), 'numbers', gym_meal_numbers())
      from member_meal_plans p
     where p.gym_id = current_gym_id() and p.member_id = auth.uid()
       and exists (select 1 from coachings c where c.gym_id = p.gym_id and c.member_id = p.member_id
                     and c.trainer_id = p.coach_id and c.status = 'active')) end;
$$;
revoke all on function my_meal_plan() from public, anon;
grant execute on function my_meal_plan() to authenticated;

-- ---- 3. a finished package, read only -----------------------------------------------------------------------------
create or replace function past_package(p_coaching uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c coachings; v_me uuid := auth.uid(); v_from timestamptz; v_to timestamptz; r coaching_cancel_requests;
begin
  select * into c from coachings where id = p_coaching and gym_id = current_gym_id();
  -- The member and the package coach only: never a stand-in, never another coach.
  if c.id is null or v_me is null or not (c.member_id = v_me or c.trainer_id = v_me) then return null; end if;
  if c.status not in ('ended', 'cancelled') then return null; end if;
  -- Its window: from when it started (or was asked for, if it never started) to when it closed.
  v_from := coalesce(c.starts_on::timestamp at time zone 'Asia/Manila', c.created_at);
  v_to := coalesce(c.ended_at, (c.ends_on + 1)::timestamp at time zone 'Asia/Manila', c.updated_at);
  select * into r from coaching_cancel_requests
   where coaching_id = c.id and status in ('approved', 'declined') order by decided_at desc nulls last limit 1;
  return jsonb_build_object(
    'id', c.id, 'kind', c.kind, 'status', c.status, 'months', c.months, 'room_id', c.room_id,
    'member_id', c.member_id, 'member', display_name_of(c.member_id),
    'trainer_id', c.trainer_id, 'trainer', display_name_of(c.trainer_id),
    'starts_on', c.starts_on, 'ends_on', c.ends_on, 'ended_at', c.ended_at, 'end_reason', c.end_reason,
    'from', v_from, 'to', v_to,
    'cancel', case when r.id is null then null else jsonb_build_object(
      'asked_by', r.asked_by, 'reason', r.reason_label, 'note', r.note, 'status', r.status,
      'refund_amount', r.refund_amount, 'refund_by', r.refund_by, 'refund_returned_at', r.refund_returned_at,
      'decided_at', r.decided_at, 'decision_note', r.decision_note) end,
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'minutes', s.duration_minutes,
               'attended', s.attended) order by s.starts_at)
        from pt_sessions s
       where s.member_id = c.member_id and s.trainer_id = c.trainer_id and s.status = 'approved'
         and s.starts_at >= v_from and s.starts_at < least(v_to, now())), '[]'::jsonb),
    'meal_plan', (
      select jsonb_build_object('days', m.days, 'note', m.note, 'updated_at', m.updated_at,
               'coach', display_name_of(m.coach_id), 'numbers', gym_meal_numbers())
        from coaching_meal_plans m where m.coaching_id = c.id));
end;
$$;
revoke all on function past_package(uuid) from public, anon;
grant execute on function past_package(uuid) to authenticated;

-- ---- 4. a package room is read only once its package is over -------------------------------------------------
-- The member side already treated an ended package as over; the coach could still post and set classwork in its
-- room. A pt room that belongs to a package takes new posts, comments and classwork only while a package with it
-- runs (a new package with the same coach reuses the room and opens it again). Rooms with no package (older demo
-- rooms) are left as they were.
create or replace function pt_room_open(p_room uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from rooms r where r.id = p_room and r.kind = 'pt'
                        and exists (select 1 from coachings c where c.room_id = r.id))
      or exists (select 1 from coachings c where c.room_id = p_room and c.status = 'active');
$$;
revoke all on function pt_room_open(uuid) from public, anon, authenticated;

create or replace function trg_pt_room_open() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- room_comments carry the post, not the room.
  if not pt_room_open(case when tg_table_name = 'room_comments'
                           then (select p.room_id from room_posts p where p.id = (to_jsonb(new)->>'post_id')::uuid)
                           else (to_jsonb(new)->>'room_id')::uuid end) then
    raise exception 'This package has ended. Its room is kept to read, and nothing new can be added.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function trg_pt_room_open() from public, anon, authenticated;
drop trigger if exists pt_room_open on room_posts;
create trigger pt_room_open before insert on room_posts for each row execute function trg_pt_room_open();
drop trigger if exists pt_room_open on room_comments;
create trigger pt_room_open before insert on room_comments for each row execute function trg_pt_room_open();
drop trigger if exists pt_room_open on room_assignments;
create trigger pt_room_open before insert on room_assignments for each row execute function trg_pt_room_open();

-- ---- 5. erasing an account (0225) removes the copies too ----------------------------------------------------------
create or replace function trg_erase_meal_plans() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('corefitness.erasing', true), '') = 'on' and new.first_name = 'Deleted' then
    delete from member_meal_plans where member_id = new.id;
    delete from coaching_meal_plans where member_id = new.id;
  end if;
  return null;
end;
$$;

create or replace function migration_0312_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0312_applied() to anon, authenticated;
