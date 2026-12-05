import { supabase } from '../supabaseClient';

/**
 * Signed receipts (0310). A signature is the pad's own strokes (SVG path data) and the pad's size,
 * so it redraws sharp in the screen's ink colour. Every read and write is an RPC.
 */
export interface Signature { width: number; height: number; paths: string[]; signedAt: string }
export interface MySignature extends Signature { paymentId: string | null; requestId: string | null }

interface Row { payment_id: string | null; renewal_request_id: string | null; width: number; height: number; paths: string[]; signed_at: string }

/** The member's own signatures in this gym. Null before 0310 is live: the screens then ask nobody to sign. */
export async function listMySignatures(): Promise<MySignature[] | null> {
  const { data, error } = await supabase.rpc('my_payment_signatures');
  if (error) return null;
  return ((data ?? []) as Row[]).map((r) => ({
    paymentId: r.payment_id, requestId: r.renewal_request_id,
    width: r.width, height: r.height, paths: r.paths, signedAt: r.signed_at,
  }));
}

export async function signRenewalRequest(requestId: string, s: Omit<Signature, 'signedAt'>): Promise<void> {
  const { error } = await supabase.rpc('sign_renewal_request', { p_request: requestId, p_width: s.width, p_height: s.height, p_paths: s.paths });
  if (error) throw error;
}

export async function signPayment(paymentId: string, s: Omit<Signature, 'signedAt'>): Promise<void> {
  const { error } = await supabase.rpc('sign_payment', { p_payment: paymentId, p_width: s.width, p_height: s.height, p_paths: s.paths });
  if (error) throw error;
}
