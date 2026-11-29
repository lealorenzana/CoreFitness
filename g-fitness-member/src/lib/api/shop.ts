import { supabase } from '../supabaseClient';

/**
 * The member shop (0133 menu, 0299 orders). Prices, holds and stock are the database's: the screen sends products
 * and quantities only. Stock and revenue move only once a payment is confirmed.
 */
export type ShopMode = 'showcase' | 'reserve' | 'pay';
export interface ShopSettings { on: boolean; mode: ShopMode; hold_hours: number; cancel_paid: boolean; coach_picks: boolean; paymongo: boolean; transfer: boolean }
export type OrderStatus = 'reserved' | 'awaiting_payment' | 'pending_confirm' | 'paid' | 'picked_up' | 'cancelled' | 'expired' | 'declined' | 'refund_requested' | 'refunded';
export interface ShopOrderItem { product_id: string; name: string; qty: number; unit_price: number | string; photo_url: string | null }
export interface ShopOrder {
  id: string; status: OrderStatus; pay_via: 'desk' | 'paymongo' | 'transfer' | null; method_label: string | null;
  reference: string | null; total: number | string; hold_until: string | null; created_at: string;
  closed_at: string | null; close_note: string | null; items: ShopOrderItem[];
}
export interface CoachPick { product_id: string; note: string | null; coach: string | null }
export interface TraineePick { product_id: string; name: string; price: number | string; note: string | null }

const fail = (e: { message: string } | null) => { if (e) throw new Error(e.message, { cause: e }); };

/** Null before 0299: the page then stays the menu it was. */
export async function shopSettings(): Promise<ShopSettings | null> {
  const { data, error } = await supabase.rpc('shop_settings');
  return error ? null : (data as ShopSettings | null);
}
/** Null when the list could not be read (it says so); [] before 0299. */
export async function myShopOrders(): Promise<ShopOrder[] | null> {
  const { data, error } = await supabase.rpc('my_shop_orders');
  if (error) return /my_shop_orders/.test(error.message) ? [] : null;
  return (data ?? []) as ShopOrder[];
}
export async function myCoachPicks(): Promise<CoachPick[]> {
  const { data, error } = await supabase.rpc('my_coach_picks');
  return error ? [] : ((data ?? []) as CoachPick[]);
}
export interface BasketLine { product_id: string; qty: number }
export async function placeShopOrder(items: BasketLine[], pay: 'paymongo' | 'transfer' | null,
  transfer?: { methodId: string; reference: string; proof: string | null }): Promise<string> {
  const { data, error } = await supabase.rpc('place_shop_order', {
    p_items: items, p_pay: pay, p_method: transfer?.methodId ?? null, p_reference: transfer?.reference ?? null, p_proof: transfer?.proof ?? null,
  });
  fail(error);
  return data as string;
}
export async function cancelShopOrder(id: string): Promise<OrderStatus> {
  const { data, error } = await supabase.rpc('cancel_shop_order', { p_order: id, p_reason: null }); fail(error);
  return data as OrderStatus;
}

// ---- the coach (package coach only, when the owner allows it) ----
/** Null unless the caller is this member's package coach and picks are allowed. */
export async function traineeShopPicks(memberId: string): Promise<TraineePick[] | null> {
  const { data, error } = await supabase.rpc('trainee_shop_picks', { p_member: memberId });
  return error ? null : (data as TraineePick[] | null);
}
export async function recommendProduct(memberId: string, productId: string, note: string | null): Promise<void> {
  const { error } = await supabase.rpc('recommend_product', { p_member: memberId, p_product: productId, p_note: note }); fail(error);
}
export async function unrecommendProduct(memberId: string, productId: string): Promise<void> {
  const { error } = await supabase.rpc('unrecommend_product', { p_member: memberId, p_product: productId }); fail(error);
}
