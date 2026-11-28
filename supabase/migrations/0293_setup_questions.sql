-- ============================================================================
-- 0293: set-up questions, how a gym really works (task 8, 2026-11-29)
-- ============================================================================
-- An applicant answers ten questions (English and Filipino) as a required step after Documents:
-- what members pay for, how they use the gym, coaches, bookings, the door, the rules, staff and money,
-- and anything they do differently. Each choice is something the system supports, plus "Other,
-- describe". Answers save as a draft on the applicant's account; Submit sends them; paying (and so
-- approval) waits for it.
--
-- The platform reads them, saves a starting set of gym styles ("Set up this gym"), which the owner's
-- onboarding shows ticked (the owner still applies them), and sees every "Other" answer in one list.
-- An existing gym answers the same questions on a one-time admin card, only when the platform switches
-- it on for that gym (off for every gym, so G Fitness never sees it unless the owner turns it on).
--
-- Where answers live: an applicant's on gym_applications (read only by the platform; the applicant
-- through definer functions). A gym's in gym_setup_answers (RLS on, no policy, definer functions):
-- not in gym_settings, which every signed-in user can read (RLS filters rows, never columns).
-- ============================================================================

alter table gym_applications
  add column if not exists setup_answers jsonb not null default '{}'::jsonb,
  add column if not exists setup_submitted_at timestamptz,
  add column if not exists setup_preset text[];

create table if not exists gym_setup_answers (
  gym_id       uuid primary key references gyms (id) on delete cascade,
  ask          boolean not null default false,
  answers      jsonb not null default '{}'::jsonb,
  submitted_at timestamptz,
  updated_at   timestamptz not null default now()
);
alter table gym_setup_answers enable row level security;

do $$
declare l text[] := tenancy_gym_tables();
begin
  if not ('gym_setup_answers' = any (l)) then
    l := array_append(l, 'gym_setup_answers');
    execute format('create or replace function tenancy_gym_tables() returns text[] language sql immutable as $f$ select %L::text[] $f$', l);
  end if;
end $$;

