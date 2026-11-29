-- 0303: the new-customer offer reaches applications already open (2026-11-29, the owner's screenshot: Change plan
-- showed the offer on the plan "now" while Pay asked the full price, because that application was made before the
-- offer was switched on).
--
-- Saving the offer (switched on) now also gives it to every open application that has not paid, on a plan it is
-- for, and that has no discount; and moves an open, unpaid application's earlier offer to the new terms (or takes
-- it off when its plan is no longer one it is for). A promo code an applicant typed is never touched. Switching the
-- offer OFF leaves the applications that already carry it as they are: they were told about it.

create or replace function offer_to_open_applications() returns int
language plpgsql security definer set search_path = public as $$
declare b platform_billing; n int := 0; m int;
begin
  select * into b from platform_billing limit 1;
  if not coalesce(b.new_offer_on, false) then return 0; end if;
  -- An earlier offer moves to the new terms, or comes off a plan it is no longer for.
  update gym_applications a set
         discount_kind   = case when offer_fits(b.new_offer_plans, a.plan_key) then b.new_offer_kind end,
         discount_value  = case when offer_fits(b.new_offer_plans, a.plan_key) then b.new_offer_value end,
         discount_months = case when offer_fits(b.new_offer_plans, a.plan_key) then b.new_offer_months end,
         discount_note   = case when offer_fits(b.new_offer_plans, a.plan_key) then b.new_offer_note end,
         discount_source = case when offer_fits(b.new_offer_plans, a.plan_key) then 'new_customer' end
   where a.status = 'pending' and a.discount_source = 'new_customer'
     and not exists (select 1 from application_payments x where x.application_id = a.id and x.status in ('paid', 'pending'));
  get diagnostics m = row_count; n := n + m;
  -- No discount yet: the offer, on a plan it is for.
  update gym_applications a set discount_kind = b.new_offer_kind, discount_value = b.new_offer_value,
         discount_months = b.new_offer_months, discount_note = b.new_offer_note, discount_source = 'new_customer'
   where a.status = 'pending' and a.discount_kind is null and offer_fits(b.new_offer_plans, a.plan_key)
     and not exists (select 1 from application_payments x where x.application_id = a.id and x.status in ('paid', 'pending'));
  get diagnostics m = row_count; n := n + m;
  return n;
end;
$$;
revoke all on function offer_to_open_applications() from public, anon, authenticated;

-- 0302's function, then the open applications follow.
create or replace function platform_set_new_offer(p_on boolean, p_kind text, p_value numeric, p_months int, p_note text default null,
  p_plans text[] default null) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_platform_admin() then raise exception 'Only the platform sets the offer.' using errcode = '42501'; end if;
  if coalesce(p_on, false) and (p_kind not in ('percent', 'amount') or p_value is null or p_value <= 0
       or (p_kind = 'percent' and p_value > 100) or (p_months is not null and p_months not between 1 and 60)) then
    raise exception 'The offer is 1 to 100 percent, or an amount off each month, for 1 to 60 months or for good.';
  end if;
  update platform_billing set new_offer_on = coalesce(p_on, false), new_offer_kind = p_kind, new_offer_value = p_value,
         new_offer_months = p_months, new_offer_note = nullif(btrim(coalesce(p_note, '')), ''),
         new_offer_plans = clean_plan_keys(p_plans), updated_at = now() where id;
  n := offer_to_open_applications();
  perform platform_log(null, 'billing.new_offer', case when coalesce(p_on, false) then 'New-customer offer on' else 'New-customer offer off' end
    || case when n > 0 then ', ' || n || ' open application' || case when n = 1 then '' else 's' end || ' updated' else '' end,
    jsonb_build_object('kind', p_kind, 'value', p_value, 'months', p_months, 'plans', p_plans, 'applications', n));
end;
$$;
revoke all on function platform_set_new_offer(boolean, text, numeric, int, text, text[]) from public, anon;
grant execute on function platform_set_new_offer(boolean, text, numeric, int, text, text[]) to authenticated;

-- Applications already open when this is pasted get the offer that is on now.
select offer_to_open_applications();

create or replace function migration_0303_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0303_applied() to anon, authenticated;
