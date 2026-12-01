// Family Market data layer (Phase 3: Deals Engine). The hooks below are the only way Market
// pages read offers — every page goes through the engine instead of reading sources directly.
//
// Flow per category: show the per-phone cache immediately (stale-while-revalidate), then fetch
// fresh offers in the background. A failed fetch never clears saved deals: the cached offers
// stay on screen with a clear "last checked" time and an offline/error note. Manual refresh
// re-fetches and ignores cache freshness.
//
// The cache lives inside the existing device prefs key (family_budget_device_v1) as the
// `marketCache` field — the market adds NO new localStorage key (checked by market-ui.cjs).
// This module never imports demo.js — demo content can only enter through the preview route.
import { useCallback, useEffect, useState } from 'react';
import { getPrefs, setPrefs, usePrefs } from '@/device/prefs';
import { loadOffers } from './sources.js';
import { visibleOffers } from './offers.js';
import { isCouponUsed, markCouponUsed } from './coupons.js';
import { isRewardClaimed, markRewardClaimed, unmarkRewardClaimed } from './rewards.js';
import {
  runEngine, isCacheFresh, buildCacheEntry, pruneCache,
  resolveInitialCache, resolveAfterFetch, deriveStatus,
} from './engine.js';
import {
  DISABLED_FIELD, SOURCE_STATUS_FIELD, toggleSourceId, isSourceDisabled,
  recordSourceStatus,
} from './admin.js';

const CACHE_FIELD = 'marketCache';
const USED_FIELD = 'marketUsedCoupons';
const CLAIMED_FIELD = 'marketClaimedRewards';
const keyFor = (category) => (category ? `c:${category}` : 'all');
const emptyHidden = () => ({ invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 });

export function readMarketCache() {
  try { return getPrefs()[CACHE_FIELD] || {}; } catch { return {}; }
}

function writeMarketCache(key, entry) {
  try {
    setPrefs({ [CACHE_FIELD]: pruneCache({ ...readMarketCache(), [key]: entry }) });
  } catch {}
}

// Newest "last checked" time across all cached categories (for the Home status row).
export function newestCacheTime(cache = readMarketCache()) {
  const at = Object.values(cache || {}).map((e) => Date.parse(e?.at || '')).filter((n) => !Number.isNaN(n));
  return at.length ? new Date(Math.max(...at)).toISOString() : null;
}

// Tracks navigator.onLine so screens can say they are offline instead of failing silently.
export function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

