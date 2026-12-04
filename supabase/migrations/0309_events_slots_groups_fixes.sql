-- 0309: the owner's booking audit, part 2 (2026-12-04): events, time slots, small groups and the AI coach.
-- Every function below that already existed is redefined from its live body (checked with the connector on
-- 2026-12-04), changed only where the comment says.
--
-- 1. Events: a member reads only their own registration (RLS), so the member app counted 0 or 1 and never said
--    Full, and nothing in SQL stopped a registration past capacity, on a cancelled event or one already over.
--    Now a definer headcount for the screen, and a trigger that refuses those registrations for everyone.
-- 2. Events: cancelling, putting back, moving or deleting an event told nobody who had signed up.
-- 3. Time slots: changing or deleting a slot (or Fill from hours) left booked members holding a booking for a
--    time that no longer exists: hidden from their list, still counted against their slots per day, and refused at
--    a "booked members only" door. Such bookings are now cancelled and the member is told; a booking whose slot
--    only moved its end follows the new end.
-- 4. Time slots: booking skipped the waiver that classes and 1-on-1 sessions require (waiver_required gates booking).
-- 5. Small groups: a member joining an open group skipped the membership, booking pause and waiver checks every
--    other booking makes; a member could leave after the session had happened, changing everyone's share.
-- 6. Small groups: when a coach or the desk declined a group session, the people in it were not told.
-- 7. AI coach: "log a workout" compared Manila's today with current_date (UTC), so before 8 am it refused today.

begin;
set local lock_timeout = '5s';

-- ---- 1. events: the true headcount, and the rules a registration must meet ------------------------------------
create or replace function event_headcounts()
returns table (event_id uuid, taken integer)
language sql stable security definer set search_path = public as $$
  select r.event_id, count(*)::int from event_registrations r
   where r.gym_id = current_gym_id() and in_my_gym(r.gym_id)
   group by r.event_id;
$$;
revoke all on function event_headcounts() from public, anon;
grant execute on function event_headcounts() to authenticated;

create or replace function trg_event_registration_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare e events; v_n int; v_desk boolean := is_front_desk();
begin
  select * into e from events where id = new.event_id and gym_id = new.gym_id for update;
  if e.id is null then raise exception 'That event is not here any more.'; end if;
  if e.cancelled then raise exception 'That event was cancelled.'; end if;
  if e.starts_at + make_interval(mins => coalesce(e.duration_minutes, 0)) <= now() then
    raise exception 'That event is over.';
  end if;
  if not v_desk then
    if e.starts_at <= now() then raise exception 'That event has started. Ask at the front desk.'; end if;
    if not gym_module_on(e.gym_id, 'events') then raise exception 'This gym does not run events in the app.'; end if;
  end if;
  if coalesce(e.capacity, 0) > 0 then
    select count(*)::int into v_n from event_registrations where event_id = e.id;
    if v_n >= e.capacity then
      raise exception '%', case when v_desk
        then 'That event is full (' || v_n || ' of ' || e.capacity || '). Raise its places to add more.'
        else 'That event is full.' end;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function trg_event_registration_rules() from public, anon, authenticated;
drop trigger if exists a_event_registration_rules on event_registrations;
create trigger a_event_registration_rules before insert on event_registrations
for each row execute function trg_event_registration_rules();

