begin;
set local lock_timeout = '5s';

-- Serialize opening a checkout with cancelling its package. Checkout preparation
-- reads the package before inserting, so recheck its state under the same lock.
create or replace function public.check_coaching_checkout_open() returns trigger
language plpgsql security definer set search_path = public as $$
declare package_status text;
begin
  if new.purpose <> 'coaching' then return new; end if;
  select c.status into package_status from public.coachings c
    where c.id = (new.details->>'coaching_id')::uuid
      and c.gym_id = new.gym_id and c.member_id = new.member_id
    for update;
  if package_status is distinct from 'awaiting_payment' then
    raise exception 'This package is no longer waiting for payment.';
  end if;
  return new;
end;
$$;
revoke all on function public.check_coaching_checkout_open() from public, anon, authenticated;
drop trigger if exists check_coaching_checkout_open on public.paymongo_checkouts;
create trigger check_coaching_checkout_open before insert on public.paymongo_checkouts
for each row execute function public.check_coaching_checkout_open();

create or replace function public.cancel_unpaid_coaching_enabled() returns boolean
language sql stable as $$ select true $$;
revoke all on function public.cancel_unpaid_coaching_enabled() from public, anon;
grant execute on function public.cancel_unpaid_coaching_enabled() to authenticated;

create or replace function public.cancel_unpaid_coaching(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare package public.coachings;
begin
  select * into package from public.coachings
    where id = p_id and gym_id = public.current_gym_id() and member_id = auth.uid()
    for update;
  if package.id is null then
    raise exception 'That is not your coaching package.' using errcode = '42501';
  end if;
  if package.status = 'cancelled' then return; end if;
  if package.status <> 'awaiting_payment' or package.paid_at is not null then
    raise exception 'Only packages still waiting for payment can be cancelled here.';
  end if;
  if exists (
    select 1 from public.paymongo_checkouts
    where gym_id = package.gym_id and member_id = package.member_id
      and purpose = 'coaching' and details->>'coaching_id' = package.id::text
      and status in ('pending', 'paid')
  ) then
    raise exception 'An online checkout is still open or has been paid. Ask the payment recipient to check it before cancelling.';
  end if;
  perform public.end_coaching(p_id, p_reason);
end;
$$;
revoke all on function public.cancel_unpaid_coaching(uuid, text) from public, anon;
grant execute on function public.cancel_unpaid_coaching(uuid, text) to authenticated;
commit;
