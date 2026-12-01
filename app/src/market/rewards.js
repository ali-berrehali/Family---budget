// Family Market Rewards Engine (Phase 7). Pure functions over the Phase 3 engine's output —
// no React, no storage, no network — so the whole reward lifecycle is unit testable.
//
// A reward is an offer with category 'rewards' (Phase 1 offers.js rules, extended in Phase 7:
// end date mandatory, named merchant, named source, price-check time, https only, plus a
// reward type — 'points' | 'cashback' | 'bonus' — and a real reward value > 0). A reward
// with no end date or no real value fails validation and is hidden by the engine.
//
// THE HONESTY RULE — no invented balances: the app NEVER shows a points balance or a cash
// balance it made up. `rewardProgress()` returns a progress value ONLY when the source
// itself provided a valid { current, target } pair (for example "40 of 100 points"). With
// no progress data from the source — or malformed progress data — it returns null, and the
// UI renders NO progress bar and NO percentage: the reward is shown as-is, with no progress.
// Progress is display-only data: a malformed progress pair never hides the reward itself.
//
// rewardValue is a plain number in the reward's own units, decided by its type:
//   points   → points (e.g. 100 = 100 points)
//   cashback → US dollars (e.g. 5 = $5 cashback)
//   bonus    → bonus units (e.g. 10 = 10 bonus)
// It is never a price and never mixed with priceCents.
import { validateOffer, isLive } from './offers.js';

// A reward ending within 48h gets the "ends soon" badge and the expiring-soon section
// (same 48h rule as coupons, Phase 4).
export const REWARD_EXPIRING_SOON_MS = 48 * 3600e3;
// At most 200 claimed-reward ids are kept per phone (bounded, like the engine cache).
export const MAX_CLAIMED_REWARDS = 200;
export const REWARD_TYPES = Object.freeze(['points', 'cashback', 'bonus']);

const time = (s) => (typeof s === 'string' && s ? Date.parse(s) : NaN);
const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

// ---------- Status ----------
// 'active' | 'expired' | 'invalid'. An invalid reward never reaches the screen (the
// engine hides it); the state exists so callers can explain why.
export function rewardStatus(o, now = Date.now()) {
  if (!o || typeof o !== 'object' || o.category !== 'rewards' || !validateOffer(o).ok) return 'invalid';
  if (!isLive(o, now)) return 'expired';
  return 'active';
}

// ---------- Progress (source data only — never invented) ----------
// Returns { current, target, pct } or null. Valid only when the source provided a real
// { current, target } pair: both finite numbers, target > 0, 0 <= current <= target.
// Anything else — absent, partial, non-numeric, negative, current above target — is
// treated as "no progress data": null, so no bar and no percentage is ever rendered.
export function rewardProgress(o) {
  const p = o?.progress;
  if (!p || typeof p !== 'object') return null;
  if (!isNum(p.current) || !isNum(p.target)) return null;
  if (p.target <= 0 || p.current < 0 || p.current > p.target) return null;
  return { current: p.current, target: p.target, pct: Math.floor((p.current / p.target) * 100) };
}

export const hasRewardProgress = (o) => rewardProgress(o) !== null;

// ---------- Expiring soon ----------
// Live reward whose end date is within REWARD_EXPIRING_SOON_MS. Expired rewards are not
// "expiring soon" — they are already hidden by the engine.
export function isRewardExpiringSoon(o, now = Date.now()) {
  if (!o || typeof o !== 'object') return false;
  const end = time(o.expiresAt);
  return !Number.isNaN(end) && end > now && end - now <= REWARD_EXPIRING_SOON_MS;
}

// Valid, live rewards ending within 48h, ending soonest first.
export function expiringSoonRewards(offers, now = Date.now()) {
  return (Array.isArray(offers) ? offers : [])
    .filter((o) => o.category === 'rewards' && validateOffer(o).ok && isLive(o, now) && isRewardExpiringSoon(o, now))
    .sort((a, b) => time(a.expiresAt) - time(b.expiresAt));
}

// ---------- Ordering ----------
// Rewards page order: ending soonest first, then biggest value, then freshest check,
// then id. Every valid reward has an end date (validation requires it), so "no end
// date" cannot occur here — but a missing date still sorts last, never crashes.
export function compareRewards(a, b, now = Date.now()) {
  const ea = time(a.expiresAt);
  const eb = time(b.expiresAt);
  const na = Number.isNaN(ea) ? Infinity : ea;
  const nb = Number.isNaN(eb) ? Infinity : eb;
  if (na !== nb) return na - nb;
  const va = a.rewardValue || 0;
  const vb = b.rewardValue || 0;
  if (va !== vb) return vb - va;
  const fa = time(a.fetchedAt) || 0;
  const fb = time(b.fetchedAt) || 0;
  if (fa !== fb) return fb - fa;
  return String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0;
}

export function sortRewards(offers, now = Date.now()) {
  return [...(Array.isArray(offers) ? offers : [])].sort((a, b) => compareRewards(a, b, now));
}

// ---------- Filtering (through the engine's output — no duplicated logic) ----------
// expiringSoon: only rewards ending within 48h.
// merchant: exact merchant name. type: one of REWARD_TYPES.
// claimed / claimedIds: claimed means the id is in the per-phone claimed list; unclaimed
// means it is not. q: matches title, merchant or code (case-insensitive).
export function filterRewards(offers, { expiringSoon, merchant, type, claimed, claimedIds, q, now = Date.now() } = {}) {
  const list = Array.isArray(offers) ? offers : [];
  const query = (q || '').trim().toLowerCase();
  const claimedSet = new Set(Array.isArray(claimedIds) ? claimedIds : []);
  return list.filter((o) => {
    if (o.category !== 'rewards') return false;
    if (expiringSoon && !isRewardExpiringSoon(o, now)) return false;
    if (merchant && o.merchant !== merchant) return false;
    if (type && o.rewardType !== type) return false;
    if (claimed === true && !claimedSet.has(o.id)) return false;
    if (claimed === false && claimedSet.has(o.id)) return false;
    if (query && !`${o.title} ${o.merchant} ${o.code || ''}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

// ---------- Grouping ----------
// Groups by merchant (alphabetical), each group's rewards in page order.
export function groupRewardsByMerchant(offers, now = Date.now()) {
  const groups = new Map();
  for (const o of sortRewards(offers, now)) {
    const key = o.merchant || '';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([merchant, rewards]) => ({ merchant, rewards }));
}

// ---------- "Claimed" state (per phone, inside the existing prefs key) ----------
// The list is a plain array of reward ids, stored in the family_budget_device_v1 prefs
// key as the `marketClaimedRewards` field (data.js) — no new localStorage key. Pure
// helpers so the storage shape is testable without a browser.
export function isRewardClaimed(claimedIds, id) {
  return Array.isArray(claimedIds) && claimedIds.includes(id);
}

export function markRewardClaimed(claimedIds, id) {
  const list = (Array.isArray(claimedIds) ? claimedIds : []).filter((x) => x !== id);
  list.unshift(id);
  return list.slice(0, MAX_CLAIMED_REWARDS);
}

export function unmarkRewardClaimed(claimedIds, id) {
  return (Array.isArray(claimedIds) ? claimedIds : []).filter((x) => x !== id);
}
