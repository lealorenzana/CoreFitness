-- 0308: coaching package rules and cancellations (owner, 2026-12-04).
--
-- Bugs found by the booking audit, fixed here:
--   1. A coach's invitation skipped the gym's package approval. The member accepting went straight to payment or
--      to active even when the owner set "The desk decides" or "Coach, then desk". Now an accepted invitation waits
--      for the desk under those settings (the coach's offer counts as the coach's yes).
--   2. Under "Included in the plan", a coach could invite a member whose plan has no 1-on-1 and the package started
--      free. Accepting now checks the plan, as asking already did.
--   3. Under "Paid to the coach", an invitation with no price started a free package. The coach must name a price.
--   4. A gym whose styles leave out coaching packages still took package requests and invitations.
--   5. A member ended a PAID package at once, with no reason and no refund review; a coach could end any package.
--      Now: before payment the member cancels at once with a reason from the gym's list; once paid the member
--      asks, the owner or desk reviews, and an approved cancel records the refund (the gym hands it back, or the
--      coach does when the member paid the coach, and the coach confirms it was returned).
--   6. The desk reassigning a session kept the old coach's yes, so a session the new coach never accepted could be
--      confirmed. Reassigning now asks the new coach again where the gym has the coach decide.
-- New setting (owner): "Members on a package can also book single sessions". Off (the default) means a member with
-- an active package books 1-on-1 only with their package coach or that coach's stand-in, enforced here.
-- Apply by hand, one migration at a time. Additive: no data is removed.
begin;
set local lock_timeout = '5s';

-- ---- 1. the setting ---------------------------------------------------------------------------------------------
alter table gym_settings add column if not exists package_single_sessions boolean not null default false;

create or replace function package_single_sessions() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select package_single_sessions from gym_settings where gym_id = current_gym_id()), false);
$$;
revoke all on function package_single_sessions() from public, anon;
grant execute on function package_single_sessions() to authenticated;

create or replace function set_package_single_sessions(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if get_my_role() is distinct from 'admin' then
    raise exception 'Only the gym owner can change how coaching works.' using errcode = '42501';
  end if;
  update gym_settings set package_single_sessions = coalesce(p_on, false) where gym_id = acting_gym_id();
  if not found then raise exception 'This gym has no settings yet.'; end if;
end;
$$;
revoke all on function set_package_single_sessions(boolean) from public, anon;
grant execute on function set_package_single_sessions(boolean) to authenticated;

-- A member's own 1-on-1 request while a package runs: their coach or stand-in only, unless the gym allows more.
-- The desk, coaches and definer writes keep booking as before.
create or replace function trg_pt_package_coach_only() returns trigger
language plpgsql security definer set search_path = public as $$
declare c coachings; v_day date;
begin
  if auth.uid() is null or auth.uid() is distinct from new.member_id
     or role_in_gym(new.gym_id) is distinct from 'member' then
    return new;
  end if;
  if coalesce((select package_single_sessions from gym_settings where gym_id = new.gym_id), false) then
    return new;
  end if;
  select * into c from coachings
   where gym_id = new.gym_id and member_id = new.member_id and status = 'active' and kind = 'pt'
   order by created_at desc limit 1;
  if c.id is null or new.trainer_id = c.trainer_id then return new; end if;
  v_day := (new.starts_at at time zone 'Asia/Manila')::date;
  if exists (select 1 from coaching_standins s where s.coaching_id = c.id and s.trainer_id = new.trainer_id
               and v_day between s.starts_on and s.ends_on) then
    return new;
  end if;
  raise exception 'While your package with % runs, you book sessions with them or their stand-in.',
    display_name_of(c.trainer_id) using errcode = '42501';
end;
$$;
revoke all on function trg_pt_package_coach_only() from public, anon, authenticated;
drop trigger if exists a1_pt_package_coach_only on pt_sessions;
create trigger a1_pt_package_coach_only before insert on pt_sessions
  for each row execute function trg_pt_package_coach_only();

-- ---- 2. packages only where the gym offers them -------------------------------------------------------------
create or replace function coaching_packages_offered(p_gym uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select gs.gym_styles is null or 'coaching_packages' = any(gs.gym_styles)
                     from gym_settings gs where gs.gym_id = p_gym), true);
$$;
revoke all on function coaching_packages_offered(uuid) from public, anon, authenticated;

