// Family Market Deals Engine (Phase 3). Pure functions — no React, no storage, no network —
// so the whole pipeline is unit testable. It runs every offer through the same lifecycle:
//
//   ingest (raw offers from all sources) → validate (offers.js rules) → display shape
//   → dedupe → rank → show. Expired offers are hidden; stale prices are hidden (the offer
//   stays, per offers.js); duplicates are merged. Nothing here invents an offer.
//
// The engine extends offers.js, it does not rewrite it: validateOffer / isLive /
// displayOffer / visibleOffers keep their Phase 1 meaning.
import { PRICE_MAX_AGE_HOURS, validateOffer, isLive, displayOffer } from './offers.js';

// Cache lifetime matches the price-freshness rule: a cached price older than 24h is stale.
export const CACHE_TTL_MS = PRICE_MAX_AGE_HOURS * 3600e3;
export const MAX_CACHE_ENTRIES = 8;
export const MAX_CACHE_OFFERS = 100;
// "Hot" means a verified discount of at least 20% (Phase 3 ranking rule, documented).
export const HOT_MIN_PCT = 20;

const time = (s) => (typeof s === 'string' && s ? Date.parse(s) : NaN);

// ---------- Identity: what counts as the same offer ----------
// Tracking parameters never distinguish a product (the same Amazon link with a different
// tag is the same deal); any other parameter might, so it is kept (sorted, so order is irrelevant).
const TRACKING_PARAMS = /^(tag|utm_[a-z]+|fbclid|gclid|msclkid|ref|ref_)$/i;
export function normalizeUrl(u) {
  try {
    const url = new URL(String(u));
    url.hash = '';
    const params = [...url.searchParams.entries()].filter(([k]) => !TRACKING_PARAMS.test(k));
    params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    url.search = '';
    for (const [k, v] of params) url.searchParams.append(k, v);
    url.pathname = url.pathname.replace(/\/+$/, '') || '/';
    return url.toString().toLowerCase();
  } catch {
    return String(u || '').trim().toLowerCase();
  }
}

// Identity = merchant + normalized URL (the prompt's "same product/merchant/URL").
export const offerIdentity = (o) =>
  `${String(o?.merchant || '').trim().toLowerCase()}|${normalizeUrl(o?.url)}`;

// ---------- Dedupe ----------
// Winner: freshest price check; tie → biggest verified discount; tie → ends soonest;
// final tie → lowest id (deterministic). The rest are counted as duplicates.
export function dedupeOffers(offers, { now = Date.now() } = {}) {
  const list = Array.isArray(offers) ? offers : [];
  const byId = new Map();
  for (const o of list) {
    const key = offerIdentity(o);
    const cur = byId.get(key);
    if (!cur) { byId.set(key, o); continue; }
    const better = (a, b) => {
      const fa = time(a.fetchedAt) || 0;
      const fb = time(b.fetchedAt) || 0;
      if (fa !== fb) return fa > fb ? a : b;
      const pa = a.pctOff || 0;
      const pb = b.pctOff || 0;
      if (pa !== pb) return pa > pb ? a : b;
      const ea = time(a.expiresAt);
      const eb = time(b.expiresAt);
      const na = Number.isNaN(ea) ? Infinity : ea;
      const nb = Number.isNaN(eb) ? Infinity : eb;
      if (na !== nb) return na < nb ? a : b;
      return String(a.id) <= String(b.id) ? a : b;
    };
    byId.set(key, better(o, cur));
  }
  return { offers: [...byId.values()], duplicates: list.length - byId.size };
}

// ---------- Ranking ----------
// One deterministic order for both ranked sections: biggest verified discount first,
// then freshest price check, then ending soonest (no end date sorts last), then id.
export function compareOffers(a, b) {
  const pa = a.pctOff || 0;
  const pb = b.pctOff || 0;
  if (pa !== pb) return pb - pa;
  const fa = time(a.fetchedAt) || 0;
  const fb = time(b.fetchedAt) || 0;
  if (fa !== fb) return fb - fa;
  const ea = time(a.expiresAt);
  const eb = time(b.expiresAt);
  const na = Number.isNaN(ea) ? Infinity : ea;
  const nb = Number.isNaN(eb) ? Infinity : eb;
  if (na !== nb) return na - nb;
  return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
}

export function rankOffers(offers) {
  return [...(Array.isArray(offers) ? offers : [])].sort(compareOffers);
}

// "Today's Best Deals": the strongest verified price drops of the day, ranked.
export function bestDeals(offers, limit = 10) {
  return rankOffers((Array.isArray(offers) ? offers : []).filter((o) => o.category === 'deals')).slice(0, limit);
}

// "Hot Deals": verified discounts of at least HOT_MIN_PCT, ranked the same way.
export function hotDeals(offers, limit = 10) {
  return rankOffers((Array.isArray(offers) ? offers : []).filter((o) => (o.pctOff || 0) >= HOT_MIN_PCT)).slice(0, limit);
}

