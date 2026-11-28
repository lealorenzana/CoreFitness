-- 0294: announcements, gym styles phase 5 (owner's answers, 2026-11-15).
--
--   * Pin: the owner and the desk pin ONE announcement at a time to the top of Today, with an
--     optional last day. Pinning another unpins the first (a partial unique index says so).
--   * Schedule: send later once, or repeat every week or month until stopped. The database sends
--     them: send_due_announcements() runs when anyone opens an app (and every 5 minutes when
--     pg_cron is installed), so nothing waits on the owner's computer. A row is claimed with
--     FOR UPDATE SKIP LOCKED, so two phones opening at once cannot send it twice. A repeat that
--     was missed for weeks sends once and moves on to the next date in the future, never a pile.
--   * Auto-announce, four owner switches, all OFF at every gym: hours and closed days, a class
--     cancelled or moved, a coach's hours, time slots. One owner choice for all four: send at once
--     (10 minutes after the last change, so a burst of edits is one message) or ask me first (a
--     draft to edit, send or skip). Only a change made by someone with a role at that gym counts:
--     the platform removing demo data or a script is not news for members.
--   * The rows the sweep writes are ordinary notifications (from_gym), so 0170 pushes them, the
--     member Inbox pins them like any gym message, and Recall on the Notifications page still works.
--
-- Settings the owner judges (flagged 2026-11-29): a member may hide the pin (default yes), the desk
-- may set repeats (default yes), auto-announcements reach members or everyone (default members).

-- ---- 1. the owner's settings ------------------------------------------------------------------------
alter table gym_settings add column if not exists announce_auto_hours       boolean not null default false;
alter table gym_settings add column if not exists announce_auto_classes     boolean not null default false;
alter table gym_settings add column if not exists announce_auto_coach_hours boolean not null default false;
alter table gym_settings add column if not exists announce_auto_slots       boolean not null default false;
alter table gym_settings add column if not exists announce_auto_mode        text not null default 'ask';
alter table gym_settings add column if not exists announce_auto_audience    text not null default 'all_members';
alter table gym_settings add column if not exists announce_pin_hideable     boolean not null default true;
alter table gym_settings add column if not exists announce_desk_repeat      boolean not null default true;
alter table gym_settings drop constraint if exists gym_settings_announce_auto_mode_check;
alter table gym_settings add constraint gym_settings_announce_auto_mode_check check (announce_auto_mode in ('send', 'ask'));
alter table gym_settings drop constraint if exists gym_settings_announce_auto_audience_check;
alter table gym_settings add constraint gym_settings_announce_auto_audience_check check (announce_auto_audience in ('all_members', 'everyone'));

-- ---- 2. the tables ----------------------------------------------------------------------------------------
create table if not exists gym_announcements (
  id           uuid primary key default gen_random_uuid(),
  gym_id       uuid not null references gyms(id) on delete cascade default acting_gym_id(),
  title        text not null check (length(btrim(title)) between 1 and 120),
  message      text not null check (length(btrim(message)) between 1 and 2000),
  type         text not null default 'system' check (type in ('info', 'system', 'event', 'booking', 'payment', 'membership', 'achievement')),
  image_url    text check (image_url is null or length(image_url) <= 1000),
  action_url   text check (action_url is null or (left(action_url, 1) = '/' and length(action_url) <= 300)),
  audience     text not null default 'everyone' check (audience in ('everyone', 'all_members', 'all_trainers', 'free_tier', 'paid', 'plans', 'specific')),
  plan_ids     uuid[] not null default '{}',
  user_ids     uuid[] not null default '{}',
  channel      text not null default 'inbox' check (channel in ('inbox', 'chat', 'both')),
  status       text not null default 'scheduled' check (status in ('draft', 'scheduled', 'done', 'stopped', 'skipped')),
  send_at      timestamptz,
  repeat       text not null default 'once' check (repeat in ('once', 'weekly', 'monthly')),
  source       text not null default 'owner' check (source in ('owner', 'hours', 'classes', 'coach_hours', 'time_slots')),
  auto_lines   jsonb not null default '{}'::jsonb,   -- auto rows: one line per thing that changed, keyed
  pin          boolean not null default false,        -- pin it once it is sent
  pin_until    date,
  pinned_at    timestamptz,
  last_sent_at timestamptz,
  sent_count   int not null default 0,
  created_by   uuid references profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (gym_id, id),
  check (status <> 'scheduled' or send_at is not null),
  check (cardinality(user_ids) <= 500 and cardinality(plan_ids) <= 50)
);
alter table gym_announcements enable row level security;
-- One pin per gym.
create unique index if not exists gym_announcements_one_pin on gym_announcements (gym_id) where pinned_at is not null;
-- One waiting auto message per gym and kind: a second change joins it.
create unique index if not exists gym_announcements_one_pending_auto on gym_announcements (gym_id, source)
  where source <> 'owner' and status in ('draft', 'scheduled') and last_sent_at is null;
create index if not exists gym_announcements_due on gym_announcements (send_at) where status = 'scheduled';

create table if not exists announcement_pin_hidden (
  gym_id          uuid not null,
  announcement_id uuid not null,
  user_id         uuid not null references profiles(id) on delete cascade,
  hidden_at       timestamptz not null default now(),
  primary key (announcement_id, user_id),
  foreign key (gym_id, announcement_id) references gym_announcements (gym_id, id) on delete cascade
);
alter table announcement_pin_hidden enable row level security;
-- No policies on either table: definer functions only.

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('gym_announcements' = any (l)) then l := array_append(l, 'gym_announcements'); end if;
  if not ('announcement_pin_hidden' = any (l)) then l := array_append(l, 'announcement_pin_hidden'); end if;
  execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
end $$;

-- ---- 3. who may ------------------------------------------------------------------------------------------
-- The owner, or the desk with the announcements area (0161).
create or replace function may_announce() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.uid() is not null and current_gym_id() is not null
    and storage_role_here() in ('admin', 'staff') and staff_may('communications'), false);