-- ---- the questions: one list for the site, the platform and admin ------------------------------
-- multi: tick any; otherwise one. Every question but 'different' takes "Other, describe".
create or replace function setup_questions() returns jsonb
language sql immutable as $$
  select $json$[
  {"key": "pay_for", "multi": true,
   "en": "What do members pay for?", "fil": "Ano ang binabayaran ng mga miyembro?",
   "options": [
     {"key": "plans", "en": "Monthly or yearly membership plans", "fil": "Buwanan o taunang membership"},
     {"key": "day_pass", "en": "Day passes and walk-ins", "fil": "Day pass at walk-in"},
     {"key": "coaching", "en": "Coaching packages", "fil": "Coaching package"},
     {"key": "classes", "en": "Classes", "fil": "Mga klase"},
     {"key": "shop", "en": "Things from our shop (drinks, supplements, gear)", "fil": "Mga paninda (inumin, supplements, gamit)"}]},
  {"key": "use", "multi": true,
   "en": "How do members use your gym?", "fil": "Paano ginagamit ng mga miyembro ang gym ninyo?",
   "options": [
     {"key": "open_gym", "en": "Open floor: they come in and train", "fil": "Open floor: pumapasok at nagwo-workout"},
     {"key": "classes", "en": "Scheduled classes", "fil": "May iskedyul na mga klase"},
     {"key": "pt_appointments", "en": "1-on-1 sessions booked with a coach", "fil": "1-on-1 session na nire-reserve sa coach"},
     {"key": "coaching_packages", "en": "Monthly coaching packages with one coach", "fil": "Buwanang coaching package sa isang coach"},
     {"key": "time_slots", "en": "They book a time slot to use the floor", "fil": "Nagre-reserve ng oras para sa floor"}]},
  {"key": "coach_paid", "multi": false,
   "en": "Who is paid for coaching?", "fil": "Kanino binabayaran ang coaching?",
   "options": [
     {"key": "gym_priced", "en": "The gym, at the gym's prices", "fil": "Sa gym, sa presyo ng gym"},
     {"key": "trainer_direct", "en": "The coach directly", "fil": "Diretso sa coach"},
     {"key": "included", "en": "It comes with the membership", "fil": "Kasama na sa membership"},
     {"key": "no_coaches", "en": "We have no coaches", "fil": "Wala kaming coach"}]},
  {"key": "coach_pick", "multi": true,
   "en": "Who picks a member's coach?", "fil": "Sino ang pumipili ng coach ng miyembro?",
   "options": [
     {"key": "member_picks", "en": "The member picks", "fil": "Ang miyembro ang pumipili"},
     {"key": "desk_assigns", "en": "The front desk assigns one", "fil": "Ang front desk ang nag-aassign"},
     {"key": "coach_invites", "en": "The coach invites the member", "fil": "Ang coach ang nag-iimbita"}]},
  {"key": "coach_pay", "multi": true,
   "en": "How does the gym pay its coaches?", "fil": "Paano binabayaran ng gym ang mga coach?",
   "options": [
     {"key": "salary", "en": "A salary", "fil": "Sweldo"},
     {"key": "share", "en": "A share of each package", "fil": "Hati sa bawat package"},
     {"key": "dues", "en": "Coaches pay the gym a monthly fee", "fil": "Ang coach ang nagbabayad sa gym buwan-buwan"},
     {"key": "nothing", "en": "Coaches keep what members pay them", "fil": "Sa coach na ang bayad ng miyembro"}]},
  {"key": "bookings", "multi": false,
   "en": "When a member books a class or session, who approves it?", "fil": "Kapag nag-book ang miyembro ng klase o session, sino ang nag-aapruba?",
   "options": [
     {"key": "instant", "en": "Nobody: it is booked at once", "fil": "Wala: booked agad"},
     {"key": "coach", "en": "The coach", "fil": "Ang coach"},
     {"key": "desk", "en": "The front desk", "fil": "Ang front desk"},
     {"key": "no_booking", "en": "Members do not book anything", "fil": "Walang bine-book ang miyembro"}]},
  {"key": "door", "multi": true,
   "en": "How do members check in?", "fil": "Paano nagche-check in ang mga miyembro?",
   "options": [
     {"key": "kiosk", "en": "They scan their QR at a tablet or kiosk", "fil": "Ini-scan ang QR nila sa tablet o kiosk"},
     {"key": "desk", "en": "The desk scans or finds them", "fil": "Ang desk ang nag-i-scan o naghahanap sa kanila"},
     {"key": "none", "en": "We do not record visits", "fil": "Hindi namin nire-record ang pagpasok"}]},
  {"key": "rules", "multi": true,
   "en": "Which of these do you allow or use?", "fil": "Alin dito ang pinapayagan o ginagamit ninyo?",
   "options": [
     {"key": "freeze", "en": "Freezing a membership for a while", "fil": "Pag-freeze ng membership"},
     {"key": "refunds", "en": "Refunds when a member cancels", "fil": "Refund kapag nag-cancel"},
     {"key": "transfers", "en": "Giving the remaining days to another person", "fil": "Pagbigay ng natitirang araw sa iba"},
     {"key": "no_shows", "en": "A rule for members who book and do not come", "fil": "Patakaran sa hindi sumisipot sa booking"},
     {"key": "late_cancel", "en": "A rule for cancelling at the last minute", "fil": "Patakaran sa biglaang pag-cancel"}]},
  {"key": "money", "multi": true,
   "en": "Who works your desk, and how do members pay?", "fil": "Sino ang nasa desk, at paano nagbabayad ang mga miyembro?",
   "options": [
     {"key": "owner_desk", "en": "I work the desk myself", "fil": "Ako mismo ang nasa desk"},
     {"key": "staff_desk", "en": "Front desk staff", "fil": "May front desk staff"},
     {"key": "cash", "en": "Cash", "fil": "Cash"},
     {"key": "ewallet", "en": "GCash or Maya to the gym's account", "fil": "GCash o Maya sa account ng gym"},
     {"key": "bank", "en": "Bank transfer", "fil": "Bank transfer"},
     {"key": "in_app", "en": "Paying in the app", "fil": "Bayad sa app"}]},
  {"key": "different", "multi": false, "text": true, "optional": true,
   "en": "Anything your gym does differently?", "fil": "May iba pa bang paraan ang gym ninyo?",
   "options": []}
  ]$json$::jsonb;
$$;
grant execute on function setup_questions() to anon, authenticated;

