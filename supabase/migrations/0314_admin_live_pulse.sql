-- 0314: the admin app updates itself (2026-12-07).
--
-- One small question the admin app asks every few seconds while a page is open:
-- "what changed in my gym since I last asked?" The answer is only the kind of
-- each change (attendance, payment, pt_session, ...) and its id, read from the
-- activity log the definer triggers already write, plus when this person's
-- newest notification arrived. Pages that show that kind reload themselves.
--
-- Why not Supabase Realtime: postgres_changes needs each table in the
-- publication, checks RLS once per subscriber per change (the database pays
-- for every open phone too, since any signed-in member can subscribe), does
-- not filter DELETE events by RLS, and sends whole rows where RLS filters rows,
-- never columns. This asks one indexed question and sends no row contents.
--
-- Why a function: the activity log is readable by admins only, and the front
-- desk (staff) needs Attendance and Payments to update too. The function
-- answers admin and staff of the current gym and nobody else.

create index if not exists activity_log_gym_occurred_idx
  on public.activity_log (gym_id, occurred_at desc);

create or replace function public.admin_live_pulse(p_since timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  g uuid := current_gym_id();
begin
  if auth.uid() is null or g is null or not is_front_desk() then
    return null;
  end if;
  return jsonb_build_object(
    'now', now(),
    -- A minute of overlap: a change written in a transaction that started
    -- before the last answer but committed after it is still seen. The app
    -- skips ids it has already seen.
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.subject_type))
      from (
        select l.id, l.subject_type
        from activity_log l
        where l.gym_id = g
          and l.occurred_at > coalesce(p_since, now()) - interval '1 minute'
        order by l.occurred_at desc
        limit 200
      ) x
    ), '[]'::jsonb),
    'inbox', (
      select max(n.created_at) from notifications n
      where n.user_id = auth.uid() and n.archived_at is null
    )
  );
end;
$$;

revoke all on function public.admin_live_pulse(timestamptz) from public, anon;
grant execute on function public.admin_live_pulse(timestamptz) to authenticated;
