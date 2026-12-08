-- 0320 — a gym's owner asks to change plans (owner, 2026-12-08: "Ask Core Fitness").
--
-- Before this, an approved gym's owner could not change plans at all: Your plan only linked to the price
-- list, and only the platform could call set_gym_plan (0108). Now the owner picks a plan on Your plan and
-- sends a request; Core Fitness approves or declines it on the platform's Money page.
--   - One open request per gym (a partial unique index, never a check in the form).
--   - Approving moves the gym to the plan at once; the covered-until date is untouched, and the next bill is
--     the new plan's price (Pay for the plan reads the plan's price in SQL, as ever).
--   - Declining needs a reason; the owner reads it. Either way every owner of the gym is told.
--   - The owner may withdraw an open request.
-- The table has RLS on and no policy: every read and write goes through the definer functions below.
-- Safe to paste again.

create table if not exists gym_plan_requests (
  id           uuid primary key default gen_random_uuid(),
  gym_id       uuid not null references gyms(id) on delete cascade,
  from_plan    text references platform_plans(key) on update cascade on delete set null,
  to_plan      text not null references platform_plans(key) on update cascade on delete cascade,
  note         text check (note is null or length(note) <= 500),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  reason       text check (reason is null or length(reason) <= 500),
  requested_by uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  decided_by   uuid references auth.users(id) on delete set null,
  decided_at   timestamptz
);
create unique index if not exists gym_plan_requests_one_open on gym_plan_requests (gym_id) where status = 'pending';
create index if not exists gym_plan_requests_gym on gym_plan_requests (gym_id, created_at desc);
alter table gym_plan_requests enable row level security;
revoke all on table gym_plan_requests from public, anon, authenticated;

