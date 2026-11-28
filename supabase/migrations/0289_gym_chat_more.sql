-- ============================================================================
-- 0289: the gym chat, more like a group chat (task 5, 2026-11-28)
-- ============================================================================
-- 1. The chat's look, set by the owner and desk: a name, a photo (a picture
--    in the gym's own media folder) and one quick emoji sent with one tap.
-- 2. Nicknames: each person sets their own; the owner and desk may change or
--    clear anyone's. Everyone sees the nickname; the real name rides along so
--    the owner and desk always know who it is.
-- 3. Timed mute: muted_until (1 hour, 8 hours, until tomorrow) beside 0246's
--    muted (until turned back on). Pushes skip both.
-- 4. Announcements in the chat: a marked post with a title, written by the
--    owner or desk, allowed even when the chat is announcements only.
-- 5. Link previews: a title and picture for the first link of a message, read
--    once by the chat-link-preview Edge Function (service role only) and kept.
--
-- 0246's gym_chat_sync is kept as gym_chat_sync_base and wrapped, so its body
-- is not copied; the wrapper adds the look and the timed mute.
-- ============================================================================

alter table gym_settings
  add column if not exists chat_name text check (chat_name is null or length(btrim(chat_name)) between 1 and 40),
  add column if not exists chat_photo_url text check (chat_photo_url is null or length(chat_photo_url) <= 500),
  add column if not exists chat_quick_emoji text not null default '👍' check (length(chat_quick_emoji) between 1 and 16);

alter table gym_chat_people
  add column if not exists nickname text check (nickname is null or length(btrim(nickname)) between 1 and 30),
  add column if not exists muted_until timestamptz;

alter table gym_chat_messages
  add column if not exists kind text not null default 'message' check (kind in ('message', 'announcement')),
  add column if not exists title text check (title is null or length(btrim(title)) between 1 and 120),
  add column if not exists link_preview jsonb;

-- Is the chat's alert off for this person right now?
create or replace function gym_chat_is_muted(c gym_chat_people) returns boolean
language sql stable as $$
  select coalesce(c.muted, false) or coalesce(c.muted_until > now(), false);
$$;

-- ---- one message, as the caller sees it (0246's, plus nickname, kind, title, link) ------------
create or replace function gym_chat_message_json(m gym_chat_messages) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', m.id,
    'sender_id', m.sender_id,
    'name', coalesce(nullif(btrim(c.nickname), ''), btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))),
    'full_name', btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')),
    'photo', p.photo_url,
    'role', coalesce(gym_chat_role(m.gym_id, m.sender_id), 'left'),
    'kind', m.kind,
    'title', case when m.removed_at is null then m.title end,
    'body', case when m.removed_at is null then m.body end,
    'photo_path', case when m.removed_at is null then m.photo_path end,
    'link', case when m.removed_at is null and m.link_preview ? 'url' then m.link_preview end,
    'mentions', case when m.removed_at is null then to_jsonb(m.mentions) else '[]'::jsonb end,
    'created_at', m.created_at,
    'updated_at', m.updated_at,
    'removed', m.removed_at is not null,
    'removed_by_gym', m.removed_at is not null and m.removed_by is distinct from m.sender_id,
    'pinned', m.pinned_at is not null,
    'mine', m.sender_id = auth.uid(),
    'reply', (select jsonb_build_object(
                 'id', q.id,
                 'name', coalesce(nullif(btrim(qc.nickname), ''), btrim(coalesce(qp.first_name, '') || ' ' || coalesce(qp.last_name, ''))),
                 'body', case when q.removed_at is null then left(coalesce(q.body, ''), 140) end,
                 'photo', q.removed_at is null and q.photo_path is not null,
                 'removed', q.removed_at is not null)
                from gym_chat_messages q left join profiles qp on qp.id = q.sender_id
                left join gym_chat_people qc on qc.gym_id = q.gym_id and qc.user_id = q.sender_id
               where q.id = m.reply_to and q.gym_id = m.gym_id),
    'reactions', coalesce((select jsonb_agg(jsonb_build_object('emoji', x.emoji, 'count', x.n, 'mine', x.mine) order by x.first_at)
                             from (select r.emoji, count(*)::int n, bool_or(r.user_id = auth.uid()) mine, min(r.created_at) first_at
                                     from gym_chat_reactions r where r.message_id = m.id group by r.emoji) x), '[]'::jsonb))
    from (select 1) one
    left join profiles p on p.id = m.sender_id
    left join gym_chat_people c on c.gym_id = m.gym_id and c.user_id = m.sender_id;
