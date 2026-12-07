-- 0316: Coach pay reaches every month the gym has, one month at a time (owner, 2026-12-08).
--
-- coach_earnings() (0235) returns at most the last 24 months and coach_dues() the last 36, so after a few years
-- the oldest months could no longer be opened. Loading the whole history at once would grow with every coach and
-- every month, so instead:
--   coach_pay_first_months()  the first month each table has (the app lists every month from there to now)
--   coach_earnings_month(d)   the gym's share for one month, the same rows coach_earnings() gives for it
--   coach_dues_month(d)       the dues for one month, the same rows coach_dues() gives for it
-- The same guards as 0235: front desk sees every coach, a coach sees only their own, anyone else is refused.
-- 0235's two functions are unchanged (the coach app and the recent months still use them).

create or replace function coach_pay_first_months()
returns table (share_from date, dues_from date)
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); r record;
begin
  if v_gym is null or auth.uid() is null then return; end if;
  if not is_front_desk() and get_my_role() is distinct from 'trainer' then
    raise exception 'Only coaches and the front desk see coach pay.' using errcode = '42501';
  end if;
  select * into r from coaching_house_rules(v_gym);
  return query select
    case when r.cut_on then (
      select least(
        (select min(date_trunc('month', (c.paid_at at time zone 'Asia/Manila'))::date) from coachings c
          where c.gym_id = v_gym and c.fee_mode = 'trainer_direct' and c.paid_at is not null
            and (is_front_desk() or c.trainer_id = auth.uid())),
        (select min(s.month) from coach_cut_settlements s
          where s.gym_id = v_gym and (is_front_desk() or s.trainer_id = auth.uid())))
    ) end,
    case when r.dues_on then r.dues_since end;
end;
$$;
revoke all on function coach_pay_first_months() from public, anon;
grant execute on function coach_pay_first_months() to authenticated;

create or replace function coach_earnings_month(p_month date)
returns table (trainer_id uuid, trainer_name text, month date, paid_total numeric, packages int,
               percent numeric, owed numeric, settled boolean, settled_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); r record; v_m date := date_trunc('month', p_month)::date;
begin
  if v_gym is null or auth.uid() is null or p_month is null then return; end if;
  if not is_front_desk() and get_my_role() is distinct from 'trainer' then
    raise exception 'Only coaches and the front desk see coaching earnings.' using errcode = '42501';
  end if;
  select * into r from coaching_house_rules(v_gym);
  if not r.cut_on or v_m > date_trunc('month', manila_today())::date then return; end if;
  return query
  with paid as (
    select c.trainer_id as tid, sum(coalesce(c.price, 0)) as total, count(*)::int as n
      from coachings c
     where c.gym_id = v_gym and c.fee_mode = 'trainer_direct' and c.paid_at is not null
       and date_trunc('month', (c.paid_at at time zone 'Asia/Manila'))::date = v_m
     group by 1
  ), coaches as (
    -- Today's coaches, plus anyone paid or settled that month (a coach who has since left still shows).
    select gr.user_id as tid from gym_roles gr where gr.gym_id = v_gym and gr.role = 'trainer' and gr.status = 'active'
    union select pd.tid from paid pd
    union select s.trainer_id from coach_cut_settlements s where s.gym_id = v_gym and s.month = v_m
  )
  select co.tid, display_name_of(co.tid), v_m,
         coalesce(s.paid_total, pd.total, 0)::numeric, coalesce(pd.n, 0),
         coalesce(s.percent, r.cut_percent)::numeric,
         coalesce(s.amount, round(coalesce(pd.total, 0) * r.cut_percent / 100, 2))::numeric,
         s.trainer_id is not null, s.marked_at
    from coaches co
    left join paid pd on pd.tid = co.tid
    left join coach_cut_settlements s on s.gym_id = v_gym and s.trainer_id = co.tid and s.month = v_m
   where is_front_desk() or co.tid = auth.uid()
   order by 2;
end;
$$;
revoke all on function coach_earnings_month(date) from public, anon;
grant execute on function coach_earnings_month(date) to authenticated;

create or replace function coach_dues_month(p_month date)
returns table (trainer_id uuid, trainer_name text, month date, due numeric, paid numeric,
               method text, recorded_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); r record; v_m date := date_trunc('month', p_month)::date;
begin
  if v_gym is null or auth.uid() is null or p_month is null then return; end if;
  if not is_front_desk() and get_my_role() is distinct from 'trainer' then
    raise exception 'Only coaches and the front desk see coach dues.' using errcode = '42501';
  end if;
  select * into r from coaching_house_rules(v_gym);
  if not r.dues_on or r.dues_since is null or v_m < r.dues_since
     or v_m > date_trunc('month', manila_today())::date then return; end if;
  -- The same months coach_dues() owes: from dues_since or the month the coach joined, whichever is later.
  return query
  select gr.user_id, display_name_of(gr.user_id), v_m, r.dues_amount::numeric,
         d.amount::numeric, d.method, d.recorded_at
    from gym_roles gr
    left join coach_dues_payments d on d.gym_id = v_gym and d.trainer_id = gr.user_id and d.month = v_m
   where gr.gym_id = v_gym and gr.role = 'trainer' and gr.status = 'active'
     and date_trunc('month', gr.created_at at time zone 'Asia/Manila')::date <= v_m
     and (is_front_desk() or gr.user_id = auth.uid())
   order by 2;
end;
$$;
revoke all on function coach_dues_month(date) from public, anon;
grant execute on function coach_dues_month(date) to authenticated;

create or replace function migration_0316_applied() returns boolean
language sql immutable as $marker$ select true $marker$;
revoke all on function migration_0316_applied() from public, anon;
grant execute on function migration_0316_applied() to authenticated;
comment on function migration_0316_applied() is
  'Marker for scripts/probe-migrations.py. Delete only alongside the probe entry.';
