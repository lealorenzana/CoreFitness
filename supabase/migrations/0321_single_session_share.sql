-- 0321: the gym's share of single 1-on-1 sessions (owner, 2026-12-09).
--
-- A real gym's way: a member pays the coach for a one day session, and the coach pays the gym a set amount for
-- it, the same day. 0235's share counts packages only, because a single session records no price. This is a fixed
-- amount per session instead, so no price is needed. The owner's answers:
--   single_cut_on / single_cut_amount   a fixed peso amount per single session (off at every gym, nothing changes
--                                       until its owner says so)
--   single_cut_group  'per_session'     a small group session (0296) owes the amount once
--                     'per_member'      it owes the amount once for each person in it
--   What counts: a completed single session. Approved, not cancelled, its end has passed, not marked a no show,
--   not paid to the gym at the desk (payment_id: the gym already holds that money), and not part of a package (the
--   coach app's rule: the member had no package with that coach that day). From the day the share was switched on.
--   Settling: the desk marks a coach's day paid, usually the same day. Each session is marked on its own
--   (single_share_paid), so a session that finishes after the desk marked the day shows as owed again, never lost.
--   Only the owner undoes. A member sees that the rule exists (their Terms say so), never the amount.
-- RLS on and no policy for the new table: definer functions only. Safe to paste again.

-- ---- 1. the owner's settings ------------------------------------------------------------------------------------
alter table gym_settings add column if not exists single_cut_on boolean not null default false;
alter table gym_settings add column if not exists single_cut_amount numeric(10,2) not null default 0;
alter table gym_settings add column if not exists single_cut_group text not null default 'per_session';
alter table gym_settings add column if not exists single_cut_since date;
alter table gym_settings drop constraint if exists gym_settings_single_cut_check;
alter table gym_settings add constraint gym_settings_single_cut_check
  check (single_cut_amount >= 0 and single_cut_group in ('per_session', 'per_member'));

-- Everyone in the gym reads whether the share is on (a member's Terms say so). The amount and the group rule are
-- between the gym and its coaches: a member gets them as null. Called with no signed-in user (inside another
-- definer function), it answers in full.
create or replace function single_session_share(p_gym uuid default null)
returns table (share_on boolean, amount numeric, group_mode text, since date)
language sql stable security definer set search_path = public as $$
  select coalesce(gs.single_cut_on, false),
         case when x.sees_money then coalesce(gs.single_cut_amount, 0) end,
         case when x.sees_money then coalesce(gs.single_cut_group, 'per_session') end,
         case when x.sees_money then gs.single_cut_since end
    from (select coalesce(p_gym, current_gym_id()) g,
                 (auth.uid() is null or get_my_role() in ('admin', 'staff', 'trainer')) sees_money) x
    left join gym_settings gs on gs.gym_id = x.g;
$$;
revoke all on function single_session_share(uuid) from public, anon;
grant execute on function single_session_share(uuid) to authenticated;

create or replace function set_single_session_share(p_on boolean, p_amount numeric, p_group text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if get_my_role() is distinct from 'admin' then
    raise exception 'Only the gym owner can change how coaching works.' using errcode = '42501';
  end if;
  if coalesce(p_on, false) and (p_amount is null or p_amount <= 0 or p_amount > 100000) then
    raise exception 'The gym''s share of a single session is an amount above zero.';
  end if;
  if p_group is null or p_group not in ('per_session', 'per_member') then
    raise exception 'Choose once per session or once for each person in it.';
  end if;
  update gym_settings
     set single_cut_amount = case when coalesce(p_on, false) then round(p_amount, 2) else single_cut_amount end,
         single_cut_group = p_group,
         -- Switching it on starts it today: sessions before it are never counted as owed.
         single_cut_since = case when coalesce(p_on, false) and not single_cut_on then manila_today()
                                 when coalesce(p_on, false) then coalesce(single_cut_since, manila_today())
                                 else single_cut_since end,
         single_cut_on = coalesce(p_on, false)
   where gym_id = acting_gym_id();
  if not found then raise exception 'This gym has no settings yet.'; end if;
end;
$$;
revoke all on function set_single_session_share(boolean, numeric, text) from public, anon;
grant execute on function set_single_session_share(boolean, numeric, text) to authenticated;

-- ---- 2. which sessions count -------------------------------------------------------------------------------------
-- Internal: the completed single sessions of a gym between two Manila days, with how many people were in each.
create or replace function single_share_sessions(p_gym uuid, p_from date, p_to date)
returns table (session_id uuid, trainer_id uuid, day date, people int)
language sql stable security definer set search_path = public as $$
  select s.id, s.trainer_id, (s.starts_at at time zone 'Asia/Manila')::date,
         greatest(1, (select count(*)::int from pt_session_people p where p.session_id = s.id))
    from pt_sessions s
   where s.gym_id = p_gym
     and s.status = 'approved' and s.cancelled_at is null
     and s.starts_at + make_interval(mins => coalesce(s.duration_minutes, 60)) <= now()
     and s.attended is distinct from 'no_show'
     and s.payment_id is null
     and (s.starts_at at time zone 'Asia/Manila')::date between p_from and p_to
     and not exists (
       select 1 from coachings c
        where c.gym_id = s.gym_id and c.member_id = s.member_id and c.trainer_id = s.trainer_id
          and c.status in ('active', 'ended') and c.starts_on is not null
          and (s.starts_at at time zone 'Asia/Manila')::date >= c.starts_on
          and (s.starts_at at time zone 'Asia/Manila')::date
              <= least(coalesce(c.ends_on, 'infinity'::date), coalesce((c.ended_at at time zone 'Asia/Manila')::date, 'infinity'::date)));
$$;
revoke all on function single_share_sessions(uuid, date, date) from public, anon, authenticated;

-- ---- 3. what was paid --------------------------------------------------------------------------------------------
create table if not exists single_share_paid (
  session_id  uuid primary key references pt_sessions(id) on delete cascade,
  gym_id      uuid not null references gyms(id) on delete cascade,
  trainer_id  uuid not null references profiles(id) on delete cascade,
  day         date not null,
  units       int not null check (units between 1 and 4),
  amount      numeric(10,2) not null check (amount >= 0),
  marked_by   uuid references profiles(id) on delete set null,
  marked_at   timestamptz not null default now()
);
create index if not exists single_share_paid_day on single_share_paid (gym_id, trainer_id, day);
alter table single_share_paid enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('single_share_paid' = any (l)) then
    l := array_append(l, 'single_share_paid');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

-- Each coach's days between two dates (newest first): completed single sessions, what is still owed (at today's
-- amount and group rule) and what was already paid. The desk sees every coach, a coach only their own.
create or replace function single_session_shares(p_from date, p_to date)
returns table (trainer_id uuid, trainer_name text, day date, sessions int, open_sessions int, owed numeric,
               paid numeric, paid_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); r record; v_from date; v_to date;
begin
  if v_gym is null or auth.uid() is null or p_from is null or p_to is null then return; end if;
  if not is_front_desk() and get_my_role() is distinct from 'trainer' then
    raise exception 'Only coaches and the front desk see coach pay.' using errcode = '42501';
  end if;
  select * into r from single_session_share(v_gym);
  if not r.share_on or r.since is null then return; end if;
  v_to := least(p_to, manila_today());
  v_from := greatest(p_from, r.since, v_to - 92);
  if v_from > v_to then return; end if;
  return query
  with s as (
    select x.session_id, x.trainer_id, x.day,
           case when r.group_mode = 'per_member' then x.people else 1 end as units
      from single_share_sessions(v_gym, v_from, v_to) x
     where is_front_desk() or x.trainer_id = auth.uid()
  ), paid as (
    select p.trainer_id, p.day, sum(p.amount) as amt, max(p.marked_at) as at, count(*)::int as n
      from single_share_paid p
     where p.gym_id = v_gym and p.day between v_from and v_to and (is_front_desk() or p.trainer_id = auth.uid())
     group by 1, 2
  ), days as (
    select s.trainer_id, s.day, count(*)::int as n,
           count(*) filter (where pp.session_id is null)::int as open_n,
           coalesce(sum(s.units) filter (where pp.session_id is null), 0) as open_units
      from s left join single_share_paid pp on pp.session_id = s.session_id
     group by 1, 2
  )
  select coalesce(d.trainer_id, pd.trainer_id), display_name_of(coalesce(d.trainer_id, pd.trainer_id)),
         coalesce(d.day, pd.day), greatest(coalesce(d.n, 0), coalesce(pd.n, 0)), coalesce(d.open_n, 0),
         round(coalesce(d.open_units, 0) * r.amount, 2)::numeric, coalesce(pd.amt, 0)::numeric, pd.at
    from days d
    full join paid pd on pd.trainer_id = d.trainer_id and pd.day = d.day
   order by 3 desc, 2;
end;
$$;
revoke all on function single_session_shares(date, date) from public, anon;
grant execute on function single_session_shares(date, date) to authenticated;

-- The desk marks a coach's day paid: every completed single session of that day not yet marked, at today's amount.
create or replace function settle_single_shares(p_trainer uuid, p_day date) returns numeric
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); r record; v_n int; v_total numeric;
begin
  if not is_front_desk() then raise exception 'The front desk records what a coach gave the gym.' using errcode = '42501'; end if;
  select * into r from single_session_share(v_gym);
  if not r.share_on then raise exception 'This gym does not take a share of single sessions.'; end if;
  if p_day is null or p_day > manila_today() then raise exception 'That day has not happened yet.'; end if;
  if p_day < r.since then raise exception 'The share started on %.', to_char(r.since, 'FMMonth FMDD, YYYY'); end if;
  with ins as (
    insert into single_share_paid (session_id, gym_id, trainer_id, day, units, amount, marked_by)
    select x.session_id, v_gym, x.trainer_id, x.day,
           case when r.group_mode = 'per_member' then x.people else 1 end,
           round((case when r.group_mode = 'per_member' then x.people else 1 end) * r.amount, 2), auth.uid()
      from single_share_sessions(v_gym, p_day, p_day) x
     where x.trainer_id = p_trainer
       and not exists (select 1 from single_share_paid p where p.session_id = x.session_id)
    returning amount)
  select count(*)::int, coalesce(sum(amount), 0) into v_n, v_total from ins;
  if v_n = 0 then raise exception 'Nothing is owed for that day.'; end if;
  return v_total;
end;
$$;
revoke all on function settle_single_shares(uuid, date) from public, anon;
grant execute on function settle_single_shares(uuid, date) to authenticated;

create or replace function unsettle_single_shares(p_trainer uuid, p_day date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if get_my_role() is distinct from 'admin' then raise exception 'Only the gym owner can undo a recorded payment.' using errcode = '42501'; end if;
  delete from single_share_paid where gym_id = current_gym_id() and trainer_id = p_trainer and day = p_day;
  if not found then raise exception 'That day was not marked paid.'; end if;
end;
$$;
revoke all on function unsettle_single_shares(uuid, date) from public, anon;
grant execute on function unsettle_single_shares(uuid, date) to authenticated;

create or replace function migration_0321_applied() returns boolean
language sql immutable as $marker$ select true $marker$;
revoke all on function migration_0321_applied() from public, anon;
grant execute on function migration_0321_applied() to authenticated;
comment on function migration_0321_applied() is
  'Marker for scripts/probe-migrations.py. Delete only alongside the probe entry.';
