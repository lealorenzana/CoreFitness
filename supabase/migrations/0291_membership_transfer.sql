-- ============================================================================
-- 0291: a member hands their remaining days (and coaching package) to someone (task 7, 2026-11-29)
-- ============================================================================
-- Off at every gym until its owner turns it on. Every rule is the owner's (gym_settings):
--   transfer_mode          off | days | days_package
--   transfer_receiver      members (a member of this gym) | anyone (the desk adds a new person first)
--   transfer_has_plan      refuse | add_days (when the receiver already has the same plan running)
--   transfer_plan_ids      null = every paid plan; else only these plans (free plans never)
--   transfer_min_days      days that must be left (default 7)
--   transfer_max_times     how many times one membership's days may move (default 1)
--   transfer_fee, transfer_fee_reason   collected at the desk, recorded once as a cash payment
--   transfer_approver      desk (owner or front desk) | owner
--   transfer_coach         ask (the gym's usual coach approval) | direct (the package moves at once)
--
-- The shape is 0118's: the member asks (a row, a reason), withdraws, the desk declines with a reason
-- they are told. Approving is the transfer itself, in one function, every rule checked again then:
--   - the giver's membership ends today (status cancelled) with a membership_events row of kind
--     'transfer' ("Transferred to <name>"); no refund, the days moved instead;
--   - the receiver gets the same plan from today for exactly the days that were left (or, when the
--     gym allows, the days are added to the same plan they already run);
--   - the fee (if any) is one cash payment, with no points or referral reward for it;
--   - with a package: the giver's coaching ends, the receiver's starts with the same coach and the
--     same end date, nothing to pay; the giver's room and chat stay the giver's.
-- The table has RLS on and no policy: definer functions only.
-- ============================================================================

alter table gym_settings
  add column if not exists transfer_mode text not null default 'off' check (transfer_mode in ('off', 'days', 'days_package')),
  add column if not exists transfer_receiver text not null default 'members' check (transfer_receiver in ('members', 'anyone')),
  add column if not exists transfer_has_plan text not null default 'refuse' check (transfer_has_plan in ('refuse', 'add_days')),
  add column if not exists transfer_plan_ids uuid[],
  add column if not exists transfer_min_days int not null default 7 check (transfer_min_days between 1 and 365),
  add column if not exists transfer_max_times int not null default 1 check (transfer_max_times between 1 and 10),
  add column if not exists transfer_fee numeric(10, 2) not null default 0 check (transfer_fee between 0 and 100000),
  add column if not exists transfer_fee_reason text check (transfer_fee_reason is null or length(transfer_fee_reason) <= 200),
  add column if not exists transfer_approver text not null default 'desk' check (transfer_approver in ('desk', 'owner')),
  add column if not exists transfer_coach text not null default 'ask' check (transfer_coach in ('ask', 'direct'));

alter table memberships add column if not exists transfer_count int not null default 0;
alter table coachings add column if not exists transferred_from uuid, add column if not exists transfer_ends_on date;
alter table coachings drop constraint if exists coachings_transferred_from_fkey;
alter table coachings add constraint coachings_transferred_from_fkey
  foreign key (gym_id, transferred_from) references coachings (gym_id, id) on delete set null (transferred_from);

alter table membership_events drop constraint if exists membership_events_kind_check;
alter table membership_events add constraint membership_events_kind_check check (kind in ('freeze', 'unfreeze', 'cancel', 'transfer'));

create table if not exists membership_transfers (
  id             uuid primary key default gen_random_uuid(),
  gym_id         uuid not null references gyms (id) on delete cascade,
  member_id      uuid not null references profiles (id) on delete cascade,
  membership_id  uuid not null,
  receiver_id    uuid references profiles (id) on delete set null,
  -- 'anyone': what the member typed for someone without an account yet; the desk links the account.
  receiver_label text check (receiver_label is null or length(receiver_label) between 1 and 80),
  reason         text not null check (length(btrim(reason)) between 1 and 280),
  with_package   boolean not null default false,
  status         text not null default 'open' check (status in ('open', 'granted', 'declined', 'withdrawn')),
  days_moved     int,
  fee            numeric(10, 2),
  new_membership_id uuid,
  new_coaching_id   uuid,
  created_at     timestamptz not null default now(),
  closed_at      timestamptz,
  closed_by      uuid references profiles (id),
  close_note     text check (close_note is null or length(close_note) <= 280),
  check (receiver_id is not null or receiver_label is not null),
  -- Every link to another gym table carries the gym (tenancy).
  foreign key (gym_id, membership_id) references memberships (gym_id, id) on delete cascade,
  foreign key (gym_id, new_membership_id) references memberships (gym_id, id) on delete set null (new_membership_id),
  foreign key (gym_id, new_coaching_id) references coachings (gym_id, id) on delete set null (new_coaching_id)
);
create unique index if not exists membership_transfers_one_open on membership_transfers (gym_id, member_id) where status = 'open';
create index if not exists membership_transfers_open on membership_transfers (gym_id, created_at) where status = 'open';
alter table membership_transfers enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('membership_transfers' = any (l)) then
    l := array_append(l, 'membership_transfers');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

-- A transfer fee is money in, not a membership bought: no points, no referral reward (0159, 0253).
drop trigger if exists payments_points on payments;
create trigger payments_points after insert or update of status on payments
  for each row when (current_setting('cf.transfer_fee', true) is distinct from 'on')
  execute function trg_points_membership_paid();
drop trigger if exists payments_referral on payments;
create trigger payments_referral after insert or update of status, amount on payments
  for each row when (current_setting('cf.transfer_fee', true) is distinct from 'on')
  execute function trg_referral_paid();

-- ---- the rules ---------------------------------------------------------------------------------
create or replace function membership_transfer_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'mode', s.transfer_mode, 'receiver', s.transfer_receiver, 'has_plan', s.transfer_has_plan,
    'plan_ids', to_jsonb(s.transfer_plan_ids), 'min_days', s.transfer_min_days, 'max_times', s.transfer_max_times,
    'fee', s.transfer_fee, 'fee_reason', s.transfer_fee_reason, 'approver', s.transfer_approver, 'coach', s.transfer_coach)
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
    transfer_coach = coalesce(p->>'coach', transfer_coach)
   where gym_id = v_gym;
  if not found then raise exception 'This gym has no settings yet.'; end if;