$$;
revoke all on function gym_chat_message_json(gym_chat_messages) from public, anon, authenticated;

-- ---- the poll: 0246's answer, plus the look and the timed mute -------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'gym_chat_sync_base') then
    alter function gym_chat_sync(timestamptz, boolean, boolean) rename to gym_chat_sync_base;
  end if;
end
$$;
revoke all on function gym_chat_sync_base(timestamptz, boolean, boolean) from public, anon, authenticated;

create or replace function gym_chat_sync(p_since timestamptz default null,
                                         p_typing boolean default false,
                                         p_seen boolean default false)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb := gym_chat_sync_base(p_since, p_typing, p_seen); c gym_chat_people; s gym_settings;
begin
  if not coalesce((v->>'open')::boolean, false) then return v; end if;
  select * into c from gym_chat_people where gym_id = current_gym_id() and user_id = auth.uid();
  select * into s from gym_settings where gym_id = current_gym_id();
  return v || jsonb_build_object(
    'chat_name', s.chat_name,
    'chat_photo', s.chat_photo_url,
    'quick_emoji', coalesce(s.chat_quick_emoji, '👍'),
    'my_nickname', c.nickname,
    'muted', gym_chat_is_muted(c),
    'muted_until', case when coalesce(c.muted, false) then null when c.muted_until > now() then c.muted_until end);
end;
$$;
revoke all on function gym_chat_sync(timestamptz, boolean, boolean) from public, anon;
grant execute on function gym_chat_sync(timestamptz, boolean, boolean) to authenticated;

-- ---- who is in the chat, with nicknames -------------------------------------------------------
drop function if exists gym_chat_members();
create function gym_chat_members()
returns table (user_id uuid, name text, photo text, role text, silenced boolean, silenced_reason text, nickname text, full_name text)
language sql stable security definer set search_path = public as $$
  select r.user_id,
         coalesce(nullif(btrim(c.nickname), ''), btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))),
         p.photo_url, r.role::text,
         case when storage_role_here() in ('admin', 'staff') then c.silenced_at is not null else false end,
         case when storage_role_here() in ('admin', 'staff') then c.silenced_reason end,
         c.nickname,
         btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))
    from gym_roles r
    join profiles p on p.id = r.user_id
    left join gym_chat_people c on c.gym_id = r.gym_id and c.user_id = r.user_id
   where may_use_gym_chat()
     and r.gym_id = current_gym_id() and r.status = 'active'
     and in_gym_chat(r.gym_id, r.user_id)
   order by case r.role::text when 'admin' then 0 when 'staff' then 1 when 'trainer' then 2 else 3 end, 2;
$$;
revoke all on function gym_chat_members() from public, anon;
grant execute on function gym_chat_members() to authenticated;

-- ---- 1. the look ---------------------------------------------------------------------------------
create or replace function set_gym_chat_look(p_name text, p_photo text, p_emoji text) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_photo text := nullif(btrim(coalesce(p_photo, '')), '');
begin
  if storage_role_here() not in ('admin', 'staff') or not gym_writable() then
    raise exception 'The owner and the front desk set how the chat looks.' using errcode = '42501';
  end if;
  if v_photo is not null and v_photo not like '%/storage/v1/object/public/media/gyms/' || v_gym::text || '/%' then
    raise exception 'Choose a photo uploaded to this gym.';
  end if;
  if length(btrim(coalesce(p_emoji, ''))) not between 1 and 16 then raise exception 'Choose one emoji.'; end if;
  update gym_settings set chat_name = nullif(btrim(coalesce(p_name, '')), ''), chat_photo_url = v_photo,
         chat_quick_emoji = btrim(p_emoji)
   where gym_id = v_gym;
  if not found then raise exception 'This gym has no settings yet.'; end if;
