/**
 * The new-customer offer on the website (0300, 0302): which plans it is for, and what a plan costs with it. A preview
 * only: the database prices every real payment (application_plan_due), and these numbers follow the same rule, a
 * discount on each covered month: percent of the month, or pesos off it, never below zero.
 */
export interface PublicOffer { kind: 'percent' | 'amount'; value: number | string; months: number | null; note: string | null; plans?: string[] | null }

/** Does the offer apply to this plan (no list = every plan), and does the plan have a price to take it off? */
export const offerFor = (o: PublicOffer | null, key: string, monthly: number | null): o is PublicOffer =>
  !!o && (!o.plans || o.plans.length === 0 || o.plans.includes(key)) && monthly !== null && monthly > 0;

/** What the offer takes off k months at per a month, rounded once, as the database's discount_off() does. */
const off = (o: PublicOffer, per: number, k: number) =>
  Math.round((o.kind === 'percent' ? per * Math.min(Number(o.value), 100) / 100 * k : Math.min(Number(o.value), per) * k) * 100) / 100;

/** What one covered month costs with the offer. */
export const offMonth = (o: PublicOffer, per: number) => Math.max(0, Math.round((per - off(o, per, 1)) * 100) / 100);

/** A year with the offer: the months it covers (at most 12) taken off at a twelfth of the year each. */
export const offYear = (o: PublicOffer, yearly: number) =>
  Math.round((yearly - Math.min(off(o, yearly / 12, Math.min(o.months ?? 12, 12)), yearly)) * 100) / 100;

/** "30% off", for the sticker. */
export const offerShort = (o: PublicOffer) => (o.kind === 'percent' ? `${Number(o.value)}% off` : `₱${Number(o.value).toLocaleString('en-PH')} off`);

/** "your first month", "your first 2 months" or "every month". */
export const offerSpan = (o: PublicOffer) => (o.months ? `your first ${o.months === 1 ? 'month' : `${o.months} months`}` : 'every month');

export const peso2 = (n: number) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
