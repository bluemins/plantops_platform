/** The kinds of business a customer-app shop tells us (Sales customer types too); schemes go by them (owner, 2026-12-18). */
export const BUSINESS_TYPES = ["hotel", "restaurant", "banquet", "catering", "shop", "canteen", "other"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];
export const BUSINESS_WORD: Record<BusinessType, string> = {
  hotel: "Hotel",
  restaurant: "Restaurant",
  banquet: "Banquet hall",
  catering: "Catering",
  shop: "Retail shop",
  canteen: "Canteen",
  other: "Other",
};
/** A Sales customer type that is one of the business kinds (schemes go by it), else null. */
export const businessTypeOf = (t: string | null | undefined): BusinessType | null => (t && (BUSINESS_TYPES as readonly string[]).includes(t) ? (t as BusinessType) : null);
