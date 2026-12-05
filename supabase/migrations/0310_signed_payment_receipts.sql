-- Signed receipts (owner, 2026-12-04). A member signs the receipt of every membership payment:
-- right after paying online (the signature waits on the renewal request until the desk records the
-- payment), or later from Payments for cash the desk recorded. The admin sees the signature on the
-- receipt. Apply manually, one at a time, per AGENTS.md. Expand only: nothing existing changes.
--
-- A signature is stored as the pad's own vector strokes (SVG path data plus the pad's size), never an
-- image: it stays sharp, small, and draws in the screen's ink colour in light and dark.
-- Once signed it never changes: no update or delete path exists, for anyone.
-- Rollback: stop calling the RPCs; keep the rows (they are part of the receipt record).
begin;
set local lock_timeout = '5s';

create table if not exists public.payment_signatures (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  renewal_request_id uuid unique references public.renewal_requests(id) on delete cascade,
  payment_id uuid unique references public.payments(id) on delete cascade,
  width int not null check (width between 50 and 2000),
  height int not null check (height between 30 and 1000),
  paths text[] not null check (
    cardinality(paths) between 1 and 400
    and length(array_to_string(paths, '')) <= 200000
    and array_to_string(paths, '') ~ '^[MLQTCZmlqtcz0-9 .,eE+-]+$'
  ),
  signed_at timestamptz not null default now(),
  check (renewal_request_id is not null or payment_id is not null)
);
create index if not exists payment_signatures_member on public.payment_signatures (member_id, gym_id);
alter table public.payment_signatures enable row level security;
-- RPC only: no policy, and no direct read or write for any client role.
revoke all on public.payment_signatures from public, anon, authenticated;

create or replace function public.signature_paths_ok(p_width int, p_height int, p_paths text[])
returns boolean language sql immutable set search_path = public as $$
  select p_width between 50 and 2000 and p_height between 30 and 1000
    and coalesce(cardinality(p_paths), 0) between 1 and 400
    and length(array_to_string(p_paths, '')) <= 200000
    and array_to_string(p_paths, '') ~ '^[MLQTCZmlqtcz0-9 .,eE+-]+$';
$$;
revoke all on function public.signature_paths_ok(int, int, text[]) from public, anon, authenticated;

-- Right after paying online: sign the receipt of the payment still waiting for the desk.
create or replace function public.sign_renewal_request(p_request uuid, p_width int, p_height int, p_paths text[])
returns void language plpgsql security definer set search_path = public as $$
declare r public.renewal_requests;
begin
  if auth.uid() is null then raise exception 'Sign in to sign your receipt.' using errcode = '42501'; end if;
  select * into r from public.renewal_requests
   where id = p_request and gym_id = public.current_gym_id() and member_id = auth.uid();
  if r.id is null then raise exception 'That payment is not yours.' using errcode = '42501'; end if;
  if r.status <> 'open' then raise exception 'This payment is no longer waiting. Sign it from Payments.'; end if;
  if not public.signature_paths_ok(p_width, p_height, p_paths) then raise exception 'Sign inside the box, then try again.'; end if;
  insert into public.payment_signatures (gym_id, member_id, renewal_request_id, width, height, paths)
    values (r.gym_id, auth.uid(), r.id, p_width, p_height, p_paths);
exception when unique_violation then
  raise exception 'This receipt is already signed.';
end;
$$;
revoke all on function public.sign_renewal_request(uuid, int, int, text[]) from public, anon;
grant execute on function public.sign_renewal_request(uuid, int, int, text[]) to authenticated;

-- Any payment of their own that has no signature yet (cash at the desk, PayMongo, an older one).
create or replace function public.sign_payment(p_payment uuid, p_width int, p_height int, p_paths text[])
returns void language plpgsql security definer set search_path = public as $$
declare p public.payments;
begin
  if auth.uid() is null then raise exception 'Sign in to sign your receipt.' using errcode = '42501'; end if;
  select * into p from public.payments
   where id = p_payment and gym_id = public.current_gym_id() and member_id = auth.uid();
  if p.id is null then raise exception 'That payment is not yours.' using errcode = '42501'; end if;
  if p.status = 'failed' then raise exception 'A payment that did not go through has nothing to sign.'; end if;
  if not public.signature_paths_ok(p_width, p_height, p_paths) then raise exception 'Sign inside the box, then try again.'; end if;
  insert into public.payment_signatures (gym_id, member_id, payment_id, width, height, paths)
    values (p.gym_id, auth.uid(), p.id, p_width, p_height, p_paths);
exception when unique_violation then
  raise exception 'This receipt is already signed.';
end;
$$;
revoke all on function public.sign_payment(uuid, int, int, text[]) from public, anon;
grant execute on function public.sign_payment(uuid, int, int, text[]) to authenticated;

-- The member's own signatures in this gym, for the Payments list and its receipts.
create or replace function public.my_payment_signatures()
returns table (payment_id uuid, renewal_request_id uuid, width int, height int, paths text[], signed_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.payment_id, s.renewal_request_id, s.width, s.height, s.paths, s.signed_at
    from public.payment_signatures s
   where s.member_id = auth.uid() and s.gym_id = public.current_gym_id()
   order by s.signed_at desc;
$$;
revoke all on function public.my_payment_signatures() from public, anon;
grant execute on function public.my_payment_signatures() to authenticated;

-- One payment's signature, for the desk's receipt (or the member's own). Null when not signed.
create or replace function public.payment_signature(p_payment uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare p public.payments; s public.payment_signatures;
begin
  if auth.uid() is null then raise exception 'Sign in to view this receipt.' using errcode = '42501'; end if;
  select * into p from public.payments where id = p_payment and gym_id = public.current_gym_id();
  if p.id is null or (p.member_id is distinct from auth.uid() and not public.is_front_desk()) then
    raise exception 'Only the member and the front desk can view this receipt.' using errcode = '42501';
  end if;
  select * into s from public.payment_signatures where payment_id = p.id;
  if s.id is null then return null; end if;
  return jsonb_build_object('width', s.width, 'height', s.height, 'paths', to_jsonb(s.paths), 'signedAt', s.signed_at);
end;
$$;
revoke all on function public.payment_signature(uuid) from public, anon;
grant execute on function public.payment_signature(uuid) to authenticated;

-- When the desk records the payment that settles a signed request, the signature moves onto it.
-- Matches 0100's fulfilment rule (same member, gym and plan); independent of trigger order.
create or replace function public.trg_carry_payment_signature() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'completed' and new.membership_id is not null
     and (tg_op = 'INSERT' or old.status is distinct from 'completed')
     and not exists (select 1 from public.payment_signatures where payment_id = new.id) then
    update public.payment_signatures s set payment_id = new.id
     where s.id = (
       select s2.id from public.payment_signatures s2
         join public.renewal_requests rr on rr.id = s2.renewal_request_id
         join public.memberships ms on ms.id = new.membership_id
        where s2.payment_id is null and s2.member_id = new.member_id and s2.gym_id = new.gym_id
          and rr.plan_id = ms.plan_id and rr.status in ('open', 'fulfilled')
        order by s2.signed_at desc limit 1);
  end if;
  return new;
end;
$$;
revoke all on function public.trg_carry_payment_signature() from public, anon, authenticated;
drop trigger if exists payments_carry_signature on public.payments;
create trigger payments_carry_signature after insert or update of status on public.payments
  for each row execute function public.trg_carry_payment_signature();

commit;