$$;
revoke all on function may_announce() from public, anon;
grant execute on function may_announce() to authenticated;

-- ---- 4. who an announcement reaches ---------------------------------------------------------------------------
-- The composer's audiences (members_in_audience, 0186) for a gym given by id, so the cron sweep can
-- resolve them with nobody signed in. "Everyone" is members and coaches, as the composer sends it.
create or replace function announcement_recipients(p_gym uuid, p_audience text, p_plans uuid[], p_users uuid[])
returns table (user_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_audience = 'specific' then
    return query select r.user_id from gym_roles r
      where r.gym_id = p_gym and r.status = 'active' and r.user_id = any (coalesce(p_users, '{}'));
  elsif p_audience in ('everyone', 'all_members', 'all_trainers') then
    return query select r.user_id from gym_roles r
      where r.gym_id = p_gym and r.status = 'active'
        and r.role::text = any (case p_audience when 'all_members' then array['member'] when 'all_trainers' then array['trainer']
                                                 else array['member', 'trainer'] end);
  else
    perform set_config('cf.acting_gym', p_gym::text, true);
    return query
      select r.user_id
        from gym_roles r
        left join lateral (select * from current_membership_of(r.user_id)) m on true
        left join membership_plans p on p.id = m.plan_id
       where r.gym_id = p_gym and r.status = 'active' and r.role = 'member'
         and coalesce(m.status::text, '') <> 'frozen'
         and case p_audience
               when 'free_tier' then not coalesce(membership_is_usable(m.status, m.expiry_date, m.never_expires), false) or p.tier = 'free'
               when 'paid' then coalesce(membership_is_usable(m.status, m.expiry_date, m.never_expires), false) and p.tier is distinct from 'free'
               else coalesce(membership_is_usable(m.status, m.expiry_date, m.never_expires), false) and m.plan_id = any (coalesce(p_plans, '{}'))
             end;
  end if;
end;
$$;
revoke all on function announcement_recipients(uuid, text, uuid[], uuid[]) from public, anon, authenticated;

-- ---- 5. sending one --------------------------------------------------------------------------------------------
-- Writes the Inbox rows and/or the chat post, pins it when asked, then moves a repeat to its next
-- date (the first one in the future) or closes it. Returns how many inboxes it reached.
create or replace function announcement_send(p_id uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  a gym_announcements;
  v_n int := 0;
  v_sender uuid;
  v_msg uuid;
  v_next timestamptz;
  v_step interval;
begin
  select * into a from gym_announcements where id = p_id for update;
  if a.id is null or a.status not in ('draft', 'scheduled') then return 0; end if;
  -- trg_notification_from_gym keeps from_gym for the owner and desk only; the timer has nobody signed in.
  perform set_config('cf.announcement_send', 'on', true);
  if a.channel in ('inbox', 'both') then
    insert into notifications (user_id, gym_id, type, title, message, action_url, image_url, read, from_gym, metadata)
    select r.user_id, a.gym_id, a.type, a.title, a.message, a.action_url, a.image_url, false, true,
           jsonb_build_object('announcement', a.id)
      from announcement_recipients(a.gym_id, a.audience, a.plan_ids, a.user_ids) r;
    get diagnostics v_n = row_count;
  end if;
  if a.channel in ('chat', 'both') and gym_module_on(a.gym_id, 'gym_chat') then
    -- The writer if they still run the desk here, else the gym's first owner.
    select r.user_id into v_sender from gym_roles r
     where r.gym_id = a.gym_id and r.status = 'active' and r.role::text in ('admin', 'staff')
     order by (r.user_id = a.created_by) desc, (r.role::text = 'admin') desc, r.created_at
     limit 1;
    if v_sender is not null then
      insert into gym_chat_messages (gym_id, sender_id, body, kind, title)
      values (a.gym_id, v_sender, a.message, 'announcement', a.title) returning id into v_msg;
      perform push_hand_off(jsonb_build_object('chatMessageId', v_msg));
    end if;
  end if;
  if a.pin then
    update gym_announcements set pinned_at = null where gym_id = a.gym_id and pinned_at is not null and id <> a.id;
  end if;
  v_step := case a.repeat when 'weekly' then interval '7 days' when 'monthly' then interval '1 month' end;
  if v_step is not null then
    v_next := coalesce(a.send_at, now());
    loop
      v_next := v_next + v_step;
      exit when v_next > now();
    end loop;
  end if;
  perform set_config('cf.announcement_send', '', true);
  update gym_announcements
     set last_sent_at = now(), sent_count = sent_count + 1, updated_at = now(),
         pinned_at = case when a.pin then coalesce(pinned_at, now()) else pinned_at end,
         status = case when v_step is null then 'done' else 'scheduled' end,
         send_at = case when v_step is null then send_at else v_next end
   where id = a.id;
  return v_n;
end;
$$;
revoke all on function announcement_send(uuid) from public, anon, authenticated;

-- 0215's guard, with the one exception: a row announcement_send() writes is the gym's own message.
create or replace function trg_notification_from_gym() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Only the gym's owner or desk speaks for the gym.
  if new.from_gym and not coalesce(is_front_desk(), false)
     and current_setting('cf.announcement_send', true) is distinct from 'on' then
    new.from_gym := false;
  end if;
  return new;
end;
$$;

-- ---- 6. the sweep -----------------------------------------------------------------------------------------------
-- Anyone signed in at the gym may run it: it only sends what the owner or desk already set. A gym
-- that is paused sends nothing until it is writable again.
create or replace function send_due_announcements() returns int
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_id uuid; v_n int := 0;
begin
  if auth.uid() is null or v_gym is null or not gym_writable(v_gym) then return 0; end if;
  for v_id in
    select id from gym_announcements
     where gym_id = v_gym and status = 'scheduled' and send_at <= now()
     order by send_at limit 10
     for update skip locked
  loop
    perform announcement_send(v_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function send_due_announcements() from public, anon;
grant execute on function send_due_announcements() to authenticated;

create or replace function send_due_announcements_all() returns int
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_n int := 0;
begin
  for v_id in
    select a.id from gym_announcements a
     where a.status = 'scheduled' and a.send_at <= now() and gym_writable(a.gym_id)
     order by a.send_at limit 200
     for update skip locked
  loop
    perform announcement_send(v_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke all on function send_due_announcements_all() from public, anon, authenticated;

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('send-due-announcements', '*/5 * * * *', $inner$ select send_due_announcements_all(); $inner$);
  end if;
exception when others then
  null;
end
$cron$;

-- ---- 7. writing one ----------------------------------------------------------------------------------------------
-- p: {id?, title, message, type?, image_url?, action_url?, audience, plan_ids?, user_ids?, channel?,
--     send_at? (null = now), repeat?, pin?, pin_until?, send_now?}
-- A new row, or an edit of a draft or a scheduled one. send_now sends it before returning.
create or replace function save_announcement(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id();
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_old gym_announcements;
  v_row gym_announcements;
  v_title text := btrim(coalesce(p->>'title', ''));
  v_msg text := btrim(coalesce(p->>'message', ''));
  v_aud text := coalesce(p->>'audience', 'everyone');
  v_chan text := coalesce(p->>'channel', 'inbox');
  v_repeat text := coalesce(p->>'repeat', 'once');
  v_now boolean := coalesce((p->>'send_now')::boolean, false);
  v_at timestamptz := nullif(p->>'send_at', '')::timestamptz;
  v_pin boolean := coalesce((p->>'pin')::boolean, false);
  v_until date := nullif(p->>'pin_until', '')::date;
  v_plans uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p->'plan_ids', '[]')) x), '{}');
  v_users uuid[] := coalesce((select array_agg(x::uuid) from jsonb_array_elements_text(coalesce(p->'user_ids', '[]')) x), '{}');
  v_today date := (now() at time zone 'Asia/Manila')::date;
begin
  if not may_announce() or not gym_writable(v_gym) then
    raise exception 'The owner and the front desk send announcements.' using errcode = '42501';
  end if;
  if v_title = '' or v_msg = '' then raise exception 'An announcement needs a title and a message.'; end if;
  if length(v_title) > 120 or length(v_msg) > 2000 then raise exception 'That announcement is too long.'; end if;
  if v_chan <> 'inbox' and v_aud <> 'everyone' then raise exception 'The gym chat is for everyone, so pick Everyone to post there.'; end if;
  if v_aud = 'plans' and cardinality(v_plans) = 0 then raise exception 'Pick at least one plan.'; end if;
  if v_aud = 'plans' and exists (select 1 from unnest(v_plans) x where not exists (select 1 from membership_plans mp where mp.id = x and mp.gym_id = v_gym)) then
    raise exception 'That plan is not one of this gym''s.';
  end if;
  if v_aud = 'specific' and cardinality(v_users) = 0 then raise exception 'Pick at least one person.'; end if;
  if v_repeat <> 'once' and storage_role_here() = 'staff'
     and not coalesce((select gs.announce_desk_repeat from gym_settings gs where gs.gym_id = v_gym), true) then
    raise exception 'The owner sets repeating announcements here.' using errcode = '42501';
  end if;
  if v_until is not null and v_until < v_today then raise exception 'The pin''s last day has passed.'; end if;
  if not v_now and v_at is null then raise exception 'Pick when to send it.'; end if;
  if not v_now and v_at < now() - interval '1 minute' then raise exception 'Pick a time from now on.'; end if;

  if v_id is not null then
    select * into v_old from gym_announcements where id = v_id and gym_id = v_gym for update;
    if v_old.id is null then raise exception 'That announcement is not here.'; end if;
    if v_old.status not in ('draft', 'scheduled') then raise exception 'That announcement was already sent or stopped.'; end if;
    update gym_announcements set
      title = v_title, message = v_msg, type = coalesce(p->>'type', type),
      image_url = nullif(btrim(coalesce(p->>'image_url', '')), ''), action_url = nullif(btrim(coalesce(p->>'action_url', '')), ''),
      audience = v_aud, plan_ids = v_plans, user_ids = v_users, channel = v_chan, repeat = v_repeat,
      send_at = case when v_now then now() else v_at end, status = 'scheduled',
      pin = v_pin, pin_until = v_until, updated_at = now()
    where id = v_id returning * into v_row;
  else
    insert into gym_announcements (gym_id, title, message, type, image_url, action_url, audience, plan_ids, user_ids, channel,
                                   status, send_at, repeat, pin, pin_until, created_by)
    values (v_gym, v_title, v_msg, coalesce(p->>'type', 'system'), nullif(btrim(coalesce(p->>'image_url', '')), ''),
            nullif(btrim(coalesce(p->>'action_url', '')), ''), v_aud, v_plans, v_users, v_chan,
            'scheduled', case when v_now then now() else v_at end, v_repeat, v_pin, v_until, auth.uid())
    returning * into v_row;
  end if;
  if v_now then
    perform announcement_send(v_row.id);
    select * into v_row from gym_announcements where id = v_row.id;
  end if;
  return to_jsonb(v_row) - 'auto_lines';
end;
$$;
revoke all on function save_announcement(jsonb) from public, anon;
grant execute on function save_announcement(jsonb) to authenticated;

-- send_now · stop · skip · unpin
create or replace function announcement_action(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); a gym_announcements;
begin
  if not may_announce() or not gym_writable(v_gym) then
    raise exception 'The owner and the front desk send announcements.' using errcode = '42501';
  end if;
  select * into a from gym_announcements where id = p_id and gym_id = v_gym for update;
  if a.id is null then raise exception 'That announcement is not here.'; end if;
  if p_action = 'send_now' then
    if a.status not in ('draft', 'scheduled') then raise exception 'That announcement was already sent or stopped.'; end if;
    perform announcement_send(a.id);
  elsif p_action = 'stop' then
    if a.status <> 'scheduled' then raise exception 'Only a waiting announcement can be stopped.'; end if;
    update gym_announcements set status = 'stopped', updated_at = now() where id = a.id;
  elsif p_action = 'skip' then
    if a.status <> 'draft' then raise exception 'Only a draft can be skipped.'; end if;
    update gym_announcements set status = 'skipped', updated_at = now() where id = a.id;
  elsif p_action = 'unpin' then
    update gym_announcements set pinned_at = null, pin = false, updated_at = now() where id = a.id;
  else
    raise exception 'Unknown action.';
  end if;
end;
$$;
revoke all on function announcement_action(uuid, text) from public, anon;
grant execute on function announcement_action(uuid, text) to authenticated;

-- The Notifications page: what waits (scheduled and drafts) and the pin.
create or replace function list_announcements() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not may_announce() then '[]'::jsonb else coalesce((
    select jsonb_agg((to_jsonb(a) - 'auto_lines') || jsonb_build_object(
             'by', nullif(btrim(concat_ws(' ', pr.first_name, pr.last_name)), ''),
             'pinned_now', a.pinned_at is not null and (a.pin_until is null or a.pin_until >= (now() at time zone 'Asia/Manila')::date))
           order by a.status = 'draft' desc, a.send_at nulls first, a.created_at)
      from gym_announcements a left join profiles pr on pr.id = a.created_by
     where a.gym_id = current_gym_id() and (a.status in ('draft', 'scheduled') or a.pinned_at is not null)), '[]'::jsonb) end;
$$;
revoke all on function list_announcements() from public, anon;
grant execute on function list_announcements() to authenticated;

-- ---- 8. the pin on Today ---------------------------------------------------------------------------------------
create or replace function my_pinned_announcement() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id();
  a gym_announcements;
  v_hide boolean;
begin
  if auth.uid() is null or v_gym is null then return null; end if;
  select * into a from gym_announcements
   where gym_id = v_gym and pinned_at is not null
     and (pin_until is null or pin_until >= (now() at time zone 'Asia/Manila')::date);
  if a.id is null then return null; end if;
  if storage_role_here() is null then return null; end if;
  if storage_role_here() not in ('admin', 'staff')
     and not exists (select 1 from announcement_recipients(v_gym, a.audience, a.plan_ids, a.user_ids) r where r.user_id = auth.uid()) then
    return null;
  end if;
  select coalesce(gs.announce_pin_hideable, true) into v_hide from gym_settings gs where gs.gym_id = v_gym;
  v_hide := coalesce(v_hide, true);
  if v_hide and exists (select 1 from announcement_pin_hidden h where h.announcement_id = a.id and h.user_id = auth.uid()) then
    return null;
  end if;
  return jsonb_build_object('id', a.id, 'title', a.title, 'message', a.message, 'image_url', a.image_url,
                            'action_url', a.action_url, 'pin_until', a.pin_until, 'pinned_at', a.pinned_at, 'hideable', v_hide);
end;
$$;
revoke all on function my_pinned_announcement() from public, anon;
grant execute on function my_pinned_announcement() to authenticated;

create or replace function hide_pinned_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id();
begin
  if auth.uid() is null or storage_role_here() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if not coalesce((select gs.announce_pin_hideable from gym_settings gs where gs.gym_id = v_gym), true) then
    raise exception 'This gym keeps its pinned announcement on Today.';
  end if;
  if not exists (select 1 from gym_announcements a where a.id = p_id and a.gym_id = v_gym and a.pinned_at is not null) then
    raise exception 'That announcement is not pinned.';
  end if;
  insert into announcement_pin_hidden (gym_id, announcement_id, user_id) values (v_gym, p_id, auth.uid())
  on conflict do nothing;
end;
$$;
revoke all on function hide_pinned_announcement(uuid) from public, anon;
grant execute on function hide_pinned_announcement(uuid) to authenticated;

-- ---- 9. the owner's switches -----------------------------------------------------------------------------------
create or replace function announcement_settings() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when storage_role_here() not in ('admin', 'staff') then null else (
    select jsonb_build_object('auto_hours', gs.announce_auto_hours, 'auto_classes', gs.announce_auto_classes,
             'auto_coach_hours', gs.announce_auto_coach_hours, 'auto_slots', gs.announce_auto_slots,
             'auto_mode', gs.announce_auto_mode, 'auto_audience', gs.announce_auto_audience,
             'pin_hideable', gs.announce_pin_hideable, 'desk_repeat', gs.announce_desk_repeat)
      from gym_settings gs where gs.gym_id = current_gym_id()) end;
$$;
revoke all on function announcement_settings() from public, anon;
grant execute on function announcement_settings() to authenticated;

create or replace function set_announcement_settings(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if storage_role_here() is distinct from 'admin' or not gym_writable(current_gym_id()) then
    raise exception 'Only the owner changes how announcements work.' using errcode = '42501';
  end if;
  update gym_settings gs set
    announce_auto_hours       = coalesce((p->>'auto_hours')::boolean, gs.announce_auto_hours),
    announce_auto_classes     = coalesce((p->>'auto_classes')::boolean, gs.announce_auto_classes),
    announce_auto_coach_hours = coalesce((p->>'auto_coach_hours')::boolean, gs.announce_auto_coach_hours),
    announce_auto_slots       = coalesce((p->>'auto_slots')::boolean, gs.announce_auto_slots),
    announce_auto_mode        = coalesce(p->>'auto_mode', gs.announce_auto_mode),
    announce_auto_audience    = coalesce(p->>'auto_audience', gs.announce_auto_audience),
    announce_pin_hideable     = coalesce((p->>'pin_hideable')::boolean, gs.announce_pin_hideable),
    announce_desk_repeat      = coalesce((p->>'desk_repeat')::boolean, gs.announce_desk_repeat),
    updated_at = now()
  where gs.gym_id = current_gym_id();
  if not found then raise exception 'This gym has no settings row yet.'; end if;
end;
$$;
revoke all on function set_announcement_settings(jsonb) from public, anon;
grant execute on function set_announcement_settings(jsonb) to authenticated;

-- ---- 10. auto-announce ------------------------------------------------------------------------------------------
create or replace function announce_clock(p text) returns text
language plpgsql immutable as $$
begin
  return to_char(p::time, 'FMHH12:MI AM');
exception when others then
  return p;
end;
$$;

-- Adds (or replaces, by key; a null line removes it) one line of a waiting auto message for this
-- gym and kind, when the owner's switch is on and the change came from someone at the gym.
create or replace function announce_auto_line(p_gym uuid, p_source text, p_key text, p_line text) returns void
language plpgsql security definer set search_path = public as $$
declare
  gs gym_settings;
  a gym_announcements;
  v_lines jsonb;
  v_msg text;
  v_title text := case p_source when 'hours' then 'Our opening hours changed' when 'classes' then 'Class changes'
                                when 'coach_hours' then 'Coach hours changed' else 'Time slots changed' end;
begin
  if p_gym is null or auth.uid() is null
     or not exists (select 1 from gym_roles r where r.gym_id = p_gym and r.user_id = auth.uid() and r.status = 'active'
                     and r.role::text in ('admin', 'staff', 'trainer')) then
    return;
  end if;
  select * into gs from gym_settings where gym_id = p_gym;
  -- The CASE is in brackets: plpgsql ends an IF condition at its first THEN.
  if gs.gym_id is null or not (case p_source when 'hours' then gs.announce_auto_hours when 'classes' then gs.announce_auto_classes
                                             when 'coach_hours' then gs.announce_auto_coach_hours else gs.announce_auto_slots end) then
    return;
  end if;
  select * into a from gym_announcements
   where gym_id = p_gym and source = p_source and status in ('draft', 'scheduled') and last_sent_at is null for update;
  v_lines := coalesce(a.auto_lines, '{}'::jsonb);
  v_lines := case when p_line is null then v_lines - p_key else v_lines || jsonb_build_object(p_key, p_line) end;
  if v_lines = '{}'::jsonb then
    if a.id is not null then delete from gym_announcements where id = a.id; end if;
    return;
  end if;
  select left(string_agg(value, E'\n' order by key), 2000) into v_msg from jsonb_each_text(v_lines);
  if a.id is null then
    insert into gym_announcements (gym_id, title, message, audience, channel, status, send_at, source, auto_lines,
                                   action_url, created_by)
    values (p_gym, v_title, v_msg, gs.announce_auto_audience, 'inbox',
            case gs.announce_auto_mode when 'send' then 'scheduled' else 'draft' end,
            case gs.announce_auto_mode when 'send' then now() + interval '10 minutes' end,
            p_source, v_lines,
            case p_source when 'classes' then '/member/book-class' when 'time_slots' then '/member/book-class' end,
            auth.uid());
  else
    update gym_announcements set auto_lines = v_lines, message = v_msg, updated_at = now(),
           send_at = case when status = 'scheduled' then now() + interval '10 minutes' else send_at end
     where id = a.id;
  end if;
end;
$$;
revoke all on function announce_auto_line(uuid, text, text, text) from public, anon, authenticated;

create or replace function announce_when(p timestamptz) returns text
language sql stable as $$
  select to_char(p at time zone 'Asia/Manila', 'Dy FMDD Mon, FMHH12:MI AM');
$$;

create or replace function trg_announce_hours() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_days text[] := array['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  v_closed text;
begin
  if new.opening_time is not distinct from old.opening_time and new.closing_time is not distinct from old.closing_time
     and new.closed_days is not distinct from old.closed_days then
    return new;
  end if;
  select string_agg(v_days[d + 1], ', ' order by d) into v_closed from unnest(coalesce(new.closed_days, '{}')) d;
  perform announce_auto_line(new.gym_id, 'hours', 'hours',
    case when new.opening_time is not null and new.closing_time is not null
         then 'We now open ' || announce_clock(new.opening_time) || ' to ' || announce_clock(new.closing_time) || '.'
         else 'Our opening hours changed.' end
    || case when v_closed is not null then ' Closed every ' || v_closed || '.' else ' Open every day.' end);
  return new;
end;
$$;
drop trigger if exists announce_hours on gym_settings;
create trigger announce_hours after update of opening_time, closing_time, closed_days on gym_settings
  for each row execute function trg_announce_hours();

create or replace function trg_announce_classes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.scheduled_at > now() then
      perform announce_auto_line(old.gym_id, 'classes', old.id::text,
        old.name || ' on ' || announce_when(old.scheduled_at) || ' is cancelled.');
    end if;
    return old;
  end if;
  if new.scheduled_at is distinct from old.scheduled_at and coalesce(new.scheduled_at, old.scheduled_at) > now() then
    perform announce_auto_line(new.gym_id, 'classes', new.id::text,
      new.name || ' moved from ' || coalesce(announce_when(old.scheduled_at), 'no time') || ' to ' || coalesce(announce_when(new.scheduled_at), 'no time') || '.');
  end if;
  return new;
end;
$$;
drop trigger if exists announce_classes on classes;
create trigger announce_classes after update of scheduled_at or delete on classes
  for each row execute function trg_announce_classes();

create or replace function trg_announce_coach_hours() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_trainer uuid := coalesce(new.trainer_id, old.trainer_id);
  v_gym uuid := coalesce(new.gym_id, old.gym_id);
  v_name text;
  v_hours text;
begin
  select coalesce(nullif(btrim(pr.first_name), ''), 'A coach') into v_name from profiles pr where pr.id = v_trainer;
  select string_agg((array['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])[t.day_of_week + 1] || ' '
                    || announce_clock(t.start_time::text) || ' to ' || announce_clock(t.end_time::text),
                    '; ' order by t.day_of_week, t.start_time)
    into v_hours
    from trainer_availability t where t.trainer_id = v_trainer and t.gym_id = v_gym;
  perform announce_auto_line(v_gym, 'coach_hours', v_trainer::text,
    'Coach ' || coalesce(v_name, 'A coach') || case when v_hours is null then ' has no set hours for now.' else ': ' || v_hours || '.' end);
  return null;
end;
$$;
drop trigger if exists announce_coach_hours on trainer_availability;
create trigger announce_coach_hours after insert or update or delete on trainer_availability
  for each row execute function trg_announce_coach_hours();

create or replace function trg_announce_slots() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform announce_auto_line(coalesce(new.gym_id, old.gym_id), 'time_slots', 'slots',
    'The time slots changed. Open the app to see the new times before you book.');
  return null;
end;
$$;
drop trigger if exists announce_slots on slot_templates;
create trigger announce_slots after insert or update or delete on slot_templates
  for each row execute function trg_announce_slots();

create or replace function migration_0294_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0294_applied() to anon, authenticated;
