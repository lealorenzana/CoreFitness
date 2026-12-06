import { Barbell, Drop, ShoppingBag, Storefront, TShirt, Ticket, type Icon } from '@phosphor-icons/react';

/** What a photo-less item is, from its category's words (2026-11-07: the old tile was a faint store icon). */
export const kindIcon = (category: string): Icon => {
  const c = category.toLowerCase();
  if (/drink|water|beverage|juice|shake|supplement|protein/.test(c)) return Drop;
  if (/gear|apparel|shirt|merch|cloth|towel/.test(c)) return TShirt;
  if (/pass|ticket|visit|session/.test(c)) return Ticket;
  if (/equipment|strap|glove|belt/.test(c)) return Barbell;
  if (/snack|food/.test(c)) return ShoppingBag;
  return Storefront;
};

/** A tile tint between the gym's two colours, so neighbouring cards differ. */
export const tint = (k: number) => `${(k * 37) % 100}%`;