end;
$$;
revoke all on function set_membership_transfer_settings(jsonb) from public, anon;
grant execute on function set_membership_transfer_settings(jsonb) to authenticated;

-- Why a member's running membership cannot move, or null when it can. One place for the member's
-- screen, the ask and the approval, so they never disagree.
create or replace function transfer_block(p_membership uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare m memberships; s gym_settings; pl membership_plans; v_left int;
begin
  select * into m from memberships where id = p_membership;
  select * into s from gym_settings where gym_id = m.gym_id;
  if m.id is null then return 'You have no membership to transfer.'; end if;
  if s.transfer_mode is null or s.transfer_mode = 'off' then return 'This gym does not transfer memberships.'; end if;
  if m.status = 'frozen' then return 'Your membership is frozen. Unfreeze it first.'; end if;
  if m.status <> 'active' or m.never_expires or m.expiry_date is null then return 'Only a running membership with an end date can be transferred.'; end if;
  select * into pl from membership_plans where id = m.plan_id;
  if pl.tier = 'free' or coalesce(pl.price, 0) <= 0 then return 'A free plan cannot be transferred.'; end if;
  if s.transfer_plan_ids is not null and not (m.plan_id = any (s.transfer_plan_ids)) then return 'Your plan cannot be transferred at this gym.'; end if;
  v_left := m.expiry_date - manila_today();
  if v_left < s.transfer_min_days then
    return 'A transfer needs at least ' || s.transfer_min_days || ' days left. You have ' || greatest(v_left, 0) || '.';
  end if;
  if m.transfer_count >= s.transfer_max_times then return 'These days have already been transferred as many times as this gym allows.'; end if;
  return null;
end;
$$;
revoke all on function transfer_block(uuid) from public, anon, authenticated;

create or replace function my_running_membership() returns memberships
language sql stable security definer set search_path = public as $$
  select * from memberships where member_id = auth.uid() and gym_id = current_gym_id() and status in ('active', 'frozen')
   order by expiry_date desc nulls last limit 1;
$$;
revoke all on function my_running_membership() from public, anon, authenticated;

-- The member's screen: the rules, whether their membership can move (and why not), and their latest ask.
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
       'created_at', r.created_at, 'closed_at', r.closed_at, 'close_note', r.close_note, 'days_moved', r.days_moved) end);
