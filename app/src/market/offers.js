// Family Market offer rules. Pure functions (no React, no storage, no network) so they can be unit tested.
//
// An offer is only shown when it comes from a named source and says when its price was checked. Prices older
// than PRICE_MAX_AGE_HOURS are hidden (the offer stays, without a price), because a stale price shown as current
// would be a fake deal. Expired or not-yet-started offers are never shown.

// The affiliate link builder lives in affiliate.js (Phase 6, generic registry — Amazon
// is one entry); offers.js keeps the same exports so existing import sites do not change.
import { safeUrl, isAmazonUrl, validAmazonTag, validTag, networkForUrl, tagForNetwork, buildAffiliateUrl } from './affiliate.js';

export { safeUrl, isAmazonUrl, validAmazonTag };

export const PRICE_MAX_AGE_HOURS = 24;
const CATEGORY_IDS = ['deals', 'discounts', 'coupons', 'flash', 'amazon', 'affiliate', 'rewards', 'property', 'merchants'];
const SOURCE_KINDS = ['amazon', 'affiliate-network', 'merchant', 'curated'];
const AMAZON_HOSTS = /(^|\.)amazon\.com$/i;
// Reward types (Phase 7, mirrored in app/src/market/rewards.js — kept here so validation
// stays dependency-free; rewards.js imports its own copy, no circular import).
const REWARD_TYPES = ['points', 'cashback', 'bonus'];

const isInt = (n) => Number.isInteger(n) && n >= 0;
const time = (s) => (typeof s === 'string' && s ? Date.parse(s) : NaN);

// Returns { ok, errors }. Errors are short English reasons, used in tests and in admin tools later.
export function validateOffer(o) {
  const errors = [];
  if (!o || typeof o !== 'object') return { ok: false, errors: ['not an object'] };
  if (typeof o.id !== 'string' || !o.id) errors.push('id missing');
  if (!CATEGORY_IDS.includes(o.category)) errors.push('unknown category');
  if (typeof o.title !== 'string' || !o.title.trim() || o.title.length > 140) errors.push('title missing or too long');
  // Merchant name mirrors the database CHECK (1–80 chars, supabase/market_offers.sql).
  if (typeof o.merchant !== 'string' || !o.merchant.trim() || o.merchant.length > 80) errors.push('merchant missing or too long');
  if (!safeUrl(o.url)) errors.push('link must be https');
  // Phase 12: an image, when present, must be an https URL with no credentials —
  // the same rule as the link. An http/javascript:/data: image is never rendered,
  // so a poisoned feed cannot smuggle one in (the image is not rendered anywhere
  // today, but validation happens at the boundary, not at the renderer).
  if (o.image != null && o.image !== '' && !safeUrl(o.image)) errors.push('image must be https');
  if (!o.source || typeof o.source.name !== 'string' || !o.source.name || !SOURCE_KINDS.includes(o.source.kind)) errors.push('source missing');
  if (Number.isNaN(time(o.fetchedAt))) errors.push('fetchedAt missing');
  if (o.priceCents != null && !isInt(o.priceCents)) errors.push('bad price');
  if (o.listPriceCents != null && !isInt(o.listPriceCents)) errors.push('bad list price');
  if (o.listPriceCents != null && o.priceCents != null && o.listPriceCents <= o.priceCents) errors.push('list price must be above price');
  if (o.listPriceCents != null && o.priceCents == null) errors.push('list price without price');
  if ((o.category === 'coupons' || o.category === 'flash' || o.category === 'rewards') && Number.isNaN(time(o.expiresAt))) errors.push('end date required');
  if (o.category === 'coupons' && (typeof o.code !== 'string' || !/^[A-Za-z0-9-]{3,32}$/.test(o.code))) errors.push('coupon code missing');
  // Rewards (Phase 7): a real type and a real value > 0. Progress is display-only data
  // (see app/src/market/rewards.js) — a malformed progress pair never invalidates the reward.
  if (o.category === 'rewards' && !REWARD_TYPES.includes(o.rewardType)) errors.push('reward type missing');
  if (o.category === 'rewards' && !(typeof o.rewardValue === 'number' && Number.isFinite(o.rewardValue) && o.rewardValue > 0)) errors.push('reward value missing');
  // Property (Phase 8): the area/location is shown exactly as the source provided it —
  // never invented. When present it must be a short non-empty string; when absent, no
  // location is shown at all. A malformed area invalidates the offer.
  if (o.area != null && (typeof o.area !== 'string' || !o.area.trim() || o.area.length > 120)) errors.push('bad area');
  if (o.expiresAt != null && Number.isNaN(time(o.expiresAt))) errors.push('bad end date');
  if (o.startsAt != null && Number.isNaN(time(o.startsAt))) errors.push('bad start date');
  if (o.category === 'amazon' && (o.source?.kind !== 'amazon' || !AMAZON_HOSTS.test(safeUrl(o.url)?.hostname || ''))) errors.push('amazon offer must come from amazon');
  return { ok: errors.length === 0, errors };
}

export function isLive(o, now = Date.now()) {
  const start = time(o.startsAt);
  const end = time(o.expiresAt);
  if (!Number.isNaN(start) && start > now) return false;
  if (!Number.isNaN(end) && end <= now) return false;
  return true;
}

export const priceIsFresh = (o, now = Date.now()) => now - time(o.fetchedAt) <= PRICE_MAX_AGE_HOURS * 3600e3 && time(o.fetchedAt) <= now + 5 * 60e3;

// What the screen may show for an offer: price and discount only when they are fresh and consistent.
export function displayOffer(o, now = Date.now()) {
  const fresh = priceIsFresh(o, now);
  const price = fresh && o.priceCents != null ? o.priceCents : null;
  const list = price != null && o.listPriceCents != null ? o.listPriceCents : null;
  const pctOff = list ? Math.floor(((list - price) / list) * 100) : null;
  return { ...o, priceCents: price, listPriceCents: list, pctOff: pctOff > 0 ? pctOff : null, priceCheckedAt: price != null ? o.fetchedAt : null };
}

// Valid, live offers for one category (or all), newest first.
export function visibleOffers(offers, { category, now = Date.now() } = {}) {
  return (Array.isArray(offers) ? offers : [])
    .filter((o) => validateOffer(o).ok && isLive(o, now) && (!category || o.category === category))
    .map((o) => displayOffer(o, now))
    .sort((a, b) => time(b.fetchedAt) - time(a.fetchedAt));
}

// The link a "View deal" button opens. The affiliate tag is applied here, at render
// time only — buildAffiliateUrl adds it solely on the matching network's domains and
// solely when a real tag is configured for that network. Links outside every registered
// network are returned as they came from their source. Unsafe links return null, so no
// button is rendered.
export function outboundUrl(o, affiliate = {}) {
  const network = networkForUrl(o?.url);
  if (!network) return safeUrl(o?.url)?.toString() ?? null;
  return buildAffiliateUrl(o.url, network.id, tagForNetwork(network, affiliate));
}

// True when tapping this offer may earn the app a commission (drives the "Ad" / affiliate label).
// A link on a registered network earns only when a real tag is configured for that network.
export const earnsCommission = (o, affiliate = {}) => {
  if (o?.source?.kind === 'affiliate-network') return true;
  const network = networkForUrl(o?.url);
  return !!network && validTag(tagForNetwork(network, affiliate), network);
};
