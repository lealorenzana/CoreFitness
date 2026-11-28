-- ============================================================================
-- 0286: AI cost, income and margin per gym (task 2, 2026-11-28)
-- ============================================================================
-- 0149 estimated the AI coach's cost in dollars at a fixed $2 / $10 per million
-- tokens. The platform now sees, per gym and period, what that cost was in
-- pesos, what the gym paid for AI (top-ups, 0189/0224) and what it paid Core
-- Fitness in all (top-ups + gym_payments), so a gym whose AI costs more than it
-- paid is flagged.
--
-- Nothing is invented: the token prices start at 0149's numbers and the dollar
-- to peso rate starts EMPTY. Until the platform owner types a rate, pesos are
-- not computed and no gym is flagged (the screen says why).
-- ============================================================================

alter table platform_billing
  add column if not exists ai_usd_php numeric(8,2) check (ai_usd_php > 0),
  add column if not exists ai_usd_per_mtok_in numeric(8,3) not null default 2 check (ai_usd_per_mtok_in >= 0),
  add column if not exists ai_usd_per_mtok_out numeric(8,3) not null default 10 check (ai_usd_per_mtok_out >= 0);

create or replace function platform_ai_rates()
returns table (usd_php numeric, usd_per_mtok_in numeric, usd_per_mtok_out numeric)
language sql stable security definer set search_path = public as $$
  select b.ai_usd_php, b.ai_usd_per_mtok_in, b.ai_usd_per_mtok_out from platform_billing b where is_platform_admin() limit 1;
$$;
revoke all on function platform_ai_rates() from public, anon;
grant execute on function platform_ai_rates() to authenticated;

create or replace function platform_set_ai_rates(p_usd_php numeric, p_in numeric, p_out numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform sets AI rates.' using errcode = '42501'; end if;
  if p_usd_php is not null and p_usd_php <= 0 then raise exception 'A dollar is worth more than ₱0.'; end if;
  if p_in is null or p_in < 0 or p_out is null or p_out < 0 then raise exception 'Give both token prices.'; end if;
  update platform_billing set ai_usd_php = p_usd_php, ai_usd_per_mtok_in = p_in, ai_usd_per_mtok_out = p_out where id;
  if not found then raise exception 'Platform billing is not set up.'; end if;
  perform platform_log(null, 'ai.rates_set', 'AI rates: ₱' || coalesce(p_usd_php::text, 'not set') || ' per $1, $'
    || p_in || ' / $' || p_out || ' per million tokens', null);
end;
$$;
revoke all on function platform_set_ai_rates(numeric, numeric, numeric) from public, anon;
grant execute on function platform_set_ai_rates(numeric, numeric, numeric) to authenticated;

/**
 * Per gym, the last p_days (Manila days, as 0149): the coach's cost in dollars at
 * the platform's token prices, in pesos when a rate is set (else null), the AI
 * top-ups paid, and everything paid to Core Fitness (top-ups + gym_payments).
 */
create or replace function platform_ai_money(p_days int default 30)
returns table (gym_id uuid, cost_usd numeric, cost_php numeric, topups_paid numeric, plan_paid numeric)
language sql stable security definer set search_path = public as $$
  with r as (select * from platform_billing limit 1),
  d as (select greatest(1, least(coalesce(p_days, 30), 365)) n),
  u as (
    select u.gym_id, sum(u.tokens_in)::numeric i, sum(u.tokens_out)::numeric o
      from ai_usage_days u, d where u.day > (now() at time zone 'Asia/Manila')::date - d.n group by u.gym_id),
  t as (
    select t.gym_id, sum(t.amount) amt from ai_topups t, d
     where t.status = 'paid' and coalesce(t.decided_at, t.created_at) > now() - make_interval(days => d.n) group by t.gym_id),
  p as (
    select p.gym_id, sum(p.amount) amt from gym_payments p, d
     where p.paid_on > (now() at time zone 'Asia/Manila')::date - d.n group by p.gym_id)
  select g.id,
         round(coalesce(u.i, 0) * r.ai_usd_per_mtok_in / 1e6 + coalesce(u.o, 0) * r.ai_usd_per_mtok_out / 1e6, 4),
         round((coalesce(u.i, 0) * r.ai_usd_per_mtok_in / 1e6 + coalesce(u.o, 0) * r.ai_usd_per_mtok_out / 1e6) * r.ai_usd_php, 2),
         coalesce(t.amt, 0), coalesce(p.amt, 0)
    from gyms g cross join r
    left join u on u.gym_id = g.id left join t on t.gym_id = g.id left join p on p.gym_id = g.id
   where is_platform_admin();
$$;
revoke all on function platform_ai_money(int) from public, anon;
grant execute on function platform_ai_money(int) to authenticated;
