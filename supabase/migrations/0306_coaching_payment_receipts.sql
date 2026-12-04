-- Optional coaching receipt images. Apply manually, per AGENTS.md.
-- Expand only: existing two-argument submissions and payment confirmation rules stay intact.
-- Images are private and fetched on demand, never returned in coaching list queries.
-- Rollback: disable coaching_receipt_uploads_enabled() in a forward migration;
-- keep receipt records for the audit trail. No destructive DOWN migration.
begin;
set local lock_timeout = '5s';

create table if not exists public.coaching_payment_receipts (
  coaching_id uuid primary key,
  gym_id uuid not null,
  reference text not null,
  proof_image text not null check (
    length(proof_image) <= 1500000
    and proof_image ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
  ),
  submitted_by uuid not null references public.profiles(id),
  submitted_at timestamptz not null default now(),
  foreign key (gym_id, coaching_id) references public.coachings(gym_id, id) on delete cascade
);
alter table public.coaching_payment_receipts enable row level security;
-- RPC-only access. No direct authenticated reads or writes, including stand-ins.
revoke all on public.coaching_payment_receipts from public, anon, authenticated;

create or replace function public.coaching_receipt_uploads_enabled() returns boolean
language sql stable set search_path = public as $$ select true $$;
revoke all on function public.coaching_receipt_uploads_enabled() from public, anon;
grant execute on function public.coaching_receipt_uploads_enabled() to authenticated;

create or replace function public.submit_coaching_payment_with_receipt(
  p_id uuid, p_reference text, p_proof text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare c public.coachings;
begin
  if auth.uid() is null then raise exception 'Sign in to submit your payment.' using errcode = '42501'; end if;
  select * into c from public.coachings
    where id = p_id and gym_id = public.current_gym_id() for update;
  if c.id is null or c.member_id is distinct from auth.uid() then
    raise exception 'That is not your coaching.' using errcode = '42501';
  end if;
  if p_proof is not null and (length(p_proof) > 1500000
      or p_proof !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$') then
    raise exception 'Choose a PNG, JPG or WebP receipt image under 1.5 MB.';
  end if;
  -- Retains status/ownership/reference validation and the existing notifications.
  -- Receipt write is in the same transaction: a failure must never mark it sent.
  perform public.submit_coaching_payment(p_id, p_reference);
  if p_proof is null then
    delete from public.coaching_payment_receipts where coaching_id = c.id;
  else
    insert into public.coaching_payment_receipts (coaching_id, gym_id, reference, proof_image, submitted_by)
      values (c.id, c.gym_id, btrim(p_reference), p_proof, auth.uid())
      on conflict (coaching_id) do update set reference = excluded.reference,
        proof_image = excluded.proof_image, submitted_by = excluded.submitted_by, submitted_at = now();
  end if;
end;
$$;
revoke all on function public.submit_coaching_payment_with_receipt(uuid, text, text) from public, anon;
grant execute on function public.submit_coaching_payment_with_receipt(uuid, text, text) to authenticated;

create or replace function public.coaching_payment_receipt(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.coachings; receipt public.coaching_payment_receipts;
begin
  if auth.uid() is null then raise exception 'Sign in to view this receipt.' using errcode = '42501'; end if;
  select * into c from public.coachings where id = p_id and gym_id = public.current_gym_id();
  if c.id is null then raise exception 'That coaching could not be found.' using errcode = '42501'; end if;
  if c.member_id is distinct from auth.uid()
     and not (c.fee_mode = 'trainer_direct' and c.trainer_id = auth.uid())
     and not (c.fee_mode <> 'trainer_direct' and public.is_front_desk()) then
    raise exception 'Only the member and the payment recipient can view this receipt.' using errcode = '42501';
  end if;
  -- A rejected or replaced reference must not display the previous image.
  select * into receipt from public.coaching_payment_receipts
    where coaching_id = c.id and gym_id = c.gym_id and reference = c.pay_reference;
  return jsonb_build_object('reference', c.pay_reference, 'image', receipt.proof_image,
    'submittedAt', receipt.submitted_at);
end;
$$;
revoke all on function public.coaching_payment_receipt(uuid) from public, anon;
grant execute on function public.coaching_payment_receipt(uuid) to authenticated;
commit;
