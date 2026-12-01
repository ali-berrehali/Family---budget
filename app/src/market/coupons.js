// Family Market Coupons Engine (Phase 4). Pure functions over the Phase 3 engine's output —
// no React, no storage, no network — so the whole coupon lifecycle is unit testable.
//
// A coupon is an offer with category 'coupons' (Phase 1 offers.js rules: code 3–32
// alphanumerics/dashes, end date mandatory, named merchant, named source, price-check time,
// https only — a coupon with no code or no end date fails validation and is hidden by the
// engine). This module adds what is coupon-specific: verification status, expiring-soon,
// coupon ordering, grouping/filtering, and the per-phone "used" state.
//
// Verification is strict by design: "verified" means ONLY that the source confirmed the
// code works (verifiedAt) AND that confirmation is fresh (< 24h, same freshness rule as
// prices). A coupon that fails either condition is never shown as verified.
import { validateOffer, isLive, PRICE_MAX_AGE_HOURS } from './offers.js';

// A coupon ending within 48h gets the "ends soon" badge and the expiring-soon section.
export const EXPIRING_SOON_MS = 48 * 3600e3;
// At most 200 used-coupon ids are kept per phone (bounded, like the engine cache).
export const MAX_USED_COUPONS = 200;
export const COUPON_CODE_RE = /^[A-Za-z0-9-]{3,32}$/;

const time = (s) => (typeof s === 'string' && s ? Date.parse(s) : NaN);
const FRESH_MS = PRICE_MAX_AGE_HOURS * 3600e3;

// ---------- Verification status ----------
// 'verified' | 'unverified' | 'expired' | 'invalid'.
// verified = valid coupon + live + source confirmed the code works + confirmation fresh.
// Anything else is never badged verified. An invalid coupon never reaches the screen
// (the engine hides it); the state exists so callers can explain why.
export function couponStatus(o, now = Date.now()) {
  if (!o || typeof o !== 'object' || o.category !== 'coupons' || !validateOffer(o).ok) return 'invalid';
  if (!isLive(o, now)) return 'expired';
  const v = time(o.verifiedAt);
  if (!Number.isNaN(v) && now - v <= FRESH_MS && v <= now + 5 * 60e3) return 'verified';
  return 'unverified';
}

export const isCouponVerified = (o, now = Date.now()) => couponStatus(o, now) === 'verified';

// ---------- Expiring soon ----------
// Live coupon whose end date is within EXPIRING_SOON_MS. Expired coupons are not
// "expiring soon" — they are already hidden by the engine.
export function isExpiringSoon(o, now = Date.now()) {
  if (!o || typeof o !== 'object') return false;
  const end = time(o.expiresAt);
  return !Number.isNaN(end) && end > now && end - now <= EXPIRING_SOON_MS;
}

// Valid, live coupons ending within 48h, ending soonest first.
export function expiringSoonCoupons(offers, now = Date.now()) {
  return (Array.isArray(offers) ? offers : [])
    .filter((o) => o.category === 'coupons' && validateOffer(o).ok && isLive(o, now) && isExpiringSoon(o, now))
    .sort((a, b) => time(a.expiresAt) - time(b.expiresAt));
}

// ---------- Ordering ----------
// Coupons page order: ending soonest first, then biggest verified discount, then freshest
// price check, then id. Every valid coupon has an end date (validation requires it), so
// "no end date" cannot occur here — but a missing date still sorts last, never crashes.
export function compareCoupons(a, b, now = Date.now()) {
  const ea = time(a.expiresAt);
  const eb = time(b.expiresAt);
  const na = Number.isNaN(ea) ? Infinity : ea;
  const nb = Number.isNaN(eb) ? Infinity : eb;
  if (na !== nb) return na - nb;
  const pa = a.pctOff || 0;
  const pb = b.pctOff || 0;
  if (pa !== pb) return pb - pa;
  const fa = time(a.fetchedAt) || 0;
  const fb = time(b.fetchedAt) || 0;
  if (fa !== fb) return fb - fa;
  return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
}

export function sortCoupons(offers, now = Date.now()) {
  return [...(Array.isArray(offers) ? offers : [])].sort((a, b) => compareCoupons(a, b, now));
}

// ---------- Filtering (through the engine's output — no duplicated logic) ----------
// verifiedOnly: only coupons whose status is 'verified' (fresh confirmation).
// expiringSoon: only coupons ending within 48h.
// merchant: exact merchant name. q: matches title, merchant or code (case-insensitive).
export function filterCoupons(offers, { verifiedOnly, expiringSoon, merchant, q, now = Date.now() } = {}) {
  const list = Array.isArray(offers) ? offers : [];
  const query = (q || '').trim().toLowerCase();
  return list.filter((o) => {
    if (o.category !== 'coupons') return false;
    if (verifiedOnly && couponStatus(o, now) !== 'verified') return false;
    if (expiringSoon && !isExpiringSoon(o, now)) return false;
    if (merchant && o.merchant !== merchant) return false;
    if (query && !`${o.title} ${o.merchant} ${o.code || ''}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

// ---------- Grouping ----------
// Groups by merchant (alphabetical), each group's coupons in page order.
export function groupCouponsByMerchant(offers, now = Date.now()) {
  const groups = new Map();
  for (const o of sortCoupons(offers, now)) {
    const key = o.merchant || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([merchant, coupons]) => ({ merchant, coupons }));
}

// ---------- Expiry alert ----------
// Saved (favorited) coupons expiring within 48h — the in-app alert shown when the
// market opens. Favorites are session-only (Phase 2 decision), so this only ever lists
// coupons saved on this visit; persistence of saved deals is the planned Phase 5 work.
export function expiringFavorites(offers, favoriteIds, now = Date.now()) {
  const favs = new Set(Array.isArray(favoriteIds) ? favoriteIds : []);
  return expiringSoonCoupons((Array.isArray(offers) ? offers : []).filter((o) => favs.has(o.id)), now);
}

// ---------- "Used" state (per phone, inside the existing prefs key) ----------
// The list is a plain array of coupon ids, stored in the family_budget_device_v1 prefs
// key as the `marketUsedCoupons` field (data.js) — no new localStorage key. Pure helpers
// so the storage shape is testable without a browser.
export function isCouponUsed(usedIds, id) {
  return Array.isArray(usedIds) && usedIds.includes(id);
}

export function markCouponUsed(usedIds, id) {
  const list = (Array.isArray(usedIds) ? usedIds : []).filter((x) => x !== id);
  list.unshift(id);
  return list.slice(0, MAX_USED_COUPONS);
}

// ---------- Copy ----------
// One-tap copy of the code. Tries the Clipboard API first; falls back to a hidden
// textarea + execCommand when the API is unavailable or denied (older browsers, some
// WebViews). Returns a Promise<boolean>: true when the code reached the clipboard.
// Returns false (never throws) when there is no DOM at all.
export async function copyCouponCode(code) {
  const text = String(code || '');
  if (!text) return false;
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    if (typeof document === 'undefined') return false;
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch {
    return false;
  }
}
