-- 0318: what happens to the drawer after a close, the gym's own rule (owner, 2026-12-08).
--
-- Before this every gym carried the whole count into tomorrow (0271), and a gym that keeps a change fund had the desk
-- record "Handed over" by hand every night. Now the owner picks, in Settings (and Payments → Settings):
--   * keep   : everything stays in the drawer (0271's rule, the default, so nothing changes until the owner picks)
--   * float  : keep a change fund of ₱drawer_float; the rest is handed to drawer_hand_to
--   * empty  : the whole count is handed to drawer_hand_to
-- The hand over is a real cash_outs row (kind handed_over, auto = true), dated the closed day, written by the close
-- itself, so it is in the activity log and an admin undoes it the usual way (void_cash_out, with a reason). It uses the
-- COUNT only: an automatic close (nobody counted, 0271) hands nothing over. Redoing a close voids that day's
-- automatic hand over first and hands over again from the new count, so the drawer is never emptied twice.
-- If the person picked is no longer an active owner or desk account, nothing is handed over and the log says why.

alter table gym_settings
  add column if not exists drawer_after_close text not null default 'keep',
  add column if not exists drawer_float numeric(12,2) not null default 0,
  add column if not exists drawer_hand_to uuid references profiles(id) on delete set null;
alter table gym_settings drop constraint if exists gym_settings_drawer_after_close_check;
alter table gym_settings add constraint gym_settings_drawer_after_close_check check (drawer_after_close in ('keep', 'float', 'empty'));
alter table gym_settings drop constraint if exists gym_settings_drawer_float_check;
alter table gym_settings add constraint gym_settings_drawer_float_check check (drawer_float between 0 and 1000000);

alter table cash_outs add column if not exists auto boolean not null default false;

-- ---- the rule: read by the desk, set by the owner ---------------------------------------------------------------
create or replace function drawer_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('after_close', s.drawer_after_close, 'float', s.drawer_float,
    'hand_to', s.drawer_hand_to, 'hand_to_name', display_name_of(s.drawer_hand_to))
    from gym_settings s
   where s.gym_id = current_gym_id() and is_front_desk();
$$;
revoke all on function drawer_settings() from public, anon;
grant execute on function drawer_settings() to authenticated;

-- Internal: whether this person may take the drawer's cash in this gym (an active owner or desk account).
create or replace function drawer_taker_ok(p_gym uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_user is not null and exists (select 1 from gym_roles r where r.gym_id = p_gym and r.user_id = p_user
                                          and r.role in ('admin', 'staff') and r.status = 'active');
$$;
revoke all on function drawer_taker_ok(uuid, uuid) from public, anon, authenticated;

create or replace function set_drawer_settings(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id();
  s gym_settings;
  v_mode text;
  v_float numeric;
  v_to uuid;
begin
  if storage_role_here() is distinct from 'admin' or not gym_writable() then
    raise exception 'Only the gym owner sets what happens to the drawer.' using errcode = '42501';
  end if;
  select * into s from gym_settings where gym_id = v_gym;
  if s.gym_id is null then raise exception 'This gym has no settings yet.'; end if;
  v_mode := coalesce(p->>'after_close', s.drawer_after_close);
  v_float := coalesce((p->>'float')::numeric, s.drawer_float);
  v_to := case when p ? 'hand_to' then nullif(p->>'hand_to', '')::uuid else s.drawer_hand_to end;
  if v_mode not in ('keep', 'float', 'empty') then raise exception 'Pick keep, a change fund, or empty.'; end if;
  if v_float < 0 or v_float > 1000000 then raise exception 'Type a change fund between ₱0 and ₱1,000,000.'; end if;
  if v_to is not null and not drawer_taker_ok(v_gym, v_to) then
    raise exception 'The cash can only go to an active owner or front desk account.';
  end if;
  if v_mode <> 'keep' and v_to is null then raise exception 'Pick who takes the cash.'; end if;
  update gym_settings set drawer_after_close = v_mode, drawer_float = v_float, drawer_hand_to = v_to where gym_id = v_gym;
  perform log_activity('cash.rule', 'gym_settings', null, null,
    case v_mode when 'keep' then 'After a close, the cash stays in the drawer'
      when 'float' then 'After a close, ₱' || to_char(v_float, 'FM999,999,990.00') || ' stays as the change fund and the rest goes to ' || coalesce(display_name_of(v_to), 'someone')
      else 'After a close, all the cash goes to ' || coalesce(display_name_of(v_to), 'someone') end,
    jsonb_build_object('after_close', v_mode, 'float', v_float, 'hand_to', v_to), v_gym);
end;
$$;
revoke all on function set_drawer_settings(jsonb) from public, anon;
grant execute on function set_drawer_settings(jsonb) to authenticated;

-- ---- the hand over itself (internal, called by close_cash_day after a counted close) ----------------------------
create or replace function drawer_hand_over(p_gym uuid, p_day date, p_counted numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  s gym_settings;
  v_amt numeric;
  v_id uuid;
  v_who text;
begin
  select * into s from gym_settings where gym_id = p_gym;
  if s.gym_id is null or s.drawer_after_close = 'keep' or p_counted is null then return 0; end if;
  if not drawer_taker_ok(p_gym, s.drawer_hand_to) then
    perform log_activity('cash.auto_hand_over', 'cash_outs', null, null,
      'Nothing was handed over automatically after the close of ' || to_char(p_day, 'Mon FMDD') || ': the person picked in Settings can no longer take the cash',
      jsonb_build_object('day', p_day), p_gym);
    return 0;
  end if;
  v_amt := case s.drawer_after_close when 'float' then greatest(p_counted - s.drawer_float, 0) else greatest(p_counted, 0) end;
  if v_amt <= 0 then return 0; end if;
  insert into cash_outs (gym_id, day, kind, amount, taken_by, note, recorded_by, auto)
  values (p_gym, p_day, 'handed_over', v_amt, s.drawer_hand_to,
          case s.drawer_after_close when 'float'
            then 'Automatic after the close: ₱' || to_char(s.drawer_float, 'FM999,999,990.00') || ' stays as the change fund'
            else 'Automatic after the close: the drawer is emptied' end,
          auth.uid(), true)
  returning id into v_id;
  v_who := display_name_of(s.drawer_hand_to);
  perform log_activity('cash.handed_over', 'cash_outs', v_id, null,
    '₱' || to_char(v_amt, 'FM999,999,990.00') || ' handed to ' || coalesce(v_who, 'someone') || ' automatically after the close of ' || to_char(p_day, 'Mon FMDD'),
    jsonb_build_object('amount', v_amt, 'kind', 'handed_over', 'taken_by', s.drawer_hand_to, 'auto', true), p_gym);
  return v_amt;
end;
$$;
revoke all on function drawer_hand_over(uuid, date, numeric) from public, anon, authenticated;

-- ---- closing a day: 0271's close_cash_day, plus the hand over ----------------------------------------------------
create or replace function close_cash_day(p_day date, p_counted numeric, p_note text default null)
returns cash_closeouts
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id();
  v_open numeric;
  m record;
  v_expected numeric;
  existing cash_closeouts;
  result cash_closeouts;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null or not is_front_desk() or not staff_may('payments') then
    raise exception 'Only the front desk can close the cash drawer' using errcode = '42501';
  end if;
  if not gym_writable(v_gym) then
    raise exception 'This gym is read-only right now, so the drawer cannot be closed.';
  end if;
  if p_counted is null or p_counted < 0 then
    raise exception 'Type the amount counted in the drawer';
  end if;
  if p_day > (now() at time zone 'Asia/Manila')::date then
    raise exception 'That day has not happened yet';
  end if;
  select * into existing from cash_closeouts where gym_id = v_gym and day = p_day;
  if existing.day is not null and not existing.auto then
    if coalesce(get_my_role()::text, '') <> 'admin' then
      raise exception 'This day is already closed. Only an admin can redo it.';
    end if;
    if v_note is null then
      raise exception 'Redoing a close needs a note saying why';
    end if;
  end if;
  -- 0318: a redo hands over from the new count, so the last automatic hand over of this day is undone first
  -- (before the expected amount is worked out, which it would otherwise lower).
  update cash_outs set voided_at = now(), voided_by = auth.uid(), void_reason = 'The close was redone, so the hand over was worked out again'
   where gym_id = v_gym and day = p_day and auto and voided_at is null;
  v_open := cash_opening(v_gym, p_day);
  select * into m from cash_moves(v_gym, p_day, p_day);
  v_expected := v_open + m.cash_in - m.refunds_out - m.handed_over - m.paid_out;
  if p_counted <> v_expected and v_note is null then
    raise exception 'The count is off by %. Add a note saying why before closing.', abs(p_counted - v_expected);
  end if;
  if existing.day is not null then
    update cash_closeouts
       set expected = v_expected, counted = p_counted, payment_count = m.payment_count,
           refunds_out = m.refunds_out, handed_over = m.handed_over, paid_out = m.paid_out,
           opening = v_open, carried = p_counted, auto = false,
           note = v_note, closed_by = auth.uid(), closed_at = now(),
           previous = jsonb_build_object('counted', existing.counted, 'expected', existing.expected,
                                         'note', existing.note, 'closed_by', existing.closed_by,
                                         'closed_at', existing.closed_at, 'auto', existing.auto)
     where gym_id = v_gym and day = p_day
     returning * into result;
  else
    insert into cash_closeouts (gym_id, day, expected, counted, payment_count, refunds_out, handed_over, paid_out,
                                opening, carried, auto, note, closed_by)
    values (v_gym, p_day, v_expected, p_counted, m.payment_count, m.refunds_out, m.handed_over, m.paid_out,
            v_open, p_counted, false, v_note, auth.uid())
    returning * into result;
  end if;
  perform log_activity('cash.close', 'cash_closeouts', null, null,
    'Closed the drawer for ' || to_char(p_day, 'Mon FMDD') || ': counted ₱' || to_char(p_counted, 'FM999,999,990.00')
      || case when p_counted = v_expected then ', matches' else ', expected ₱' || to_char(v_expected, 'FM999,999,990.00') end,
    jsonb_build_object('day', p_day, 'counted', p_counted, 'expected', v_expected), v_gym);
  perform drawer_hand_over(v_gym, p_day, p_counted);
  return result;
end;
$$;
revoke all on function close_cash_day(date, numeric, text) from public, anon;
grant execute on function close_cash_day(date, numeric, text) to authenticated;

-- ---- the day's summary: 0271's, plus what was handed over automatically after the close --------------------------
drop function if exists cash_day_summary(date);
create function cash_day_summary(p_day date)
returns table (day date, opening numeric, cash_in numeric, refunds_out numeric, handed_over numeric, paid_out numeric,
               expected numeric, payment_count integer, closed boolean, auto boolean, counted numeric, difference numeric,
               note text, closed_by_name text, closed_at timestamptz, auto_handed numeric, auto_hand_to text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id();
  v_open numeric;
  m record;
begin
  if auth.uid() is null or not is_front_desk() or not staff_may('payments') then
    raise exception 'Only the front desk can see the cash drawer' using errcode = '42501';
  end if;
  v_open := cash_opening(v_gym, p_day);
  select * into m from cash_moves(v_gym, p_day, p_day);
  return query
  select p_day, v_open, m.cash_in, m.refunds_out, m.handed_over, m.paid_out,
         v_open + m.cash_in - m.refunds_out - m.handed_over - m.paid_out, m.payment_count,
         c.day is not null, coalesce(c.auto, false), c.counted, c.difference, c.note,
         nullif(trim(coalesce(pr.first_name, '') || ' ' || coalesce(pr.last_name, '')), ''), c.closed_at,
         coalesce((select sum(o.amount) from cash_outs o where o.gym_id = v_gym and o.day = p_day and o.auto and o.voided_at is null), 0)::numeric,
         (select display_name_of(o.taken_by) from cash_outs o where o.gym_id = v_gym and o.day = p_day and o.auto and o.voided_at is null
           order by o.created_at desc limit 1)
    from (select 1) one
    left join cash_closeouts c on c.gym_id = v_gym and c.day = p_day
    left join profiles pr on pr.id = c.closed_by;
end;
$$;
revoke all on function cash_day_summary(date) from public, anon;
grant execute on function cash_day_summary(date) to authenticated;

create or replace function migration_0318_applied() returns boolean
language sql immutable as $marker$ select true $marker$;
revoke all on function migration_0318_applied() from public, anon;
grant execute on function migration_0318_applied() to authenticated;
comment on function migration_0318_applied() is
  'Marker for scripts/probe-migrations.py. Delete only alongside the probe entry.';
