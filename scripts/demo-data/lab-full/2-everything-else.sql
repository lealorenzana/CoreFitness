-- Core Fitness Lab, full fill, last part: every feature the other Lab scripts leave at zero (2026-12-07).
--
-- Core Fitness Lab ONLY. Never G Fitness. Runs after part 1 and the older Lab scripts (see chain.mjs for the order).
-- Re-runnable: fixed demo ids 5eed6KKK-…, `on conflict do nothing`, and gym settings rows only where the gym has none.
-- Made-up people are 5eed0001-… (members) and 5eed0002-… (coaches); the four sign-ins (cf1ab000-…) only get rows
-- that are theirs to have (a coach's payment method, the desk's permissions), never a change to their account.
-- Turns on small-group coaching in the Lab so its sessions show.
do $seed$
declare
  g     constant uuid := 'c0f1e55e-0000-4000-8000-000000000001';
  own   constant uuid := 'cf1ab000-0000-4000-8000-000000000001';
  desk  constant uuid := 'cf1ab000-0000-4000-8000-000000000002';
  coach constant uuid := 'cf1ab000-0000-4000-8000-000000000003';
  me    constant uuid := 'cf1ab000-0000-4000-8000-000000000004';
  id_of constant text := '5eed6%s-0000-4000-8000-%s';
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Manila'))::date;
  t text;
  tabs text[] := array['account_status_events','ai_coach_profiles','ai_meal_guides','ai_proposals','ai_usage_days',
    'announcement_pin_hidden','assistant_conversations','assistant_messages','booking_pauses','booking_repeat_weeks',
    'checkin_picks','coach_cut_settlements','coach_dues_payments','coaching_cancel_requests','coaching_meal_plans',
    'coaching_pauses','coaching_payment_receipts','coaching_standins','day_passes','equipment_exercises','exercises',
    'gym_announcements','gym_chat_messages','gym_chat_people','gym_chat_poll_votes','gym_chat_reactions','gym_chat_reports',
    'gym_exercise_media','gym_invitations','gym_modules','gym_payment_methods','gym_workout_items','invoice_counters',
    'meal_plan_templates','member_group_people','member_groups','member_hour_windows','member_meal_plans','member_share_prefs',
    'membership_events','membership_transfers','payment_signatures','pt_session_people','reel_likes','gym_reels','referral_codes',
    'room_comments','room_leaves','saved_resources','shop_coach_picks','shop_order_items','shop_orders','staff_permissions',
    'support_tickets','terms_acceptances','trainer_payment_methods','winback_sends','workout_plans','workout_resources',
    'workout_routine_versions'];
  m uuid[]; c uuid[]; prods uuid[]; prices numeric[]; eq uuid[]; ex uuid[];
  v_room uuid; v_post uuid; v_sess uuid; v_poll uuid; v_ann uuid; v_grp uuid; v_res uuid; v_plan uuid;
  i int; k int; v_tot numeric;
  meals constant jsonb := '[{"day": "Every day", "meals": [
      {"slot": "Breakfast", "text": "Eggs, rice and a banana"},
      {"slot": "Lunch", "text": "Grilled fish, vegetables and rice"},
      {"slot": "Snack", "text": "A glass of milk or a boiled egg"},
      {"slot": "Dinner", "text": "Chicken adobo with vegetables, half a cup of rice"}]}]';
