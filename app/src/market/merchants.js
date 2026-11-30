// Family Market Merchant & Property Engine (Phase 8). Pure functions over the Phase 3
// engine's output — no React, no storage, no network — so the whole merchant directory
// and the property rules are unit testable.
//
// A merchant exists only through its live offers: the directory is derived from the
// engine's output, so a merchant with no live offer from a real source never appears.
// No merchant is ever invented, and no merchant data is stored anywhere — the directory
// is a view over offers, recomputed on every render.
//
// Merchant verification is strict, the same honesty rule as coupons (Phase 4):
// "verified" means ONLY that a configured source confirmed the merchant AND that
// confirmation is fresh (< 24h, same freshness rule as prices). The confirmation is
// the offer's verifiedAt — the source's confirmation timestamp, already carried by the
// curated adapter. A merchant is verified when at least one of its live offers carries
// a fresh verifiedAt. Without that, no badge — never.
//
// Merchant website: the most common origin of the merchant's own offer URLs (real
// data from the sources, never invented). If no offer URL parses, there is no website.
//
// Property offers flow through the Phase 3 engine like any other offer: a rent/price
// is shown only when the source provided it AND it is fresh (< 24h) — a stale price
// is hidden and the offer stays (offers.js displayOffer); an expired offer is
// auto-hidden by the engine. The area/location is shown exactly as the source
// provided it (offer.area) — never invented, never guessed.
import { PRICE_MAX_AGE_HOURS, safeUrl, validateOffer, isLive } from './offers.js';
import { CATEGORIES } from './config.js';

const time = (s) => (typeof s === 'string' && s ? Date.parse(s) : NaN);
const FRESH_MS = PRICE_MAX_AGE_HOURS * 3600e3;
// Same 5-minute clock-skew grace as coupon verification (Phase 4).
const SKEW_MS = 5 * 60e3;

// ---------- Merchant verification ----------
// Freshest verifiedAt among a merchant's live offers, or null. A verifiedAt is fresh
// when the source confirmed within the last 24h (with the clock-skew grace).
export function merchantVerifiedAt(offers, now = Date.now()) {
  const list = (Array.isArray(offers) ? offers : [])
    .map((o) => time(o?.verifiedAt))
    .filter((v) => !Number.isNaN(v) && now - v <= FRESH_MS && v <= now + SKEW_MS);
  if (!list.length) return null;
  return new Date(Math.max(...list)).toISOString();
}

export const isMerchantVerified = (offers, now = Date.now()) => merchantVerifiedAt(offers, now) !== null;

// ---------- Merchant website (from the merchant's own offer URLs) ----------
// Most common origin of the merchant's offer URLs; ties go to the first seen. Unsafe
// or unparsable URLs are ignored; when none parses, there is no website (null) — the
// UI then shows no website row instead of inventing one.
export function merchantWebsite(offers) {
  const counts = new Map();
  for (const o of Array.isArray(offers) ? offers : []) {
    const url = safeUrl(o?.url);
    if (!url) continue;
    const origin = url.origin;
    counts.set(origin, (counts.get(origin) || 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [origin, count] of counts) {
    if (count > bestCount) { best = origin; bestCount = count; }
  }
  return best;
}

// ---------- Merchant directory (derived from engine output only) ----------
// One entry per merchant present in the (already valid + live + deduped) engine
// output: { merchant, offers, categories, website, offerCount, verified, verifiedAt }.
// Categories are the section ids of the merchant's offers, in CATEGORIES order.
// Merchants are alphabetical. A merchant with no live offers cannot appear here.
export function merchantsFromOffers(offers, now = Date.now()) {
  const byMerchant = new Map();
  for (const o of Array.isArray(offers) ? offers : []) {
    if (!o || typeof o.merchant !== 'string' || !o.merchant.trim()) continue;
    if (!byMerchant.has(o.merchant)) byMerchant.set(o.merchant, []);
    byMerchant.get(o.merchant).push(o);
  }
  return [...byMerchant.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([merchant, list]) => {
      const categories = CATEGORIES
        .map((c) => c.id)
        .filter((id) => list.some((o) => o.category === id));
      const verifiedAt = merchantVerifiedAt(list, now);
      return {
        merchant,
        offers: list,
        categories,
        website: merchantWebsite(list),
        offerCount: list.length,
        verified: verifiedAt !== null,
        verifiedAt,
        // True when every offer in the entry is demo content (preview route only).
        // The card then carries the demo badge like every other demo card.
        demo: list.length > 0 && list.every((o) => o.demo === true),
      };
    });
}

// ---------- Filtering ----------
// q: matches the merchant name (case-insensitive). category: keeps merchants with at
// least one offer in that section.
export function filterMerchants(list, { q, category } = {}) {
  const query = (q || '').trim().toLowerCase();
  return (Array.isArray(list) ? list : []).filter((m) => {
    if (query && !m.merchant.toLowerCase().includes(query)) return false;
    if (category && !m.categories.includes(category)) return false;
    return true;
  });
}

// ---------- One merchant's offers ----------
// All of one merchant's offers (exact name match), in engine order — across every
// category (deals, coupons, rewards, ...). No new data: this is a filter over the
// engine's output.
export function merchantOffers(offers, name) {
  return (Array.isArray(offers) ? offers : []).filter((o) => o?.merchant === name);
}

// Group a merchant's offers by category, categories in CATEGORIES order, offers in
// engine order inside each group.
export function groupMerchantOffersByCategory(offers) {
  const list = Array.isArray(offers) ? offers : [];
  return CATEGORIES
    .map((c) => c.id)
    .filter((id) => list.some((o) => o.category === id))
    .map((id) => ({ category: id, offers: list.filter((o) => o.category === id) }));
}

// ---------- Property rules (engine behaviour, asserted here for property offers) ----------
// A property offer is valid per offers.js (named source + price-check time, https only,
// optional area string). Its rent is shown only when fresh (displayOffer hides a stale
// price and keeps the offer); expired property offers are hidden by isLive. The area
// is shown exactly as the source provided it — validateOffer rejects a malformed area
// rather than letting the UI invent one.
export function propertyOfferIsValid(o) {
  return !!o && o.category === 'property' && validateOffer(o).ok;
}

export const isPropertyLive = (o, now = Date.now()) => propertyOfferIsValid(o) && isLive(o, now);

// True when a property offer's rent may be shown: no rent was provided, or the price
// check is fresh (< 24h, same rule as offers.js priceIsFresh). A stale rent is hidden
// and the offer stays — the engine's displayOffer already nulls it, this predicate
// states the rule for the display layer and the tests.
export function propertyPriceIsFresh(o, now = Date.now()) {
  if (!o || o.priceCents == null) return true;
  const checked = time(o.fetchedAt);
  return !Number.isNaN(checked) && now - checked <= FRESH_MS && checked <= now + SKEW_MS;
}
