-- 0304: the audit's security leftovers (2026-11-29, task 3).
--
--   1. account_lockout_reason(email) told anyone signed out whether an email belonged to a suspended account, and
--      why. It now answers only the signed-in person, about their own account (the member app asks before it signs
--      them out); the email argument is kept so older apps still call it, and is ignored.
--   2. is_email_taken / is_phone_taken let anyone signed out test emails and phone numbers. The front desk and the
--      owner keep them as they were. Everyone else (a visitor registering, a member editing their phone) gets 20
--      answers an hour per address (by IP), and 300 an hour in all; past that the answer is "not taken", which the
--      screens already treat as "carry on and let sign up decide" (they fail open by design), so nobody is blocked,
--      but bulk testing stops.
--   3. member_training_stats(uid) answered any signed-in caller about any member of their gym. Only the database's
--      own functions use it (achievements, points, progression), so callers lose EXECUTE.
--   4. gym_settings_select_authenticated said "any signed-in user"; the restrictive tenant policy already limited it
--      to the caller's own gym, so nothing leaked, but the policy now says the gym itself.
--   5. Hygiene: trigger and event-trigger functions are no longer executable by anon or authenticated (Postgres checks
--      EXECUTE when a trigger is created, never when it fires, and such functions cannot be called directly anyway),
--      which clears most of the advisor's "anon can execute" list.
--
-- Not changed, on purpose (written down in docs/AUDIT.md): the seven views the advisor calls security_definer_view.
-- Each filters to the caller's own gym, is readable only when signed in, and exists to show some columns of a table
-- whose RLS cannot filter columns (DATA_ACCESS: "RLS filters rows, never columns"). Leaked-password protection is a
-- switch in the Supabase dashboard, the owner's.

-- ---- 1. the reason for a suspension: your own only --------------------------------------------------------------
create or replace function account_lockout_reason(p_email text) returns text
language sql stable security definer set search_path = public as $$
  select e.reason
    from gym_roles r
    join account_status_events e on e.profile_id = r.user_id and e.gym_id = r.gym_id and e.status = r.status
   where auth.uid() is not null and r.user_id = auth.uid() and r.status in ('suspended', 'archived')
     and not exists (select 1 from gym_roles a where a.user_id = auth.uid() and a.status = 'active')
   order by e.created_at desc
   limit 1;
$$;
revoke all on function account_lockout_reason(text) from public, anon;
grant execute on function account_lockout_reason(text) to authenticated;

-- ---- 2. "is this email or phone taken?": limited for everyone but the desk ----------------------------------------
create table if not exists lookup_hits (
  id      bigint generated always as identity primary key,
  ip      text,
  at      timestamptz not null default now()
);
create index if not exists lookup_hits_at on lookup_hits (at);
create index if not exists lookup_hits_ip_at on lookup_hits (ip, at);
alter table lookup_hits enable row level security;   -- no policy: only lookup_allowed() writes and reads it
revoke all on lookup_hits from anon, authenticated;

-- May this caller have another answer this hour? Records the ask. The desk and the owner always may.
create or replace function lookup_allowed() returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare v_ip text;
begin
  if auth.uid() is not null and is_front_desk() then return true; end if;
  begin
    v_ip := split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1);
  exception when others then v_ip := null;
  end;
  v_ip := nullif(btrim(v_ip), '');
  delete from lookup_hits where at < now() - interval '2 hours';
  if (select count(*) from lookup_hits where at > now() - interval '1 hour') >= 300 then return false; end if;
  if v_ip is not null and (select count(*) from lookup_hits where ip = v_ip and at > now() - interval '1 hour') >= 20 then return false; end if;
  insert into lookup_hits (ip) values (v_ip);
  return true;
end;
$$;
revoke all on function lookup_allowed() from public, anon, authenticated;

create or replace function is_email_taken(p_email text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if not lookup_allowed() then return false; end if;   -- the screens fail open: sign up itself decides
  return exists (select 1 from auth.users u where lower(u.email) = lower(trim(p_email)));
end;
$$;

-- 0063's rule, behind the same limit.
create or replace function is_phone_taken(p_phone text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  if not lookup_allowed() then return false; end if;
  return exists (select 1 from profiles p
                  where p.status <> 'archived' and normalize_phone(p.phone) is not null
                    and normalize_phone(p.phone) = normalize_phone(p_phone)
                    and p.id is distinct from auth.uid());
end;
$$;
revoke all on function is_email_taken(text) from public;
revoke all on function is_phone_taken(text) from public;
grant execute on function is_email_taken(text) to anon, authenticated;
grant execute on function is_phone_taken(text) to anon, authenticated;

-- ---- 3. a member's training numbers: the database's own functions only ----------------------------------------------
revoke all on function member_training_stats(uuid) from public, anon, authenticated;

-- ---- 4. gym_settings: the policy says what the tenant policy already enforced ---------------------------------------
drop policy if exists gym_settings_select_authenticated on gym_settings;
create policy gym_settings_select_authenticated on gym_settings for select to authenticated
  using (gym_id = current_gym_id());

-- ---- 5. trigger functions: nobody calls them ----------------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

create or replace function migration_0304_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0304_applied() to anon, authenticated;
