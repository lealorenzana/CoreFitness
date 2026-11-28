-- ============================================================================
-- 0287: a photo on an equipment report (task 3, camera, 2026-11-28)
-- ============================================================================
-- A member or coach reporting a broken machine may add a photo, uploaded or
-- taken with the camera. It is private: it lives in the 'chat' bucket (already
-- counted by 0247's gym_storage_used) under gyms/<gym>/equipment/<user>/, read
-- only by its uploader and the gym's owner and desk, through signed addresses.
-- A full gym refuses the upload, as 0247 does for chat photos.
--
-- report_equipment(item, note) from 0184 stays for older screens; the new
-- three-argument form takes the photo's path and checks it is the caller's own.
-- ============================================================================

alter table equipment_reports add column if not exists photo_path text check (length(photo_path) <= 300);

create or replace function report_equipment(p_item uuid, p_note text, p_photo text) returns uuid
language plpgsql security definer set search_path = public as $$
declare e gym_equipment; v_id uuid; r record; v_photo text := nullif(btrim(coalesce(p_photo, '')), '');
begin
  if auth.uid() is null or role_in_gym(current_gym_id()) is null then
    raise exception 'Sign in at this gym first.' using errcode = '42501';
  end if;
  select * into e from gym_equipment where id = p_item and gym_id = current_gym_id();
  if e.id is null then raise exception 'That equipment is not on this gym''s list.'; end if;
  if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'Say what is wrong with it.'; end if;
  if v_photo is not null and v_photo not like 'gyms/' || e.gym_id::text || '/equipment/' || auth.uid()::text || '/%' then
    raise exception 'That photo is not yours to attach.' using errcode = '42501';
  end if;
  insert into equipment_reports (gym_id, equipment_id, member_id, note, photo_path)
  values (e.gym_id, e.id, auth.uid(), left(btrim(p_note), 500), v_photo) returning id into v_id;
  for r in select user_id from gym_roles where gym_id = e.gym_id and role in ('admin', 'staff') and status = 'active' loop
    perform notify_once(r.user_id, 'system', 'Equipment problem: ' || e.name,
      display_name_of(auth.uid()) || ': ' || left(btrim(p_note), 140) || coalesce(' (' || e.location_note || ')', '')
        || case when v_photo is not null then ' (photo attached)' else '' end,
      '/equipment', 'equipment:report:' || v_id || ':' || r.user_id, e.gym_id);
  end loop;
  return v_id;
exception when unique_violation then
  raise exception 'You already reported this one. The desk has it.';
end;
$$;
revoke all on function report_equipment(uuid, text, text) from public, anon;
grant execute on function report_equipment(uuid, text, text) to authenticated;

-- gyms/<gym>/equipment/<user>/<file> in the 'chat' bucket.
create or replace function may_read_equipment_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(media_path_gym(p_name) = current_gym_id()::text
    and split_part(p_name, '/', 3) = 'equipment'
    and (split_part(p_name, '/', 4) = auth.uid()::text or storage_role_here() in ('admin', 'staff')), false);
$$;
create or replace function may_write_equipment_file(p_name text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(media_path_gym(p_name) = current_gym_id()::text
    and split_part(p_name, '/', 3) = 'equipment'
    and split_part(p_name, '/', 4) = auth.uid()::text
    and role_in_gym(current_gym_id()) is not null
    and gym_writable()
    and not gym_storage_full(current_gym_id()), false);
$$;
revoke all on function may_read_equipment_file(text), may_write_equipment_file(text) from public, anon;
grant execute on function may_read_equipment_file(text), may_write_equipment_file(text) to authenticated;

drop policy if exists equipment_file_read   on storage.objects;
drop policy if exists equipment_file_insert on storage.objects;
drop policy if exists equipment_file_delete on storage.objects;
create policy equipment_file_read on storage.objects for select to authenticated
  using (bucket_id = 'chat' and public.may_read_equipment_file(name));
create policy equipment_file_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and public.may_write_equipment_file(name));
-- Your own file (a report refused after the upload), or the owner and desk.
create policy equipment_file_delete on storage.objects for delete to authenticated
  using (bucket_id = 'chat' and public.may_read_equipment_file(name) and gym_writable());

-- The desk's list of open reports, now with the photo's path (signed by the screen).
drop function if exists open_equipment_reports();
create function open_equipment_reports() returns table (
  id uuid, equipment_id uuid, equipment_name text, location_note text, status text, note text, member_name text,
  created_at timestamptz, photo_path text)
language sql stable security definer set search_path = public as $$
  select r.id, e.id, e.name, e.location_note, e.status, r.note, display_name_of(r.member_id), r.created_at, r.photo_path
    from equipment_reports r join gym_equipment e on e.id = r.equipment_id
   where r.gym_id = current_gym_id() and r.status = 'open' and is_front_desk()
   order by r.created_at desc;
$$;
revoke all on function open_equipment_reports() from public, anon;
grant execute on function open_equipment_reports() to authenticated;
