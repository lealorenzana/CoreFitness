-- 0317: cancel one class date, with a reason everyone booked reads (owner, 2026-12-08).
--
-- Before this the desk could only retire a weekly class (it stops making new dates; the dates already made stay with
-- everyone booked) and there was no way to call off one date. Deleting a dated class would not do either: the weekly
-- timetable (generate_class_instances) fills in any missing date of an active template, so it would come back.
--
-- So a cancelled class keeps its row, marked: generate_class_instances' `on conflict (template_id, scheduled_at)` then
-- never makes that date again, and next week runs as usual. cancel_class() is the only way to mark it:
--   * the front desk (owner or staff), a class that has not started, a reason of 3 to 300 characters
--   * every pending or approved booking is cancelled (the same columns cancel_booking writes, the reason as the note)
--     and the member is told the reason; the waitlist is told and cleared; the coach is told
--   * a cancelled class takes no new booking (a trigger), and the mark can never be changed or cleared afterwards.

alter table classes add column if not exists cancelled_at timestamptz;
alter table classes add column if not exists cancelled_by uuid references profiles(id) on delete set null;
alter table classes add column if not exists cancel_reason text;
alter table classes drop constraint if exists classes_cancel_reason_check;
alter table classes add constraint classes_cancel_reason_check check (cancel_reason is null or length(cancel_reason) <= 300);

-- ---- the mark is cancel_class()'s alone, and final --------------------------------------------------------------------
create or replace function trg_class_cancel_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.cancelled_at is not null or new.cancelled_by is not null or new.cancel_reason is not null then
      raise exception 'A class is cancelled with Cancel this class.' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.cancelled_at is not null then
    if new.cancelled_at is distinct from old.cancelled_at or new.cancelled_by is distinct from old.cancelled_by
       or new.cancel_reason is distinct from old.cancel_reason
       or new.scheduled_at is distinct from old.scheduled_at then
      raise exception 'This class was cancelled and stays cancelled.' using errcode = '42501';
    end if;
    return new;
  end if;
  if (new.cancelled_at is not null or new.cancelled_by is not null or new.cancel_reason is not null)
     and coalesce(current_setting('corefitness.class_cancel', true), '') <> 'on' then
    raise exception 'A class is cancelled with Cancel this class.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function trg_class_cancel_guard() from public, anon, authenticated;
drop trigger if exists a_class_cancel_guard on classes;
create trigger a_class_cancel_guard before insert or update on classes
  for each row execute function trg_class_cancel_guard();

-- ---- nobody books a cancelled class ---------------------------------------------------------------------------------
create or replace function trg_booking_not_cancelled_class()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from classes c where c.id = new.class_id and c.cancelled_at is not null) then
    raise exception 'That class was cancelled.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function trg_booking_not_cancelled_class() from public, anon, authenticated;
drop trigger if exists a_booking_not_cancelled_class on bookings;
create trigger a_booking_not_cancelled_class before insert on bookings
  for each row execute function trg_booking_not_cancelled_class();

-- ---- cancel_class ---------------------------------------------------------------------------------------------------
create or replace function cancel_class(p_class uuid, p_reason text)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_gym    uuid := current_gym_id();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_role   text;
  c        record;
  r        record;
  v_when   text;
  n        int := 0;
begin
  if auth.uid() is null then raise exception 'You must be signed in.' using errcode = '42501'; end if;
  if not is_front_desk() then
    raise exception 'Only the front desk cancels a class.' using errcode = '42501';
  end if;
  select * into c from classes where id = p_class and gym_id = v_gym;
  if c.id is null then raise exception 'That class is not here.'; end if;
  if not gym_writable(v_gym) then raise exception 'This gym is paused.'; end if;
  if c.cancelled_at is not null then raise exception 'That class is already cancelled.'; end if;
  if c.scheduled_at is null or c.scheduled_at <= now() then
    raise exception 'That class has already started, so it can no longer be cancelled.';
  end if;
  if length(v_reason) < 3 then raise exception 'Say why, so the members know.'; end if;
  if length(v_reason) > 300 then raise exception 'Keep the reason under 300 characters.'; end if;

  v_role := coalesce(role_in_gym(v_gym), 'staff');
  v_when := to_char(c.scheduled_at at time zone 'Asia/Manila', 'FMDay, FMMonth FMDD "at" FMHH12:MI AM');

  perform set_config('corefitness.class_cancel', 'on', true);
  update classes set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason where id = c.id;

  -- The waitlist first, so the bookings cancelled below offer nobody a seat in a class that is not running.
  for r in select w.member_id from class_waitlist w where w.class_id = c.id loop
    perform notify_once(r.member_id, 'booking', 'A class was cancelled',
      format('%s on %s is cancelled, so your place on its waitlist is gone. Reason: %s', c.name, v_when, v_reason),
      '/member/book-class', 'class-cancel:' || c.id || ':' || r.member_id);
  end loop;
  delete from class_waitlist where class_id = c.id;

  perform set_config('corefitness.cancelling', 'on', true);
  for r in select b.id, b.member_id from bookings b where b.class_id = c.id and b.status in ('pending', 'approved') loop
    update bookings
       set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid(), cancelled_by_role = v_role,
           cancellation_reason = null, cancellation_note = left('Class cancelled: ' || v_reason, 500), late_cancel = false
     where id = r.id;
    perform notify_once(r.member_id, 'booking', 'Your class was cancelled',
      format('%s on %s is cancelled. Reason: %s. You can book another class.', c.name, v_when, v_reason),
      '/member/bookings', 'class-cancel:' || c.id || ':' || r.member_id);
    n := n + 1;
  end loop;

  if c.trainer_id is not null then
    perform notify_once(c.trainer_id, 'booking', 'A class you teach was cancelled',
      format('%s on %s is cancelled. Reason: %s', c.name, v_when, v_reason),
      '/trainer/schedule', 'class-cancel:' || c.id || ':' || c.trainer_id);
  end if;
  return n;
end;
$$;
revoke all on function cancel_class(uuid, text) from public, anon;
grant execute on function cancel_class(uuid, text) to authenticated;

create or replace function migration_0317_applied() returns boolean
language sql immutable as $marker$ select true $marker$;
revoke all on function migration_0317_applied() from public, anon;
grant execute on function migration_0317_applied() to authenticated;
comment on function migration_0317_applied() is
  'Marker for scripts/probe-migrations.py. Delete only alongside the probe entry.';
