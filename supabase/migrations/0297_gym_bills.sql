-- 0297: billing to gym owners, the gaps (2026-11-29, the owner's answers of 2026-11-15 and today).
--
-- What already worked (0138, 0164, 0191, 0198): a covered-until date per gym, the platform's grace days and
-- reminder days, reminders to the owner, Pay online (QR Ph through PayMongo) or Send a reference on Your plan,
-- receipts. What changes:
--
--   1. A bill. On the first reminder day (the largest of platform_billing.reminder_days) a paid gym gets a
--      numbered bill (CF-B-<year>-<00001>, from a counter row taken under its lock, like receipts): the plan,
--      the amount (the yearly price when the gym last paid for a year, else the monthly one), the due date.
--      The owner is told. A payment that moves covered-until past the due date marks it paid. A plan with no
--      price yet gets no bill (never a made-up amount). A free trial gets none: it ends, the owner picks a plan.
--   2. After the grace days the gym is 'unpaid' (gym_state): the owner's admin app shows only the bill, the
--      front desk keeps only the Desk (check-ins) with a line that the owner needs to pay, and members and
--      coaches keep the app. Nothing is locked yet, so the desk can still check people in.
--   3. After the members' extra days (platform_billing.member_grace_days, default 3, the platform's setting)
--      the gym is 'overdue' (gym_lock_reason): read-only, as before, and members and coaches see the paused
--      screen.
--   The reminder sweep (0198's) says the new dates.

alter table platform_billing add column if not exists member_grace_days int not null default 3;
alter table platform_billing drop constraint if exists platform_billing_member_grace_check;
alter table platform_billing add constraint platform_billing_member_grace_check check (member_grace_days between 0 and 30);

create or replace function platform_member_grace_days() returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select member_grace_days from platform_billing where id), 3);
$$;
revoke all on function platform_member_grace_days() from public, anon;
grant execute on function platform_member_grace_days() to authenticated;

