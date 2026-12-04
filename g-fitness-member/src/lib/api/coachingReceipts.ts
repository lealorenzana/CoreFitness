import { supabase } from '../supabaseClient';

export interface CoachingReceiptData { reference: string | null; image: string | null; submittedAt: string | null }

/** Old databases retain reference-only payments until migration 0306 is installed. */
export async function coachingReceiptsEnabled(): Promise<boolean> {
  const { data, error } = await supabase.rpc('coaching_receipt_uploads_enabled');
  return !error && data === true;
}

export async function getCoachingReceipt(id: string): Promise<CoachingReceiptData> {
  const { data, error } = await supabase.rpc('coaching_payment_receipt', { p_id: id });
  if (error) throw new Error(error.message);
  if (!data || typeof data !== 'object') throw new Error('The receipt information could not be loaded.');
  return data as CoachingReceiptData;
}
