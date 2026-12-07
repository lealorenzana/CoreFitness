-- 0313: Gold and Yellow join the gym colours (owner, 2026-12-07).
-- The apps draw them from gymTheme.ts; here the database accepts the two names wherever it checks a preset:
-- the main colour, the button colour, and saved themes. Everything else is unchanged.

alter table gym_settings drop constraint if exists gym_settings_accent_check;
alter table gym_settings add constraint gym_settings_accent_check
  check (accent in ('violet', 'indigo', 'blue', 'sky', 'cyan', 'teal', 'emerald',
                    'lime', 'amber', 'gold', 'yellow', 'orange', 'red', 'rose', 'fuchsia', 'slate')
         or accent ~ '^#[0-9a-fA-F]{6}$');
alter table gym_settings drop constraint if exists gym_settings_accent_action_check;
alter table gym_settings add constraint gym_settings_accent_action_check
  check (accent_action is null
         or accent_action in ('violet', 'indigo', 'blue', 'sky', 'cyan', 'teal', 'emerald',
                              'lime', 'amber', 'gold', 'yellow', 'orange', 'red', 'rose', 'fuchsia', 'slate')
         or accent_action ~ '^#[0-9a-fA-F]{6}$');

create or replace function trg_saved_themes() returns trigger
language plpgsql as $$
declare t jsonb; c text;
begin
  if jsonb_typeof(new.saved_themes) <> 'array' then raise exception 'Saved themes are a list.'; end if;
  if jsonb_array_length(new.saved_themes) > 8 then raise exception 'Up to eight saved themes.'; end if;
  for t in select value from jsonb_array_elements(new.saved_themes) loop
    if jsonb_typeof(t) <> 'object' or char_length(btrim(coalesce(t->>'name', ''))) not between 1 and 30 then
      raise exception 'Each saved theme has a name of up to 30 characters.';
    end if;
    foreach c in array array[t->>'accent', t->>'action'] loop
      if c is null or not (c ~ '^#[0-9A-Fa-f]{6}$' or c in ('violet', 'indigo', 'blue', 'sky', 'cyan', 'teal', 'emerald',
                                                         'lime', 'amber', 'gold', 'yellow', 'orange', 'red', 'rose', 'fuchsia', 'slate')) then
        raise exception 'A saved theme''s colours are presets or colour codes like #1F8A70.';
      end if;
    end loop;
  end loop;
  return new;
end;
$$;
revoke all on function trg_saved_themes() from public, anon, authenticated;

create or replace function migration_0313_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0313_applied() to anon, authenticated;
