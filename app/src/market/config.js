// Family Market settings. Everything the market needs from outside (affiliate IDs, deal feeds) is set here,
// so the module can be switched off or reconfigured in one place.
//
// MARKET_ENABLED: false hides the Home tile and the #/market screen (instant rollback, no data touched).
// AFFILIATE: IDs the owner gets by signing up to each program themselves. Empty means "not set up yet":
// the app then shows no affiliate offers at all (never placeholder or sample deals).
export const MARKET_ENABLED = true;

// Demo preview switch. Default off. Turned on only by building with VITE_MARKET_DEMO=1; it only
// unlocks the dedicated /market/preview route, where every card is badged as sample content.
// Demo data never appears on real routes (see src/market/demo.js).
export const MARKET_DEMO = import.meta.env?.VITE_MARKET_DEMO === '1';

// Curated-deals switch (Phase 3). Default off. Flip on ONLY after the owner applies
// supabase/market_offers.sql to the live Supabase project AND approves it explicitly —
// see docs/FAMILY_MARKET.md, Phase 3. While off, the curated source makes no request.
export const MK_CURATED_ENABLED = import.meta.env?.VITE_MK_CURATED === '1';

// Product browse taxonomy (Phase 2). These are product categories for browsing, separate from the
// nine market sections above — the sections are deal sources, these are what you shop for.
export const PRODUCT_CATEGORIES = Object.freeze([
  { id: 'electronics', icon: 'Tv' },
  { id: 'home-kitchen', icon: 'CookingPot' },
  { id: 'computers', icon: 'Laptop' },
  { id: 'furniture', icon: 'Armchair' },
  { id: 'baby-kids', icon: 'Baby' },
  { id: 'beauty', icon: 'Sparkles' },
  { id: 'fashion', icon: 'Shirt' },
  { id: 'sports', icon: 'Dumbbell' },
  { id: 'travel', icon: 'Plane' },
  { id: 'real-estate', icon: 'Building2' },
]);

// Countries the location selector offers, each with its currency. The choice is a per-phone
// preference only; no source tags offers by country or currency yet.
export const LOCATIONS = Object.freeze([
  { country: 'US', label: 'United States', currency: 'USD' },
  { country: 'AE', label: 'United Arab Emirates', currency: 'AED' },
  { country: 'SA', label: 'Saudi Arabia', currency: 'SAR' },
  { country: 'EG', label: 'Egypt', currency: 'EGP' },
  { country: 'DZ', label: 'Algeria', currency: 'DZD' },
  { country: 'GB', label: 'United Kingdom', currency: 'GBP' },
  { country: 'TR', label: 'Türkiye', currency: 'TRY' },
  { country: 'FR', label: 'France', currency: 'EUR' },
  { country: 'DE', label: 'Germany', currency: 'EUR' },
  { country: 'CA', label: 'Canada', currency: 'CAD' },
]);

export const locationByCountry = (code) => LOCATIONS.find((l) => l.country === code) || LOCATIONS[0];

export const AFFILIATE = Object.freeze({
  // Amazon Associates tracking ID, for example "yourname-20". Set ONLY through the
  // VITE_AMAZON_TAG environment variable (build with VITE_AMAZON_TAG=yourname-20) after
  // the owner joins Amazon Associates and the account is approved. It is never hard-coded
  // in the repo. Empty means "not set up yet": Amazon links then render untagged and the
  // disclosure says no commission is earned yet.
  amazonTag: import.meta.env?.VITE_AMAZON_TAG || '',
});

// The nine market sections, in the order they appear.
export const CATEGORIES = Object.freeze([
  { id: 'deals', label: "Today's best deals", short: 'Best deals', tint: 'teal', blurb: 'The strongest verified price drops of the day.' },
  { id: 'discounts', label: 'Discounts & promotions', short: 'Discounts', tint: 'emerald', blurb: 'Store-wide sales and seasonal promotions.' },
  { id: 'coupons', label: 'Coupons & promo codes', short: 'Coupons', tint: 'amber', blurb: 'Codes you can paste at checkout, each with an end date.' },
  { id: 'flash', label: 'Flash sales', short: 'Flash sales', tint: 'rose', blurb: 'Short sales that end within hours.' },
  { id: 'amazon', label: 'Amazon offers', short: 'Amazon', tint: 'orange', blurb: 'Amazon deals with prices from Amazon itself.' },
  { id: 'affiliate', label: 'Other affiliate programs', short: 'Partner stores', tint: 'violet', blurb: 'Offers from partner stores we may earn from.' },
  { id: 'rewards', label: 'Rewards & bonuses', short: 'Rewards', tint: 'lime', blurb: 'Cash back, sign-up bonuses and loyalty rewards.' },
  { id: 'property', label: 'Property deals', short: 'Property', tint: 'indigo', blurb: 'Homes for rent, from the Find a home board.' },
  { id: 'merchants', label: 'Merchant offers', short: 'Local stores', tint: 'sky', blurb: 'Offers posted by stores and businesses.' },
]);

export const categoryById = (id) => CATEGORIES.find((c) => c.id === id) || null;
