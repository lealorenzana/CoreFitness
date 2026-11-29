-- 0302: an offer or a promo code can be for some plans only (2026-11-29, the owner: "can I pick what plan has the
-- discount?").
--
--   * promo_codes.plan_keys and platform_billing.new_offer_plans: the plans it is for; null (or empty) = every plan.
--   * An application gets the new-customer offer only on a plan it is for, and keeps it only while it is on one:
--     changing the plan on the application re-checks it (a trigger on plan_key). A code typed for a plan it is not
--     for is refused, saying which plans; a code already used drops off when the applicant moves to a plan it is not
--     for, and is given back (not used up).
--   * An owner's code checks the gym's plan the same way. A gym's discount, once given, does not follow later plan
--     changes (the platform ends it from Bill this gym if it should).
--   * The website reads the offer's plans so only those cards show the discounted price.

alter table promo_codes add column if not exists plan_keys text[];
alter table platform_billing add column if not exists new_offer_plans text[];

-- Is this plan one the offer or code is for (no list = every plan)?
create or replace function offer_fits(p_plans text[], p_plan text) returns boolean
language sql immutable set search_path = public as $$
  select p_plans is null or cardinality(p_plans) = 0 or p_plan = any(p_plans);
$$;
revoke all on function offer_fits(text[], text) from public, anon, authenticated;

create or replace function plan_names(p_plans text[]) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(p.name, ', ' order by p.sort_order) from platform_plans p where p.key = any(p_plans);
$$;
revoke all on function plan_names(text[]) from public, anon, authenticated;

-- The offer rides on an application while its plan is one the offer is for; a code drops off a plan it is not for.
create or replace function trg_application_offer() returns trigger
language plpgsql security definer set search_path = public as $$
declare b platform_billing; c promo_codes;
begin
  if tg_op = 'UPDATE' and new.plan_key is not distinct from old.plan_key then return new; end if;
  select * into b from platform_billing limit 1;
  if new.discount_source = 'promo' then
    select * into c from promo_codes where id = new.promo_code_id;
    if c.id is not null and not offer_fits(c.plan_keys, new.plan_key) then
      delete from promo_redemptions where promo_code_id = c.id and application_id = new.id;
      new.discount_kind := null; new.discount_value := null; new.discount_months := null;
      new.discount_note := null; new.discount_source := null; new.promo_code_id := null;
    end if;
  elsif new.discount_source = 'new_customer' and not (coalesce(b.new_offer_on, false) and offer_fits(b.new_offer_plans, new.plan_key)) then
    new.discount_kind := null; new.discount_value := null; new.discount_months := null;
    new.discount_note := null; new.discount_source := null;
  end if;
  if new.discount_kind is null and coalesce(b.new_offer_on, false) and offer_fits(b.new_offer_plans, new.plan_key) then
    new.discount_kind := b.new_offer_kind; new.discount_value := b.new_offer_value;
    new.discount_months := b.new_offer_months; new.discount_note := b.new_offer_note; new.discount_source := 'new_customer';
  end if;
  return new;
end;
$$;
revoke all on function trg_application_offer() from public, anon, authenticated;
drop trigger if exists application_offer on gym_applications;
create trigger application_offer before insert or update of plan_key on gym_applications
  for each row execute function trg_application_offer();

-- 0301's function, plus: the code must be for the application's plan.
create or replace function apply_promo_to_application(p_application uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c promo_codes; a gym_applications; v_per numeric; v_now numeric; v_new numeric;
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
  if not offer_fits(c.plan_keys, a.plan_key) then
    raise exception 'That code is for the % plan only. Change your plan first if you want it.', plan_names(c.plan_keys);
  end if;
  select case when a.billing = 'yearly' and coalesce(p.price_yearly, 0) > 0 then p.price_yearly / 12 else p.price_monthly end
    into v_per from platform_plans p where p.key = a.plan_key;
  v_now := discount_saving12(a.discount_kind, a.discount_value, a.discount_months, v_per);
  v_new := discount_saving12(c.kind, c.value, c.months, v_per);
  if a.discount_kind is not null and v_new < v_now then
    raise exception 'Your current offer saves you more (₱% over a year, against ₱% with this code). Keep it.',
      to_char(v_now, 'FM999,999,990.00'), to_char(v_new, 'FM999,999,990.00');
  end if;
  insert into promo_redemptions (promo_code_id, application_id) values (c.id, a.id);
  update gym_applications set discount_kind = c.kind, discount_value = c.value, discount_months = c.months,
         discount_note = c.note, discount_source = 'promo', promo_code_id = c.id
   where id = a.id;
  return application_price(a.id);
end;
$$;
revoke all on function apply_promo_to_application(uuid, text) from public, anon;
grant execute on function apply_promo_to_application(uuid, text) to authenticated;

create or replace function redeem_promo_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); c promo_codes; g gyms; pp platform_plans; v_per numeric; v_now numeric; v_new numeric;
begin
  if role_in_gym(v_gym) is distinct from 'admin' then raise exception 'Only the owner uses a code.' using errcode = '42501'; end if;
  if exists (select 1 from promo_redemptions r join promo_codes x on x.id = r.promo_code_id
              where x.code = upper(btrim(coalesce(p_code, ''))) and r.gym_id = v_gym) then
    raise exception 'Your gym already used that code.';
  end if;
  c := promo_usable(p_code);
  select * into g from gyms where id = v_gym;
  if not offer_fits(c.plan_keys, g.plan) then
    raise exception 'That code is for the % plan only.', plan_names(c.plan_keys);
  end if;
  select * into pp from platform_plans where key = g.plan;
  v_per := case when coalesce(pp.price_yearly, 0) > 0 then pp.price_yearly / 12 else pp.price_monthly end;
  v_now := coalesce((gym_price_quote(v_gym, 12)->>'discount')::numeric, 0);
  v_new := discount_saving12(c.kind, c.value, c.months, v_per);
  if v_now > 0 and v_new < v_now then
    raise exception 'Your current discount saves you more (₱% over the next year, against ₱% with this code). Keep it.',
      to_char(v_now, 'FM999,999,990.00'), to_char(v_new, 'FM999,999,990.00');
  end if;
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

-- The plans, checked: every key is a plan that exists; an empty list means every plan.
create or replace function clean_plan_keys(p_plans text[]) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare k text;
begin
  if p_plans is null or cardinality(p_plans) = 0 then return null; end if;
  foreach k in array p_plans loop
    if not exists (select 1 from platform_plans where key = k) then raise exception 'There is no plan called %.', k; end if;
  end loop;
  return (select array_agg(distinct x order by x) from unnest(p_plans) x);
end;
$$;
revoke all on function clean_plan_keys(text[]) from public, anon, authenticated;

drop function if exists platform_save_promo(uuid, text, text, numeric, int, int, date, text, boolean);
create or replace function platform_save_promo(p_id uuid, p_code text, p_kind text, p_value numeric, p_months int,
  p_max_uses int, p_expires_on date, p_note text, p_active boolean, p_plan_keys text[] default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := p_id; v_code text := upper(btrim(coalesce(p_code, ''))); v_plans text[];
begin
  if not is_platform_admin() then raise exception 'Only the platform makes codes.' using errcode = '42501'; end if;
  if v_code !~ '^[A-Z0-9]{3,24}$' then raise exception 'A code is 3 to 24 letters and numbers.'; end if;
  if p_kind not in ('percent', 'amount') or p_value is null or p_value <= 0 or (p_kind = 'percent' and p_value > 100) then
    raise exception 'A discount is 1 to 100 percent, or an amount off each month.';
  end if;
  v_plans := clean_plan_keys(p_plan_keys);
  if exists (select 1 from promo_codes where code = v_code and id is distinct from p_id) then raise exception 'That code already exists.'; end if;
  if v_id is null then
    insert into promo_codes (code, kind, value, months, max_uses, expires_on, note, active, plan_keys)
    values (v_code, p_kind, p_value, p_months, p_max_uses, p_expires_on, nullif(btrim(coalesce(p_note, '')), ''), coalesce(p_active, true), v_plans)
    returning id into v_id;
  else
    -- A code already used keeps its discount and its plans: changing them would change what was promised.
    if exists (select 1 from promo_redemptions where promo_code_id = v_id) and exists (
         select 1 from promo_codes c where c.id = v_id
            and ((c.code, c.kind, c.value, c.months) is distinct from (v_code, p_kind, p_value, p_months) or c.plan_keys is distinct from v_plans)) then
      raise exception 'This code has been used: you can change its limit, expiry, note or switch it off, not its discount or plans.';
    end if;
    update promo_codes set code = v_code, kind = p_kind, value = p_value, months = p_months, max_uses = p_max_uses,
           expires_on = p_expires_on, note = nullif(btrim(coalesce(p_note, '')), ''), active = coalesce(p_active, true), plan_keys = v_plans
     where id = v_id;
    if not found then raise exception 'That code is not here.'; end if;
  end if;
  perform platform_log(null, 'billing.promo_saved', 'Promo code ' || v_code || ' saved', jsonb_build_object('code', v_code, 'plans', v_plans));
  return v_id;
end;
$$;
revoke all on function platform_save_promo(uuid, text, text, numeric, int, int, date, text, boolean, text[]) from public, anon;
grant execute on function platform_save_promo(uuid, text, text, numeric, int, int, date, text, boolean, text[]) to authenticated;

drop function if exists platform_set_new_offer(boolean, text, numeric, int, text);
create or replace function platform_set_new_offer(p_on boolean, p_kind text, p_value numeric, p_months int, p_note text default null,
  p_plans text[] default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform sets the offer.' using errcode = '42501'; end if;
  if coalesce(p_on, false) and (p_kind not in ('percent', 'amount') or p_value is null or p_value <= 0
       or (p_kind = 'percent' and p_value > 100) or (p_months is not null and p_months not between 1 and 60)) then
    raise exception 'The offer is 1 to 100 percent, or an amount off each month, for 1 to 60 months or for good.';
  end if;
  update platform_billing set new_offer_on = coalesce(p_on, false), new_offer_kind = p_kind, new_offer_value = p_value,
         new_offer_months = p_months, new_offer_note = nullif(btrim(coalesce(p_note, '')), ''),
         new_offer_plans = clean_plan_keys(p_plans), updated_at = now() where id;
  perform platform_log(null, 'billing.new_offer', case when coalesce(p_on, false) then 'New-customer offer on' else 'New-customer offer off' end,
    jsonb_build_object('kind', p_kind, 'value', p_value, 'months', p_months, 'plans', p_plans));
end;
$$;
revoke all on function platform_set_new_offer(boolean, text, numeric, int, text, text[]) from public, anon;
grant execute on function platform_set_new_offer(boolean, text, numeric, int, text, text[]) to authenticated;

create or replace function platform_public_offer() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when coalesce(b.new_offer_on, false) then jsonb_build_object('kind', b.new_offer_kind, 'value', b.new_offer_value,
    'months', b.new_offer_months, 'note', b.new_offer_note, 'plans', b.new_offer_plans) end
    from platform_billing b limit 1;
$$;
revoke all on function platform_public_offer() from public;
grant execute on function platform_public_offer() to anon, authenticated;

create or replace function platform_offer_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not is_platform_admin() then null else jsonb_build_object('on', b.new_offer_on, 'kind', b.new_offer_kind,
    'value', b.new_offer_value, 'months', b.new_offer_months, 'note', b.new_offer_note, 'plans', b.new_offer_plans) end
    from platform_billing b limit 1;
$$;
revoke all on function platform_offer_settings() from public, anon;
grant execute on function platform_offer_settings() to authenticated;

create or replace function migration_0302_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0302_applied() to anon, authenticated;