// ---------- Full pipeline ----------
// Returns { offers, hidden } where hidden counts WHY offers never reached the screen.
// No user data is counted — only the pipeline's own decisions.
export function runEngine(rawOffers, { category, now = Date.now() } = {}) {
  const list = Array.isArray(rawOffers) ? rawOffers : [];
  const hidden = { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 };
  const valid = [];
  for (const o of list) {
    if (!validateOffer(o).ok) { hidden.invalid++; continue; }
    if (!isLive(o, now)) { hidden.expired++; continue; }
    const shown = displayOffer(o, now);
    if (o.priceCents != null && shown.priceCents == null) hidden.stalePrice++;
    valid.push(shown);
  }
  const deduped = dedupeOffers(valid, { now });
  hidden.duplicate = deduped.duplicates;
  const scoped = category ? deduped.offers.filter((o) => o.category === category) : deduped.offers;
  const offers = rankOffers(scoped);
  hidden.total = hidden.invalid + hidden.expired + hidden.duplicate;
  return { offers, hidden };
}

// ---------- Cache (per phone, inside the existing device prefs key) ----------
// An entry is { at, offers, hidden, configured, failed }. Freshness uses the same 24h rule
// as price freshness, so a cache can never serve a price the rules would hide.
export function isCacheFresh(entry, now = Date.now()) {
  if (!entry || typeof entry.at !== 'string') return false;
  const at = Date.parse(entry.at);
  return !Number.isNaN(at) && now - at <= CACHE_TTL_MS && at <= now + 5 * 60e3;
}

export function buildCacheEntry(result, now = Date.now()) {
  const offers = Array.isArray(result?.offers) ? result.offers.slice(0, MAX_CACHE_OFFERS) : [];
  return {
    at: new Date(now).toISOString(),
    offers,
    hidden: result?.hidden || { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 },
    configured: !!result?.configured,
    failed: result?.failed || 0,
  };
}

// Keep the cache bounded: newest entries first, at most MAX_CACHE_ENTRIES keys.
export function pruneCache(cache) {
  const entries = Object.entries(cache || {});
  if (entries.length <= MAX_CACHE_ENTRIES) return { ...cache };
  entries.sort(([, a], [, b]) => Date.parse(b?.at || 0) - Date.parse(a?.at || 0));
  return Object.fromEntries(entries.slice(0, MAX_CACHE_ENTRIES));
}

// ---------- Display state ----------
// Pure derivation of what a Market screen should show, so every branch is unit testable.
// Inputs: what the phone already has (cache), what the last fetch returned (result), whether
// the last fetch failed (error), and whether the phone is online.
export function deriveStatus({ hasOffers, hasCache, cacheFresh, configured, failed, online, loading }) {
  if (loading && !hasOffers && !hasCache) return 'loading';
  if (!configured && !hasOffers && !hasCache) return 'empty';
  if (!online && (hasOffers || hasCache)) return 'offline';
  if (!online && !hasOffers && !hasCache) return configured ? 'offline' : 'empty';
  if (failed > 0 && !hasOffers && !hasCache) return 'error';
  if (failed > 0 && (hasOffers || hasCache)) return 'error';
  if (hasOffers || hasCache) return cacheFresh === false ? 'stale' : 'ready';
  return 'empty';
}

// What to show immediately from the cache (before any fetch). Re-runs the lifecycle so
// offers that expired (or whose price went stale) since caching are hidden right away.
// Returns null when there is no cache.
export function resolveInitialCache({ cached, category, now = Date.now() } = {}) {
  if (!cached) return null;
  const { offers, hidden } = runEngine(cached.offers, { category, now });
  return {
    offers,
    hidden,
    lastCheckedAt: cached.at || null,
    stale: !isCacheFresh(cached, now),
    failed: cached.failed || 0,
    configured: !!cached.configured,
  };
}

// What to show after a fetch resolves (or throws), given the previous cache.
// A failed fetch never clears saved deals: the cached offers stay on screen.
// Returns { offers, hidden, lastCheckedAt, stale, failed, status, shouldCache }.
export function resolveAfterFetch({ cached, result, error, online, category, now = Date.now() } = {}) {
  const fresh = isCacheFresh(cached, now);
  const cachedOffers = cached ? runEngine(cached.offers, { category, now }).offers : [];
  const statusOf = (hasOffers, failed, cacheFresh) => deriveStatus({
    hasOffers, hasCache: !!cached, cacheFresh, configured: result?.configured ?? cached?.configured ?? false,
    failed, online, loading: false,
  });
  if (error) {
    return {
      offers: cachedOffers,
      hidden: cached?.hidden || { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 },
      lastCheckedAt: cached?.at || null,
      stale: !fresh,
      failed: 1,
      status: statusOf(cachedOffers.length > 0, 1, fresh),
      shouldCache: false,
    };
  }
  if (result.failed > 0 && result.offers.length === 0 && cached) {
    // Total source failure: keep the saved deals, say so.
    return {
      offers: cachedOffers,
      hidden: cached.hidden || { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 },
      lastCheckedAt: cached.at,
      stale: !fresh,
      failed: result.failed,
      status: statusOf(cachedOffers.length > 0, result.failed, fresh),
      shouldCache: false,
    };
  }
  return {
    offers: result.offers,
    hidden: result.hidden,
    lastCheckedAt: new Date(now).toISOString(),
    stale: false,
    failed: result.failed,
    status: statusOf(result.offers.length > 0, result.failed, true),
    // Nothing was fetched when nothing is configured: writing an (empty) cache entry
    // would fabricate a "last checked" time for a market that never checked anything.
    // A configured source returning zero offers is real data and is cached.
    shouldCache: result.configured === true,
  };
}
