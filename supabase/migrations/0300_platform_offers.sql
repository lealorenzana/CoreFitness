-- 0300: the platform's offers to gyms (2026-11-29, the owner's queue: super admin).
--
--   * A discount for one gym: a percent, or an amount off each month; for N months or for good; a note. One at a
--     time per gym: a new one ends the old one. Only the platform sets it (gym_discounts, definer functions only).
--   * Promo codes: a code, the same kind of discount, how many gyms may use it, an expiry date. An applicant types
--     it before paying; a gym owner types it on Your plan. Each gym or application uses a code once.
--   * The new-customer offer: one switch on the platform (platform_billing.new_offer_*). While it is on, every new
--     application carries it, and the gym gets it when it is let in. A promo code replaces it (never both).
--   * Extra trial days need nothing new: the default is Plans → Free days at the start (platform_plans.trial_days),
--     one gym is Bill this gym → Change the date.
--
-- How a discount prices a payment: it covers the months that start inside its window. The window starts at the
-- gym's next unpaid month when the discount is set (for a gym let in with an offer: the end of its trial, or the day
-- it was let in when it paid first), and lasts N months (or for good). A payment of n months counts each month on
-- its own: a yearly payment is twelve months at a twelfth of the yearly price. Percent: that share off each covered
-- month; amount: that much off each covered month, never below zero. Every place that prices a subscription asks
-- gym_price_quote(): PayMongo (paymongo_prepare_platform), the bill (issue_gym_bill), Your plan (my_gym_price), and
-- the applicant's payment (application_plan_due). A reference payment's amount is typed by the owner; Your plan
-- shows them the discounted amount to send, and the platform sees the discount beside the claim.

-- ---- 1. tables ---------------------------------------------------------------------------------------------------
create table if not exists promo_codes (
  id         uuid primary key default gen_random_uuid(),
  code       text not null check (code ~ '^[A-Z0-9]{3,24}$'),
  kind       text not null check (kind in ('percent', 'amount')),
  value      numeric(10,2) not null check (value > 0),
  months     int check (months is null or months between 1 and 60),
  max_uses   int check (max_uses is null or max_uses between 1 and 100000),
  expires_on date,
  note       text check (note is null or length(note) <= 300),
  active     boolean not null default true,
  created_by uuid references profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (kind <> 'percent' or value <= 100)
);
create unique index if not exists promo_codes_code on promo_codes (code);

create table if not exists gym_discounts (
  id            uuid primary key default gen_random_uuid(),
  gym_id        uuid not null references gyms(id) on delete cascade,
  kind          text not null check (kind in ('percent', 'amount')),
  value         numeric(10,2) not null check (value > 0),
  months        int check (months is null or months between 1 and 60),
  starts_on     date not null,
  note          text check (note is null or length(note) <= 300),
  source        text not null check (source in ('platform', 'promo', 'new_customer')),
  promo_code_id uuid references promo_codes(id) on delete set null,
  created_by    uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now(),
  ended_at      timestamptz,
  ended_by      uuid references profiles(id) on delete set null,
  check (kind <> 'percent' or value <= 100)
);
create unique index if not exists gym_discounts_one_live on gym_discounts (gym_id) where ended_at is null;

create table if not exists promo_redemptions (
  id             uuid primary key default gen_random_uuid(),
  promo_code_id  uuid not null references promo_codes(id) on delete cascade,
  gym_id         uuid references gyms(id) on delete cascade,
  application_id uuid references gym_applications(id) on delete cascade,
  redeemed_by    uuid references profiles(id) on delete set null default auth.uid(),
  redeemed_at    timestamptz not null default now(),
  check ((gym_id is null) <> (application_id is null))
);
create unique index if not exists promo_once_per_gym on promo_redemptions (promo_code_id, gym_id) where gym_id is not null;
create unique index if not exists promo_once_per_application on promo_redemptions (promo_code_id, application_id) where application_id is not null;

alter table promo_codes       enable row level security;
alter table gym_discounts     enable row level security;
alter table promo_redemptions enable row level security;
revoke all on promo_codes, gym_discounts, promo_redemptions from anon;
-- No policy on any of the three: definer functions only.

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('gym_discounts' = any (l)) then
    l := array_append(l, 'gym_discounts');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