create or replace function request_coaching(p_trainer uuid, p_kind text, p_months integer, p_code text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_me uuid := auth.uid(); v_gym uuid := current_gym_id(); s record; v_id uuid; v_room uuid;
        m record; p record; v_trainer uuid := p_trainer;
begin
  if v_me is null or role_in_gym(v_gym) is distinct from 'member' then
    raise exception 'Only a member asks for a coach.' using errcode = '42501';
  end if;
  if not coaching_packages_offered(v_gym) then
    raise exception 'This gym does not offer coaching packages.';
  end if;
  select * into s from coaching_settings(v_gym);
  if p_kind = 'pt' and not ('pick_pt' = any(s.modes)) then
    raise exception 'This gym assigns coaches at the desk. Ask there.';
  end if;
  if p_kind = 'group' and not ('pick_group' = any(s.modes)) then
    raise exception 'This gym does not run coaching groups that members start.';
  end if;
  if p_kind not in ('pt', 'group') then raise exception 'Choose 1-on-1 or a group.'; end if;
  if not (p_months = any(s.lengths)) then
    raise exception 'This gym offers % month terms.', array_to_string(s.lengths, ', ');
  end if;
  if p_kind = 'group' and nullif(btrim(p_code), '') is not null then
    select r.id, r.trainer_id into v_room, v_trainer from rooms r
     where r.gym_id = v_gym and r.kind = 'group' and r.join_code = upper(btrim(p_code)) and r.archived_at is null
       and exists (select 1 from coachings c where c.room_id = r.id and c.status = 'active');
    if v_room is null then raise exception 'No coaching group has that code.'; end if;
  end if;
  perform coaching_check_trainer(v_gym, v_trainer);
  if s.fee_mode = 'included' then
    perform act_as_gym(v_gym);
    select * into m from current_membership_of(v_me);
    select * into p from membership_plans where id = m.plan_id;
    if m is null or not membership_is_usable(m.status, m.expiry_date, m.never_expires) or p is null or not p.can_book_pt then
      raise exception 'Your plan does not include a coach. Ask the front desk about one that does.';
    end if;
  end if;
  if s.fee_mode = 'gym_priced' and coaching_price_for(v_gym, p_kind, p_months) is null then
    raise exception 'The gym has not priced a % month term yet. Ask at the front desk.', p_months;
  end if;
  insert into coachings (gym_id, member_id, trainer_id, kind, room_id, months, status, fee_mode, price, started_by)
  values (v_gym, v_me, v_trainer, p_kind, v_room, p_months, 'requested', s.fee_mode,
          coaching_price_for(v_gym, p_kind, p_months), 'member')
  returning id into v_id;
  perform notify_once(v_trainer, 'booking', 'Coaching request',
    display_name_of(v_me) || ' asked you to coach them' || case when p_kind = 'group' then ' in your group' else '' end ||
      ' for ' || p_months || ' month' || case when p_months = 1 then '' else 's' end || '.',
    '/trainer/coaching', 'coaching:req:' || v_id, v_gym);
  return v_id;
exception when unique_violation then
  raise exception 'You already have a coach, or a request waiting. End or cancel that one first.';
end;
$$;

create or replace function invite_coaching(p_member uuid, p_months integer, p_price numeric default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_me uuid := auth.uid(); s record; v_id uuid;
begin
  if role_in_gym(v_gym) is distinct from 'trainer' then raise exception 'Only a coach sends an invitation.' using errcode = '42501'; end if;
  if not coaching_packages_offered(v_gym) then raise exception 'This gym does not offer coaching packages.'; end if;
  select * into s from coaching_settings(v_gym);
  if not ('coach_invites' = any(s.modes)) then raise exception 'This gym does not let coaches invite trainees.'; end if;
  if not (p_months = any(s.lengths)) then raise exception 'This gym offers % month terms.', array_to_string(s.lengths, ', '); end if;
  if role_in_gym_of(v_gym, p_member) is distinct from 'member' then raise exception 'That person is not a member here.'; end if;
  if s.fee_mode = 'trainer_direct' and (p_price is null or p_price < 0) then
    raise exception 'Say what you charge for the % months (₱0 if nothing).', p_months;
  end if;
  insert into coachings (gym_id, member_id, trainer_id, kind, months, status, fee_mode, price, started_by)
  values (v_gym, p_member, v_me, 'pt', p_months, 'invited', s.fee_mode,
          case when s.fee_mode = 'trainer_direct' then p_price else coaching_price_for(v_gym, 'pt', p_months) end, 'coach')
  returning id into v_id;
  perform notify_once(p_member, 'booking', 'A coach invited you',
    display_name_of(v_me) || ' offered to coach you for ' || p_months || ' month' ||
      case when p_months = 1 then '' else 's' end || '.', '/member/coach', 'coaching:inv:' || v_id, v_gym);
  return v_id;
exception when unique_violation then
  raise exception 'That member already has a coach or a request waiting.';
end;
$$;

-- ---- 3. an accepted invitation honours the gym's approval ---------------------------------------------------
create or replace function respond_coaching(p_id uuid, p_accept boolean, p_price numeric default null)
returns text language plpgsql security definer set search_path = public as $$
declare c coachings; v_me uuid := auth.uid(); v_mode text; m record; p record;
begin
  select * into c from coachings where id = p_id and gym_id = current_gym_id() for update;
  if c.id is null then raise exception 'That request is not here any more.'; end if;
  if c.status = 'requested' and c.trainer_id = v_me then
    v_mode := coaching_approval_mode(c.gym_id);
    if v_mode = 'desk' then
      raise exception 'At this gym the front desk decides package requests.' using errcode = '42501';
    end if;
    if c.coach_ok_at is not null then
      raise exception 'You already said yes. The front desk confirms next.';
    end if;
    if not p_accept then
      update coachings set status = 'declined', updated_at = now() where id = p_id;
      perform notify_once(c.member_id, 'booking', 'Coaching request declined',
        display_name_of(v_me) || ' cannot take you on right now. Try another coach.', '/member/coach', 'coaching:no:' || p_id, c.gym_id);
      return 'declined';
    end if;
    if c.fee_mode = 'trainer_direct' then
      if p_price is null or p_price < 0 then raise exception 'Say what you charge for the % months (₱0 if nothing).', c.months; end if;
      update coachings set price = p_price where id = p_id;
    end if;
    if v_mode = 'coach_desk' then
      update coachings set coach_ok_at = now(), updated_at = now() where id = p_id;
      perform coaching_tell_desk(p_id, 'A coach said yes, confirm it',
        display_name_of(v_me) || ' will coach ' || display_name_of(c.member_id) || ' for ' || c.months || ' month'
          || case when c.months = 1 then '' else 's' end || '. Confirm it on Personal training.');
      perform notify_once(c.member_id, 'booking', 'Your coach said yes',
        display_name_of(v_me) || ' said yes. The front desk confirms next.', '/member/coach', 'coaching:coachok:' || p_id, c.gym_id);
      return 'coach_ok';
    end if;
    perform coaching_after_yes(p_id);
    return (select status from coachings where id = p_id);
  elsif c.status = 'invited' and c.member_id = v_me then
    if not p_accept then
      update coachings set status = 'declined', updated_at = now() where id = p_id;
      perform notify_once(c.trainer_id, 'booking', 'Your offer was declined',
        display_name_of(v_me) || ' declined your coaching offer.', '/trainer/packages', 'coaching:invno:' || p_id, c.gym_id);
      return 'declined';
    end if;
    -- Bug 2: an included package needs a plan that includes 1-on-1, whoever started it.
    if c.fee_mode = 'included' then
      perform act_as_gym(c.gym_id);
      select * into m from current_membership_of(v_me);
      select * into p from membership_plans where id = m.plan_id;
      if m is null or not membership_is_usable(m.status, m.expiry_date, m.never_expires) or p is null or not p.can_book_pt then
        raise exception 'Your plan does not include a coach. Ask the front desk about one that does.';
      end if;
    end if;
    -- Bug 1: the coach's offer is the coach's yes; the desk still decides where the owner says so.
    v_mode := coaching_approval_mode(c.gym_id);
    if v_mode in ('desk', 'coach_desk') then
      update coachings set status = 'requested', coach_ok_at = now(), updated_at = now() where id = p_id;
      perform coaching_tell_desk(p_id, 'A coaching offer was accepted, confirm it',
        display_name_of(v_me) || ' accepted ' || display_name_of(c.trainer_id) || '''s offer for ' || c.months || ' month'
          || case when c.months = 1 then '' else 's' end || '. Confirm it on Personal training.');
      perform notify_once(c.trainer_id, 'booking', 'Your offer was accepted',
        display_name_of(v_me) || ' accepted. The front desk confirms next.', '/trainer/packages', 'coaching:invok:' || p_id, c.gym_id);
      return 'requested';
    end if;
    perform coaching_after_yes(p_id);
    return (select status from coachings where id = p_id);
  end if;
  raise exception 'That is not yours to answer.' using errcode = '42501';
end;
$$;

-- ---- 4. who may end a package -------------------------------------------------------------------------------
-- A package is "paid" once money was confirmed for it (paid_at) and it had a price.
create or replace function coaching_is_paid(c coachings) returns boolean
language sql immutable as $$ select c.paid_at is not null and coalesce(c.price, 0) > 0 $$;
revoke all on function coaching_is_paid(coachings) from public, anon, authenticated;

create or replace function end_coaching(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c coachings; v_me uuid := auth.uid(); v_other uuid; v_review boolean := coalesce(current_setting('corefitness.refund_review', true), '') = 'on';
begin
  select * into c from coachings where id = p_id and gym_id = current_gym_id() for update;
  if c.id is null then raise exception 'That coaching is not here.'; end if;
  if not (c.member_id = v_me or c.trainer_id = v_me or is_front_desk()) then
    raise exception 'That is not yours to end.' using errcode = '42501';
  end if;
  if c.status in ('ended', 'declined', 'cancelled') then return; end if;
  if not v_review then
    if is_front_desk() then
      if c.status = 'active' and coaching_is_paid(c) then
        raise exception 'This package was paid. End it with a refund decision on Personal training.';
      end if;
    elsif c.member_id = v_me then
      raise exception 'Cancel it from your package, with a reason. A paid package is reviewed by the gym first.';
    elsif c.status <> 'invited' then
      raise exception 'Ask the front desk to end this package.' using errcode = '42501';
    end if;
  end if;
  update coachings
     set status = case when c.status = 'active' then 'ended' else 'cancelled' end,
         ended_at = now(), end_reason = nullif(btrim(coalesce(p_reason, '')), ''), updated_at = now(),
         ends_on = case when c.status = 'active' then least(coalesce(c.ends_on, manila_today()), greatest(manila_today(), c.starts_on + 1)) else c.ends_on end
   where id = p_id;
  delete from coaching_standins where coaching_id = p_id and starts_on > manila_today();
  update coaching_standins set ends_on = manila_today() where coaching_id = p_id and ends_on > manila_today();
  if c.kind = 'group' and c.room_id is not null then
    delete from room_members where room_id = c.room_id and member_id = c.member_id;
  end if;
  if v_review then return; end if;   -- the review writes its own messages
  v_other := case when v_me = c.member_id then c.trainer_id else c.member_id end;
  perform notify_once(v_other, 'booking', 'Coaching ended',
    display_name_of(v_me) || ' ended the coaching' || coalesce(': ' || nullif(btrim(coalesce(p_reason, '')), ''), '.'),
    case when v_other = c.member_id then '/member/coach' else '/trainer/packages' end, 'coaching:end:' || p_id || ':' || v_other, c.gym_id);
  if is_front_desk() and v_other = c.member_id then
    perform notify_once(c.trainer_id, 'booking', 'Coaching ended',
      'The front desk ended your coaching with ' || display_name_of(c.member_id) || coalesce(': ' || nullif(btrim(coalesce(p_reason, '')), ''), '.'),
      '/trainer/packages', 'coaching:end:' || p_id || ':' || c.trainer_id, c.gym_id);
  end if;
end;
$$;

-- The gym's reason list (cancellation_reasons) is the one sessions use; a reason a member may give.
create or replace function coaching_reason_label(p_gym uuid, p_reason text, p_note text) returns text
language plpgsql stable security definer set search_path = public as $$
declare r cancellation_reasons;
begin
  select * into r from cancellation_reasons
   where gym_id = p_gym and key = p_reason and is_active and applies_to in ('any', 'member');
  if r.key is null then raise exception 'Choose a reason for cancelling.'; end if;
  if r.needs_note and coalesce(btrim(p_note), '') = '' then raise exception 'Please say why, in your own words.'; end if;
  return r.label;
end;
$$;
revoke all on function coaching_reason_label(uuid, text, text) from public, anon, authenticated;

-- Each person on the gym side who decides, told once per event.
create or replace function coaching_tell_desk_once(p_id uuid, p_key text, p_title text, p_message text) returns void
language plpgsql security definer set search_path = public as $$
declare c coachings; u record;
begin
  select * into c from coachings where id = p_id;
  for u in select gr.user_id from gym_roles gr
            where gr.gym_id = c.gym_id and gr.role in ('admin', 'staff') and gr.status = 'active' loop
    perform notify_once(u.user_id, 'booking', p_title, p_message, '/personal-training',
      p_key || ':' || u.user_id, c.gym_id);
  end loop;
end;
$$;
revoke all on function coaching_tell_desk_once(uuid, text, text, text) from public, anon, authenticated;

-- ---- 5. the member cancels before money moved (at once, with a reason) ----------------------------------------
create or replace function member_cancel_coaching(p_id uuid, p_reason text, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare c coachings; v_label text; v_why text;
begin
  select * into c from coachings where id = p_id and gym_id = current_gym_id() and member_id = auth.uid() for update;
  if c.id is null then raise exception 'That is not your coaching package.' using errcode = '42501'; end if;
  if c.status in ('cancelled', 'declined', 'ended') then return c.status; end if;
  if c.status = 'invited' then raise exception 'Decline the offer instead.'; end if;
  if c.status = 'payment_sent' or (c.status = 'active' and coaching_is_paid(c)) then
    raise exception 'This package was paid. Ask to cancel it, and the gym reviews your refund.';
  end if;
  if c.status = 'awaiting_payment' and exists (
       select 1 from paymongo_checkouts
        where gym_id = c.gym_id and member_id = c.member_id and purpose = 'coaching'
          and details->>'coaching_id' = c.id::text and status in ('pending', 'paid')) then
    raise exception 'An online checkout is still open or has been paid. Ask the payment recipient to check it before cancelling.';
  end if;
  v_label := coaching_reason_label(c.gym_id, p_reason, p_note);
  v_why := v_label || coalesce(': ' || nullif(btrim(p_note), ''), '');
  perform set_config('corefitness.refund_review', 'on', true);
  perform end_coaching(p_id, v_why);
  perform set_config('corefitness.refund_review', '', true);
  perform notify_once(c.trainer_id, 'booking',
    case when c.status = 'active' then 'Coaching ended' else 'A package was cancelled' end,
    display_name_of(c.member_id) || case when c.status = 'active' then ' ended their package. ' else ' cancelled their package request. ' end
      || 'Reason: ' || v_why || '.', '/trainer/packages', 'coachcancel:coach:' || p_id, c.gym_id);
  if c.fee_mode = 'gym_priced' or c.coach_ok_at is not null or coaching_approval_mode(c.gym_id) <> 'coach' or c.started_by = 'desk' then
    perform coaching_tell_desk_once(p_id, 'coachcancel:desk:' || p_id, 'A package was cancelled',
      display_name_of(c.member_id) || ' cancelled their package with ' || display_name_of(c.trainer_id) || '. Reason: ' || v_why || '.');
  end if;
  return (select status from coachings where id = p_id);
end;
$$;
revoke all on function member_cancel_coaching(uuid, text, text) from public, anon;
grant execute on function member_cancel_coaching(uuid, text, text) to authenticated;

-- ---- 6. a paid package: the member asks, the gym reviews the refund -------------------------------------------
create table if not exists coaching_cancel_requests (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null,
  coaching_id uuid not null,
  member_id uuid not null references profiles(id),
  asked_by text not null default 'member' check (asked_by in ('member', 'desk')),
  reason_key text not null,
  reason_label text not null,
  note text check (note is null or length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  quote numeric(10,2),
  refund_amount numeric(10,2) check (refund_amount is null or refund_amount >= 0),
  refund_by text check (refund_by in ('gym', 'coach')),
  refund_returned_at timestamptz,
  decided_by uuid references profiles(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  created_at timestamptz not null default now(),
  foreign key (gym_id, coaching_id) references coachings(gym_id, id) on delete cascade
);
create unique index if not exists coaching_cancel_one_open on coaching_cancel_requests (coaching_id) where status = 'pending';
create index if not exists coaching_cancel_by_gym on coaching_cancel_requests (gym_id, created_at desc);
alter table coaching_cancel_requests enable row level security;
-- RPC-only, like 0306's receipts: no direct reads or writes for any app role.
revoke all on coaching_cancel_requests from public, anon, authenticated;

-- The refund the gym is shown first: the unused share of the price (pro-rata by day), or all of it before it began.
create or replace function coaching_refund_quote(c coachings) returns numeric
language sql stable set search_path = public as $$
  select case
    when coalesce(c.price, 0) <= 0 then 0
    when c.status <> 'active' or c.starts_on is null or c.ends_on is null then round(c.price, 2)
    else round(c.price * greatest(0, c.ends_on - greatest(manila_today(), c.starts_on))::numeric
               / greatest(1, c.ends_on - c.starts_on), 2)
  end;
$$;
revoke all on function coaching_refund_quote(coachings) from public, anon, authenticated;

create or replace function request_coaching_cancel(p_id uuid, p_reason text, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare c coachings; v_label text; v_id uuid;
begin
  select * into c from coachings where id = p_id and gym_id = current_gym_id() and member_id = auth.uid() for update;
  if c.id is null then raise exception 'That is not your coaching package.' using errcode = '42501'; end if;
  if not (c.status = 'payment_sent' or (c.status = 'active' and coaching_is_paid(c))) then
    raise exception 'Only a paid package is reviewed. Cancel this one from your package.';
  end if;
  v_label := coaching_reason_label(c.gym_id, p_reason, p_note);
  insert into coaching_cancel_requests (gym_id, coaching_id, member_id, reason_key, reason_label, note, quote)
  values (c.gym_id, c.id, c.member_id, p_reason, v_label, nullif(btrim(p_note), ''), coaching_refund_quote(c))
  returning id into v_id;
  perform coaching_tell_desk_once(p_id, 'coachcancel:ask:' || v_id, 'A member asked to cancel a package',
    display_name_of(c.member_id) || ' asked to cancel their package with ' || display_name_of(c.trainer_id)
      || '. Reason: ' || v_label || coalesce(': ' || nullif(btrim(p_note), ''), '') || '. Review the refund on Personal training.');
  perform notify_once(c.trainer_id, 'booking', 'A trainee asked to cancel',
    display_name_of(c.member_id) || ' asked the gym to cancel your package. The package runs until the gym decides.',
    '/trainer/packages', 'coachcancel:ask:' || v_id || ':coach', c.gym_id);
  return v_id;
exception when unique_violation then
  raise exception 'You already asked to cancel this package. The gym is reviewing it.';
end;
$$;
revoke all on function request_coaching_cancel(uuid, text, text) from public, anon;
grant execute on function request_coaching_cancel(uuid, text, text) to authenticated;

create or replace function withdraw_coaching_cancel(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r coaching_cancel_requests;
begin
  select * into r from coaching_cancel_requests where id = p_request and gym_id = current_gym_id() for update;
  if r.id is null or r.member_id is distinct from auth.uid() then
    raise exception 'That is not your request.' using errcode = '42501';
  end if;
  if r.status <> 'pending' then raise exception 'The gym already decided this.'; end if;
  update coaching_cancel_requests set status = 'withdrawn', decided_at = now() where id = r.id;
end;
$$;
revoke all on function withdraw_coaching_cancel(uuid) from public, anon;
grant execute on function withdraw_coaching_cancel(uuid) to authenticated;

-- The owner or desk decides. Approving ends (or cancels) the package and records the refund; declining keeps it.
create or replace function decide_coaching_cancel(p_request uuid, p_approve boolean, p_refund numeric default null, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare r coaching_cancel_requests; c coachings; v_refund numeric; v_by text; v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not is_front_desk() then
    raise exception 'Only the owner or the front desk decides a refund.' using errcode = '42501';
  end if;
  select * into r from coaching_cancel_requests where id = p_request and gym_id = current_gym_id() for update;
  if r.id is null then raise exception 'That request is not here.'; end if;
  if r.status <> 'pending' then raise exception 'That request was already decided.'; end if;
  select * into c from coachings where id = r.coaching_id for update;
  if not p_approve then
    if v_note is null then raise exception 'Say why, so the member understands.'; end if;
    update coaching_cancel_requests set status = 'declined', decided_by = auth.uid(), decided_at = now(), decision_note = v_note
     where id = r.id;
    perform notify_once(r.member_id, 'booking', 'Your cancel request was declined',
      'The gym kept your package with ' || display_name_of(c.trainer_id) || '. ' || v_note, '/member/coach',
      'coachcancel:no:' || r.id, r.gym_id);
    return 'declined';
  end if;
  if c.status not in ('active', 'payment_sent') then
    raise exception 'This package already closed. Decline the request with a note.';
  end if;
  v_refund := round(coalesce(p_refund, r.quote, coaching_refund_quote(c)), 2);
  if v_refund < 0 or v_refund > coalesce(c.price, 0) then
    raise exception 'The refund is between ₱0 and the package price (₱%).', to_char(coalesce(c.price, 0), 'FM999,999,990.00');
  end if;
  v_by := case when c.fee_mode = 'trainer_direct' then 'coach' else 'gym' end;
  update coaching_cancel_requests
     set status = 'approved', refund_amount = v_refund, refund_by = case when v_refund > 0 then v_by end,
         decided_by = auth.uid(), decided_at = now(), decision_note = v_note
   where id = r.id;
  perform set_config('corefitness.refund_review', 'on', true);
  perform end_coaching(c.id, r.reason_label || coalesce(': ' || r.note, ''));
  perform set_config('corefitness.refund_review', '', true);
  perform notify_once(r.member_id, 'booking', 'Your package was cancelled',
    'The gym approved your request. ' || case
      when v_refund = 0 then 'No refund is due.'
      when v_by = 'coach' then display_name_of(c.trainer_id) || ' returns ₱' || to_char(v_refund, 'FM999,999,990.00') || ' to you.'
      else 'Collect your refund of ₱' || to_char(v_refund, 'FM999,999,990.00') || ' at the front desk.' end
      || coalesce(' ' || v_note, ''), '/member/coach', 'coachcancel:yes:' || r.id, r.gym_id);
  perform notify_once(c.trainer_id, 'booking', 'A package was cancelled',
    'The gym cancelled your package with ' || display_name_of(c.member_id) || '.' || case
      when v_refund > 0 and v_by = 'coach' then ' Return ₱' || to_char(v_refund, 'FM999,999,990.00')
        || ' to them, then tap Returned on Packages.' else '' end,
    '/trainer/packages', 'coachcancel:yes:' || r.id || ':coach', r.gym_id);
  perform log_activity('coaching.cancel', 'coaching_cancel_requests', r.id, r.member_id,
    display_name_of(r.member_id) || ': package with ' || display_name_of(c.trainer_id) || ' cancelled, refund ₱'
      || to_char(v_refund, 'FM999,999,990.00') || case when v_by = 'coach' and v_refund > 0 then ' (from the coach)' else '' end,
    jsonb_build_object('refund', v_refund, 'by', v_by), r.gym_id);
  return 'approved';
end;
$$;
revoke all on function decide_coaching_cancel(uuid, boolean, numeric, text) from public, anon;
grant execute on function decide_coaching_cancel(uuid, boolean, numeric, text) to authenticated;

-- The gym ends a paid package itself: the same record and refund, asked and approved in one step.
create or replace function desk_end_coaching(p_id uuid, p_refund numeric, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare c coachings; v_id uuid;
begin
  if not is_front_desk() then raise exception 'Only the owner or the front desk ends a paid package.' using errcode = '42501'; end if;
  select * into c from coachings where id = p_id and gym_id = current_gym_id() for update;
  if c.id is null then raise exception 'That coaching is not here.'; end if;
  if not (c.status = 'payment_sent' or (c.status = 'active' and coaching_is_paid(c))) then
    raise exception 'This package was not paid. End it with End.';
  end if;
  select id into v_id from coaching_cancel_requests where coaching_id = p_id and status = 'pending';
  if v_id is null then
    insert into coaching_cancel_requests (gym_id, coaching_id, member_id, asked_by, reason_key, reason_label, note, quote)
    values (c.gym_id, c.id, c.member_id, 'desk', 'gym', 'Ended by the gym', nullif(btrim(coalesce(p_note, '')), ''), coaching_refund_quote(c))
    returning id into v_id;
  end if;
  return decide_coaching_cancel(v_id, true, p_refund, p_note);
end;
$$;
revoke all on function desk_end_coaching(uuid, numeric, text) from public, anon;
grant execute on function desk_end_coaching(uuid, numeric, text) to authenticated;

-- The coach who was paid hands the refund back and says so.
create or replace function coach_refund_returned(p_request uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r coaching_cancel_requests; c coachings;
begin
  select * into r from coaching_cancel_requests where id = p_request and gym_id = current_gym_id() for update;
  if r.id is null then raise exception 'That refund is not here.'; end if;
  select * into c from coachings where id = r.coaching_id;
  if c.trainer_id is distinct from auth.uid() or r.refund_by is distinct from 'coach' then
    raise exception 'Only the coach who was paid confirms this refund.' using errcode = '42501';
  end if;
  if r.status <> 'approved' then raise exception 'That refund was not approved.'; end if;
  if r.refund_returned_at is not null then return; end if;
  update coaching_cancel_requests set refund_returned_at = now() where id = r.id;
  perform notify_once(r.member_id, 'booking', 'Your refund was returned',
    display_name_of(c.trainer_id) || ' says they returned ₱' || to_char(r.refund_amount, 'FM999,999,990.00') || ' to you.',
    '/member/coach', 'coachcancel:returned:' || r.id, r.gym_id);
  perform coaching_tell_desk_once(c.id, 'coachcancel:returned:' || r.id, 'A coach returned a refund',
    display_name_of(c.trainer_id) || ' returned ₱' || to_char(r.refund_amount, 'FM999,999,990.00') || ' to ' || display_name_of(r.member_id) || '.');
end;
$$;
revoke all on function coach_refund_returned(uuid) from public, anon;
grant execute on function coach_refund_returned(uuid) to authenticated;

-- Who sees what: the desk the whole gym, a coach their own trainees, a member their own.
create or replace function coaching_cancel_requests_list(p_coaching uuid default null)
returns table (id uuid, coaching_id uuid, member_id uuid, member_name text, trainer_id uuid, trainer_name text,
               months int, price numeric, fee_mode text, coaching_status text, asked_by text, reason_label text, note text,
               status text, quote numeric, refund_amount numeric, refund_by text, refund_returned_at timestamptz,
               decided_at timestamptz, decision_note text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.coaching_id, r.member_id, display_name_of(r.member_id), c.trainer_id, display_name_of(c.trainer_id),
         c.months, c.price, c.fee_mode, c.status, r.asked_by, r.reason_label, r.note,
         r.status, case when r.status = 'pending' then coaching_refund_quote(c) else r.quote end, r.refund_amount, r.refund_by,
         r.refund_returned_at, r.decided_at, r.decision_note, r.created_at
    from coaching_cancel_requests r join coachings c on c.id = r.coaching_id
   where r.gym_id = current_gym_id()
     and (p_coaching is null or r.coaching_id = p_coaching)
     and (is_front_desk() or r.member_id = auth.uid() or c.trainer_id = auth.uid())
   order by (r.status = 'pending') desc, r.created_at desc
   limit 200;
$$;
revoke all on function coaching_cancel_requests_list(uuid) from public, anon;
grant execute on function coaching_cancel_requests_list(uuid) to authenticated;

-- A pending request on a package that closes another way (term over, desk End) stops waiting.
create or replace function trg_coaching_close_cancel_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('ended', 'cancelled', 'declined') and old.status is distinct from new.status then
    update coaching_cancel_requests set status = 'withdrawn', decided_at = now(),
           decision_note = coalesce(decision_note, 'The package closed before a decision.')
     where coaching_id = new.id and status = 'pending';
  end if;
  return new;
end;
$$;
revoke all on function trg_coaching_close_cancel_requests() from public, anon, authenticated;
drop trigger if exists close_cancel_requests on coachings;
create trigger close_cancel_requests after update of status on coachings
  for each row execute function trg_coaching_close_cancel_requests();

-- The drawer counts refunds the gym handed back (0299's function, one sum added).
create or replace function cash_moves(p_gym uuid, p_from date, p_to date)
returns table (cash_in numeric, payment_count int, refunds_out numeric, handed_over numeric, paid_out numeric)
language sql stable security definer set search_path = public as $$
  select
    (select coalesce(sum(p.amount), 0) from payments p
      where p.gym_id = p_gym and p.status = 'completed' and lower(p.method) = 'cash'
        and coalesce(p.paid_on, (p.created_at at time zone 'Asia/Manila')::date) between p_from and p_to)
    + (select coalesce(sum(s.total), 0) from shop_sales s
        where s.gym_id = p_gym and s.sale_day between p_from and p_to and s.voided_at is null and s.method = 'cash')
    + (select coalesce(sum(v.amount), 0) from guest_visits v
        where v.gym_id = p_gym and v.visit_day between p_from and p_to and v.voided_at is null and v.method = 'cash'),
    ((select count(*) from payments p
       where p.gym_id = p_gym and p.status = 'completed' and lower(p.method) = 'cash'
         and coalesce(p.paid_on, (p.created_at at time zone 'Asia/Manila')::date) between p_from and p_to)
     + (select count(*) from shop_sales s
         where s.gym_id = p_gym and s.sale_day between p_from and p_to and s.voided_at is null and s.method = 'cash')
     + (select count(*) from guest_visits v
         where v.gym_id = p_gym and v.visit_day between p_from and p_to and v.voided_at is null and v.method = 'cash' and v.amount > 0))::int,
    (select coalesce(sum(e.refund_amount), 0) from membership_events e
      where e.gym_id = p_gym and e.refund_amount is not null
        and (e.created_at at time zone 'Asia/Manila')::date between p_from and p_to)
    + (select coalesce(sum(r.refund_amount), 0) from coaching_cancel_requests r
        where r.gym_id = p_gym and r.status = 'approved' and r.refund_by = 'gym'
          and (r.decided_at at time zone 'Asia/Manila')::date between p_from and p_to),
    (select coalesce(sum(o.amount), 0) from cash_outs o
      where o.gym_id = p_gym and o.kind = 'handed_over' and o.voided_at is null and o.day between p_from and p_to),
    (select coalesce(sum(o.amount), 0) from cash_outs o
      where o.gym_id = p_gym and o.kind = 'paid_out' and o.voided_at is null and o.day between p_from and p_to);
$$;
revoke all on function cash_moves(uuid, date, date) from public, anon, authenticated;

-- ---- 7. reassigning a session asks the new coach where the coach decides --------------------------------------
create or replace function reassign_pt_session(p_session uuid, p_trainer uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid; v_starts timestamptz; v_minutes int; v_current uuid; v_member uuid; v_status booking_status; v_name text;
  v_ask boolean;
begin
  if not is_front_desk() then
    raise exception 'Only the front desk can reassign a session.';
  end if;
  select s.gym_id, s.starts_at, s.duration_minutes, s.trainer_id, s.member_id, s.status
    into v_gym, v_starts, v_minutes, v_current, v_member, v_status
    from pt_sessions s where s.id = p_session and in_my_gym(s.gym_id);
  if v_starts is null then raise exception 'That session could not be found.'; end if;
  if v_status not in ('pending', 'approved') then
    raise exception 'That session is already closed, so it cannot be reassigned.';
  end if;
  if v_starts <= now() then raise exception 'That session has already started.'; end if;
  if p_trainer = v_current then raise exception 'That is already the trainer on this session.'; end if;
  if not exists (select 1 from trainer_profiles t
                   join gym_roles r on r.user_id = t.profile_id and r.gym_id = t.gym_id
                  where t.profile_id = p_trainer and t.gym_id = v_gym
                    and r.role = 'trainer' and r.status = 'active') then
    raise exception 'That trainer could not be found.';
  end if;
  if exists (
    select 1 from pt_sessions o
     where o.trainer_id = p_trainer and o.id <> p_session and o.status in ('pending', 'approved')
       and (o.starts_at, o.starts_at + make_interval(mins => o.duration_minutes))
           overlaps (v_starts, v_starts + make_interval(mins => v_minutes))
  ) then
    raise exception 'That trainer is no longer free at this time.';
  end if;
  -- Bug 6: the old coach's yes is not the new coach's. Where the coach decides, ask again.
  v_ask := booking_approval_mode(v_gym, 'pt') in ('coach', 'coach_desk');
  update pt_sessions
     set previous_trainer_id = v_current, trainer_id = p_trainer, reassigned_at = now(), reassigned_by = auth.uid(),
         status = case when v_ask then 'pending'::booking_status else status end,
         coach_ok_by = case when v_ask then null else coach_ok_by end,
         coach_ok_at = case when v_ask then null else coach_ok_at end,
         approved_at = case when v_ask then null else approved_at end,
         approved_by = case when v_ask then null else approved_by end,
         decided_at = case when v_ask then null else decided_at end,
         decided_by = case when v_ask then null else decided_by end,
         decided_by_role = case when v_ask then null else decided_by_role end
   where id = p_session;
  select trim(first_name || ' ' || last_name) into v_name from profiles where id = p_trainer;
  perform act_as_gym(v_gym);
  perform notify_once(p_trainer, 'booking', 'A session was assigned to you',
    case when v_ask then 'The front desk moved a personal training request to you. Please accept or decline it.'
         else 'The front desk moved a personal training session to you.' end,
    '/trainer/bookings', 'reassign:' || p_session::text || ':' || p_trainer::text);
  perform notify_once(v_member, 'booking', 'Your session moved to another coach',
    'The gym assigned your session to ' || coalesce(v_name, 'another coach')
      || case when v_ask then ', who will confirm it shortly.' else '.' end,
    '/member/bookings', 'reassign:' || p_session::text || ':member');
  if v_current is not null then
    perform notify_once(v_current, 'booking', 'A session was moved off your book',
      'The front desk reassigned one of your sessions to another coach.',
      '/trainer/bookings', 'reassign:' || p_session::text || ':former');
  end if;
end;
$$;

-- ---- 8. tenancy: both coaching tables are one gym's (0306's receipts had been left off the list) --------------
do $$
declare l text[] := tenancy_gym_tables(); t text;
begin
  foreach t in array array['coaching_payment_receipts', 'coaching_cancel_requests'] loop
    if not (t = any (l)) then l := array_append(l, t); end if;
  end loop;
  execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
end $$;
-- Like the other definer-only gym tables: RLS on with no policy, so these grants reach zero rows. They let the
-- tenancy harness (and any stray query) read nothing instead of crashing.
grant select, update, delete on coaching_payment_receipts, coaching_cancel_requests to authenticated;

-- 0307's path, kept for an app still open on the old build: end_coaching now refuses a member, so it passes the
-- same review setting member_cancel_coaching uses. The new app calls member_cancel_coaching (a reason is required).
create or replace function cancel_unpaid_coaching(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare package coachings;
begin
  select * into package from coachings
    where id = p_id and gym_id = current_gym_id() and member_id = auth.uid()
    for update;
  if package.id is null then
    raise exception 'That is not your coaching package.' using errcode = '42501';
  end if;
  if package.status = 'cancelled' then return; end if;
  if package.status <> 'awaiting_payment' or package.paid_at is not null then
    raise exception 'Only packages still waiting for payment can be cancelled here.';
  end if;
  if exists (
    select 1 from paymongo_checkouts
    where gym_id = package.gym_id and member_id = package.member_id
      and purpose = 'coaching' and details->>'coaching_id' = package.id::text
      and status in ('pending', 'paid')
  ) then
    raise exception 'An online checkout is still open or has been paid. Ask the payment recipient to check it before cancelling.';
  end if;
  perform set_config('corefitness.refund_review', 'on', true);
  perform end_coaching(p_id, p_reason);
  perform set_config('corefitness.refund_review', '', true);
end;
$$;
revoke all on function cancel_unpaid_coaching(uuid, text) from public, anon;
grant execute on function cancel_unpaid_coaching(uuid, text) to authenticated;

create or replace function migration_0308_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0308_applied() to anon, authenticated;

commit;