-- Answers: { "<question>": { "picked": ["<option>", ...], "other": "<text>" } } and { "different": { "text": "…" } }.
-- Returns the cleaned answers, or raises on anything not in the list. p_require: every question answered.
create or replace function setup_clean(p_answers jsonb, p_require boolean) returns jsonb
language plpgsql immutable set search_path = public as $$
declare q jsonb; a jsonb; v_out jsonb := '{}'::jsonb; v_picked jsonb; v_other text; v_text text; v_keys text[];
begin
  if jsonb_typeof(coalesce(p_answers, '{}'::jsonb)) <> 'object' then raise exception 'Those answers are not readable.'; end if;
  if exists (select 1 from jsonb_object_keys(coalesce(p_answers, '{}'::jsonb)) k
              where k not in (select x->>'key' from jsonb_array_elements(setup_questions()) x)) then
    raise exception 'An answer is for a question we do not ask.';
  end if;
  for q in select * from jsonb_array_elements(setup_questions()) loop
    a := p_answers -> (q->>'key');
    if coalesce((q->>'text')::boolean, false) then
      v_text := nullif(btrim(coalesce(a->>'text', '')), '');
      if length(v_text) > 1000 then raise exception 'Keep "%" to 1,000 characters.', q->>'en'; end if;
      if v_text is not null then v_out := v_out || jsonb_build_object(q->>'key', jsonb_build_object('text', v_text)); end if;
      continue;
    end if;
    select coalesce(array_agg(o->>'key'), '{}') into v_keys from jsonb_array_elements(q->'options') o;
    v_picked := coalesce(case when jsonb_typeof(a->'picked') = 'array' then a->'picked' end, '[]'::jsonb);
    if exists (select 1 from jsonb_array_elements_text(v_picked) p where not (p = any (v_keys))) then
      raise exception 'An answer to "%" is not one of its choices.', q->>'en';
    end if;
    select coalesce(jsonb_agg(distinct p), '[]'::jsonb) into v_picked from jsonb_array_elements_text(v_picked) p;
    if not coalesce((q->>'multi')::boolean, false) and jsonb_array_length(v_picked) > 1 then
      raise exception 'Pick one answer to "%".', q->>'en';
    end if;
    v_other := nullif(btrim(coalesce(a->>'other', '')), '');
    if length(v_other) > 300 then raise exception 'Keep "Other" to 300 characters.'; end if;
    if p_require and jsonb_array_length(v_picked) = 0 and v_other is null then
      raise exception 'Answer "%" (or describe it under Other).', q->>'en';
    end if;
    if jsonb_array_length(v_picked) > 0 or v_other is not null then
      v_out := v_out || jsonb_build_object(q->>'key', jsonb_strip_nulls(jsonb_build_object('picked', v_picked, 'other', v_other)));
    end if;
  end loop;
  return v_out;
end;
$$;
revoke all on function setup_clean(jsonb, boolean) from public, anon, authenticated;

