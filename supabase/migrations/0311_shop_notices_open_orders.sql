-- Shop notices open Orders (owner, 2026-12-06). Every notice shop_tell_desk() sends is about a member's
-- order, yet its link was '/shop', which lands on the till (Sell). The admin app now reads ?tab= on Shop,
-- so the link names the Orders tab. Notices already sent are pointed there too.
-- Apply manually, one at a time, per AGENTS.md. Low stock notices keep '/shop' (they are not orders).
-- Rollback: re-run 0299's shop_tell_desk() definition.
begin;
set local lock_timeout = '5s';

create or replace function shop_tell_desk(p_gym uuid, p_title text, p_body text, p_key text) returns void
language sql security definer set search_path = public as $$
  select notify_once(r.user_id, 'system', p_title, p_body, '/shop?tab=orders', p_key || ':' || r.user_id, p_gym)
    from gym_roles r where r.gym_id = p_gym and r.role in ('admin', 'staff') and r.status = 'active';
$$;
revoke all on function shop_tell_desk(uuid, text, text, text) from public, anon, authenticated;

-- The five titles shop_tell_desk() is called with in 0299. The tamper guard refuses any action_url change from
-- the SQL editor (no signed-in admin there), so it is off for this one statement, inside this transaction.
alter table public.notifications disable trigger trg_prevent_notification_tamper;
update public.notifications set action_url = '/shop?tab=orders'
 where action_url = '/shop'
   and title in ('Shop order to hold', 'Shop payment to confirm', 'Shop order cancelled', 'Shop refund asked', 'Shop order paid online');
alter table public.notifications enable trigger trg_prevent_notification_tamper;

commit;
