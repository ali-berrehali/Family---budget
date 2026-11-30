// DEMO CONTENT ONLY — sample offers for design review on the /market/preview route.
// Never imported by data.js or any real route. Every offer carries demo: true and is badged
// "Demo preview — sample content, not a real deal" wherever it is shown. Gated by MARKET_DEMO
// (config.js, default off; build with VITE_MARKET_DEMO=1 to switch it on).
import { visibleOffers } from './offers.js';

// Times are relative to now so the demo always passes the same freshness rules as real offers.
const iso = (hours) => new Date(Date.now() + hours * 3600e3).toISOString();

export const DEMO_OFFERS = [
  {
    id: 'demo-1', demo: true, category: 'deals', title: 'Wireless noise-cancelling headphones',
    merchant: 'SoundBox', url: 'https://example.com/deals/headphones',
    source: { name: 'SoundBox', kind: 'merchant' }, fetchedAt: iso(-2),
    priceCents: 8999, listPriceCents: 14999, productCategory: 'electronics',
  },
  {
    id: 'demo-2', demo: true, category: 'deals', title: 'Stainless steel cookware set, 10 pieces',
    merchant: 'Kitchen & Co', url: 'https://example.com/deals/cookware',
    source: { name: 'Kitchen & Co', kind: 'merchant' }, fetchedAt: iso(-5),
    priceCents: 12999, listPriceCents: 19999, productCategory: 'home-kitchen',
  },
  {
    id: 'demo-3', demo: true, category: 'flash', title: 'Smart watch with fitness tracking',
    merchant: 'TechZone', url: 'https://example.com/deals/smartwatch',
    source: { name: 'TechZone', kind: 'merchant' }, fetchedAt: iso(-1),
    priceCents: 11900, listPriceCents: 17900, expiresAt: iso(5), productCategory: 'electronics',
  },
  {
    id: 'demo-4', demo: true, category: 'coupons', title: '20% off all shoes',
    merchant: 'Shoe Store', url: 'https://example.com/coupons/shoes',
    source: { name: 'Shoe Store', kind: 'merchant' }, fetchedAt: iso(-3),
    // Verified 2h ago by the source, so the preview shows the verified badge.
    verifiedAt: iso(-2),
    code: 'STEP20', expiresAt: iso(72), productCategory: 'fashion',
  },
  {
    id: 'demo-5', demo: true, category: 'coupons', title: '$15 off orders over $75',
    merchant: 'HomeGoods', url: 'https://example.com/coupons/homegoods',
    source: { name: 'HomeGoods', kind: 'merchant' }, fetchedAt: iso(-4),
    // No verifiedAt: the preview shows the "not verified" state. Ends in exactly
    // 48h, so it also shows the "ends soon" badge.
    code: 'HOME15', expiresAt: iso(48), productCategory: 'home-kitchen',
  },
  {
    id: 'demo-6', demo: true, category: 'amazon', title: 'Robot vacuum cleaner',
    merchant: 'Amazon', url: 'https://www.amazon.com/dp/B0DEMO123',
    source: { name: 'Amazon', kind: 'amazon' }, fetchedAt: iso(-2),
    priceCents: 18999, listPriceCents: 24999, productCategory: 'home-kitchen',
  },
  {
    id: 'demo-7', demo: true, category: 'discounts', title: 'Kids winter jacket sale',
    merchant: 'Little Steps', url: 'https://example.com/deals/jacket',
    source: { name: 'Little Steps', kind: 'merchant' }, fetchedAt: iso(-6),
    priceCents: 3499, listPriceCents: 5999, productCategory: 'baby-kids',
  },
  {
    id: 'demo-8', demo: true, category: 'rewards', title: '$10 sign-up bonus at FreshMart',
    merchant: 'FreshMart', url: 'https://example.com/rewards/freshmart',
    source: { name: 'FreshMart', kind: 'affiliate-network' }, fetchedAt: iso(-2),
    // A bonus reward with an end date and a real value, but NO progress data from the
    // source — the preview shows it with no progress bar and no percentage.
    rewardType: 'bonus', rewardValue: 10, expiresAt: iso(120), productCategory: 'home-kitchen',
  },
  {
    id: 'demo-9', demo: true, category: 'affiliate', title: 'Yoga mat, non-slip, extra thick',
    merchant: 'FitLife', url: 'https://example.com/deals/yogamat',
    source: { name: 'FitLife', kind: 'affiliate-network' }, fetchedAt: iso(-3),
    priceCents: 2999, listPriceCents: 4499, productCategory: 'sports',
  },
  {
    id: 'demo-10', demo: true, category: 'merchants', title: 'Handmade ceramic mug set',
    merchant: 'Clay & Co', url: 'https://example.com/deals/mugs',
    source: { name: 'Clay & Co', kind: 'merchant' }, fetchedAt: iso(-8),
    priceCents: 2400, listPriceCents: 3600, productCategory: 'home-kitchen',
  },
  {
    id: 'demo-11', demo: true, category: 'affiliate', title: 'Insulated stainless steel water bottle',
    merchant: 'Amazon', url: 'https://www.amazon.com/dp/B0DEMO456',
    // An affiliate-category offer on a registered network's domain: the Affiliate
    // section shows it with the network disclosure, and the link carries the tag only
    // when one is configured — the generic engine path, end to end.
    source: { name: 'Amazon Associates', kind: 'affiliate-network' }, fetchedAt: iso(-3),
    priceCents: 2499, listPriceCents: 3999, productCategory: 'sports',
  },
  {
    id: 'demo-12', demo: true, category: 'rewards', title: 'Earn 100 points at Coffee Corner',
    merchant: 'Coffee Corner', url: 'https://example.com/rewards/coffeecorner',
    source: { name: 'Coffee Corner', kind: 'merchant' }, fetchedAt: iso(-1),
    // Real progress from the source (40 of 100 points) and ends in 24h: the preview
    // shows the progress bar and the "ends soon" badge. Has a code, so claiming it
    // also shows the copy-code step.
    rewardType: 'points', rewardValue: 100, progress: { current: 40, target: 100 },
    code: 'BEAN40', expiresAt: iso(24), productCategory: 'home-kitchen',
  },
  {
    id: 'demo-13', demo: true, category: 'rewards', title: '$5 cashback on your first order at GreenGrocer',
    merchant: 'GreenGrocer', url: 'https://example.com/rewards/greengrocer',
    source: { name: 'GreenGrocer', kind: 'merchant' }, fetchedAt: iso(-4),
    rewardType: 'cashback', rewardValue: 5, expiresAt: iso(200), productCategory: 'home-kitchen',
  },
  {
    id: 'demo-14', demo: true, category: 'property', title: '2-bedroom apartment, Downtown',
    merchant: 'City Rentals', url: 'https://example.com/property/apt1',
    source: { name: 'City Rentals', kind: 'merchant' }, fetchedAt: iso(-2),
    // Rent with a fresh price check, and the area exactly as the source provided it.
    priceCents: 120000, area: 'Downtown', expiresAt: iso(400), productCategory: 'real-estate',
  },
  {
    id: 'demo-15', demo: true, category: 'property', title: '1-bedroom apartment, Old Town',
    merchant: 'City Rentals', url: 'https://example.com/property/apt2',
    source: { name: 'City Rentals', kind: 'merchant' }, fetchedAt: iso(-30),
    // Price checked 30h ago: stale, so the preview shows the offer with its area and
    // NO rent — the engine hides the stale price and keeps the offer (Phase 8 rule).
    priceCents: 90000, area: 'Old Town', expiresAt: iso(400), productCategory: 'real-estate',
  },
];

// Demo offers through the same visibility rules as real ones (fresh, live, valid).
export function demoOffers({ category, now = Date.now() } = {}) {
  return visibleOffers(DEMO_OFFERS, { category, now });
}

export function demoDeal(id, now = Date.now()) {
  return demoOffers({ now }).find((o) => o.id === id) || null;
}