-- ---- the applicant -----------------------------------------------------------------------------
create or replace function my_application_setup(p_application uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('answers', a.setup_answers, 'submitted_at', a.setup_submitted_at)
    from gym_applications a where a.id = p_application and is_my_application(p_application);
$$;
revoke all on function my_application_setup(uuid) from public, anon;
grant execute on function my_application_setup(uuid) to authenticated;

-- Save as you go (p_submit false), or send (true: every question answered). Editable until the
-- application is decided; sending again after a change is allowed.
create or replace function save_application_setup(p_application uuid, p_answers jsonb, p_submit boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not is_my_application(p_application) then raise exception 'That application is not yours.' using errcode = '42501'; end if;
  if (select status from gym_applications where id = p_application) is distinct from 'pending' then
    raise exception 'This application is no longer open.';
  end if;
  v := setup_clean(p_answers, coalesce(p_submit, false));
  update gym_applications
     set setup_answers = v,
         setup_submitted_at = case when p_submit then now() else setup_submitted_at end
   where id = p_application;
  if p_submit then
    perform platform_log(null, 'application.setup_answered',
      (select gym_name from gym_applications where id = p_application) || ' sent their set-up answers', jsonb_build_object('application', p_application));
  end if;
  return jsonb_build_object('answers', v, 'submitted_at', (select setup_submitted_at from gym_applications where id = p_application));
end;
$$;
revoke all on function save_application_setup(uuid, jsonb, boolean) from public, anon;
grant execute on function save_application_setup(uuid, jsonb, boolean) to authenticated;

-- Paying (and so approval) waits for the answers: 0224's check, plus one line.
create or replace function application_payment_check(p_application uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not may_file_for_application(p_application) then
    raise exception 'You cannot pay for that application.' using errcode = '42501';
  end if;
  if (select status from gym_applications where id = p_application) is distinct from 'pending' then
    raise exception 'This application is no longer open.';
  end if;
  if not exists (select 1 from application_plan_due(p_application)) then
    raise exception 'Your plan has nothing to pay before we let you in.';
  end if;
  if cardinality(coalesce(application_documents_missing(p_application), '{}')) > 0 then
    raise exception 'You can pay once all six documents are verified.';
  end if;
  if (select setup_submitted_at from gym_applications where id = p_application) is null then
    raise exception 'Send your set-up answers first. They are on the Set-up questions tab.';
  end if;
  if exists (select 1 from application_payments where application_id = p_application and status = 'paid') then
    raise exception 'Your plan is already paid.';
  end if;
  if exists (select 1 from application_payments where application_id = p_application and status = 'pending') then
    raise exception 'We are checking the payment you sent. We will tell you here once it is confirmed.';
  end if;
end;
$$;

-- What the payment card reads: 'ready' now also waits for the answers (0224's, plus that).
create or replace function application_payment_state(p_application uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare d record; v_last application_payments; v_paid application_payments;
begin
  if not (is_platform_admin() or may_file_for_application(p_application) or is_my_application(p_application)) then
    return null;
  end if;
  select * into d from application_plan_due(p_application);
  select * into v_paid from application_payments where application_id = p_application and status = 'paid' limit 1;
  select * into v_last from application_payments where application_id = p_application and status <> 'duplicate'
   order by created_at desc limit 1;
  return jsonb_build_object(
    'due', d.plan_key is not null,
    'plan_name', d.plan_name, 'months', d.months, 'amount', d.amount,
    'ready', cardinality(coalesce(application_documents_missing(p_application), '{}')) = 0
             and (select setup_submitted_at from gym_applications where id = p_application) is not null,
    'setup_sent', (select setup_submitted_at from gym_applications where id = p_application) is not null,
    'paid', v_paid.id is not null,
    'last', case when v_last.id is null then null else jsonb_build_object(
      'id', v_last.id, 'status', v_last.status, 'method_label', v_last.method_label, 'reference', v_last.reference,
      'amount', v_last.amount, 'reason', v_last.reason, 'created_at', v_last.created_at, 'decided_at', v_last.decided_at) end);
end;
$$;
revoke all on function application_payment_state(uuid) from public, anon;
grant execute on function application_payment_state(uuid) to authenticated;

-- Approving needs the answers too (an application with nothing to pay skips the payment step).
create or replace function trg_application_needs_setup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and new.setup_submitted_at is null then
    raise exception 'The applicant has not sent their set-up answers yet.';
  end if;
  return new;
end;
$$;
drop trigger if exists application_needs_setup on gym_applications;
create trigger application_needs_setup before update of status on gym_applications
  for each row execute function trg_application_needs_setup();

-- ---- the platform ------------------------------------------------------------------------------
create or replace function platform_application_setup(p_application uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('answers', a.setup_answers, 'submitted_at', a.setup_submitted_at, 'preset', to_jsonb(a.setup_preset))
    from gym_applications a where a.id = p_application and is_platform_admin();
$$;
revoke all on function platform_application_setup(uuid) from public, anon;
grant execute on function platform_application_setup(uuid) to authenticated;

-- "Set up this gym": the gym styles its owner's onboarding will show ticked.
create or replace function platform_set_application_preset(p_application uuid, p_styles text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform sets this.' using errcode = '42501'; end if;
  if p_styles is not null and not (p_styles <@ array['open_gym', 'classes', 'pt_appointments', 'coaching_packages', 'time_slots']) then
    raise exception 'Those are not gym styles.';
  end if;
  update gym_applications set setup_preset = nullif(p_styles, '{}') where id = p_application;
  if not found then raise exception 'That application is not here.'; end if;
end;
$$;
revoke all on function platform_set_application_preset(uuid, text[]) from public, anon;
grant execute on function platform_set_application_preset(uuid, text[]) to authenticated;

-- Every "Other" (and "anything different") answer, from applicants and gyms: what the system does not do yet.
create or replace function platform_setup_others() returns table (
  source text, source_id uuid, name text, question text, answer text, answered_at timestamptz)
language sql stable security definer set search_path = public as $$
  with src as (
    select 'application'::text s, a.id, a.gym_name n, a.setup_answers ans, coalesce(a.setup_submitted_at, a.created_at) t
      from gym_applications a where a.setup_answers <> '{}'::jsonb
    union all
    select 'gym', g.id, g.name, x.answers, coalesce(x.submitted_at, x.updated_at)
      from gym_setup_answers x join gyms g on g.id = x.gym_id where x.answers <> '{}'::jsonb
  )
  select src.s, src.id, src.n, q->>'en', coalesce(src.ans -> (q->>'key') ->> 'other', src.ans -> (q->>'key') ->> 'text'), src.t
    from src cross join jsonb_array_elements(setup_questions()) q
   where is_platform_admin()
     and coalesce(src.ans -> (q->>'key') ->> 'other', src.ans -> (q->>'key') ->> 'text') is not null
   order by src.t desc;
$$;
revoke all on function platform_setup_others() from public, anon;
grant execute on function platform_setup_others() to authenticated;

-- Ask an existing gym the questions (a one-time card for its owner), or stop asking.
create or replace function platform_set_ask_setup(p_gym uuid, p_ask boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Only the platform sets this.' using errcode = '42501'; end if;
  if not exists (select 1 from gyms where id = p_gym) then raise exception 'That gym is not here.'; end if;
  insert into gym_setup_answers (gym_id, ask) values (p_gym, coalesce(p_ask, false))
  on conflict (gym_id) do update set ask = excluded.ask;
end;
$$;
revoke all on function platform_set_ask_setup(uuid, boolean) from public, anon;
grant execute on function platform_set_ask_setup(uuid, boolean) to authenticated;

create or replace function platform_gym_setup(p_gym uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ask', coalesce(x.ask, false), 'answers', coalesce(x.answers, '{}'::jsonb), 'submitted_at', x.submitted_at,
           'application', (select jsonb_build_object('answers', a.setup_answers, 'submitted_at', a.setup_submitted_at)
                             from gym_applications a where a.gym_id = p_gym and a.status = 'approved' order by a.decided_at desc nulls last limit 1))
    from (select 1) one left join gym_setup_answers x on x.gym_id = p_gym
   where is_platform_admin();
$$;
revoke all on function platform_gym_setup(uuid) from public, anon;
grant execute on function platform_gym_setup(uuid) to authenticated;

-- ---- the gym's owner -----------------------------------------------------------------------------
-- The card: shown while the platform asks and the owner has not sent the answers.
create or replace function my_gym_setup() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('ask', coalesce(x.ask, false), 'answers', coalesce(x.answers, '{}'::jsonb), 'submitted_at', x.submitted_at)
    from (select 1) one left join gym_setup_answers x on x.gym_id = current_gym_id()
   where storage_role_here() = 'admin';
$$;
revoke all on function my_gym_setup() from public, anon;
grant execute on function my_gym_setup() to authenticated;

create or replace function save_gym_setup(p_answers jsonb, p_submit boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb; v_gym uuid := current_gym_id();
begin
  if storage_role_here() is distinct from 'admin' then raise exception 'Only the gym owner answers these.' using errcode = '42501'; end if;
  if not coalesce((select ask from gym_setup_answers where gym_id = v_gym), false) then
    raise exception 'Core Fitness has not asked your gym these questions.';
  end if;
  v := setup_clean(p_answers, coalesce(p_submit, false));
  update gym_setup_answers set answers = v, updated_at = now(),
         submitted_at = case when p_submit then now() else submitted_at end
   where gym_id = v_gym;
  return jsonb_build_object('answers', v, 'submitted_at', (select submitted_at from gym_setup_answers where gym_id = v_gym));
end;
$$;
revoke all on function save_gym_setup(jsonb, boolean) from public, anon;
grant execute on function save_gym_setup(jsonb, boolean) to authenticated;

-- What the platform suggested for this gym's styles, from its application (the onboarding shows them ticked).
create or replace function my_gym_setup_preset() returns text[]
language sql stable security definer set search_path = public as $$
  select a.setup_preset from gym_applications a
   where a.gym_id = current_gym_id() and a.status = 'approved' and storage_role_here() = 'admin'
   order by a.decided_at desc nulls last limit 1;
$$;
revoke all on function my_gym_setup_preset() from public, anon;
grant execute on function my_gym_setup_preset() to authenticated;

create or replace function migration_0293_applied() returns boolean language sql stable as $$ select true $$;
grant execute on function migration_0293_applied() to anon, authenticated;