-- ---- 2. events: tell the people who signed up -------------------------------------------------------------------
create or replace function event_tell_registered(e events, p_key text, p_title text, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select member_id from event_registrations where event_id = e.id loop
    perform notify_once(r.member_id, 'booking', p_title, p_message, '/member/events',
      'event:' || p_key || ':' || e.id || ':' || r.member_id, e.gym_id);
  end loop;
end;
$$;
revoke all on function event_tell_registered(events, text, text, text) from public, anon, authenticated;

create or replace function trg_event_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_when text := to_char(new.starts_at at time zone 'Asia/Manila', 'Dy FMDD Mon, FMHH12:MI AM');
begin
  if new.starts_at + make_interval(mins => coalesce(new.duration_minutes, 0)) <= now() then return null; end if;
  if new.cancelled and not old.cancelled then
    perform event_tell_registered(new, 'cancelled:' || extract(epoch from now())::bigint, 'An event was cancelled',
      new.title || ' on ' || v_when || ' was cancelled.');
  elsif old.cancelled and not new.cancelled then
    perform event_tell_registered(new, 'back:' || extract(epoch from now())::bigint, 'An event is back on',
      new.title || ' on ' || v_when || ' is back on, and you are still signed up.');
  elsif not new.cancelled and new.starts_at is distinct from old.starts_at then
    perform event_tell_registered(new, 'moved:' || extract(epoch from new.starts_at)::bigint, 'An event moved',
      new.title || ' is now on ' || v_when || '.');
  end if;
  return null;
end;
$$;
revoke all on function trg_event_changed() from public, anon, authenticated;
drop trigger if exists event_changed on events;
create trigger event_changed after update of cancelled, starts_at on events
for each row execute function trg_event_changed();

-- Deleting removes the sign-ups with it (on delete cascade), so tell them first.
create or replace function trg_event_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Only when the gym deletes it: a platform clean-up (demo data, a gym removed) tells nobody.
  if auth.uid() is not null and is_front_desk() and not old.cancelled and old.starts_at > now() then
    perform event_tell_registered(old, 'deleted', 'An event was removed',
      old.title || ' on ' || to_char(old.starts_at at time zone 'Asia/Manila', 'Dy FMDD Mon, FMHH12:MI AM')
        || ' was removed by the gym.');
  end if;
  return old;
end;
$$;
revoke all on function trg_event_deleted() from public, anon, authenticated;
drop trigger if exists event_deleted on events;
create trigger event_deleted before delete on events
for each row execute function trg_event_deleted();

-- ---- 3. time slots: a booking never outlives its slot -----------------------------------------------------------
-- Deferred to the end of the transaction: Fill from hours deletes every slot and writes new ones, and a booking whose
-- time is written again must survive that.
create or replace function trg_slot_template_gone() returns trigger
language plpgsql security definer set search_path = public as $$
declare b record; v_now timestamp := now() at time zone 'Asia/Manila'; t slot_templates;
begin
  if tg_op = 'UPDATE' and new.day_of_week = old.day_of_week and new.starts = old.starts and new.ends = old.ends then
    return null;
  end if;
  select * into t from slot_templates x where x.gym_id = old.gym_id and x.day_of_week = old.day_of_week and x.starts = old.starts;
  for b in select * from slot_bookings sb
            where sb.gym_id = old.gym_id and sb.cancelled_at is null and sb.starts = old.starts
              and extract(dow from sb.slot_date)::smallint = old.day_of_week
              and sb.slot_date + sb.starts > v_now
            for update loop
    if t.id is not null then
      if b.ends is distinct from t.ends then update slot_bookings set ends = t.ends where id = b.id; end if;
    else
      update slot_bookings set cancelled_at = now(), cancelled_by_role = 'system' where id = b.id;
      perform notify_once(b.member_id, 'booking', 'Your time slot changed',
        'The gym changed its time slots, so your ' || to_char(b.starts, 'FMHH12:MI AM') || ' slot on '
          || to_char(b.slot_date, 'Dy FMDD Mon') || ' was cancelled. Book a new time.',
        '/member/slots', 'slot-gone:' || b.id, b.gym_id);
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function trg_slot_template_gone() from public, anon, authenticated;
drop trigger if exists slot_template_gone on slot_templates;
create constraint trigger slot_template_gone after update or delete on slot_templates
deferrable initially deferred for each row execute function trg_slot_template_gone();

-- ---- 4. time slots: the waiver, as for classes and sessions (one line added, marked) ----------------------------
create or replace function slot_book_for(p_gym uuid, p_member uuid, p_date date, p_starts time without time zone, p_by_desk boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := p_member; v_gym uuid := p_gym; gs record; t slot_templates; m record; v_id uuid; v_now timestamp; v_why text;
begin
  if not gym_module_on(v_gym, 'slots') then raise exception 'This gym does not use time slots.'; end if;
  if not coalesce(p_by_desk, false) then
    v_why := booking_pause_refusal(v_me, v_gym);
    if v_why is not null then raise exception '%', v_why using errcode = '42501'; end if;
  end if;
  select * into gs from gym_settings where gym_id = v_gym;
  v_now := now() at time zone 'Asia/Manila';
  if p_date < v_now::date or p_date > v_now::date + gs.slot_ahead_days then
    raise exception '%', case when gs.slot_ahead_days = 0 then 'You can book today''s slots only.'
                              else 'You can book up to ' || gs.slot_ahead_days || ' days ahead.' end;
  end if;
  if extract(dow from p_date)::smallint = any(coalesce(gs.closed_days, '{}')) then raise exception 'The gym is closed that day.'; end if;
  select * into t from slot_templates x where x.gym_id = v_gym and x.day_of_week = extract(dow from p_date)::smallint and x.starts = p_starts;
  if t.id is null then raise exception 'There is no slot at that time.'; end if;
  if (p_date + t.ends) <= v_now then raise exception 'That slot is over.'; end if;
  perform act_as_gym(v_gym);
  select * into m from current_membership_of(v_me);
  if m is null or not membership_is_usable(m.status, m.expiry_date, m.never_expires) then
    raise exception 'Your membership is not active. Renew it to book a time.';
  end if;
  -- 0309: the waiver, as every other booking (waiver_blocks never holds the desk to it).
  if not coalesce(p_by_desk, false) then
    v_why := waiver_blocks(v_me, v_gym);
    if v_why is not null then raise exception '%', v_why; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('slot:' || v_gym || ':' || p_date || ':' || p_starts));
  if exists (select 1 from slot_bookings b where b.gym_id = v_gym and b.member_id = v_me and b.slot_date = p_date
               and b.starts = p_starts and b.cancelled_at is null) then
    raise exception 'You already booked this slot.';
  end if;
  if (select count(*) from slot_bookings b where b.gym_id = v_gym and b.member_id = v_me and b.slot_date = p_date and b.cancelled_at is null)
       >= gs.slot_per_day then
    raise exception '%', case when gs.slot_per_day = 1 then 'You already have a slot that day. Cancel it first to pick another.'
                              else 'You already have ' || gs.slot_per_day || ' slots that day, the most this gym allows.' end;
  end if;
  if slot_occupancy(v_gym, p_date, t.starts, t.ends) >= t.capacity then
    raise exception 'That slot is full. Try another time.';
  end if;
  insert into slot_bookings (gym_id, member_id, slot_date, starts, ends) values (v_gym, v_me, p_date, t.starts, t.ends)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---- 5. small groups: a member joining is held to what any booking is ------------------------------------------
create or replace function add_to_group(p_session uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s pt_sessions; v_n int; v_self boolean := p_member = auth.uid(); v_staff boolean; m record; v_why text;
begin
  select * into s from pt_sessions where id = p_session for update;
  if s.id is null or s.gym_id is distinct from current_gym_id() then raise exception 'That session is not here.'; end if;
  v_staff := may_run_group(p_session);
  if not v_staff then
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
  -- 0309: joining yourself is a booking, so the same checks as booking a session (the coach or desk adding is not).
  if not v_staff then
    v_why := booking_pause_refusal(p_member, s.gym_id);
    if v_why is not null then raise exception '%', v_why using errcode = '42501'; end if;
    perform act_as_gym(s.gym_id);
    select * into m from current_membership_of(p_member);
    if m is null or not membership_is_usable(m.status, m.expiry_date, m.never_expires) then
      raise exception 'Your membership is not active. Please renew at the front desk.';
    end if;
    v_why := waiver_blocks(p_member, s.gym_id);
    if v_why is not null then raise exception '%', v_why; end if;
  end if;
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

create or replace function remove_from_group(p_session uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s pt_sessions; v_staff boolean;
begin
  select * into s from pt_sessions where id = p_session;
  if s.id is null or s.gym_id is distinct from current_gym_id() then raise exception 'That session is not here.'; end if;
  v_staff := may_run_group(p_session);
  if not v_staff and p_member is distinct from auth.uid() then
    raise exception 'The coach or the front desk removes people from a group.' using errcode = '42501';
  end if;
  if p_member = s.member_id then raise exception 'The person who booked it cancels the session instead.'; end if;
  -- 0309: leaving after it started would change everyone's share of a session that happened.
  if not v_staff and s.starts_at <= now() then raise exception 'That session has started. Ask the coach or the front desk.'; end if;
  delete from pt_session_people where session_id = p_session and member_id = p_member;
  if not found then raise exception 'They are not in that group.'; end if;
  if not v_staff then
    perform notify_once(s.trainer_id, 'booking', 'Someone left a small group',
      display_name_of(p_member) || ' left your group session on '
        || to_char(s.starts_at at time zone 'Asia/Manila', 'Dy FMDD Mon, FMHH12:MI AM') || '.',
      '/trainer/schedule', 'group-left:' || s.id || ':' || p_member, s.gym_id);
  end if;
end;
$$;

-- ---- 6. small groups: declined is told like cancelled -----------------------------------------------------------
create or replace function trg_group_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record;
begin
  if new.status in ('cancelled', 'rejected') and old.status is distinct from new.status and new.group_size > 1 then
    for p in select member_id from pt_session_people where session_id = new.id and member_id <> new.member_id loop
      perform notify_once(p.member_id, 'booking',
        case when new.status = 'rejected' then 'A small-group session was declined' else 'A small-group session was cancelled' end,
        'With ' || display_name_of(new.trainer_id) || ' on ' || to_char(new.starts_at at time zone 'Asia/Manila', 'Dy FMDD Mon, FMHH12:MI AM') || '.',
        '/member/sessions', 'group-cancel:' || new.id || ':' || p.member_id);
    end loop;
  end if;
  return null;
end;
$$;

-- ---- 7. AI coach: Manila's today, not UTC's (only that line changed) --------------------------------------------
create or replace function ai_proposal_check(p_kind text, p_payload jsonb, p_member uuid, p_gym uuid)
returns void language plpgsql stable security definer set search_path = public as $$
declare v_id uuid; c record; x jsonb; s jsonb; v_weeks int; v_n int; v_day int; v_days int[] := '{}';
begin
  if p_kind not in ('booking.create', 'booking.cancel', 'program.create', 'log.create') then
    perform ai_proposal_check_v1(p_kind, p_payload, p_member, p_gym);
    return;
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'That change is missing its details.';
  end if;

  if p_kind = 'booking.create' then
    begin v_id := (p_payload ->> 'class_id')::uuid; exception when others then v_id := null; end;
    select * into c from classes where id = v_id and gym_id = p_gym;
    if c.id is null then raise exception 'That class is not on this gym''s timetable.'; end if;
    if c.scheduled_at <= now() then raise exception 'That class has already started.'; end if;
    if exists (select 1 from bookings where class_id = v_id and member_id = p_member and status in ('pending', 'approved')) then
      raise exception 'You are already booked into that class.';
    end if;

  elsif p_kind = 'booking.cancel' then
    begin v_id := (p_payload ->> 'booking_id')::uuid; exception when others then v_id := null; end;
    if v_id is null or not exists (select 1 from bookings where id = v_id and member_id = p_member and gym_id = p_gym
                                     and status in ('pending', 'approved')) then
      raise exception 'That booking is not one of yours, or it is already cancelled.';
    end if;

  elsif p_kind = 'program.create' then
    if char_length(btrim(coalesce(p_payload ->> 'name', ''))) not between 1 and 60 then
      raise exception 'Give the program a name of 1 to 60 characters.';
    end if;
    v_weeks := (p_payload ->> 'weeks')::int;
    if v_weeks is null or v_weeks not between 2 and 16 then raise exception 'A program runs 2 to 16 weeks.'; end if;
    if (p_payload ->> 'deload_every') is not null and (p_payload ->> 'deload_every')::int not between 3 and 8 then
      raise exception 'A lighter week comes every 3 to 8 weeks.';
    end if;
    if jsonb_typeof(p_payload -> 'sessions') is distinct from 'array'
       or jsonb_array_length(p_payload -> 'sessions') not between 1 and 6 then
      raise exception 'A program needs 1 to 6 training days a week.';
    end if;
    for s in select e from jsonb_array_elements(p_payload -> 'sessions') e loop
      v_day := (s ->> 'day_of_week')::int;
      if v_day is null or v_day not between 0 and 6 or v_day = any(v_days) then
        raise exception 'Each training day of the week appears once.';
      end if;
      v_days := v_days || v_day;
      if char_length(btrim(coalesce(s ->> 'name', ''))) not between 1 and 40 then
        raise exception 'Name each training day (1 to 40 characters).';
      end if;
      v_n := jsonb_array_length(coalesce(s -> 'exercises', '[]'::jsonb));
      if v_n not between 1 and 12 then raise exception 'Each training day needs 1 to 12 exercises.'; end if;
      for x in select e from jsonb_array_elements(s -> 'exercises') e loop
        begin v_id := (x ->> 'exercise_id')::uuid; exception when others then v_id := null; end;
        if v_id is null or not exists (select 1 from exercises e where e.id = v_id and e.is_active and (e.gym_id is null or e.gym_id = p_gym)) then
          raise exception 'Every exercise in a program must be one from this gym''s list.';
        end if;
        if coalesce((x ->> 'target_sets')::int, 0) not between 1 and 20 then raise exception 'Sets must be between 1 and 20.'; end if;
        if coalesce(x ->> 'progress_kind', 'none') not in ('none', 'weight', 'reps', 'sets', 'seconds') then
          raise exception 'Each week can add weight, reps, sets or seconds, or stay the same.';
        end if;
        if coalesce((x ->> 'progress_step')::numeric, 0) not between 0 and 20 then raise exception 'A weekly step must be between 0 and 20.'; end if;
      end loop;
    end loop;

  elsif p_kind = 'log.create' then
    -- 0309: manila_today(), never current_date (UTC is yesterday until 8 am in Manila).
    if (p_payload ->> 'performed_on')::date not between manila_today() - 30 and manila_today() then
      raise exception 'A workout can be logged for today or up to 30 days back.';
    end if;
    if char_length(btrim(coalesce(p_payload ->> 'activity', ''))) not between 1 and 60 then
      raise exception 'Say what the workout was (1 to 60 characters).';
    end if;
    v_n := jsonb_array_length(coalesce(p_payload -> 'sets', '[]'::jsonb));
    if v_n not between 1 and 60 then raise exception 'Log 1 to 60 sets.'; end if;
    for x in select e from jsonb_array_elements(p_payload -> 'sets') e loop
      begin v_id := (x ->> 'exercise_id')::uuid; exception when others then v_id := null; end;
      if v_id is null or not exists (select 1 from exercises e where e.id = v_id and (e.gym_id is null or e.gym_id = p_gym)) then
        raise exception 'Each set needs an exercise from this gym''s list.';
      end if;
      if (x ->> 'reps') is null and (x ->> 'seconds') is null then raise exception 'Each set needs its reps or its seconds.'; end if;
    end loop;
  end if;
end;
$$;

create or replace function migration_0309_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0309_applied() to anon, authenticated;

commit;
