-- ============================================================================
-- 0290: polls in the gym chat, and the quick emoji picked from a list (2026-11-28)
-- ============================================================================
-- 1. The quick emoji is one emoji from a fixed list, never typed words (the owner
--    saved "💪hell yea" under 0289, which allowed any 16 characters). A value not
--    on the list goes back to 👍.
-- 2. Polls: anyone who may post asks a question with 2 to 6 answers; everyone in
--    the chat (readers of an announcements-only chat too, like reactions) picks
--    one, changes it or takes it back. Counts are computed, never stored. The
--    votes table has RLS on and no policy: definer functions only.
-- ============================================================================

-- ---- 1. the quick emoji ------------------------------------------------------------------------
-- The app shows the same list (QUICK_EMOJIS in lib/api/gymChat.ts).
create or replace function gym_chat_quick_emojis() returns text[]
language sql immutable as $$
  select array['👍', '❤️', '😂', '🔥', '💪', '🙌', '👏', '🎉', '😮', '😢', '💯', '⚡', '🥇', '😎', '🤝', '🏋️'];
$$;
revoke all on function gym_chat_quick_emojis() from public, anon, authenticated;

update gym_settings set chat_quick_emoji = '👍' where not (chat_quick_emoji = any (gym_chat_quick_emojis()));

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
  if not (coalesce(p_emoji, '') = any (gym_chat_quick_emojis())) then raise exception 'Choose one of the emojis.'; end if;
  update gym_settings set chat_name = nullif(btrim(coalesce(p_name, '')), ''), chat_photo_url = v_photo, chat_quick_emoji = p_emoji
   where gym_id = v_gym;
  if not found then raise exception 'This gym has no settings yet.'; end if;
end;
$$;
revoke all on function set_gym_chat_look(text, text, text) from public, anon;
grant execute on function set_gym_chat_look(text, text, text) to authenticated;

-- ---- 2. polls ----------------------------------------------------------------------------------
alter table gym_chat_messages drop constraint if exists gym_chat_messages_kind_check;
alter table gym_chat_messages add constraint gym_chat_messages_kind_check check (kind in ('message', 'announcement', 'poll'));
alter table gym_chat_messages add column if not exists poll_options text[]
  check (poll_options is null or array_length(poll_options, 1) between 2 and 6);

create table if not exists gym_chat_poll_votes (
  gym_id uuid not null references gyms (id) on delete cascade,
  message_id uuid not null,
  user_id uuid not null references profiles (id) on delete cascade,
  option smallint not null check (option between 0 and 5),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id),
  foreign key (gym_id, message_id) references gym_chat_messages (gym_id, id) on delete cascade
);
-- RLS on and no policy (definer functions only); Supabase's default grants stay, as on every gym table.
alter table gym_chat_poll_votes enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('gym_chat_poll_votes' = any (l)) then
    l := array_append(l, 'gym_chat_poll_votes');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

-- One message as the caller sees it: 0289's, plus the poll.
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
    'poll', case when m.removed_at is null and m.kind = 'poll' then jsonb_build_object(
        'options', (select jsonb_agg(jsonb_build_object('text', o.t,
                      'count', (select count(*) from gym_chat_poll_votes v where v.message_id = m.id and v.option = o.i - 1)) order by o.i)
                      from unnest(m.poll_options) with ordinality o(t, i)),
        'mine', (select v.option from gym_chat_poll_votes v where v.message_id = m.id and v.user_id = auth.uid()),
        'total', (select count(*) from gym_chat_poll_votes v where v.message_id = m.id)) end,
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

-- Ask: the same rules as any message (gym_chat_send checks who may post, the pace, the id), then
-- the message becomes a poll. Sending the same id again is the same poll.
create or replace function gym_chat_send_poll(p_id uuid, p_question text, p_options text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_q text := nullif(btrim(coalesce(p_question, '')), '');
  v_opts text[];
  v_row gym_chat_messages;
begin
  select coalesce(array_agg(btrim(o) order by n), '{}') into v_opts
    from unnest(coalesce(p_options, '{}')) with ordinality u(o, n) where btrim(coalesce(o, '')) <> '';
  if v_q is null or length(v_q) > 200 then raise exception 'Ask a question of 200 characters at most.'; end if;
  if coalesce(array_length(v_opts, 1), 0) not between 2 and 6 then raise exception 'A poll has 2 to 6 answers.'; end if;
  if exists (select 1 from unnest(v_opts) o where length(o) > 80) then raise exception 'An answer is 80 characters at most.'; end if;
  if (select count(distinct lower(o)) from unnest(v_opts) o) <> array_length(v_opts, 1) then raise exception 'Two answers are the same.'; end if;
  perform gym_chat_send(p_id, v_q, null, null, '{}');
  update gym_chat_messages set kind = 'poll', poll_options = v_opts
   where id = p_id and sender_id = auth.uid() and kind = 'message' and poll_options is null and photo_path is null;
  select * into v_row from gym_chat_messages where id = p_id;
  if v_row.kind is distinct from 'poll' then raise exception 'That message id is taken.'; end if;
  return gym_chat_message_json(v_row);
end;
$$;
revoke all on function gym_chat_send_poll(uuid, text, text[]) from public, anon;
grant execute on function gym_chat_send_poll(uuid, text, text[]) to authenticated;

-- Vote: pick an answer, change it, or (null, or the same one again) take it back.
create or replace function gym_chat_vote(p_message uuid, p_option int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_row gym_chat_messages;
begin
  if not may_use_gym_chat() or not gym_writable() then
    raise exception 'The gym chat is for active members and staff of this gym.' using errcode = '42501';
  end if;
  select * into v_row from gym_chat_messages where id = p_message and gym_id = current_gym_id() and removed_at is null and kind = 'poll';
  if v_row.id is null then raise exception 'That poll is not in this chat.'; end if;
  if p_option is not null and (p_option < 0 or p_option >= array_length(v_row.poll_options, 1)) then
    raise exception 'That is not one of the answers.';
  end if;
  if p_option is null or exists (select 1 from gym_chat_poll_votes where message_id = p_message and user_id = auth.uid() and option = p_option) then
    delete from gym_chat_poll_votes where message_id = p_message and user_id = auth.uid();
  else
    insert into gym_chat_poll_votes (gym_id, message_id, user_id, option) values (v_row.gym_id, p_message, auth.uid(), p_option)
    on conflict (message_id, user_id) do update set option = excluded.option, created_at = now();
  end if;
  update gym_chat_messages set updated_at = clock_timestamp() where id = p_message returning * into v_row;
  return gym_chat_message_json(v_row);
end;
$$;
revoke all on function gym_chat_vote(uuid, int) from public, anon;
grant execute on function gym_chat_vote(uuid, int) to authenticated;

create or replace function migration_0290_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0290_applied() to anon, authenticated;
