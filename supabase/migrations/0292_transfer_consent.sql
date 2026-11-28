-- ============================================================================
-- 0292: the receiver of a membership transfer accepts first (owner's setting, 2026-11-29)
-- ============================================================================
-- The owner chose (after 0291 went live): a person should not be handed days, or have days added
-- to their own plan, without saying yes. gym_settings.transfer_consent:
--   ask   (default) the receiver accepts or declines on their transfer page; nobody can approve
--         before they accept; their no closes the request and the giver is told
--   none  0291's behaviour: the receiver is told once it is done
-- When the member named someone new, the desk's Approve links the account and asks them.
-- 0291's functions are repeated below with only these changes (open_membership_transfers gains a
-- column, so it is dropped first).
-- ============================================================================

alter table gym_settings
  add column if not exists transfer_consent text not null default 'ask' check (transfer_consent in ('ask', 'none'));
alter table membership_transfers add column if not exists receiver_ok_at timestamptz;

create or replace function transfer_consent_mode(p_gym uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select transfer_consent from gym_settings where gym_id = p_gym), 'ask');
$$;
revoke all on function transfer_consent_mode(uuid) from public, anon, authenticated;

-- Tell the receiver (consent 'ask'): they answer on their transfer page.
create or replace function transfer_ask_receiver(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare t membership_transfers; v_days int;
begin
  select * into t from membership_transfers where id = p_id;
  if t.receiver_id is null or transfer_consent_mode(t.gym_id) <> 'ask' then return; end if;
  select greatest(expiry_date - manila_today(), 0) into v_days from memberships where id = t.membership_id;
  perform notify_once(t.receiver_id, 'system', 'Someone wants to give you their membership',
    display_name_of(t.member_id) || ' wants to give you ' || v_days || ' days' ||
      case when t.with_package then ' and their coaching package' else '' end || '. Accept or decline.',
    '/member/transfer', 'transfer-ask:' || p_id || ':' || t.receiver_id, t.gym_id);
end;
$$;
revoke all on function transfer_ask_receiver(uuid) from public, anon, authenticated;

create or replace function answer_membership_transfer(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t membership_transfers; v_me uuid := auth.uid();
begin
  select * into t from membership_transfers where id = p_id and gym_id = current_gym_id() and status = 'open' for update;
  if t.id is null or t.receiver_id is distinct from v_me then raise exception 'That offer is not yours to answer.' using errcode = '42501'; end if;
  if t.receiver_ok_at is not null then raise exception 'You already accepted. The desk decides next.'; end if;
  if coalesce(p_accept, false) then
    update membership_transfers set receiver_ok_at = now() where id = p_id;
    perform notify_once(r.user_id, 'system', 'Transfer accepted',
        display_name_of(v_me) || ' accepted ' || display_name_of(t.member_id) || '''s transfer. It is yours to decide.',
        '/members', 'transfer-ok:' || p_id, t.gym_id)
      from gym_roles r join gym_settings s on s.gym_id = r.gym_id
     where r.gym_id = t.gym_id and r.status = 'active'
       and r.role::text in (case when s.transfer_approver = 'owner' then 'admin' else 'staff' end, 'admin');
  else
    update membership_transfers set status = 'declined', closed_at = now(), closed_by = v_me,
           close_note = display_name_of(v_me) || ' said no.' where id = p_id;
    perform notify_once(t.member_id, 'system', 'Transfer request closed', display_name_of(v_me) || ' said no to your transfer.',
      '/member/transfer', 'transfer-no:' || p_id, t.gym_id);
  end if;
end;
$$;
revoke all on function answer_membership_transfer(uuid, boolean) from public, anon;
grant execute on function answer_membership_transfer(uuid, boolean) to authenticated;

drop function if exists open_membership_transfers();

create or replace function membership_transfer_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'mode', s.transfer_mode, 'receiver', s.transfer_receiver, 'has_plan', s.transfer_has_plan,
    'plan_ids', to_jsonb(s.transfer_plan_ids), 'min_days', s.transfer_min_days, 'max_times', s.transfer_max_times,
    'fee', s.transfer_fee, 'fee_reason', s.transfer_fee_reason, 'approver', s.transfer_approver, 'coach', s.transfer_coach,
    'consent', s.transfer_consent)
    from gym_settings s
   where s.gym_id = current_gym_id() and role_in_gym(current_gym_id()) is not null;
$$;
revoke all on function membership_transfer_settings() from public, anon;
grant execute on function membership_transfer_settings() to authenticated;

create or replace function set_membership_transfer_settings(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id();
begin
  if storage_role_here() is distinct from 'admin' or not gym_writable() then
    raise exception 'Only the gym owner sets the transfer rules.' using errcode = '42501';
  end if;
  update gym_settings set
    transfer_mode = coalesce(p->>'mode', transfer_mode),
    transfer_receiver = coalesce(p->>'receiver', transfer_receiver),
    transfer_has_plan = coalesce(p->>'has_plan', transfer_has_plan),
    transfer_plan_ids = case when p ? 'plan_ids' then
        (select array_agg(x::uuid) from jsonb_array_elements_text(case when jsonb_typeof(p->'plan_ids') = 'array' then p->'plan_ids' else '[]' end) x
          where exists (select 1 from membership_plans mp where mp.id = x::uuid and mp.gym_id = v_gym))
      else transfer_plan_ids end,
    transfer_min_days = coalesce((p->>'min_days')::int, transfer_min_days),
    transfer_max_times = coalesce((p->>'max_times')::int, transfer_max_times),
    transfer_fee = coalesce((p->>'fee')::numeric, transfer_fee),
    transfer_fee_reason = case when p ? 'fee_reason' then nullif(btrim(coalesce(p->>'fee_reason', '')), '') else transfer_fee_reason end,
    transfer_approver = coalesce(p->>'approver', transfer_approver),
    transfer_coach = coalesce(p->>'coach', transfer_coach),
    transfer_consent = coalesce(p->>'consent', transfer_consent)
   where gym_id = v_gym;
  if not found then raise exception 'This gym has no settings yet.'; end if;
end;
$$;
revoke all on function set_membership_transfer_settings(jsonb) from public, anon;
grant execute on function set_membership_transfer_settings(jsonb) to authenticated;

create or replace function my_transfer_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m memberships := my_running_membership(); r membership_transfers; v_coach jsonb;
begin
  select * into r from membership_transfers where member_id = auth.uid() and gym_id = current_gym_id() order by created_at desc limit 1;
  select jsonb_build_object('coach', display_name_of(c.trainer_id), 'ends_on', c.ends_on) into v_coach
    from coachings c where c.member_id = auth.uid() and c.gym_id = current_gym_id() and c.status = 'active' limit 1;
  return jsonb_build_object(
    'rules', membership_transfer_settings(),
    'days_left', case when m.id is not null then greatest(m.expiry_date - manila_today(), 0) end,
    'block', transfer_block(m.id),
    'package', v_coach,
    'request', case when r.id is not null then jsonb_build_object('id', r.id, 'status', r.status, 'reason', r.reason,
       'receiver', coalesce(display_name_of(r.receiver_id), r.receiver_label), 'with_package', r.with_package,
       'created_at', r.created_at, 'closed_at', r.closed_at, 'close_note', r.close_note, 'days_moved', r.days_moved,
       'receiver_ok', r.receiver_ok_at is not null or transfer_consent_mode(r.gym_id) = 'none') end,
    -- Someone wants to give the caller their days, and the gym asks the receiver first.
    'incoming', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'from', display_name_of(t.member_id),
         'days_left', greatest(m2.expiry_date - manila_today(), 0), 'plan', mp.name, 'with_package', t.with_package,
         'coach', case when t.with_package then (select display_name_of(c.trainer_id) from coachings c
                    where c.member_id = t.member_id and c.gym_id = t.gym_id and c.status = 'active' limit 1) end,
         'created_at', t.created_at) order by t.created_at)
       from membership_transfers t join memberships m2 on m2.id = t.membership_id left join membership_plans mp on mp.id = m2.plan_id
      where t.receiver_id = auth.uid() and t.gym_id = current_gym_id() and t.status = 'open' and t.receiver_ok_at is null
        and transfer_consent_mode(t.gym_id) = 'ask'), '[]'::jsonb));
end;
$$;
revoke all on function my_transfer_state() from public, anon;
grant execute on function my_transfer_state() to authenticated;

create or replace function request_membership_transfer(p_receiver text, p_reason text, p_with_package boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid(); v_gym uuid := current_gym_id();
  m memberships := my_running_membership(); s gym_settings;
  v_block text; v_who text := btrim(coalesce(p_receiver, '')); v_to uuid; v_digits text; v_id uuid;
begin
  if v_me is null then raise exception 'Sign in first.'; end if;
  if role_in_gym(v_gym) is distinct from 'member' then raise exception 'Only members can transfer a membership.' using errcode = '42501'; end if;
  v_block := transfer_block(m.id);
  if v_block is not null then raise exception '%', v_block; end if;
  if coalesce(btrim(p_reason), '') = '' or length(btrim(p_reason)) > 280 then raise exception 'Say why in a few words.'; end if;
  if v_who = '' or length(v_who) > 80 then raise exception 'Type the username or phone number of the person.'; end if;
  select * into s from gym_settings where gym_id = v_gym;

  v_digits := right(regexp_replace(v_who, '\D', '', 'g'), 10);
  select r.user_id into v_to
    from gym_roles r join profiles p on p.id = r.user_id
   where r.gym_id = v_gym and r.role = 'member' and r.status = 'active'
     and (lower(p.username) = lower(ltrim(v_who, '@'))
          or (length(v_digits) = 10 and right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 10) = v_digits))
   limit 1;
  if v_to = v_me then raise exception 'That is you.'; end if;
  if v_to is null and s.transfer_receiver = 'members' then
    raise exception 'No member of this gym has that username or phone number.';
  end if;
  if p_with_package and (s.transfer_mode <> 'days_package'
       or not exists (select 1 from coachings where member_id = v_me and gym_id = v_gym and status = 'active')) then
    raise exception 'There is no coaching package to transfer.';
  end if;

  update membership_transfers set status = 'withdrawn', closed_at = now(), closed_by = v_me, close_note = 'Replaced by a new request'
   where member_id = v_me and gym_id = v_gym and status = 'open';
  insert into membership_transfers (gym_id, member_id, membership_id, receiver_id, receiver_label, reason, with_package)
  values (v_gym, v_me, m.id, v_to, case when v_to is null then v_who end, btrim(p_reason), coalesce(p_with_package, false))
  returning id into v_id;
  perform transfer_ask_receiver(v_id);

  perform notify_once(r.user_id, 'system', 'Transfer request',
      display_name_of(v_me) || ' asks to transfer their membership to ' || coalesce(display_name_of(v_to), v_who) || ': ' || btrim(p_reason),
      '/members', 'transfer-request:' || v_id, v_gym)
    from gym_roles r
   where r.gym_id = v_gym and r.status = 'active'
     and r.role::text in (case when s.transfer_approver = 'owner' then 'admin' else 'staff' end, 'admin');
  return jsonb_build_object('id', v_id, 'receiver', coalesce(display_name_of(v_to), v_who), 'found', v_to is not null);
end;
$$;
revoke all on function request_membership_transfer(text, text, boolean) from public, anon;
grant execute on function request_membership_transfer(text, text, boolean) to authenticated;

create or replace function open_membership_transfers() returns table (
  id uuid, member_id uuid, member_name text, receiver_id uuid, receiver_name text, receiver_label text,
  reason text, with_package boolean, created_at timestamptz, plan_name text, expiry_date date, days_left int, block text,
  coach_name text, waiting boolean)
language sql stable security definer set search_path = public as $$
  select t.id, t.member_id, display_name_of(t.member_id), t.receiver_id, display_name_of(t.receiver_id), t.receiver_label,
         t.reason, t.with_package, t.created_at, mp.name, m.expiry_date, greatest(m.expiry_date - manila_today(), 0),
         transfer_block(m.id),
         (select display_name_of(c.trainer_id) from coachings c where c.member_id = t.member_id and c.gym_id = t.gym_id and c.status = 'active' limit 1),
         t.receiver_id is not null and t.receiver_ok_at is null and transfer_consent_mode(t.gym_id) = 'ask'
    from membership_transfers t
    join memberships m on m.id = t.membership_id
    left join membership_plans mp on mp.id = m.plan_id
   where t.gym_id = current_gym_id() and t.status = 'open' and storage_role_here() in ('admin', 'staff')
   order by t.created_at;
$$;
revoke all on function open_membership_transfers() from public, anon;
grant execute on function open_membership_transfers() to authenticated;

create or replace function approve_membership_transfer(p_id uuid, p_receiver uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id(); t membership_transfers; s gym_settings; m memberships; theirs memberships;
  v_block text; v_to uuid; v_days int; v_new uuid; v_pay uuid; c coachings; v_coach uuid; v_giver text; v_taker text;
begin
  if not may_decide_transfers() then raise exception 'You do not decide transfers at this gym.' using errcode = '42501'; end if;
  select * into t from membership_transfers where id = p_id and gym_id = v_gym and status = 'open' for update;
  if t.id is null then raise exception 'That request is not open.'; end if;
  select * into s from gym_settings where gym_id = v_gym;
  select * into m from memberships where id = t.membership_id for update;
  v_block := transfer_block(m.id);
  if v_block is not null then raise exception 'It cannot be transferred now: %', v_block; end if;

  v_to := coalesce(t.receiver_id, p_receiver);
  if v_to is null then raise exception 'Pick the person''s account first. Add them as a member if they are new.'; end if;
  if v_to = t.member_id then raise exception 'The receiver is the member asking.'; end if;
  if role_in_gym_of(v_gym, v_to) is distinct from 'member' then raise exception 'The receiver is not an active member of this gym.'; end if;
  v_days := m.expiry_date - manila_today();
  v_giver := display_name_of(t.member_id); v_taker := display_name_of(v_to);

  -- The receiver accepts first (the gym's choice, 0292). Someone the desk has just picked is asked now.
  if s.transfer_consent = 'ask' and t.receiver_ok_at is null then
    if t.receiver_id is null then
      update membership_transfers set receiver_id = v_to where id = p_id;
      perform transfer_ask_receiver(p_id);
      return jsonb_build_object('waiting', true, 'receiver', v_taker);
    end if;
    raise exception 'Waiting for % to accept in the app.', v_taker;
  end if;

  -- The receiver's own running membership: refused, or (the gym's choice) the days added to the same plan.
  select * into theirs from memberships where member_id = v_to and gym_id = v_gym and status in ('active', 'frozen')
   order by expiry_date desc nulls last limit 1 for update;
  if theirs.id is not null and (s.transfer_has_plan = 'refuse' or theirs.status <> 'active' or theirs.plan_id <> m.plan_id
       or theirs.never_expires or theirs.expiry_date is null) then
    raise exception '% already has a membership running%.', v_taker,
      case when s.transfer_has_plan = 'add_days' then ' on another plan (or frozen). Days are added only to the same running plan' else '' end;
  end if;

  -- The package: checked before anything changes.
  if t.with_package then
    if s.transfer_mode <> 'days_package' then raise exception 'This gym transfers days only now.'; end if;
    select * into c from coachings where member_id = t.member_id and gym_id = v_gym and status = 'active' for update;
    if c.id is null then raise exception 'The coaching package has ended.'; end if;
    if c.ends_on is null or c.ends_on <= manila_today() + 1 then raise exception 'The coaching package ends too soon to move.'; end if;
    if exists (select 1 from coachings where member_id = v_to and gym_id = v_gym
                 and status in ('invited', 'requested', 'awaiting_payment', 'payment_sent', 'active')) then
      raise exception '% already has a coach or a coaching request.', v_taker;
    end if;
  end if;

  -- 1. the giver's days end today.
  insert into membership_events (membership_id, member_id, kind, reason, gym_id)
  values (m.id, t.member_id, 'transfer', left('Transferred to ' || v_taker || ': ' || t.reason, 500), v_gym);
  update memberships set status = 'cancelled', frozen_at = null where id = m.id;

  -- 2. the receiver's days.
  if theirs.id is not null then
    update memberships set expiry_date = expiry_date + v_days, transfer_count = greatest(transfer_count, m.transfer_count + 1)
     where id = theirs.id;
    v_new := theirs.id;
  else
    insert into memberships (member_id, gym_id, plan_id, status, start_date, expiry_date, never_expires, transfer_count)
    values (v_to, v_gym, m.plan_id, 'active', manila_today(), manila_today() + v_days, false, m.transfer_count + 1)
    returning id into v_new;
  end if;

  -- 3. the fee, once, as cash, without points or a referral reward.
  if s.transfer_fee > 0 then
    perform set_config('cf.transfer_fee', 'on', true);
    insert into payments (member_id, amount, method, status, paid_on, notes, recorded_by, gym_id)
    values (t.member_id, s.transfer_fee, 'cash', 'completed', manila_today(),
            left('Membership transfer fee' || coalesce(': ' || s.transfer_fee_reason, '') || ' (to ' || v_taker || ')', 500), auth.uid(), v_gym)
    returning id into v_pay;
    perform set_config('cf.transfer_fee', '', true);
  end if;

  -- 4. the package: the giver's ends today, the receiver's runs to the same end date with the same coach.
  if t.with_package then
    update coachings set status = 'ended', ended_at = now(), updated_at = now(),
           end_reason = left('Transferred to ' || v_taker, 200),
           ends_on = greatest(manila_today(), starts_on + 1)
     where id = c.id;
    delete from coaching_standins where coaching_id = c.id and starts_on > manila_today();
    update coaching_standins set ends_on = manila_today() where coaching_id = c.id and ends_on > manila_today();
    insert into coachings (gym_id, member_id, trainer_id, kind, months, status, fee_mode, price, started_by, transferred_from, transfer_ends_on)
    values (v_gym, v_to, c.trainer_id, 'pt', c.months, 'requested', c.fee_mode, 0, 'desk', c.id, c.ends_on)
    returning id into v_coach;
    if s.transfer_coach = 'direct' then
      perform coaching_activate(v_coach);
    else
      perform notify_once(c.trainer_id, 'booking', 'A package moves to a new trainee',
        v_giver || '''s package with you moves to ' || v_taker || ' until ' || to_char(c.ends_on, 'Mon DD, YYYY') || '. Accept or decline.',
        '/trainer/coaching', 'coaching:transfer:' || v_coach, v_gym);
    end if;
  end if;

  update membership_transfers set status = 'granted', closed_at = now(), closed_by = auth.uid(), receiver_id = v_to,
         days_moved = v_days, fee = nullif(s.transfer_fee, 0), new_membership_id = v_new, new_coaching_id = v_coach
   where id = p_id;

  perform notify_once(t.member_id, 'system', 'Your membership was transferred',
    v_days || ' days moved to ' || v_taker || '.', '/member/membership', 'transfer-done:' || p_id, v_gym);
  perform notify_once(v_to, 'system', 'You received a membership',
    v_giver || ' gave you ' || v_days || ' days' || case when t.with_package then ' and their coaching package' else '' end || '.',
    '/member/membership', 'transfer-got:' || p_id, v_gym);
  return jsonb_build_object('days', v_days, 'membership_id', v_new, 'payment_id', v_pay, 'coaching_id', v_coach);
end;
$$;
revoke all on function approve_membership_transfer(uuid, uuid) from public, anon;
grant execute on function approve_membership_transfer(uuid, uuid) to authenticated;

create or replace function migration_0292_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0292_applied() to anon, authenticated;
