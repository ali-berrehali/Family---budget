// Family Market offer rules. Pure functions (no React, no storage, no network) so they can be unit tested.
//
// An offer is only shown when it comes from a named source and says when its price was checked. Prices older
// than PRICE_MAX_AGE_HOURS are hidden (the offer stays, without a price), because a stale price shown as current
// would be a fake deal. Expired or not-yet-started offers are never shown.

export const PRICE_MAX_AGE_HOURS = 24;
const CATEGORY_IDS = ['deals', 'discounts', 'coupons', 'flash', 'amazon', 'affiliate', 'rewards', 'property', 'merchants'];
const SOURCE_KINDS = ['amazon', 'affiliate-network', 'merchant', 'curated'];
const AMAZON_HOSTS = /(^|\.)amazon\.com$/i;
const AMAZON_TAG = /^[a-z0-9][a-z0-9-]{1,60}-2\d$/i;

const isInt = (n) => Number.isInteger(n) && n >= 0;
const time = (s) => (typeof s === 'string' && s ? Date.parse(s) : NaN);

export function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

// Returns { ok, errors }. Errors are short English reasons, used in tests and in admin tools later.
export function validateOffer(o) {
  const errors = [];
  if (!o || typeof o !== 'object') return { ok: false, errors: ['not an object'] };
  if (typeof o.id !== 'string' || !o.id) errors.push('id missing');
  if (!CATEGORY_IDS.includes(o.category)) errors.push('unknown category');
  if (typeof o.title !== 'string' || !o.title.trim() || o.title.length > 140) errors.push('title missing or too long');
  if (typeof o.merchant !== 'string' || !o.merchant.trim()) errors.push('merchant missing');
  if (!safeUrl(o.url)) errors.push('link must be https');
  if (!o.source || typeof o.source.name !== 'string' || !o.source.name || !SOURCE_KINDS.includes(o.source.kind)) errors.push('source missing');
  if (Number.isNaN(time(o.fetchedAt))) errors.push('fetchedAt missing');
  if (o.priceCents != null && !isInt(o.priceCents)) errors.push('bad price');
  if (o.listPriceCents != null && !isInt(o.listPriceCents)) errors.push('bad list price');
  if (o.listPriceCents != null && o.priceCents != null && o.listPriceCents <= o.priceCents) errors.push('list price must be above price');
  if (o.listPriceCents != null && o.priceCents == null) errors.push('list price without price');
  if ((o.category === 'coupons' || o.category === 'flash') && Number.isNaN(time(o.expiresAt))) errors.push('end date required');
  if (o.category === 'coupons' && (typeof o.code !== 'string' || !/^[A-Za-z0-9-]{3,32}$/.test(o.code))) errors.push('coupon code missing');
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

export const isAmazonUrl = (u) => AMAZON_HOSTS.test(safeUrl(u)?.hostname || '');
export const validAmazonTag = (tag) => typeof tag === 'string' && AMAZON_TAG.test(tag);

// The link a "View deal" button opens. Adds the Amazon Associates tag only for amazon.com links and only when a
// real tag is configured. Other links are returned as they came from their source. Unsafe links return null.
export function outboundUrl(o, affiliate = {}) {
  const url = safeUrl(o?.url);
  if (!url) return null;
  if (AMAZON_HOSTS.test(url.hostname)) {
    url.searchParams.delete('tag');
    if (validAmazonTag(affiliate.amazonTag)) url.searchParams.set('tag', affiliate.amazonTag);
  }
  return url.toString();
}

// True when tapping this offer may earn the app a commission (drives the "Ad" / affiliate label).
export const earnsCommission = (o, affiliate = {}) =>
  o?.source?.kind === 'affiliate-network' || (isAmazonUrl(o?.url) && validAmazonTag(affiliate.amazonTag));