begin
  if not exists (select 1 from gyms where id = g and name = 'Core Fitness Lab') then
    raise exception 'Core Fitness Lab not found; nothing added.';
  end if;
  select array_agg(r.user_id order by r.user_id) into m from gym_roles r
   where r.gym_id = g and r.role = 'member' and r.user_id::text like '5eed0001-%'
     and r.user_id::text < '5eed0001-0000-4000-8000-000000000041';
  select array_agg(r.user_id order by r.user_id) into c from gym_roles r
   where r.gym_id = g and r.role = 'trainer' and r.status = 'active';
  if cardinality(m) < 40 or cardinality(c) < 2 then
    raise exception 'Run part 1 first: the Lab needs its 40 made-up members and coaches.';
  end if;
  select array_agg(id order by id), array_agg(price order by id) into prods, prices
    from shop_products where gym_id = g and active;
  select array_agg(id order by id) into eq from gym_equipment where gym_id = g;
  select array_agg(id order by sort_order, id) into ex from (select id, sort_order from exercises where gym_id is null and is_active order by sort_order, id limit 12) e;

  foreach t in array tabs loop execute format('alter table %I disable trigger user', t); end loop;

  -- ── The gym's switches, payment methods and invoice counter, where the Lab has none ──────────────
  insert into gym_modules (gym_id, feature_key, enabled, changed_by)
  select g, k2, true, own from unnest(array['reels','events','classes','slots','repeats','noshows','gym_chat','shop','meal_plans']) k2
  on conflict do nothing;
  update gym_settings set small_group_on = true, small_group_max = 4 where gym_id = g and not small_group_on;
  if not exists (select 1 from gym_payment_methods where gym_id = g) then
    insert into gym_payment_methods (id, gym_id, kind, label, account_name, account_number, instructions, sort_order) values
      (format(id_of, '001', lpad('1', 12, '0'))::uuid, g, 'gcash', 'GCash', 'Core Fitness Lab', '0917 000 0000', 'Send the exact amount, then type the reference number.', 1),
      (format(id_of, '001', lpad('2', 12, '0'))::uuid, g, 'maya', 'Maya', 'Core Fitness Lab', '0918 000 0000', null, 2);
  end if;
  insert into invoice_counters (gym_id, year, last_seq) values (g, extract(year from v_today)::int, 140) on conflict do nothing;
  insert into staff_permissions (gym_id, user_id, areas, updated_by)
  values (g, desk, array['checkins','payments','members','bookings','shop'], own) on conflict do nothing;
  insert into trainer_payment_methods (id, gym_id, trainer_id, kind, label, account_name, account_number)
  values (format(id_of, '002', lpad('1', 12, '0'))::uuid, g, coach, 'gcash', 'GCash', 'Gabby Coach', '0917 000 0003'),
         (format(id_of, '002', lpad('2', 12, '0'))::uuid, g, c[cardinality(c)], 'maya', 'Maya', 'Coach', '0918 555 0102')
  on conflict do nothing;

  -- ── Invitations waiting to be accepted ───────────────────────────────────────────────────────────
  insert into gym_invitations (id, gym_id, email, first_name, last_name, role, expires_at, note, created_by, created_at) values
    (format(id_of, '003', lpad('1', 12, '0'))::uuid, g, 'newcoach@seed.corefitness-test.com', 'Rafael', 'Domingo', 'trainer', now() + interval '6 days', 'Starts Monday, mornings', own, now() - interval '1 day'),
    (format(id_of, '003', lpad('2', 12, '0'))::uuid, g, 'weekenddesk@seed.corefitness-test.com', 'Liza', 'Marquez', 'staff', now() + interval '3 days', 'Weekend front desk', own, now() - interval '4 days')
  on conflict do nothing;

  -- ── Announcements: one pinned, one weekly ────────────────────────────────────────────────────────
  v_ann := format(id_of, '004', lpad('1', 12, '0'))::uuid;
  insert into gym_announcements (id, gym_id, title, message, type, audience, channel, status, repeat, source, pin, pin_until, pinned_at, send_at, last_sent_at, sent_count, created_by, created_at) values
    (v_ann, g, 'Closed on Christmas Day', 'The gym is closed on December 25 and opens again at 6 am on the 26th. Merry Christmas from the Lab!',
     'info', 'everyone', 'both', 'done', 'once', 'owner', not exists (select 1 from gym_announcements where gym_id = g and pin), v_today + 20, now() - interval '2 days', now() - interval '2 days', now() - interval '2 days', 1, own, now() - interval '2 days'),
    (format(id_of, '004', lpad('2', 12, '0'))::uuid, g, 'This week''s classes', 'Morning HIIT, Strength Basics, Flow Yoga and Spin 45 are on. Book in the app.',
     'event', 'all_members', 'inbox', 'scheduled', 'weekly', 'owner', false, null, null, now() + interval '1 day', now() - interval '6 days', 3, own, now() - interval '20 days')
  on conflict do nothing;
  insert into announcement_pin_hidden (gym_id, announcement_id, user_id)
  select g, a.id, m[4] from gym_announcements a where a.gym_id = g and a.pin order by a.pinned_at desc nulls last limit 1
  on conflict do nothing;

  -- ── Gym chat: a conversation, a poll with votes, reactions, a report waiting ────────────────────
  insert into gym_chat_people (gym_id, user_id, last_read_at)
  select g, x, now() - interval '1 hour' from unnest(m[1:12] || array[own, desk, coach]) x on conflict do nothing;
  for k in 1..10 loop
    insert into gym_chat_messages (id, gym_id, sender_id, body, created_at)
    values (format(id_of, '005', lpad(k::text, 12, '0'))::uuid, g, (m[1:10])[k],
            (array['Anyone for the 6:30 HIIT tomorrow?', 'Count me in!', 'Is the rowing machine fixed yet?',
                   'Desk said by Friday', 'New PR on deadlift today, 120 kg!', 'Congrats! 💪',
                   'Who left their blue towel by the squat rack?', 'Mine, sorry, picking it up later',
                   'Spin class was brutal today', 'Same time next week?'])[k],
            now() - (11 - k) * interval '47 minutes')
    on conflict do nothing;
  end loop;
  v_poll := format(id_of, '005', lpad('20', 12, '0'))::uuid;
  insert into gym_chat_messages (id, gym_id, sender_id, body, kind, title, poll_options, pinned_at, pinned_by, created_at)
  values (v_poll, g, own, 'Vote for the new class time', 'poll', 'Which Saturday class should we add?',
          array['Boxing at 8 am', 'Yoga at 9 am', 'Spin at 5 pm'], now() - interval '1 day', own, now() - interval '1 day')
  on conflict do nothing;
  -- gym_id on poll votes comes with a later migration; write it only where the column exists.
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'gym_chat_poll_votes' and column_name = 'gym_id') then
    execute 'insert into gym_chat_poll_votes (gym_id, message_id, user_id, option)
             select $1, $2, ($3)[i2], (i2 % 3)::smallint from generate_series(1, 12) i2 on conflict do nothing' using g, v_poll, m[1:12];
  else
    insert into gym_chat_poll_votes (message_id, user_id, option)
    select v_poll, (m[1:12])[i2], (i2 % 3)::smallint from generate_series(1, 12) i2 on conflict do nothing;
  end if;
  insert into gym_chat_reactions (gym_id, message_id, user_id, emoji)
  select g, format(id_of, '005', lpad('5', 12, '0'))::uuid, x, '🔥' from unnest(m[1:6]) x on conflict do nothing;
  insert into gym_chat_messages (id, gym_id, sender_id, body, created_at)
  values (format(id_of, '005', lpad('21', 12, '0'))::uuid, g, m[11], 'Selling supplements cheap, DM me, cash only', now() - interval '3 hours')
  on conflict do nothing;
  insert into gym_chat_reports (id, gym_id, message_id, reporter_id, reason, status, created_at)
  values (format(id_of, '006', lpad('1', 12, '0'))::uuid, g, format(id_of, '005', lpad('21', 12, '0'))::uuid, m[2],
          'Selling things in the gym chat', 'open', now() - interval '2 hours')
  on conflict do nothing;

  -- ── Reels liked, resources saved, routine history ───────────────────────────────────────────────
  if not exists (select 1 from gym_reels where gym_id = g) then
    insert into gym_reels (id, gym_id, title, caption, source, url, created_by)
    values (format(id_of, '033', lpad('1', 12, '0'))::uuid, g, 'Deadlift form in 60 seconds', 'Hinge, brace, pull.', 'youtube',
            'https://www.youtube.com/watch?v=op9kVnSso6Q', coach);
  end if;
  insert into reel_likes (gym_id, reel_id, user_id)
  select g, r.id, x from (select id from gym_reels where gym_id = g order by created_at limit 3) r cross join unnest(m[1:8]) x
  on conflict do nothing;
  if not exists (select 1 from workout_resources where gym_id = g) then
    insert into workout_resources (id, gym_id, title, provider, url, description, category, level, sort_order, created_by) values
      (format(id_of, '007', lpad('1', 12, '0'))::uuid, g, 'How to squat with good form', 'YouTube', 'https://www.youtube.com/results?search_query=how+to+squat+form', 'Depth, knees and bracing in five minutes.', 'Technique', 'beginner', 1, own),
      (format(id_of, '007', lpad('2', 12, '0'))::uuid, g, '20 minute mobility routine', 'YouTube', 'https://www.youtube.com/results?search_query=20+minute+mobility+routine', 'Hips, ankles and shoulders, no equipment.', 'Mobility', 'all_levels', 2, coach),
      (format(id_of, '007', lpad('3', 12, '0'))::uuid, g, 'Beginner dumbbell workout', 'YouTube', 'https://www.youtube.com/results?search_query=beginner+dumbbell+workout', 'A full body session with two dumbbells.', 'Workouts', 'beginner', 3, own);
  end if;
  insert into saved_resources (gym_id, member_id, resource_id, saved_at, done_at)
  select g, x.mid, r.id, now() - interval '5 days', case when x.n % 2 = 0 then now() - interval '1 day' end
    from (select id from workout_resources where gym_id = g order by sort_order limit 2) r
    cross join (select u.mid, row_number() over () n from unnest(m[1:6] || me) u(mid)) x
  on conflict do nothing;
  insert into workout_routine_versions (id, gym_id, routine_id, snapshot, made_by, created_at)
  select format(id_of, '008', lpad(row_number() over (order by r.id)::text, 12, '0'))::uuid, g, r.id, routine_snapshot(r.id), coach, now() - interval '8 days'
    from (select id from workout_routines where gym_id = g order by id limit 2) r
  on conflict do nothing;

  -- ── Gym workouts get their exercises; equipment knows what it is for; a gym exercise ────────────
  if cardinality(ex) >= 6 then
    insert into gym_workout_items (id, gym_id, workout_id, position, exercise_id, target_sets, target_reps, rest_seconds)
    select format(id_of, '009', lpad((w * 10 + p)::text, 12, '0'))::uuid, g, ('5eed0050-0000-4000-8000-00000000000' || w)::uuid, p,
           ex[(w - 1) * 3 + p], 3, 10, 90
      from generate_series(1, 2) w cross join generate_series(1, 3) p
     where exists (select 1 from gym_workouts gw where gw.id = ('5eed0050-0000-4000-8000-00000000000' || w)::uuid)
    on conflict do nothing;
    insert into equipment_exercises (gym_id, equipment_id, exercise_id)
    select g, eq[1 + (i2 % cardinality(eq))], ex[i2] from generate_series(1, 6) i2 on conflict do nothing;
    if not exists (select 1 from gym_exercise_media where gym_id = g) then
      insert into gym_exercise_media (gym_id, exercise_id, cues, steps, created_by)
      values (g, ex[1], array['Brace before you move', 'Slow on the way down'], array['Set up', 'Lift', 'Lower with control'], coach);
    end if;
  end if;
  insert into exercises (id, gym_id, name, muscle_group, equipment, is_timed, is_active, sort_order, cues, created_by) values
    (format(id_of, '010', lpad('1', 12, '0'))::uuid, g, 'Lab sled push', 'legs', 'Sled', false, true, 900, array['Low hips', 'Drive through the floor'], coach),
    (format(id_of, '010', lpad('2', 12, '0'))::uuid, g, 'Battle rope waves', 'conditioning', 'Battle ropes', true, true, 901, array['Soft knees', 'Fast arms'], coach)
  on conflict do nothing;

  -- ── Groups and members-only hours ────────────────────────────────────────────────────────────────
  v_grp := format(id_of, '011', lpad('1', 12, '0'))::uuid;
  insert into member_groups (id, gym_id, name) values (v_grp, g, 'Early birds'),
    (format(id_of, '011', lpad('2', 12, '0'))::uuid, g, 'Students') on conflict do nothing;
  insert into member_group_people (gym_id, group_id, member_id)
  select g, case when i2 <= 6 then v_grp else format(id_of, '011', lpad('2', 12, '0'))::uuid end, m[i2]
    from generate_series(1, 10) i2 on conflict do nothing;
  insert into member_hour_windows (id, gym_id, label, days, starts, ends, who, plan_ids, group_id, gender) values
    (format(id_of, '012', lpad('1', 12, '0'))::uuid, g, 'Ladies'' hour', array[1, 3, 5]::smallint[], '06:00', '07:30', 'gender', '{}', null, 'female'),
    (format(id_of, '012', lpad('2', 12, '0'))::uuid, g, 'Early birds', array[1, 2, 3, 4, 5]::smallint[], '05:30', '06:30', 'group', '{}', v_grp, null),
    (format(id_of, '012', lpad('3', 12, '0'))::uuid, g, 'Premium evenings', array[6]::smallint[], '18:00', '21:00', 'plans',
     array(select id from membership_plans where gym_id = g and name in ('Premium', 'Quarterly')), null, null)
  on conflict do nothing;

  -- ── Coaching packages: meal plans, a stand-in, a freeze to decide, a cancel to decide, a receipt ─
  insert into meal_plan_templates (id, gym_id, name, days, note) values
    (format(id_of, '013', lpad('1', 12, '0'))::uuid, g, 'Lean week', meals, 'Drink water with every meal.'),
    (format(id_of, '013', lpad('2', 12, '0'))::uuid, g, 'Training day', meals, 'Eat the bigger meal after training.')
  on conflict do nothing;
  insert into coaching_meal_plans (coaching_id, gym_id, member_id, coach_id, days, note, updated_at, saved_at)
  select co.id, g, co.member_id, co.trainer_id, meals, 'Keep rice to one cup at dinner.', now() - interval '3 days', now() - interval '3 days'
    from coachings co where co.gym_id = g and co.status = 'active' and co.id::text like '5eed0010-%'
  on conflict do nothing;
  insert into member_meal_plans (gym_id, member_id, coach_id, days, note)
  select g, x, coach, meals, 'From your coach' from unnest(m[1:3]) x on conflict do nothing;
  insert into coaching_standins (id, gym_id, coaching_id, trainer_id, starts_on, ends_on, created_by)
  values (format(id_of, '014', lpad('1', 12, '0'))::uuid, g, '5eed0010-0000-4000-8000-000000000003', c[1],
          v_today + 2, v_today + 9, own)
  on conflict do nothing;
  insert into coaching_pauses (id, gym_id, coaching_id, membership_id, frozen_on, decision)
  select format(id_of, '015', lpad('1', 12, '0'))::uuid, g, '5eed0010-0000-4000-8000-000000000002', '5eed0003-0000-4000-8000-000000000002',
         v_today - 1, 'pending'
   where exists (select 1 from coachings where id = '5eed0010-0000-4000-8000-000000000002')
  on conflict do nothing;
  insert into coaching_cancel_requests (id, gym_id, coaching_id, member_id, asked_by, reason_key, reason_label, note, status, quote, created_at)
  select format(id_of, '016', lpad('1', 12, '0'))::uuid, g, co.id, co.member_id, 'member', 'schedule', 'My schedule changed',
         'New work shift, mornings only now', 'pending', 1200, now() - interval '5 hours'
    from coachings co where co.id = '5eed0010-0000-4000-8000-000000000013'
  on conflict do nothing;
  insert into coaching_payment_receipts (coaching_id, gym_id, reference, proof_image, submitted_by, submitted_at)
  select co.id, g, 'GC' || lpad((1234567 + row_number() over (order by co.id))::text, 10, '0'),
         'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
         co.member_id, coalesce(co.pay_sent_at, now() - interval '1 hour')
    from coachings co where co.gym_id = g and co.status = 'payment_sent'
  on conflict do nothing;

  -- ── A small group: a second person in an upcoming 1-on-1 ────────────────────────────────────────
  select id into v_sess from pt_sessions where gym_id = g and id::text like '5eed0009-%' and status = 'approved'
     and starts_at > now() order by starts_at limit 1;
  if v_sess is not null then
    insert into pt_session_people (gym_id, session_id, member_id, added_by)
    values (g, v_sess, m[20], coach) on conflict do nothing;
  end if;

  -- ── Coach pay: dues paid last month, the gym's cut settled ──────────────────────────────────────
  insert into coach_dues_payments (id, gym_id, trainer_id, month, amount, method, note, recorded_by, recorded_at)
  select format(id_of, '017', lpad(row_number() over (order by x)::text, 12, '0'))::uuid, g, x, (v_month - interval '1 month')::date, 500, 'cash',
         'Paid at the desk', desk, now() - interval '20 days'
    from unnest(c[1:cardinality(c) - 1]) x
  on conflict do nothing;
  insert into coach_cut_settlements (gym_id, trainer_id, month, paid_total, percent, amount, marked_by, marked_at)
  values (g, coach, (v_month - interval '1 month')::date, 18000, 20, 3600, own, now() - interval '18 days')
  on conflict do nothing;

  -- ── Memberships: a freeze and its thaw, a cancel with a refund, a transfer waiting ──────────────
  insert into membership_events (id, gym_id, membership_id, member_id, kind, reason, refund_requested, refund_percent, refund_amount, refund_rule, recorded_by, created_at) values
    (format(id_of, '018', lpad('1', 12, '0'))::uuid, g, '5eed0003-0000-4000-8000-000000000034', m[34], 'freeze', 'Out of town for work', false, null, null, null, desk, now() - interval '5 days'),
    (format(id_of, '018', lpad('2', 12, '0'))::uuid, g, '5eed0003-0000-4000-8000-000000000035', m[35], 'freeze', 'Knee injury, doctor''s advice', false, null, null, null, desk, now() - interval '5 days'),
    (format(id_of, '018', lpad('3', 12, '0'))::uuid, g, '5eed0003-0000-4000-8000-000000000031', m[31], 'cancel', 'Moving to Manila', true, 50, 400, 'pro-rata', desk, now() - interval '30 days'),
    (format(id_of, '018', lpad('4', 12, '0'))::uuid, g, '5eed0003-0000-4000-8000-000000000020', m[20], 'freeze', 'Holiday', false, null, null, null, desk, now() - interval '40 days'),
    (format(id_of, '018', lpad('5', 12, '0'))::uuid, g, '5eed0003-0000-4000-8000-000000000020', m[20], 'unfreeze', 'Back from holiday', false, null, null, null, desk, now() - interval '33 days')
  on conflict do nothing;
  insert into membership_transfers (id, gym_id, member_id, membership_id, receiver_id, reason, with_package, status, created_at)
  values (format(id_of, '019', lpad('1', 12, '0'))::uuid, g, m[10], '5eed0003-0000-4000-8000-000000000010', m[38],
          'Going abroad for six months; my sister will use my days', false, 'open', now() - interval '6 hours')
  on conflict do nothing;
  insert into account_status_events (id, gym_id, profile_id, status, previous_status, reason, recorded_by, created_at) values
    (format(id_of, '020', lpad('1', 12, '0'))::uuid, g, m[30], 'suspended', 'active', 'Unpaid balance at the desk', own, now() - interval '12 days'),
    (format(id_of, '020', lpad('2', 12, '0'))::uuid, g, m[30], 'active', 'suspended', 'Balance paid', desk, now() - interval '10 days')
  on conflict do nothing;

  -- ── Day passes, booking pauses, repeat weeks, check-in picks ───────────────────────────────────
  insert into day_passes (id, gym_id, member_id, day)
  select format(id_of, '021', lpad((i2 * 10 + k2)::text, 12, '0'))::uuid, g, m[35 + i2], v_today - k2 * 3
    from generate_series(1, 5) i2 cross join generate_series(0, 2) k2
  on conflict do nothing;
  insert into booking_pauses (id, gym_id, member_id, since, until, reason, auto) values
    (format(id_of, '022', lpad('1', 12, '0'))::uuid, g, m[25], now() - interval '2 days', now() + interval '5 days', 'Missed two booked sessions in a row', true)
  on conflict do nothing;
  insert into booking_repeat_weeks (repeat_id, gym_id, week_date, outcome, message)
  select br.id, g, br.first_date + w * 7, case when w = 2 then 'refused' else 'booked' end,
         case when w = 2 then 'The class was full that week' end
    from booking_repeats br cross join generate_series(0, 3) w
   where br.gym_id = g and br.id::text like '5eed%'
  on conflict do nothing;
  insert into checkin_picks (gym_id, member_id, usual, today, today_on)
  select g, m[i2], (array['Gym floor', 'Class', 'Cardio'])[1 + i2 % 3], (array['Gym floor', 'Cardio'])[1 + i2 % 2], v_today
    from generate_series(1, 15) i2 on conflict do nothing;

  -- ── The assistant and the AI coach ───────────────────────────────────────────────────────────────
  insert into ai_coach_profiles (gym_id, member_id, consent_reads_data, consented_at, goal, experience, days_per_week, minutes, equipment, has_injury, onboarded_at)
  select g, m[i2], true, now() - interval '20 days', (array['strength', 'fat_loss', 'muscle', 'fitness'])[1 + i2 % 4],
         (array['new', 'some', 'experienced'])[1 + i2 % 3], 3 + i2 % 3, 60, array['full_gym'], false, now() - interval '20 days'
    from generate_series(1, 8) i2 on conflict do nothing;
  insert into ai_meal_guides (gym_id, member_id, sections)
  select g, m[i2], '[{"title": "Breakfast", "items": ["Eggs and rice", "A banana or papaya"]},
                     {"title": "After training", "items": ["Chicken or fish with rice", "A glass of milk"]}]'::jsonb
    from generate_series(1, 4) i2 on conflict do nothing;
  insert into ai_usage_days (gym_id, member_id, day, messages, tokens_in, tokens_out)
  select g, m[i2], v_today - d, 2 + (i2 + d) % 5, 1800 + i2 * 50, 600 + d * 20
    from generate_series(1, 8) i2 cross join generate_series(0, 6) d on conflict do nothing;
  insert into ai_proposals (id, gym_id, member_id, kind, payload, summary, status, created_at, decided_at)
  select format(id_of, '023', lpad(i2::text, 12, '0'))::uuid, g, m[i2], 'routine.create',
         jsonb_build_object('name', 'Full body starter', 'exercises', jsonb_build_array()),
         'A three-day full body routine to start with', case when i2 % 2 = 0 then 'applied' else 'pending' end,
         now() - i2 * interval '1 day', case when i2 % 2 = 0 then now() - i2 * interval '1 day' + interval '5 minutes' end
    from generate_series(1, 4) i2 on conflict do nothing;
  for i in 1..6 loop
    insert into assistant_conversations (id, gym_id, user_id, title, created_at, updated_at)
    values (format(id_of, '024', lpad(i::text, 12, '0'))::uuid, g, m[i],
            (array['How many times a week?', 'Sore knees after squats', 'What to eat before training',
                   'Book a class', 'Can I freeze my plan?', 'Start lifting at 40'])[i],
            now() - i * interval '2 days', now() - i * interval '2 days')
    on conflict do nothing;
    insert into assistant_messages (id, gym_id, conversation_id, role, body, source, created_at) values
      (format(id_of, '025', lpad((i * 10 + 1)::text, 12, '0'))::uuid, g, format(id_of, '024', lpad(i::text, 12, '0'))::uuid, 'user',
       (array['How many times a week should I train?', 'My knees hurt after squats, what should I do?', 'What should I eat before training?',
              'Can you book me into Morning HIIT?', 'Can I freeze my membership?', 'Is it too late to start lifting at 40?'])[i],
       null, now() - i * interval '2 days'),
      (format(id_of, '025', lpad((i * 10 + 2)::text, 12, '0'))::uuid, g, format(id_of, '024', lpad(i::text, 12, '0'))::uuid, 'assistant',
       (array['Three times a week is a good start. Rest a day between full body sessions.',
              'Pain is worth showing to a doctor or physical therapist first. Ask the desk to note it so your coach knows.',
              'A light meal one to two hours before: rice or bread with eggs or fish works well.',
              'Open Train, pick Morning HIIT and tap Book. Your coach confirms it.',
              'Yes. Ask under You, Membership, Freeze. The desk decides and the frozen days are added back.',
              'Not at all. Start light, learn the form with a coach, and add weight slowly.'])[i],
       case when i % 2 = 0 then 'coach' else 'rules' end, now() - i * interval '2 days' + interval '1 minute')
    on conflict do nothing;
  end loop;

  -- ── Members: share settings, referral codes, terms, saved plans, signatures ─────────────────────
  insert into member_share_prefs (gym_id, member_id, share_measurements, share_workouts, share_photos)
  select g, m[i2], i2 % 3 <> 0, true, i2 % 2 = 0 from generate_series(1, 20) i2 on conflict do nothing;
  insert into referral_codes (gym_id, member_id, code)
  select g, m[i2], 'LABQ' || chr(64 + (i2 - 1) / 26 + 1) || chr(65 + (i2 - 1) % 26) from generate_series(1, 20) i2 on conflict do nothing;
  insert into terms_acceptances (gym_id, profile_id, document, version, accepted_at, source)
  select g, m[i2], d, '2026-11-29', now() - (i2 % 7) * interval '1 day', 'in_app'
    from generate_series(1, 40) i2 cross join unnest(array['member_terms', 'member_privacy']) d
  on conflict do nothing;
  insert into workout_plans (id, gym_id, member_id, spec, created_at)
  select format(id_of, '026', lpad(i2::text, 12, '0'))::uuid, g, m[i2],
         '{"version": 1, "splitName": "Full body", "builtAt": "2026-12-01T09:00:00.000Z",
           "inputs": {"focus": "general", "experience": "beginner", "preference": "gym", "daysPerWeek": 2, "limitations": "", "sessionMinutes": 60},
           "rationale": "Everything, every session. At this stage the fastest progress comes from practising the main movements often.",
           "progression": ["Add weight to a lift once you can finish every set at the top of the rep range with clean form."],
           "conditioning": ["Two easy sessions a week: a brisk walk, the bike, or a class."],
           "nutrition": ["Get a protein source into every main meal.", "Drink water across the day, and more of it on training days."],
           "seeACoach": ["Book one session to have the squat, hinge, press and row watched."],
           "days": [{"focus": "Full body", "label": "Day 1", "exercises": [{"name": "Goblet or back squat", "reps": "8", "sets": 3}, {"name": "Bench press or push-up", "reps": "8", "sets": 3}, {"name": "Barbell row or lat pulldown", "reps": "8", "sets": 3}]},
                   {"focus": "Full body", "label": "Day 2", "exercises": [{"name": "Romanian deadlift", "reps": "10-12", "sets": 3}, {"name": "Overhead press", "reps": "10-12", "sets": 3}, {"name": "Plank", "reps": "30s", "sets": 3}]}]}'::jsonb,
         now() - i2 * interval '3 days'
    from generate_series(1, 5) i2 on conflict do nothing;
  insert into payment_signatures (id, gym_id, member_id, renewal_request_id, width, height, paths, signed_at)
  select format(id_of, '027', lpad(row_number() over (order by rr.id)::text, 12, '0'))::uuid, g, rr.member_id, rr.id, 300, 120,
         array['M20,80 Q60,20 100,70 T180,60 Q220,40 270,75'], rr.created_at
    from renewal_requests rr where rr.gym_id = g and rr.member_id::text like '5eed%'
  on conflict do nothing;
  insert into winback_sends (id, gym_id, member_id, rule_key, month, sent_by, sent_at, kind, note)
  select format(id_of, '028', lpad(i2::text, 12, '0'))::uuid, g, m[29 + i2], 'lapsed', to_char(v_today, 'YYYY-MM'), own,
         now() - i2 * interval '1 day', case when i2 = 2 then 'call' else 'message' end,
         case when i2 = 2 then 'Said they will be back after the holidays' end
    from generate_series(1, 3) i2 on conflict do nothing;

  -- ── The coaching room: comments and someone who left ─────────────────────────────────────────────
  select id into v_room from rooms where gym_id = g order by created_at limit 1;
  select id into v_post from room_posts where gym_id = g order by created_at desc limit 1;
  if v_post is not null then
    insert into room_comments (id, gym_id, post_id, author_id, body, created_at) values
      (format(id_of, '029', lpad('1', 12, '0'))::uuid, g, v_post, me, 'Done! That last set was hard.', now() - interval '20 hours'),
      (format(id_of, '029', lpad('2', 12, '0'))::uuid, g, v_post, coach, 'Great work. Add 2.5 kg next week.', now() - interval '18 hours')
    on conflict do nothing;
  end if;
  if v_room is not null then
    insert into room_leaves (gym_id, room_id, member_id, left_at) values (g, v_room, m[9], now() - interval '14 days') on conflict do nothing;
  end if;

  -- ── The shop in the app: orders in every state, a coach's pick ───────────────────────────────────
  if cardinality(prods) >= 3 then
    for i in 1..6 loop
      v_tot := prices[1 + i % cardinality(prods)] * (1 + i % 2);
      insert into shop_orders (id, gym_id, member_id, status, pay_via, method_label, reference, total, hold_until, created_at, closed_at, closed_by)
      values (format(id_of, '030', lpad(i::text, 12, '0'))::uuid, g, m[i + 2],
              (array['reserved', 'pending_confirm', 'paid', 'picked_up', 'refund_requested', 'cancelled'])[i],
              (array['desk', 'transfer', 'transfer', 'desk', 'transfer', 'desk'])[i],
              case when i in (2, 3, 5) then 'GCash' end, case when i in (2, 3, 5) then 'GC' || (7000000 + i) end,
              v_tot, now() + interval '2 days', now() - i * interval '7 hours',
              case when i in (4, 6) then now() - i * interval '3 hours' end, case when i in (4, 6) then desk end)
      on conflict do nothing;
      insert into shop_order_items (id, gym_id, order_id, product_id, qty, unit_price)
      values (format(id_of, '031', lpad(i::text, 12, '0'))::uuid, g, format(id_of, '030', lpad(i::text, 12, '0'))::uuid,
              prods[1 + i % cardinality(prods)], 1 + i % 2, prices[1 + i % cardinality(prods)])
      on conflict do nothing;
    end loop;
    insert into shop_coach_picks (gym_id, member_id, product_id, coach_id, note)
    values (g, m[1], prods[1], coach, 'Good after your evening sessions'),
           (g, me, prods[2], coach, 'Try this after leg day') on conflict do nothing;
  end if;

  -- ── A question for Core Fitness, where the Lab has none ─────────────────────────────────────────
  if not exists (select 1 from support_tickets where gym_id = g) then
    insert into support_tickets (id, gym_id, opened_by, subject, status, last_from, kind, created_at, updated_at)
    values (format(id_of, '032', lpad('1', 12, '0'))::uuid, g, own, 'How do I print member QR cards?', 'answered', 'platform', 'help',
            now() - interval '3 days', now() - interval '2 days');
  end if;

  foreach t in array tabs loop execute format('alter table %I enable trigger user', t); end loop;
  raise notice 'Lab full fill, last part: done.';
end
$seed$;