// ---------- Disabled sources (Phase 11, admin dashboard) ----------
// Per-phone list of source ids the owner switched off, kept in the EXISTING device
// prefs key (family_budget_device_v1) as the `marketDisabledSources` field — the
// market adds NO new localStorage key (checked by market-ui.cjs). A toggle affects
// THIS PHONE ONLY; other phones in the family are untouched. Disabling a source
// means its offers never load on this phone until it is switched back on.
export function readDisabledSources() {
  try {
    const list = getPrefs()[DISABLED_FIELD];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

// Returns { disabled, isDisabled(id), toggle(id) }. Re-renders when the prefs change.
export function useDisabledSources() {
  const prefs = usePrefs();
  const disabled = Array.isArray(prefs[DISABLED_FIELD]) ? prefs[DISABLED_FIELD] : [];
  const toggle = useCallback((id) => setPrefs({ [DISABLED_FIELD]: toggleSourceId(disabled, id) }), [disabled]);
  return { disabled, isDisabled: (id) => isSourceDisabled(disabled, id), toggle };
}

// ---------- Per-source check status (Phase 11, admin dashboard) ----------
// Last check per source, kept in the EXISTING device prefs key as the
// `marketSourceStatus` field — { [sourceId]: { at, ok, error?, offers } }. Recorded
// by useMarketOffers after every load; the admin dashboard only reads it. No user
// data — only the pipeline's own check results.
export function readSourceStatus() {
  try {
    const s = getPrefs()[SOURCE_STATUS_FIELD];
    return s && typeof s === 'object' ? s : {};
  } catch { return {}; }
}

// Merges the per-source load results into the stored status; writes only when
// something actually changed, so a load with no configured sources writes nothing.
export function recordSourceStatusNow(results, now = Date.now()) {
  try {
    const prev = readSourceStatus();
    const next = recordSourceStatus(prev, results, now);
    if (next !== prev) setPrefs({ [SOURCE_STATUS_FIELD]: next });
  } catch {}
}

// Loads real offers for one section (or all).
// Returns { loading, refreshing, offers, configured, failed, offline, stale, lastCheckedAt,
// hidden, status, refresh }. `reload` is an opaque counter: bump it to fetch again.
// `refresh()` re-fetches and ignores cache freshness.
export function useMarketOffers({ category, reload = 0 } = {}) {
  const [seq, setSeq] = useState(0);
  const [state, setState] = useState({
    loading: true, refreshing: false, offers: [], configured: false, failed: 0,
    offline: false, stale: false, lastCheckedAt: null, hidden: emptyHidden(), status: 'loading',
  });
  const online = useOnline();
  // Per-phone disabled sources (Phase 11): a toggle refetches without them. The key is
  // in the effect deps so switching a source off/on reloads every Market screen.
  const prefs = usePrefs();
  const disabled = Array.isArray(prefs[DISABLED_FIELD]) ? prefs[DISABLED_FIELD] : [];
  const disabledKey = disabled.join(',');
  const refresh = useCallback(() => setSeq((s) => s + 1), []);
  const key = keyFor(category);

  useEffect(() => {
    let alive = true;
    const cached = readMarketCache()[key];
    const initial = resolveInitialCache({ cached, category });
    if (initial) {
      setState((s) => ({
        ...s,
        loading: false,
        offers: initial.offers,
        configured: initial.configured,
        failed: initial.failed,
        stale: initial.stale,
        lastCheckedAt: initial.lastCheckedAt,
        hidden: initial.hidden,
        status: deriveStatus({
          hasOffers: initial.offers.length > 0, hasCache: true, cacheFresh: !initial.stale,
          configured: initial.configured, failed: initial.failed, online: navigator.onLine, loading: false,
        }),
      }));
    }
    const go = async () => {
      if (!navigator.onLine && cached) {
        if (alive) setState((s) => ({ ...s, refreshing: false, offline: true, status: 'offline' }));
        return;
      }
      if (cached && alive) setState((s) => ({ ...s, refreshing: true }));
      let result = null;
      let error = null;
      try { result = await loadOffers({ category, disabled: readDisabledSources() }); } catch (e) { error = e; }
      if (!alive) return;
      // Record each source's last check for the admin dashboard (no-op when nothing
      // was configured — the write is skipped, so an empty market stays silent).
      if (result) recordSourceStatusNow(result.results);
      const resolved = resolveAfterFetch({ cached, result, error, online: navigator.onLine, category });
      if (resolved.shouldCache) writeMarketCache(key, buildCacheEntry(result));
      setState((s) => ({
        ...s,
        loading: false,
        refreshing: false,
        offers: resolved.offers,
        configured: result ? result.configured : s.configured,
        failed: resolved.failed,
        offline: resolved.status === 'offline',
        stale: resolved.stale,
        lastCheckedAt: resolved.lastCheckedAt,
        hidden: resolved.hidden,
        status: resolved.status,
      }));
    };
    go();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, reload, seq, online, disabledKey]);

  return { ...state, refresh };
}

// One real offer by id (loads all, then finds it — there is no per-offer endpoint yet).
// Same cache / offline / refresh behaviour as useMarketOffers, over the 'all' cache key.
export function useMarketDeal(id) {
  const [seq, setSeq] = useState(0);
  const [state, setState] = useState({
    loading: true, refreshing: false, offer: null, failed: 0,
    offline: false, stale: false, lastCheckedAt: null, status: 'loading',
  });
  const online = useOnline();
  const refresh = useCallback(() => setSeq((s) => s + 1), []);

  useEffect(() => {
    let alive = true;
    const cached = readMarketCache().all;
    const initial = resolveInitialCache({ cached });
    if (initial) {
      const offer = initial.offers.find((o) => o.id === id) || null;
      setState((s) => ({
        ...s, loading: false, offer, failed: initial.failed, stale: initial.stale,
        lastCheckedAt: initial.lastCheckedAt,
        status: deriveStatus({
          hasOffers: !!offer, hasCache: true, cacheFresh: !initial.stale,
          configured: initial.configured, failed: initial.failed, online: navigator.onLine, loading: false,
        }),
      }));
    }
    const go = async () => {
      if (!navigator.onLine && cached) {
        if (alive) setState((s) => ({ ...s, refreshing: false, offline: true, status: 'offline' }));
        return;
      }
      if (cached && alive) setState((s) => ({ ...s, refreshing: true }));
      let result = null;
      let error = null;
      try { result = await loadOffers({ disabled: readDisabledSources() }); } catch (e) { error = e; }
      if (!alive) return;
      if (result) recordSourceStatusNow(result.results);
      const resolved = resolveAfterFetch({ cached, result, error, online: navigator.onLine });
      if (resolved.shouldCache) writeMarketCache('all', buildCacheEntry(result));
      setState((s) => ({
        ...s,
        loading: false,
        refreshing: false,
        offer: resolved.offers.find((o) => o.id === id) || null,
        failed: resolved.failed,
        offline: resolved.status === 'offline',
        stale: resolved.stale,
        lastCheckedAt: resolved.lastCheckedAt,
        status: resolved.status,
      }));
    };
    go();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, seq, online]);

  return { ...state, refresh };
}

// ---------- "Used" coupons (Phase 4) ----------
// Per-phone record of coupons the user marked as used, kept in the EXISTING device prefs
// key (family_budget_device_v1) as the `marketUsedCoupons` field — the market adds NO new
// localStorage key (checked by market-ui.cjs). This is per-phone state, not budget data:
// it never touches the family store. Favorites stay session-only (Phase 2); "used" is
// the one coupon state the Phase 4 prompt persists per phone.
export function readUsedCoupons() {
  try {
    const list = getPrefs()[USED_FIELD];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

// Returns { used, isUsed(id), markUsed(id) }. Re-renders when the prefs change.
export function useUsedCoupons() {
  const prefs = usePrefs();
  const used = Array.isArray(prefs[USED_FIELD]) ? prefs[USED_FIELD] : [];
  const markUsed = useCallback((id) => setPrefs({ [USED_FIELD]: markCouponUsed(used, id) }), [used]);
  return { used, isUsed: (id) => isCouponUsed(used, id), markUsed };
}

// ---------- "Claimed" rewards (Phase 7) ----------
// Per-phone record of rewards the user claimed, kept in the EXISTING device prefs key
// (family_budget_device_v1) as the `marketClaimedRewards` field — the market adds NO new
// localStorage key (checked by market-ui.cjs). This is per-phone state, not budget data:
// it never touches the family store. Claiming a reward only marks it on this phone; the
// reward itself is redeemed at the merchant.
export function readClaimedRewards() {
  try {
    const list = getPrefs()[CLAIMED_FIELD];
    return Array.isArray(list) ? list : [];
  } catch { return []; }
}

// Returns { claimed, isClaimed(id), markClaimed(id), unmarkClaimed(id) }. Re-renders
// when the prefs change.
export function useClaimedRewards() {
  const prefs = usePrefs();
  const claimed = Array.isArray(prefs[CLAIMED_FIELD]) ? prefs[CLAIMED_FIELD] : [];
  const markClaimed = useCallback((id) => setPrefs({ [CLAIMED_FIELD]: markRewardClaimed(claimed, id) }), [claimed]);
  const unmarkClaimed = useCallback((id) => setPrefs({ [CLAIMED_FIELD]: unmarkRewardClaimed(claimed, id) }), [claimed]);
  return { claimed, isClaimed: (id) => isRewardClaimed(claimed, id), markClaimed, unmarkClaimed };
}

// Pure search/filter over already-visible offers. Only real offer fields are used:
//  - q: matches title or merchant (case-insensitive)
//  - section: one of the nine market sections
//  - productCategory: offers carry no product-category tag yet, so a chosen product category
//    honestly matches nothing (see docs/FAMILY_MARKET.md, phase 2 decisions)
//  - minPct: discount percent at or above the threshold
//  - minPriceCents / maxPriceCents: on the (fresh) price, in USD cents
//  - merchant: exact merchant name
export function filterOffers(offers, { q, section, productCategory, minPct, minPriceCents, maxPriceCents, merchant } = {}) {
  const list = Array.isArray(offers) ? offers : [];
  const query = (q || '').trim().toLowerCase();
  return list.filter((o) => {
    if (query && !`${o.title} ${o.merchant}`.toLowerCase().includes(query)) return false;
    if (section && o.category !== section) return false;
    if (productCategory) return false;
    if (minPct != null && (o.pctOff || 0) < minPct) return false;
    if (minPriceCents != null && (o.priceCents == null || o.priceCents < minPriceCents)) return false;
    if (maxPriceCents != null && (o.priceCents == null || o.priceCents > maxPriceCents)) return false;
    if (merchant && o.merchant !== merchant) return false;
    return true;
  });
}

export function merchantsOf(offers) {
  return [...new Set((Array.isArray(offers) ? offers : []).map((o) => o.merchant))].sort();
}

export { visibleOffers };