alter table platform_billing
  add column if not exists new_offer_on     boolean not null default false,
  add column if not exists new_offer_kind   text,
  add column if not exists new_offer_value  numeric(10,2),
  add column if not exists new_offer_months int,
  add column if not exists new_offer_note   text;
alter table platform_billing drop constraint if exists platform_billing_new_offer_check;
alter table platform_billing add constraint platform_billing_new_offer_check check (
  not new_offer_on or (new_offer_kind in ('percent', 'amount') and new_offer_value > 0
    and (new_offer_kind <> 'percent' or new_offer_value <= 100)
    and (new_offer_months is null or new_offer_months between 1 and 60)));

alter table gym_applications
  add column if not exists discount_kind   text check (discount_kind is null or discount_kind in ('percent', 'amount')),
  add column if not exists discount_value  numeric(10,2),
  add column if not exists discount_months int,
  add column if not exists discount_note   text,
  add column if not exists discount_source text check (discount_source is null or discount_source in ('promo', 'new_customer')),
  add column if not exists promo_code_id   uuid references promo_codes(id) on delete set null;

alter table gym_bills
  add column if not exists full_amount numeric(10,2),
  add column if not exists discount    numeric(10,2) not null default 0;

-- ---- 2. pricing (internal) ---------------------------------------------------------------------------------------
-- The live discount of a gym, as JSON (null when none).
create or replace function gym_discount_json(p_gym uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', d.id, 'kind', d.kind, 'value', d.value, 'months', d.months, 'starts_on', d.starts_on,
           'ends_on', case when d.months is null then null else (d.starts_on + make_interval(months => d.months))::date - 1 end,
           'note', d.note, 'source', d.source,
           'code', (select c.code from promo_codes c where c.id = d.promo_code_id))
    from gym_discounts d where d.gym_id = p_gym and d.ended_at is null;
$$;
revoke all on function gym_discount_json(uuid) from public, anon, authenticated;

-- What a discount takes off `k` months at `per` a month.
create or replace function discount_off(p_kind text, p_value numeric, p_per numeric, p_k int) returns numeric
language sql immutable set search_path = public as $$
  select case when p_kind is null or p_k <= 0 or p_per is null then 0
              when p_kind = 'percent' then round(p_per * least(p_value, 100) / 100 * p_k, 2)
              else round(least(p_value, p_per) * p_k, 2) end;
$$;
revoke all on function discount_off(text, numeric, numeric, int) from public, anon, authenticated;

/**
 * The price of n months of this gym's plan, starting on p_from (default: the next unpaid month), with its discount.
 * {plan, plan_name, months, full, discount, amount, discounted_months}. Null when the plan has no price.
 */
