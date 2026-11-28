-- ============================================================================
-- 0288: storage, kept small (task 4, 2026-11-28)
-- ============================================================================
-- 1. The same photo is stored once. A content photo (0121's slots) is named by
--    its SHA-256 fingerprint: reserve_gym_photo_for(hash) hands back the path,
--    and says whether the gym already has that exact file (then nothing is
--    uploaded and no slot is spent). Gym pictures outside content/ are named by
--    fingerprint by the app; a second upload of the same bytes is refused by
--    Storage as a duplicate and the existing file is used.
-- 2. A photo is deleted only when nothing points at it. gym_file_in_use(path)
--    looks for the path in every text, jsonb and array column of every public
--    table, whichever gym's row it is (a template a new gym copied still
--    counts), so one picture shared by two products survives deleting one.
-- 3. gym_unused_files(): the gym's pictures nothing points at, older than two
--    days (an upload whose form is still open is not an orphan). The owner
--    sees them on Your plan and frees the space; the app removes the files
--    through Storage, and content slots are handed back.
-- 4. my_gym_storage_parts(): what the storage bar splits into (photos, reels,
--    chat). gym_photo_library(): the gym's earlier photos, to choose again.
-- 5. A gym at its plan's storage can no longer add pictures to `media` (0247
--    refused only reels and chat).
-- ============================================================================

alter table gym_photos add column if not exists sha256 text check (sha256 ~ '^[0-9a-f]{64}$');
create unique index if not exists gym_photos_gym_sha on gym_photos (gym_id, sha256) where sha256 is not null;