end;
$$;
revoke all on function my_transfer_state() from public, anon;
grant execute on function my_transfer_state() to authenticated;

-- ---- the member asks ---------------------------------------------------------------------------
-- p_receiver: a username or a phone number of the person. Only their name comes back (to confirm).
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

create or replace function withdraw_membership_transfer() returns void
language plpgsql security definer set search_path = public as $$
begin
  update membership_transfers set status = 'withdrawn', closed_at = now(), closed_by = auth.uid()
   where member_id = auth.uid() and gym_id = current_gym_id() and status = 'open';
  if not found then raise exception 'You have no open transfer request.'; end if;
end;
$$;
revoke all on function withdraw_membership_transfer() from public, anon;
grant execute on function withdraw_membership_transfer() to authenticated;

-- ---- the desk (or the owner) answers -----------------------------------------------------------
create or replace function may_decide_transfers() returns boolean
language sql stable security definer set search_path = public as $$
  select case (select transfer_approver from gym_settings where gym_id = current_gym_id())
           when 'owner' then storage_role_here() = 'admin'
           else storage_role_here() in ('admin', 'staff') end
     and gym_writable();
$$;
revoke all on function may_decide_transfers() from public, anon;
grant execute on function may_decide_transfers() to authenticated;

create or replace function open_membership_transfers() returns table (
  id uuid, member_id uuid, member_name text, receiver_id uuid, receiver_name text, receiver_label text,
  reason text, with_package boolean, created_at timestamptz, plan_name text, expiry_date date, days_left int, block text,
  coach_name text)
language sql stable security definer set search_path = public as $$
  select t.id, t.member_id, display_name_of(t.member_id), t.receiver_id, display_name_of(t.receiver_id), t.receiver_label,
         t.reason, t.with_package, t.created_at, mp.name, m.expiry_date, greatest(m.expiry_date - manila_today(), 0),
         transfer_block(m.id),
         (select display_name_of(c.trainer_id) from coachings c where c.member_id = t.member_id and c.gym_id = t.gym_id and c.status = 'active' limit 1)
    from membership_transfers t
    join memberships m on m.id = t.membership_id
    left join membership_plans mp on mp.id = m.plan_id
   where t.gym_id = current_gym_id() and t.status = 'open' and storage_role_here() in ('admin', 'staff')
   order by t.created_at;
$$;
revoke all on function open_membership_transfers() from public, anon;
grant execute on function open_membership_transfers() to authenticated;