end;
$$;
revoke all on function set_gym_chat_look(text, text, text) from public, anon;
grant execute on function set_gym_chat_look(text, text, text) to authenticated;

-- ---- 2. nicknames ------------------------------------------------------------------------------
create or replace function gym_chat_set_nickname(p_user uuid, p_nickname text) returns void
language plpgsql security definer set search_path = public as $$
declare v_gym uuid := current_gym_id(); v_nick text := nullif(btrim(coalesce(p_nickname, '')), '');
begin
  if not may_use_gym_chat() or not gym_writable() then
    raise exception 'The gym chat is for active members and staff of this gym.' using errcode = '42501';
  end if;
  if p_user is distinct from auth.uid() and storage_role_here() not in ('admin', 'staff') then
    raise exception 'You can set only your own nickname.' using errcode = '42501';
  end if;
  if not in_gym_chat(v_gym, p_user) then raise exception 'That person is not in this chat.'; end if;
  if length(coalesce(v_nick, '')) > 30 then raise exception 'A nickname is 30 characters at most.'; end if;
  insert into gym_chat_people (gym_id, user_id, nickname) values (v_gym, p_user, v_nick)
  on conflict (gym_id, user_id) do update set nickname = excluded.nickname;
  -- Names on screen change: the next poll re-reads the person's recent messages.
  update gym_chat_messages set updated_at = clock_timestamp()
   where gym_id = v_gym and sender_id = p_user and created_at > now() - interval '7 days';
end;
$$;
revoke all on function gym_chat_set_nickname(uuid, text) from public, anon;
grant execute on function gym_chat_set_nickname(uuid, text) to authenticated;

-- ---- 3. timed mute -----------------------------------------------------------------------------
-- p_until: NULL = alerts on; 'infinity' = off until turned back on; else off until then (at most 30 days).
create or replace function gym_chat_mute_until(p_until timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not may_use_gym_chat() or not gym_writable() then
    raise exception 'The gym chat is for active members and staff of this gym.' using errcode = '42501';
  end if;
  if p_until is not null and p_until <> 'infinity' and (p_until <= now() or p_until > now() + interval '30 days') then
    raise exception 'Choose a time in the next 30 days.';
  end if;
  insert into gym_chat_people (gym_id, user_id, muted, muted_until)
  values (current_gym_id(), auth.uid(), coalesce(p_until = 'infinity', false), case when p_until <> 'infinity' then p_until end)
  on conflict (gym_id, user_id) do update set muted = excluded.muted, muted_until = excluded.muted_until;
end;
$$;
revoke all on function gym_chat_mute_until(timestamptz) from public, anon;
grant execute on function gym_chat_mute_until(timestamptz) to authenticated;

-- 0249's claim, with the timed mute (and the nickname in the title).
create or replace function claim_gym_chat_push(p_message uuid)
returns table (endpoint text, p256dh text, auth_key text, sub_id uuid, url text, title text, body text)
language plpgsql security definer set search_path = public as $$
declare
  m gym_chat_messages;
  v_name text;
  v_gym_name text;
begin
  update gym_chat_messages x set pushed_at = now()
   where x.id = p_message and x.pushed_at is null and x.removed_at is null
     and x.created_at > now() - interval '2 minutes'
  returning * into m;
  if m.id is null then return; end if;
  select coalesce(nullif(btrim(c.nickname), ''), btrim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, ''))) into v_name
    from profiles p left join gym_chat_people c on c.gym_id = m.gym_id and c.user_id = p.id where p.id = m.sender_id;
  select coalesce(nullif(btrim(s.chat_name), ''), g.name || ' chat') into v_gym_name
    from gyms g left join gym_settings s on s.gym_id = g.id where g.id = m.gym_id;
  return query
    select s.endpoint, s.p256dh, s.auth, s.id,
           gym_chat_url(r.role::text),
           case when m.kind = 'announcement' then 'Announcement · ' || coalesce(v_gym_name, 'Gym chat')
                else coalesce(nullif(v_name, ''), 'Someone') || ' · ' || coalesce(v_gym_name, 'Gym chat') end,
           coalesce(left(coalesce(m.title || ': ', '') || coalesce(m.body, ''), 140), 'Sent a photo')
      from gym_roles r
      join push_subscriptions s on s.user_id = r.user_id
      left join gym_chat_people c on c.gym_id = r.gym_id and c.user_id = r.user_id
     where r.gym_id = m.gym_id and r.status = 'active'
       and r.user_id <> m.sender_id
       and not (r.user_id = any (m.mentions))
       and not (c.user_id is not null and gym_chat_is_muted(c))
       and gym_module_on(m.gym_id, 'gym_chat')
       and in_gym_chat(m.gym_id, r.user_id)
       and user_signed_in(r.user_id);