create or replace function set_member_grace_days(p_days int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform sets billing.' using errcode = '42501'; end if;
  if p_days is null or p_days not between 0 and 30 then raise exception 'Members keep the app 0 to 30 extra days.'; end if;
  update platform_billing set member_grace_days = p_days, updated_at = now() where id;
  perform platform_log(null, 'billing.settings', 'Members keep the app ' || p_days || ' days after a gym''s grace ends',
    jsonb_build_object('member_grace_days', p_days));
end;
$$;
revoke all on function set_member_grace_days(int) from public, anon;
grant execute on function set_member_grace_days(int) to authenticated;

-- ---- the lock moves to the end of the members' extra days ----------------------------------------------
create or replace function gym_lock_reason(p_gym uuid default null) returns text
language sql stable security definer set search_path = public as $$
  select case
           when g.status = 'archived'  then 'archived'
           when g.status = 'cancelled' then 'cancelled'
           when g.status = 'suspended' then 'suspended'
           when gym_trial_over(g.id)   then 'trial_ended'
           when g.paid_until is not null
                and g.paid_until < (now() at time zone 'Asia/Manila')::date - platform_grace_days() - platform_member_grace_days() then 'overdue'
         end
  from gyms g
  where g.id = coalesce(p_gym, current_gym_id());
$$;

create or replace function gym_state(p_gym uuid default null)
returns text
language sql stable security definer set search_path = public as $$
  select case
    when g.status = 'archived'  then 'archived'
    when g.status = 'cancelled' then 'cancelled'
    when g.status = 'suspended' then 'suspended'
    when not exists (select 1 from gym_roles r
                      where r.gym_id = g.id and r.role = 'admin' and r.status = 'active')
      then 'no_owner'
    when g.onboarded_at is null and not gym_trial_over(g.id) then 'onboarding'
    when gym_trial_over(g.id) then 'trial_ended'
    when g.paid_until is not null
         and g.paid_until < (now() at time zone 'Asia/Manila')::date - platform_grace_days() - platform_member_grace_days() then 'overdue'
    when g.paid_until is not null
         and g.paid_until < (now() at time zone 'Asia/Manila')::date - platform_grace_days() then 'unpaid'
    when g.paid_until is not null
         and g.paid_until < (now() at time zone 'Asia/Manila')::date then 'due'
    when not exists (select 1 from gym_payments x where x.gym_id = g.id)
         and coalesce((select pp.trial_days from platform_plans pp where pp.key = g.plan), 0) > 0
      then 'trial'
    else 'active'
  end
  from gyms g
  where g.id = coalesce(p_gym, current_gym_id());
$$;

-- ---- bills --------------------------------------------------------------------------------------------------
create table if not exists gym_bills (
  id         uuid primary key default gen_random_uuid(),
  gym_id     uuid not null references gyms(id) on delete cascade,
  bill_no    text not null unique,
  plan_key   text,
  plan_name  text,
  period     text not null check (period in ('month', 'year')),
  amount     numeric(10,2) not null check (amount >= 0),
  due_on     date not null,
  issued_at  timestamptz not null default now(),
  paid_at    timestamptz,
  unique (gym_id, due_on)
);
alter table gym_bills enable row level security;
-- No policy: my_gym_bill() for the owner, platform_gym_bills() for the platform.

create table if not exists platform_bill_counters (
  year int primary key,
  last int not null default 0
);
alter table platform_bill_counters enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('gym_bills' = any (l)) then
    l := array_append(l, 'gym_bills');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

create or replace function next_bill_no(p_on date) returns text
language plpgsql security definer set search_path = public as $$
declare v_year int := extract(year from p_on)::int; v_n int;
begin
  insert into platform_bill_counters (year, last) values (v_year, 1)
  on conflict (year) do update set last = platform_bill_counters.last + 1
  returning last into v_n;
  return 'CF-B-' || v_year || '-' || lpad(v_n::text, 5, '0');
end;
$$;
revoke all on function next_bill_no(date) from public, anon, authenticated;

-- Issue this gym's bill for its current due date, once; null when there is nothing to bill.
create or replace function issue_gym_bill(p_gym uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  g gyms; pp platform_plans; v_year boolean; v_amount numeric; v_id uuid; v_no text; o record;
  v_today date := (now() at time zone 'Asia/Manila')::date;
begin
  select * into g from gyms where id = p_gym;
  if g.id is null or g.paid_until is null or g.status <> 'active' or gym_on_trial(g.id) then return null; end if;
  if exists (select 1 from gym_bills b where b.gym_id = g.id and b.due_on = g.paid_until) then return null; end if;
  select * into pp from platform_plans where key = g.plan;
  -- The yearly price when the gym last paid for (about) a year, else the monthly one.
  v_year := pp.price_yearly is not null and exists (
    select 1 from gym_payments x where x.gym_id = g.id and x.covers_until - x.covers_from >= 300
     and x.created_at = (select max(y.created_at) from gym_payments y where y.gym_id = g.id));
  v_amount := case when v_year then pp.price_yearly else pp.price_monthly end;
  if v_amount is null then return null; end if;   -- "Talk to us": never an invented amount
  v_no := next_bill_no(v_today);
  insert into gym_bills (gym_id, bill_no, plan_key, plan_name, period, amount, due_on)
  values (g.id, v_no, g.plan, pp.name, case when v_year then 'year' else 'month' end, v_amount, g.paid_until)
  returning id into v_id;
  for o in select r.user_id from gym_roles r where r.gym_id = g.id and r.role = 'admin' and r.status = 'active' loop
    perform notify_once(o.user_id, 'payment', 'Your Core Fitness bill ' || v_no,
      '₱' || to_char(v_amount, 'FM999,999,990.00') || ' for ' || coalesce(pp.name, 'your plan') || ', due '
      || to_char(g.paid_until, 'FMDD Mon YYYY') || '. Pay it on Your plan.', '/subscription', 'bill:' || v_id, g.id);
  end loop;
  return v_id;
end;
$$;
revoke all on function issue_gym_bill(uuid) from public, anon, authenticated;

-- A payment that moves covered-until past a bill's due date pays it.
create or replace function trg_gym_bills_paid() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.paid_until is not null and new.paid_until is distinct from old.paid_until then
    update gym_bills set paid_at = now()
     where gym_id = new.id and paid_at is null and due_on < new.paid_until;
  end if;
  return null;
end;
$$;
drop trigger if exists gym_bills_paid on gyms;
create trigger gym_bills_paid after update of paid_until on gyms for each row execute function trg_gym_bills_paid();

-- The owner's bill and dates, for the bill screen and Your plan.
create or replace function my_gym_bill() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when get_my_role() is distinct from 'admin' then null else (
    select jsonb_build_object(
      'state', gym_state(g.id), 'paid_until', g.paid_until,
      'bill_only_on', case when g.paid_until is null or gym_on_trial(g.id) then null else g.paid_until + platform_grace_days() + 1 end,
      'paused_on', case when g.paid_until is null or gym_on_trial(g.id) then null
                        else g.paid_until + platform_grace_days() + platform_member_grace_days() + 1 end,
      'open', (select to_jsonb(b) - 'gym_id' from gym_bills b where b.gym_id = g.id and b.paid_at is null order by b.due_on desc limit 1),
      'bills', coalesce((select jsonb_agg(to_jsonb(b) - 'gym_id' order by b.due_on desc)
                           from (select * from gym_bills x where x.gym_id = g.id order by x.due_on desc limit 12) b), '[]'::jsonb))
    from gyms g where g.id = current_gym_id()) end;
$$;
revoke all on function my_gym_bill() from public, anon;
grant execute on function my_gym_bill() to authenticated;

create or replace function platform_gym_bills(p_gym uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_platform_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(to_jsonb(b) || jsonb_build_object('gym_name', g.name) order by b.issued_at desc)
      from (select * from gym_bills x where p_gym is null or x.gym_id = p_gym order by x.issued_at desc limit 200) b
      join gyms g on g.id = b.gym_id), '[]'::jsonb) end;
$$;
revoke all on function platform_gym_bills(uuid) from public, anon;
grant execute on function platform_gym_bills(uuid) to authenticated;

create or replace function billing_member_grace() returns int
language sql stable security definer set search_path = public as $$
  select case when is_platform_admin() then platform_member_grace_days() end;
$$;
revoke all on function billing_member_grace() from public, anon;
grant execute on function billing_member_grace() to authenticated;

-- ---- 0198's reminders, with the bill and the two new dates --------------------------------------------------
create or replace function billing_reminders_sweep() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_grace int  := platform_grace_days();
  v_extra int  := platform_member_grace_days();
  v_days  int[] := coalesce((select reminder_days from platform_billing where id), '{7,3,1}');
  v_first int;
  v_all   boolean := is_platform_admin();
  v_sent  int := 0;
  g record; o record;
  v_left int; v_step text; v_title text; v_msg text; v_locks date; v_pause date; v_trial boolean; v_what text;
begin
  if auth.uid() is null then return 0; end if;
  select max(d) into v_first from unnest(v_days) d;
  for g in
    select x.id, x.name, x.paid_until from gyms x
     where x.status = 'active' and x.paid_until is not null
       and (v_all or x.id = current_gym_id())
  loop
    v_left  := g.paid_until - v_today;
    v_trial := gym_on_trial(g.id);
    v_locks := g.paid_until + case when v_trial then 0 else v_grace end + 1;   -- trial: the first locked day; else the first bill-only day
    v_pause := v_locks + case when v_trial then 0 else v_extra end;            -- the first day members are paused
    v_what  := case when v_trial then 'Your free trial' else 'Your Core Fitness plan' end;
    -- The bill, from the first reminder day on (once per due date).
    if not v_trial and v_first is not null and v_left <= v_first then perform issue_gym_bill(g.id); end if;
    v_step  := null;
    if v_left > 0 and v_left = any (v_days) then
      v_step := 'before-' || v_left;
      v_title := v_what || case when v_trial then ' ends in ' else ' runs out in ' end
                 || v_left || ' day' || case when v_left = 1 then '' else 's' end;
      v_msg := case when v_trial
                 then 'It ends ' || to_char(g.paid_until, 'FMDD Mon YYYY') || '. The next day the app stops for you, your staff and your members until you choose a plan.'
                 else 'Covered to ' || to_char(g.paid_until, 'FMDD Mon YYYY') || '. Pay Core Fitness before then to keep everything running.' end;
    elsif v_left = 0 then
      v_step := 'today';
      v_title := v_what || case when v_trial then ' ends today' else ' runs out today' end;
      v_msg := case when v_trial
                 then 'Tomorrow the app stops for you, your staff and your members until you choose a plan. Nothing is deleted.'
                 else 'From ' || to_char(v_locks, 'FMDD Mon YYYY') || ' your admin app shows only the bill, and from '
                      || to_char(v_pause, 'FMDD Mon YYYY') || ' the app is paused for your members. Nothing is deleted.' end;
    elsif v_left = -1 and v_today < v_locks then
      v_step := 'overdue';
      v_title := 'Your Core Fitness payment is overdue';
      v_msg := 'From ' || to_char(v_locks, 'FMDD Mon YYYY') || ' your admin app shows only the bill, and from '
               || to_char(v_pause, 'FMDD Mon YYYY') || ' the app is paused for your members. It comes straight back when it is paid.';
    elsif not v_trial and v_today >= v_locks and v_today < v_pause then
      v_step := 'bill-only';
      v_title := 'Your admin app shows only the bill';
      v_msg := 'Core Fitness was due ' || to_char(g.paid_until, 'FMDD Mon YYYY') || '. Your front desk can still check people in, and your members keep the app until '
               || to_char(v_pause - 1, 'FMDD Mon YYYY') || '. Pay to open everything again.';
    elsif v_today >= v_pause then
      v_step := 'locked';
      v_title := case when v_trial then 'Your free trial has ended' else 'Your gym is paused' end;
      v_msg := case when v_trial
                 then 'The free trial ended ' || to_char(g.paid_until, 'FMDD Mon YYYY')
                      || '. The app is paused for everyone at your gym until you choose a plan. Everything is still here.'
                 else 'Core Fitness was due ' || to_char(g.paid_until, 'FMDD Mon YYYY')
                      || '. The app is paused for your members and staff. Everything is still here and comes straight back when it is paid.' end;
    end if;
    continue when v_step is null;

    for o in select r.user_id from gym_roles r
              where r.gym_id = g.id and r.role = 'admin' and r.status = 'active'
    loop
      if notify_once(o.user_id, 'system', v_title, v_msg, '/subscription',
                     'billing:' || g.id || ':' || g.paid_until || ':' || v_step, g.id) then
        v_sent := v_sent + 1;
      end if;
    end loop;
  end loop;
  return v_sent;
end;
$$;
revoke all on function billing_reminders_sweep() from public, anon;
grant execute on function billing_reminders_sweep() to authenticated;

-- The website's facts for the gym Terms (0156's), with the members' extra days for its new {extra} placeholder.
create or replace function platform_public_terms() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
           'business_name', b.business_name, 'business_address', b.business_address,
           'business_email', b.business_email, 'business_phone', b.business_phone,
           'grace_days', b.grace_days, 'reminder_days', to_jsonb(b.reminder_days),
           'member_grace_days', b.member_grace_days,
           'gym_terms_published', b.gym_terms_published)
    from platform_billing b
   where b.id;
$$;

create or replace function migration_0297_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0297_applied() to anon, authenticated;
