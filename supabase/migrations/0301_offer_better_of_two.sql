-- 0301: a promo code never leaves a gym worse off (2026-11-29, the owner's pick: "the best").
--
-- 0300 let a code replace whatever discount was there. Now a code replaces it only when it saves at least as much
-- over the next 12 months of the plan; otherwise it is refused, saying both amounts, and the code is not used up.
-- Applies to an applicant (their new-customer offer or an earlier code) and to a gym owner (a live discount from the
-- platform, an offer or a code).

-- What a discount saves over the next 12 months at `per` a month (for good counts 12).
create or replace function discount_saving12(p_kind text, p_value numeric, p_months int, p_per numeric) returns numeric
language sql immutable set search_path = public as $$
  select discount_off(p_kind, p_value, p_per, least(coalesce(p_months, 12), 12));
$$;
revoke all on function discount_saving12(text, numeric, int, numeric) from public, anon, authenticated;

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
  select * into pp from platform_plans where key = g.plan;
  v_per := case when coalesce(pp.price_yearly, 0) > 0 then pp.price_yearly / 12 else pp.price_monthly end;
  -- What the live discount still saves over the next year, against what the code would.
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

create or replace function migration_0301_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0301_applied() to anon, authenticated;