-- The owner asks.
create or replace function request_plan_change(p_plan text, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_from text; v_to platform_plans; v_id uuid;
begin
  if v_gym is null or storage_role_here() is distinct from 'admin' then
    raise exception 'Only the gym''s owner can ask to change plans.' using errcode = '42501';
  end if;
  select plan into v_from from gyms where id = v_gym;
  select * into v_to from platform_plans where key = p_plan and is_active and is_public;
  if v_to.key is null then raise exception 'That plan is not on offer.'; end if;
  if v_to.key = v_from then raise exception 'Your gym is already on %.', v_to.name; end if;
  if length(btrim(coalesce(p_note, ''))) > 500 then raise exception 'Keep the note under 500 characters.'; end if;
  insert into gym_plan_requests (gym_id, from_plan, to_plan, note, requested_by)
  values (v_gym, v_from, v_to.key, nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;
  perform platform_log(v_gym, 'gym.plan_requested',
    (select name from gyms where id = v_gym) || ' asked to move to ' || v_to.name,
    jsonb_build_object('request', v_id, 'from', v_from, 'to', v_to.key));
  return v_id;
exception when unique_violation then
  raise exception 'You already have a plan change waiting. Withdraw it first to ask for a different plan.';
end;
$$;
revoke all on function request_plan_change(text, text) from public, anon;
grant execute on function request_plan_change(text, text) to authenticated;

-- The owner withdraws their open request.
create or replace function withdraw_plan_request(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); r gym_plan_requests;
begin
  if v_gym is null or storage_role_here() is distinct from 'admin' then
    raise exception 'Only the gym''s owner can withdraw it.' using errcode = '42501';
  end if;
  update gym_plan_requests set status = 'withdrawn', decided_by = auth.uid(), decided_at = now()
   where id = p_id and gym_id = v_gym and status = 'pending' returning * into r;
  if r.id is null then raise exception 'That request is no longer open.'; end if;
  perform platform_log(v_gym, 'gym.plan_request_withdrawn', (select name from gyms where id = v_gym) || ' withdrew its plan change',
    jsonb_build_object('request', r.id));
end;
$$;
revoke all on function withdraw_plan_request(uuid) from public, anon;
grant execute on function withdraw_plan_request(uuid) to authenticated;

-- The owner's latest request (open, or the last one decided), for Your plan.
create or replace function my_plan_request()
returns table (id uuid, from_plan text, from_name text, to_plan text, to_name text, note text, status text, reason text,
               created_at timestamptz, decided_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.from_plan, pf.name, r.to_plan, pt.name, r.note, r.status, r.reason, r.created_at, r.decided_at
    from gym_plan_requests r
    left join platform_plans pf on pf.key = r.from_plan
    join platform_plans pt on pt.key = r.to_plan
   where r.gym_id = current_gym_id() and storage_role_here() = 'admin'
   order by (r.status = 'pending') desc, r.created_at desc
   limit 1;
$$;
revoke all on function my_plan_request() from public, anon;
grant execute on function my_plan_request() to authenticated;

-- The platform's list: open requests first, with what the gym uses against the plan it wants.
create or replace function platform_plan_requests()
returns table (id uuid, gym_id uuid, gym_name text, from_name text, to_plan text, to_name text, note text, status text, reason text,
               created_at timestamptz, decided_at timestamptz, members int, max_members int, price_monthly numeric)
language sql stable security definer set search_path = public as $$
  select r.id, r.gym_id, g.name, pf.name, r.to_plan, pt.name, r.note, r.status, r.reason, r.created_at, r.decided_at,
         (select count(*)::int from gym_roles m where m.gym_id = r.gym_id and m.role = 'member' and m.status = 'active'),
         pt.max_members, pt.price_monthly
    from gym_plan_requests r
    join gyms g on g.id = r.gym_id
    left join platform_plans pf on pf.key = r.from_plan
    join platform_plans pt on pt.key = r.to_plan
   where is_platform_admin()
   order by (r.status = 'pending') desc, r.created_at desc
   limit 100;
$$;
revoke all on function platform_plan_requests() from public, anon;
grant execute on function platform_plan_requests() to authenticated;

-- The platform decides. Approving moves the gym now; declining says why.
create or replace function platform_decide_plan_request(p_id uuid, p_approve boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare r gym_plan_requests; v_name text; u record;
begin
  if not is_platform_admin() then raise exception 'Only the platform decides plan changes.' using errcode = '42501'; end if;
  if not p_approve and length(btrim(coalesce(p_reason, ''))) = 0 then raise exception 'Say why, so the owner knows.'; end if;
  select * into r from gym_plan_requests where id = p_id and status = 'pending' for update;
  if r.id is null then raise exception 'That request has already been decided.'; end if;
  select name into v_name from platform_plans where key = r.to_plan;
  if p_approve then
    if not exists (select 1 from platform_plans where key = r.to_plan and is_active) then
      raise exception 'That plan is no longer active. Decline it and say so.';
    end if;
    update gyms set plan = r.to_plan where id = r.gym_id;
  end if;
  update gym_plan_requests set status = case when p_approve then 'approved' else 'declined' end,
         reason = case when p_approve then nullif(btrim(coalesce(p_reason, '')), '') else btrim(p_reason) end,
         decided_by = auth.uid(), decided_at = now()
   where id = r.id;
  perform act_as_gym(r.gym_id);
  for u in select user_id from gym_roles where gym_id = r.gym_id and role = 'admin' and status = 'active' loop
    perform notify_once(u.user_id, 'system',
      case when p_approve then 'Your gym is now on ' || v_name else 'About your plan change' end,
      case when p_approve then 'Core Fitness approved it. Your next bill is the ' || v_name || ' price; the date it is due stays the same.'
           else 'Core Fitness did not change it: ' || btrim(p_reason) end,
      '/subscription', 'plan-request-' || r.id, r.gym_id);
  end loop;
  perform act_as_gym(null);
  perform platform_log(r.gym_id, case when p_approve then 'gym.plan' else 'gym.plan_request_declined' end,
    case when p_approve then (select name from gyms where id = r.gym_id) || ' moved to ' || v_name || ' (the owner asked)'
         else 'Declined ' || (select name from gyms where id = r.gym_id) || '''s move to ' || v_name end,
    jsonb_build_object('request', r.id, 'plan', r.to_plan));
end;
$$;
revoke all on function platform_decide_plan_request(uuid, boolean, text) from public, anon;
grant execute on function platform_decide_plan_request(uuid, boolean, text) to authenticated;

-- ---- the probe's marker ----------------------------------------------------------------
create or replace function migration_0320_applied() returns boolean
language sql immutable as $fn$ select true $fn$;
revoke all on function migration_0320_applied() from public, anon;
grant execute on function migration_0320_applied() to authenticated;