end;
$$;
revoke all on function claim_gym_chat_push(uuid) from public, anon, authenticated;
grant execute on function claim_gym_chat_push(uuid) to service_role;

-- ---- 4. an announcement in the chat ------------------------------------------------------------
-- The owner or desk only; allowed even when the chat is announcements only (that is what it is for),
-- never by someone the gym silenced.
create or replace function gym_chat_announce(p_id uuid, p_title text, p_body text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_gym uuid := current_gym_id();
  v_row gym_chat_messages;
  v_title text := nullif(btrim(coalesce(p_title, '')), '');
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  if storage_role_here() not in ('admin', 'staff') or not may_use_gym_chat() or not gym_writable() then
    raise exception 'The owner and the front desk post announcements.' using errcode = '42501';
  end if;
  if p_id is null then raise exception 'A message needs an id.'; end if;
  select * into v_row from gym_chat_messages where id = p_id;
  if v_row.id is not null then
    if v_row.sender_id = auth.uid() and v_row.gym_id = v_gym then return gym_chat_message_json(v_row); end if;
    raise exception 'That message id is taken.';
  end if;
  if v_title is null or v_body is null then raise exception 'An announcement needs a title and words.'; end if;
  if length(v_title) > 120 or length(v_body) > 2000 then raise exception 'That announcement is too long.'; end if;
  insert into gym_chat_messages (id, gym_id, sender_id, body, kind, title)
  values (p_id, v_gym, auth.uid(), v_body, 'announcement', v_title)
  returning * into v_row;
  perform push_hand_off(jsonb_build_object('chatMessageId', v_row.id));
  return gym_chat_message_json(v_row);
end;
$$;
revoke all on function gym_chat_announce(uuid, text, text) from public, anon;
grant execute on function gym_chat_announce(uuid, text, text) to authenticated;

-- ---- 5. link previews (the Edge Function's door) -----------------------------------------------
-- The function asks for the message's first link once; it writes the preview (or {} when the
-- page gave nothing), and a message that already has one is never read again.
create or replace function gym_chat_link_job(p_message uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_url text;
begin
  update gym_chat_messages set link_preview = '{}'::jsonb
   where id = p_message and link_preview is null and removed_at is null
     and created_at > now() - interval '10 minutes'
  returning substring(body from '(https?://[^\s<>"'']+)') into v_url;
  return v_url;
end;
$$;
revoke all on function gym_chat_link_job(uuid) from public, anon, authenticated;
grant execute on function gym_chat_link_job(uuid) to service_role;

create or replace function gym_chat_set_link(p_message uuid, p_preview jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(p_preview) is distinct from 'object' or length(p_preview::text) > 2000 then return; end if;
  update gym_chat_messages set link_preview = p_preview, updated_at = clock_timestamp()
   where id = p_message and removed_at is null;
end;
$$;
revoke all on function gym_chat_set_link(uuid, jsonb) from public, anon, authenticated;
grant execute on function gym_chat_set_link(uuid, jsonb) to service_role;

create or replace function migration_0289_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0289_applied() to anon, authenticated;