-- ---- 1. one file per fingerprint ----------------------------------------------------------------
create or replace function reserve_gym_photo_for(p_sha256 text)
returns table (path text, existing boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_gym  uuid := current_gym_id();
  v_cap  int;
  v_used int;
  v_hash text := lower(btrim(coalesce(p_sha256, '')));
  v_path text;
begin
  if coalesce(storage_role_here(), '') not in ('admin', 'trainer') or not gym_writable() then
    raise exception 'Only the gym owner and its trainers add photos.' using errcode = '42501';
  end if;
  if v_hash !~ '^[0-9a-f]{64}$' then raise exception 'That photo''s fingerprint is not valid.'; end if;
  perform 1 from gyms where id = v_gym for update;
  select g.path into v_path from gym_photos g where g.gym_id = v_gym and g.sha256 = v_hash;
  if v_path is not null then return query select v_path, true; return; end if;
  if gym_storage_full(v_gym) then
    raise exception 'Your gym''s storage is full. Free up space on Your plan, or ask about a bigger plan.' using errcode = '23514';
  end if;
  select pp.max_photos into v_cap from gyms g join platform_plans pp on pp.key = g.plan where g.id = v_gym;
  select count(*) into v_used from gym_photos where gym_id = v_gym;
  if v_cap is not null and v_used >= v_cap then
    raise exception 'Your plan allows % photos and all % are used. Delete one, or ask about a bigger plan.',
      v_cap, v_used using errcode = '23514';
  end if;
  v_path := 'gyms/' || v_gym || '/content/' || v_hash || '.jpg';
  insert into gym_photos (gym_id, path, sha256) values (v_gym, v_path, v_hash);
  return query select v_path, false;
end;
$$;
revoke all on function reserve_gym_photo_for(text) from public, anon;
grant execute on function reserve_gym_photo_for(text) to authenticated;

-- ---- 2. is anything still pointing at it? ------------------------------------------------------
-- Every text-like column of every public table (gym_photos itself excluded: it is the register).
create or replace function public_file_columns()
returns table (tbl text, col text)
language sql stable security definer set search_path = public as $$
  select c.table_name::text, c.column_name::text
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
   where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
     and c.table_name <> 'gym_photos'
     and (c.data_type in ('text', 'character varying', 'jsonb', 'json') or c.udt_name in ('_text', '_varchar'));
$$;
revoke all on function public_file_columns() from public, anon, authenticated;

create or replace function file_referenced(p_path text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r record; v boolean;
begin
  for r in select * from public_file_columns() loop
    execute format('select exists (select 1 from %I where %I::text like %L)', r.tbl, r.col,
      '%' || replace(replace(p_path, '%', '\%'), '_', '\_') || '%') into v;
    if v then return true; end if;
  end loop;
  return false;
end;
$$;
revoke all on function file_referenced(text) from public, anon, authenticated;

-- The screens ask before removing a file: only the owner or desk, only their gym's folder.
create or replace function gym_file_in_use(p_path text) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(storage_role_here(), '') not in ('admin', 'staff', 'trainer')
     or media_path_gym(p_path) is distinct from current_gym_id()::text then
    raise exception 'That file is not your gym''s.' using errcode = '42501';
  end if;
  return file_referenced(p_path);
end;
$$;
revoke all on function gym_file_in_use(text) from public, anon;
grant execute on function gym_file_in_use(text) to authenticated;

-- ---- 3. what nothing points at -----------------------------------------------------------------
create or replace function gym_unused_files()
returns table (path text, bytes bigint, created_at timestamptz, is_content boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id();
  v_prefix text := 'gyms/' || current_gym_id()::text || '/';
  r record; v_found text[];
  v_used text[] := '{}';
begin
  if storage_role_here() is distinct from 'admin' then return; end if;
  -- One pass per column, collecting every path of this gym mentioned anywhere.
  for r in select * from public_file_columns() loop
    execute format(
      'select array_agg(distinct m[1]) from %I t, regexp_matches(t.%I::text, %L, ''g'') m where t.%I::text like %L',
      r.tbl, r.col, '(' || v_prefix || '[A-Za-z0-9_/.-]+)', r.col, '%' || v_prefix || '%') into v_found;
    if v_found is not null then v_used := v_used || v_found; end if;
  end loop;
  return query
    select o.name, coalesce(nullif(o.metadata->>'size', '')::bigint, 0), o.created_at, split_part(o.name, '/', 3) = 'content'
      from storage.objects o
     where o.bucket_id = 'media' and o.name like v_prefix || '%'
       and o.created_at < now() - interval '2 days'
       and not (o.name = any (v_used))
     order by o.created_at;
end;
$$;
revoke all on function gym_unused_files() from public, anon;
grant execute on function gym_unused_files() to authenticated;

-- A content file freed by the owner gives its slot back (0121's release asks for the same).
-- (release_gym_photo already lets the owner release any slot of the gym.)

-- ---- 4. the bar's parts, and the gym's photo library -------------------------------------------
create or replace function my_gym_storage_parts()
returns table (photos_bytes bigint, reels_bytes bigint, chat_bytes bigint)
language sql stable security definer set search_path = public as $$
  select coalesce(sum(s) filter (where b = 'media'), 0)::bigint,
         coalesce(sum(s) filter (where b = 'reels'), 0)::bigint,
         coalesce(sum(s) filter (where b = 'chat'), 0)::bigint
    from (select o.bucket_id b, nullif(o.metadata->>'size', '')::bigint s
            from storage.objects o
           where o.bucket_id in ('media', 'reels', 'chat')
             and o.name like 'gyms/' || current_gym_id()::text || '/%') x
   where auth.uid() is not null and storage_role_here() in ('admin', 'staff', 'trainer');
$$;
revoke all on function my_gym_storage_parts() from public, anon;
grant execute on function my_gym_storage_parts() to authenticated;

-- The gym's own pictures in `media`, newest first, to pick one again instead of uploading it twice.
create or replace function gym_photo_library(p_limit int default 120)
returns table (path text, created_at timestamptz, is_content boolean)
language sql stable security definer set search_path = public as $$
  select o.name, o.created_at, split_part(o.name, '/', 3) = 'content'
    from storage.objects o
   where o.bucket_id = 'media' and o.name like 'gyms/' || current_gym_id()::text || '/%'
     and o.name ~* '\.(jpe?g|png|webp)$'
     and storage_role_here() in ('admin', 'staff', 'trainer')
   order by o.created_at desc
   limit greatest(1, least(coalesce(p_limit, 120), 500));
$$;
revoke all on function gym_photo_library(int) from public, anon;
grant execute on function gym_photo_library(int) to authenticated;

-- ---- 5. a full gym adds no pictures ------------------------------------------------------------
create or replace function may_write_media(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    media_path_gym(p_name) = current_gym_id()::text
    and gym_writable()
    and not gym_storage_full(current_gym_id())
    and case when split_part(p_name, '/', 3) = 'content'
             then storage_role_here() in ('admin', 'trainer') and content_slot_mine(p_name)
             else storage_role_here() in ('admin', 'staff') end,
    false);
$$;