create or replace function gym_price_quote(p_gym uuid, p_months int, p_from date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  g gyms; pp platform_plans; d gym_discounts; v_full numeric; v_per numeric; v_n int := coalesce(p_months, 1);
  v_from date; v_k int := 0; m int; v_off numeric;
begin
  select * into g from gyms where id = p_gym;
  select * into pp from platform_plans where key = g.plan;
  if v_n = 12 and coalesce(pp.price_yearly, 0) > 0 then
    v_full := pp.price_yearly; v_per := pp.price_yearly / 12;
  elsif v_n between 1 and 24 and coalesce(pp.price_monthly, 0) > 0 then
    v_full := pp.price_monthly * v_n; v_per := pp.price_monthly;
  else
    return null;
  end if;
  v_from := coalesce(p_from, greatest(coalesce(g.paid_until + 1, manila_today()), manila_today()));
  select * into d from gym_discounts where gym_id = p_gym and ended_at is null;
  if d.id is not null then
    for m in 0 .. v_n - 1 loop
      if (v_from + make_interval(months => m))::date >= d.starts_on
         and (d.months is null or (v_from + make_interval(months => m))::date < (d.starts_on + make_interval(months => d.months))::date) then
        v_k := v_k + 1;
      end if;
    end loop;
  end if;
  v_off := least(discount_off(d.kind, d.value, v_per, v_k), v_full);
  return jsonb_build_object('plan', g.plan, 'plan_name', pp.name, 'months', v_n, 'full', v_full,
    'discount', v_off, 'amount', v_full - v_off, 'discounted_months', v_k);
end;
$$;
revoke all on function gym_price_quote(uuid, int, date) from public, anon, authenticated;

-- ---- 3. the applicant: the offer arrives with the application, a promo code may replace it -----------------------
create or replace function trg_application_offer() returns trigger
language plpgsql security definer set search_path = public as $$
declare b platform_billing;
begin
  select * into b from platform_billing limit 1;
  if new.discount_kind is null and coalesce(b.new_offer_on, false) then
    new.discount_kind := b.new_offer_kind; new.discount_value := b.new_offer_value;
    new.discount_months := b.new_offer_months; new.discount_note := b.new_offer_note; new.discount_source := 'new_customer';
  end if;
  return new;
end;
$$;
revoke all on function trg_application_offer() from public, anon, authenticated;
drop trigger if exists application_offer on gym_applications;
create trigger application_offer before insert on gym_applications for each row execute function trg_application_offer();

-- 0224's price for an applicant's plan, less their offer or promo, for the months they pay now (the window starts
-- with the first paid month).
create or replace function application_plan_due(p_application uuid)
returns table (plan_key text, plan_name text, months int, amount numeric)
language sql stable security definer set search_path = public as $$
  select q.key, q.name, q.n,
         q.full - least(discount_off(q.discount_kind, q.discount_value, q.per,
                                     least(q.n, coalesce(q.discount_months, q.n))), q.full)
    from (select p.key, p.name, a.discount_kind, a.discount_value, a.discount_months,
                 case when a.billing = 'yearly' and coalesce(p.price_yearly, 0) > 0 then 12 else 1 end as n,
                 case when a.billing = 'yearly' and coalesce(p.price_yearly, 0) > 0 then p.price_yearly else p.price_monthly end as full,
                 case when a.billing = 'yearly' and coalesce(p.price_yearly, 0) > 0 then p.price_yearly / 12 else p.price_monthly end as per
            from gym_applications a
            join platform_plans p on p.key = a.plan_key
           where a.id = p_application
             and p.key <> 'trial'
             and coalesce(p.price_monthly, 0) > 0) q;
$$;
revoke all on function application_plan_due(uuid) from public, anon, authenticated;

-- What the applicant sees: their plan's price, the discount and what they pay now. Null when they may not see it.
create or replace function application_price(p_application uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not may_file_for_application(p_application) then null else (
    select jsonb_build_object(
      'discount', case when a.discount_kind is null then null else jsonb_build_object('kind', a.discount_kind, 'value', a.discount_value,
                    'months', a.discount_months, 'note', a.discount_note, 'source', a.discount_source,
                    'code', (select c.code from promo_codes c where c.id = a.promo_code_id)) end,
      'due', (select to_jsonb(d) from application_plan_due(a.id) d))
      from gym_applications a where a.id = p_application) end;
$$;
revoke all on function application_price(uuid) from public, anon;
grant execute on function application_price(uuid) to authenticated;

-- A promo code that may be used now, or the reason it may not.
create or replace function promo_usable(p_code text) returns promo_codes
language plpgsql stable security definer set search_path = public as $$
declare c promo_codes;
begin
  select * into c from promo_codes where code = upper(btrim(coalesce(p_code, '')));
  if c.id is null or not c.active then raise exception 'That code is not valid.'; end if;
  if c.expires_on is not null and c.expires_on < manila_today() then raise exception 'That code has expired.'; end if;
  if c.max_uses is not null and (select count(*) from promo_redemptions r where r.promo_code_id = c.id) >= c.max_uses then
    raise exception 'That code has been used up.';
  end if;
  return c;
end;
$$;
revoke all on function promo_usable(text) from public, anon, authenticated;

create or replace function apply_promo_to_application(p_application uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c promo_codes; a gym_applications;
begin
  if not may_file_for_application(p_application) then raise exception 'You cannot change that application.' using errcode = '42501'; end if;
  select * into a from gym_applications where id = p_application for update;
  if a.status is distinct from 'pending' then raise exception 'This application is no longer open.'; end if;
  if exists (select 1 from application_payments x where x.application_id = a.id and x.status = 'paid') then
    raise exception 'Your plan is already paid. Ask Core Fitness in the conversation.';
  end if;
  if exists (select 1 from promo_redemptions r join promo_codes x on x.id = r.promo_code_id
              where x.code = upper(btrim(coalesce(p_code, ''))) and r.application_id = a.id) then
    raise exception 'You already used that code.';
  end if;
  c := promo_usable(p_code);
  insert into promo_redemptions (promo_code_id, application_id) values (c.id, a.id);
  update gym_applications set discount_kind = c.kind, discount_value = c.value, discount_months = c.months,
         discount_note = c.note, discount_source = 'promo', promo_code_id = c.id
   where id = a.id;
  return application_price(a.id);
end;
$$;
revoke all on function apply_promo_to_application(uuid, text) from public, anon;
grant execute on function apply_promo_to_application(uuid, text) to authenticated;

-- Let in: the application's offer or promo becomes the gym's discount, from its first paid month.
create or replace function trg_application_discount_to_gym() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_start date;
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and new.gym_id is not null and new.discount_kind is not null then
    select greatest(coalesce(g.paid_until + 1, manila_today()), manila_today())
      into v_start from gyms g where g.id = new.gym_id;
    -- A gym that paid before approval starts today: its first payment is inside the window.
    if exists (select 1 from application_payments x where x.application_id = new.id and x.status = 'paid') then
      v_start := manila_today();
    end if;
    update gym_discounts set ended_at = now() where gym_id = new.gym_id and ended_at is null;
    insert into gym_discounts (gym_id, kind, value, months, starts_on, note, source, promo_code_id, created_by)
    values (new.gym_id, new.discount_kind, new.discount_value, new.discount_months, v_start, new.discount_note,
            case when new.discount_source = 'promo' then 'promo' else 'new_customer' end, new.promo_code_id, auth.uid());
  end if;
  return null;
end;
$$;
revoke all on function trg_application_discount_to_gym() from public, anon, authenticated;
drop trigger if exists application_discount_to_gym on gym_applications;
create trigger application_discount_to_gym after update of status on gym_applications
  for each row execute function trg_application_discount_to_gym();

-- ---- 4. the gym owner ------------------------------------------------------------------------------------------------
-- Your plan: a month and a year at this gym's price, with the discount said.
create or replace function my_gym_price() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when role_in_gym(current_gym_id()) is distinct from 'admin' then null else jsonb_build_object(
    'month', gym_price_quote(current_gym_id(), 1), 'year', gym_price_quote(current_gym_id(), 12),
    'discount', gym_discount_json(current_gym_id())) end;
$$;
revoke all on function my_gym_price() from public, anon;
grant execute on function my_gym_price() to authenticated;

create or replace function redeem_promo_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); c promo_codes; g gyms;
begin
  if role_in_gym(v_gym) is distinct from 'admin' then raise exception 'Only the owner uses a code.' using errcode = '42501'; end if;
  if exists (select 1 from promo_redemptions r join promo_codes x on x.id = r.promo_code_id
              where x.code = upper(btrim(coalesce(p_code, ''))) and r.gym_id = v_gym) then
    raise exception 'Your gym already used that code.';
  end if;
  c := promo_usable(p_code);
  select * into g from gyms where id = v_gym;
  insert into promo_redemptions (promo_code_id, gym_id) values (c.id, v_gym);
  update gym_discounts set ended_at = now(), ended_by = auth.uid() where gym_id = v_gym and ended_at is null;
  insert into gym_discounts (gym_id, kind, value, months, starts_on, note, source, promo_code_id, created_by)
  values (v_gym, c.kind, c.value, c.months, greatest(coalesce(g.paid_until + 1, manila_today()), manila_today()),
          c.note, 'promo', c.id, auth.uid());
  perform platform_log(v_gym, 'billing.promo_used', g.name || ' used the code ' || c.code, jsonb_build_object('code', c.code));
  return my_gym_price();
end;
$$;
revoke all on function redeem_promo_code(text) from public, anon;
grant execute on function redeem_promo_code(text) to authenticated;

-- ---- 5. the platform -------------------------------------------------------------------------------------------------
create or replace function platform_set_gym_discount(p_gym uuid, p_kind text, p_value numeric, p_months int, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare g gyms;
begin
  if not is_platform_admin() then raise exception 'Only the platform gives a discount.' using errcode = '42501'; end if;
  select * into g from gyms where id = p_gym;
  if g.id is null then raise exception 'That gym is not here.'; end if;
  if p_kind not in ('percent', 'amount') or p_value is null or p_value <= 0 or (p_kind = 'percent' and p_value > 100) then
    raise exception 'A discount is 1 to 100 percent, or an amount off each month.';
  end if;
  if p_months is not null and p_months not between 1 and 60 then raise exception 'For 1 to 60 months, or for good.'; end if;
  update gym_discounts set ended_at = now(), ended_by = auth.uid() where gym_id = g.id and ended_at is null;
  insert into gym_discounts (gym_id, kind, value, months, starts_on, note, source, created_by)
  values (g.id, p_kind, p_value, p_months, greatest(coalesce(g.paid_until + 1, manila_today()), manila_today()),
          nullif(btrim(coalesce(p_note, '')), ''), 'platform', auth.uid());
  perform platform_log(g.id, 'billing.discount', g.name || ': ' || case when p_kind = 'percent' then p_value || '% off' else '₱' || p_value || ' off a month' end
    || case when p_months is null then ', for good' else ' for ' || p_months || ' months' end,
    jsonb_build_object('kind', p_kind, 'value', p_value, 'months', p_months, 'note', p_note));
  return gym_discount_json(g.id);
end;
$$;
revoke all on function platform_set_gym_discount(uuid, text, numeric, int, text) from public, anon;
grant execute on function platform_set_gym_discount(uuid, text, numeric, int, text) to authenticated;

create or replace function platform_end_gym_discount(p_gym uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform ends a discount.' using errcode = '42501'; end if;
  update gym_discounts set ended_at = now(), ended_by = auth.uid() where gym_id = p_gym and ended_at is null;
  if found then perform platform_log(p_gym, 'billing.discount_ended', 'Discount ended', '{}'::jsonb); end if;
end;
$$;
revoke all on function platform_end_gym_discount(uuid) from public, anon;
grant execute on function platform_end_gym_discount(uuid) to authenticated;

-- One gym's discount and what its next month and year cost; with no gym, every live discount.
create or replace function platform_gym_discounts(p_gym uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_platform_admin() then null
    when p_gym is not null then jsonb_build_object('discount', gym_discount_json(p_gym),
      'month', gym_price_quote(p_gym, 1), 'year', gym_price_quote(p_gym, 12))
    else coalesce((select jsonb_agg(gym_discount_json(d.gym_id) || jsonb_build_object('gym_id', d.gym_id, 'gym_name', g.name) order by g.name)
                     from gym_discounts d join gyms g on g.id = d.gym_id where d.ended_at is null), '[]'::jsonb) end;
$$;
revoke all on function platform_gym_discounts(uuid) from public, anon;
grant execute on function platform_gym_discounts(uuid) to authenticated;

create or replace function platform_save_promo(p_id uuid, p_code text, p_kind text, p_value numeric, p_months int,
  p_max_uses int, p_expires_on date, p_note text, p_active boolean) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id; v_code text := upper(btrim(coalesce(p_code, '')));
begin
  if not is_platform_admin() then raise exception 'Only the platform makes codes.' using errcode = '42501'; end if;
  if v_code !~ '^[A-Z0-9]{3,24}$' then raise exception 'A code is 3 to 24 letters and numbers.'; end if;
  if p_kind not in ('percent', 'amount') or p_value is null or p_value <= 0 or (p_kind = 'percent' and p_value > 100) then
    raise exception 'A discount is 1 to 100 percent, or an amount off each month.';
  end if;
  if exists (select 1 from promo_codes where code = v_code and id is distinct from p_id) then raise exception 'That code already exists.'; end if;
  if v_id is null then
    insert into promo_codes (code, kind, value, months, max_uses, expires_on, note, active)
    values (v_code, p_kind, p_value, p_months, p_max_uses, p_expires_on, nullif(btrim(coalesce(p_note, '')), ''), coalesce(p_active, true))
    returning id into v_id;
  else
    -- A code already used keeps its words: changing a used code's terms would change what was promised.
    if exists (select 1 from promo_redemptions where promo_code_id = v_id) and exists (
         select 1 from promo_codes c where c.id = v_id and (c.code, c.kind, c.value, c.months) is distinct from (v_code, p_kind, p_value, p_months)) then
      raise exception 'This code has been used: you can change its limit, expiry, note or switch it off, not its discount.';
    end if;
    update promo_codes set code = v_code, kind = p_kind, value = p_value, months = p_months, max_uses = p_max_uses,
           expires_on = p_expires_on, note = nullif(btrim(coalesce(p_note, '')), ''), active = coalesce(p_active, true)
     where id = v_id;
    if not found then raise exception 'That code is not here.'; end if;
  end if;
  perform platform_log(null, 'billing.promo_saved', 'Promo code ' || v_code || ' saved', jsonb_build_object('code', v_code));
  return v_id;
end;
$$;
revoke all on function platform_save_promo(uuid, text, text, numeric, int, int, date, text, boolean) from public, anon;
grant execute on function platform_save_promo(uuid, text, text, numeric, int, int, date, text, boolean) to authenticated;

create or replace function platform_promos() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_platform_admin() then null else coalesce((
    select jsonb_agg(to_jsonb(c) || jsonb_build_object('uses', (select count(*) from promo_redemptions r where r.promo_code_id = c.id))
                     order by c.created_at desc) from promo_codes c), '[]'::jsonb) end;
$$;
revoke all on function platform_promos() from public, anon;
grant execute on function platform_promos() to authenticated;

create or replace function platform_set_new_offer(p_on boolean, p_kind text, p_value numeric, p_months int, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform sets the offer.' using errcode = '42501'; end if;
  if coalesce(p_on, false) and (p_kind not in ('percent', 'amount') or p_value is null or p_value <= 0
       or (p_kind = 'percent' and p_value > 100) or (p_months is not null and p_months not between 1 and 60)) then
    raise exception 'The offer is 1 to 100 percent, or an amount off each month, for 1 to 60 months or for good.';
  end if;
  update platform_billing set new_offer_on = coalesce(p_on, false), new_offer_kind = p_kind, new_offer_value = p_value,
         new_offer_months = p_months, new_offer_note = nullif(btrim(coalesce(p_note, '')), ''), updated_at = now() where id;
  perform platform_log(null, 'billing.new_offer', case when coalesce(p_on, false) then 'New-customer offer on' else 'New-customer offer off' end,
    jsonb_build_object('kind', p_kind, 'value', p_value, 'months', p_months));
end;
$$;
revoke all on function platform_set_new_offer(boolean, text, numeric, int, text) from public, anon;
grant execute on function platform_set_new_offer(boolean, text, numeric, int, text) to authenticated;

-- The website says the offer while it is on (anyone may read it: it is an advert). Never the note's private words:
-- the note is shown, so the platform writes it for the public.
create or replace function platform_public_offer() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when coalesce(b.new_offer_on, false) then jsonb_build_object('kind', b.new_offer_kind, 'value', b.new_offer_value,
    'months', b.new_offer_months, 'note', b.new_offer_note) end
    from platform_billing b limit 1;
$$;
revoke all on function platform_public_offer() from public;
grant execute on function platform_public_offer() to anon, authenticated;

create or replace function platform_offer_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_platform_admin() then null else jsonb_build_object('on', b.new_offer_on, 'kind', b.new_offer_kind,
    'value', b.new_offer_value, 'months', b.new_offer_months, 'note', b.new_offer_note) end
    from platform_billing b limit 1;
$$;
revoke all on function platform_offer_settings() from public, anon;
grant execute on function platform_offer_settings() to authenticated;

-- ---- 6. every price asks the quote ----------------------------------------------------------------------------------
-- PayMongo: 0224's function kept under a new name and called for everything but the subscription.
do $$
begin
  if to_regprocedure('paymongo_prepare_platform_0224(text, jsonb)') is null then
    alter function paymongo_prepare_platform(text, jsonb) rename to paymongo_prepare_platform_0224;
  end if;
end $$;
revoke all on function paymongo_prepare_platform_0224(text, jsonb) from public, anon, authenticated;

create or replace function paymongo_prepare_platform(p_purpose text, p_details jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); g gyms; q jsonb; n int; v_id uuid; v_desc text;
begin
  if p_purpose is distinct from 'gym_subscription' then return paymongo_prepare_platform_0224(p_purpose, p_details); end if;
  if storage_role_here() is distinct from 'admin' then
    raise exception 'The gym''s owner pays Core Fitness.' using errcode = '42501';
  end if;
  select * into g from gyms where id = v_gym;
  n := coalesce((p_details->>'months')::int, 1);
  if n <> 12 and n not between 1 and 12 then raise exception 'Pay for 1 to 12 months.'; end if;
  q := gym_price_quote(v_gym, n);
  if q is null then raise exception 'Your plan has no price to pay online yet. Ask Core Fitness in Support.'; end if;
  if (q->>'amount')::numeric <= 0 then raise exception 'There is nothing to pay: your discount covers it. Core Fitness moves your date.'; end if;
  v_desc := coalesce(q->>'plan_name', 'Core Fitness') || ' plan, ' || n || case when n = 1 then ' month' else ' months' end
    || case when (q->>'discount')::numeric > 0 then ', ₱' || to_char((q->>'discount')::numeric, 'FM999,999,990.00') || ' off' else '' end
    || ', ' || g.name;
  insert into paymongo_checkouts (account, gym_id, purpose, details, amount, description)
  values ('platform', v_gym, 'gym_subscription', jsonb_build_object('months', n, 'plan', g.plan, 'discount', q->'discount'), (q->>'amount')::numeric, v_desc)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'amount', (q->>'amount')::numeric, 'description', v_desc);
end;
$$;
revoke all on function paymongo_prepare_platform(text, jsonb) from public, anon;
grant execute on function paymongo_prepare_platform(text, jsonb) to authenticated;

-- The bill (0297), now with the discount on it.
create or replace function issue_gym_bill(p_gym uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  g gyms; pp platform_plans; v_year boolean; q jsonb; v_amount numeric; v_id uuid; v_no text; o record;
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
  q := gym_price_quote(g.id, case when v_year then 12 else 1 end, g.paid_until + 1);
  if q is null then return null; end if;   -- "Talk to us": never an invented amount
  v_amount := (q->>'amount')::numeric;
  v_no := next_bill_no(v_today);
  insert into gym_bills (gym_id, bill_no, plan_key, plan_name, period, amount, due_on, full_amount, discount)
  values (g.id, v_no, g.plan, pp.name, case when v_year then 'year' else 'month' end, v_amount, g.paid_until,
          (q->>'full')::numeric, (q->>'discount')::numeric)
  returning id into v_id;
  for o in select r.user_id from gym_roles r where r.gym_id = g.id and r.role = 'admin' and r.status = 'active' loop
    perform notify_once(o.user_id, 'payment', 'Your Core Fitness bill ' || v_no,
      '₱' || to_char(v_amount, 'FM999,999,990.00') || ' for ' || coalesce(pp.name, 'your plan')
      || case when (q->>'discount')::numeric > 0 then ' (₱' || to_char((q->>'discount')::numeric, 'FM999,999,990.00') || ' off)' else '' end
      || ', due ' || to_char(g.paid_until, 'FMDD Mon YYYY') || '. Pay it on Your plan.', '/subscription', 'bill:' || v_id, g.id);
  end loop;
  return v_id;
end;
$$;
revoke all on function issue_gym_bill(uuid) from public, anon, authenticated;

create or replace function migration_0300_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0300_applied() to anon, authenticated;