create or replace function decline_membership_transfer(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare t membership_transfers;
begin
  if not may_decide_transfers() then raise exception 'You do not decide transfers at this gym.' using errcode = '42501'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'Say why. The member reads it.'; end if;
  update membership_transfers set status = 'declined', closed_at = now(), closed_by = auth.uid(), close_note = left(btrim(p_reason), 280)
   where id = p_id and gym_id = current_gym_id() and status = 'open' returning * into t;
  if t.id is null then raise exception 'That request is not open.'; end if;
  perform notify_once(t.member_id, 'system', 'Transfer request closed', btrim(p_reason), '/member/membership',
    'transfer-declined:' || p_id, t.gym_id);
end;
$$;
revoke all on function decline_membership_transfer(uuid, text) from public, anon;
grant execute on function decline_membership_transfer(uuid, text) to authenticated;

-- The transfer. p_receiver: the account the desk picked, when the member named someone not yet here.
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

-- 0181's coaching_activate, unchanged except: a transferred package keeps the giver's end date.
create or replace function coaching_activate(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c coachings; v_room uuid; v_name text; v_code text; v_end date;
begin
  select * into c from coachings where id = p_id for update;
  perform act_as_gym(c.gym_id);
  v_end := coalesce(c.transfer_ends_on, (manila_today() + make_interval(months => c.months))::date);
  if c.kind = 'pt' then
    select left(coalesce(nullif(btrim(p.first_name || ' ' || p.last_name), ''), 'Trainee') || ' · 1-on-1', 80)
      into v_name from profiles p where p.id = c.member_id;
    insert into rooms (gym_id, kind, trainer_id, member_id, name)
    values (c.gym_id, 'pt', c.trainer_id, c.member_id, v_name)
    on conflict (gym_id, trainer_id, member_id) where kind = 'pt' do nothing;
    select id into v_room from rooms
     where gym_id = c.gym_id and kind = 'pt' and trainer_id = c.trainer_id and member_id = c.member_id;
    update rooms set archived_at = null where id = v_room and archived_at is not null;
  else
    v_room := c.room_id;
    if v_room is null then
      loop
        v_code := (select string_agg(chr(65 + floor(random() * 26)::int), '') from generate_series(1, 6));
        exit when not exists (select 1 from rooms where gym_id = c.gym_id and join_code = v_code);
      end loop;
      select left('Coaching group · ' || coalesce(nullif(btrim(p.first_name), ''), 'Coach'), 80)
        into v_name from profiles p where p.id = c.trainer_id;
      insert into rooms (gym_id, kind, trainer_id, name, join_code)
      values (c.gym_id, 'group', c.trainer_id, v_name, v_code) returning id into v_room;
    end if;
    insert into room_members (gym_id, room_id, member_id) values (c.gym_id, v_room, c.member_id)
    on conflict do nothing;
  end if;
  update coachings
     set status = 'active', room_id = v_room, starts_on = manila_today(), ends_on = v_end, updated_at = now()
   where id = p_id;
  perform notify_once(c.member_id, 'booking', 'Your coaching has started',
    display_name_of(c.trainer_id) || ' is your coach until ' || to_char(v_end, 'Mon DD, YYYY') || '.',
    '/member/coach', 'coaching:on:' || p_id, c.gym_id);
  perform notify_once(c.trainer_id, 'booking', 'New trainee',
    display_name_of(c.member_id) || ' trains with you until ' || to_char(v_end, 'Mon DD, YYYY') || '.',
    '/trainer/rooms', 'coaching:on:t:' || p_id, c.gym_id);
end;
$$;
revoke all on function coaching_activate(uuid) from public, anon, authenticated;

-- 0181's coaching_after_yes, except: a transferred package was paid by the giver, so it starts at once
-- and stays at ₱0 even when the coach typed a price on accepting.
create or replace function coaching_after_yes(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c coachings;
begin
  select * into c from coachings where id = p_id;
  if c.transferred_from is not null then
    update coachings set price = 0 where id = p_id and coalesce(price, 0) <> 0;
    perform coaching_activate(p_id);
  elsif c.fee_mode = 'included' or coalesce(c.price, 0) = 0 then
    perform coaching_activate(p_id);
  else
    update coachings set status = 'awaiting_payment', updated_at = now() where id = p_id;
    perform notify_once(c.member_id, 'booking', 'Pay to start your coaching',
      case when c.fee_mode = 'trainer_direct'
        then 'Pay ' || display_name_of(c.trainer_id) || ' ₱' || to_char(c.price, 'FM999,999,990.00') || ' and send the reference.'
        else 'Pay the gym ₱' || to_char(c.price, 'FM999,999,990.00') || ' and send the reference, or pay at the desk.' end,
      '/member/coach', 'coaching:pay:' || p_id, c.gym_id);
  end if;
end;
$$;
revoke all on function coaching_after_yes(uuid) from public, anon, authenticated;

create or replace function migration_0291_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0291_applied() to anon, authenticated;
