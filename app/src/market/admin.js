// Family Market Admin Dashboard (Phase 11): pure helpers for the local owner tool.
// No React, no storage, no network — so the whole admin logic is unit testable.
//
// The dashboard is a LOCAL owner tool, not a remote admin panel: there is no user or
// role management in this app (none exists — it is not invented here), and a source
// toggle affects THIS PHONE ONLY (it is stored in the existing per-phone prefs key
// family_budget_device_v1, field marketDisabledSources — no new localStorage key).
// Per-source check status is stored the same way (field marketSourceStatus), recorded
// by the data layer after every load; the dashboard only reads it.
//
// The curated admin path (insert / approve / hide / reports) only runs when the
// curated adapter is enabled (MK_CURATED_ENABLED, see curated.js); while the
// migration is not applied the panels show an honest "not configured" state and make
// no network request. No fake data anywhere.
import { PRICE_MAX_AGE_HOURS, validateOffer } from './offers.js';
import { MK_CURATED_ENABLED } from './config.js';

export const DISABLED_FIELD = 'marketDisabledSources';
export const SOURCE_STATUS_FIELD = 'marketSourceStatus';

// The curated adapter is the only admin write/read path. Off by default; see curated.js.
export const curatedAdminEnabled = () => MK_CURATED_ENABLED === true;

// ---------- Source toggle (per phone) ----------
// `disabled` is the stored array of source ids. Pure toggle: returns a new array.
export function toggleSourceId(disabled, id) {
  const list = Array.isArray(disabled) ? disabled : [];
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

export const isSourceDisabled = (disabled, id) =>
  Array.isArray(disabled) && disabled.includes(id);

// ---------- Per-source check status ----------
// A status entry is { at, ok, error?, offers }: when the source was last checked, whether
// the check succeeded, and how many raw offers it returned. `results` is the per-source
// shape loadRawOffers returns: [{ id, ok, offers | error }]. Merged over the previous
// status — a source that did not run this load keeps its last entry.
export function recordSourceStatus(prev, results, now = Date.now()) {
  const next = { ...(prev || {}) };
  let changed = false;
  for (const r of Array.isArray(results) ? results : []) {
    if (!r || typeof r.id !== 'string') continue;
    next[r.id] = {
      at: new Date(now).toISOString(),
      ok: r.ok === true,
      error: r.ok ? undefined : String(r.error || 'error'),
      offers: r.ok && Array.isArray(r.offers) ? r.offers.length : 0,
    };
    changed = true;
  }
  return changed ? next : prev;
}

// One source's health for the dashboard, from its registry state + last check.
// Order matters: not configured and disabled are states, not failures.
export function sourceHealth({ configured, disabled, status } = {}, now = Date.now()) {
  if (!configured) return 'not-configured';
  if (disabled) return 'disabled';
  if (!status || typeof status.at !== 'string') return 'never';
  if (status.ok !== true) return 'error';
  const at = Date.parse(status.at);
  if (Number.isNaN(at)) return 'never';
  if (now - at > PRICE_MAX_AGE_HOURS * 3600e3) return 'stale';
  return 'ok';
}

// ---------- Stats aggregation ----------
// Pure derivation of what the Stats panel shows, from the engine output + source
// statuses + cache. `cache` is the marketCache map (readMarketCache); `now` is injectable
// for tests. Returns { live, hidden, perSource, cacheAgeMs, lastRefreshAt }.
// cacheAgeMs is null when nothing was ever cached; lastRefreshAt is the newest cache
// time (null when nothing was ever cached).
export function aggregateStats({ offers, hidden, sourceStatuses, cache, now = Date.now() } = {}) {
  const live = Array.isArray(offers) ? offers.length : 0;
  const h = hidden || {};
  const perSource = Object.entries(sourceStatuses || {}).map(([id, s]) => ({
    id,
    ok: s?.ok === true,
    offers: typeof s?.offers === 'number' ? s.offers : 0,
    at: typeof s?.at === 'string' ? s.at : null,
  }));
  const times = Object.values(cache || {})
    .map((e) => Date.parse(e?.at || ''))
    .filter((n) => !Number.isNaN(n));
  const lastRefreshAt = times.length ? new Date(Math.max(...times)).toISOString() : null;
  return {
    live,
    hidden: {
      invalid: h.invalid || 0,
      expired: h.expired || 0,
      stalePrice: h.stalePrice || 0,
      duplicate: h.duplicate || 0,
      total: h.total || 0,
    },
    perSource,
    cacheAgeMs: lastRefreshAt ? now - Date.parse(lastRefreshAt) : null,
    lastRefreshAt,
  };
}

// ---------- Owner insert (curated offers) ----------
// The form collects the same fields the engine validates. fetchedAt is the moment the
// owner enters the offer (the price was just checked by the owner); the source is
// always the curated source. The id is a client-side placeholder for validation only —
// the database generates the real id on insert (see mk_insert), so it is stripped by
// mapOfferToInsertRow. The 'amazon' category is not offered: an Amazon offer must come
// from Amazon (offers.js), and the curated source is not Amazon.
export const INSERT_CATEGORIES = Object.freeze([
  'deals', 'discounts', 'coupons', 'flash', 'affiliate', 'rewards', 'property', 'merchants',
]);

export function buildInsertOffer(form, now = Date.now()) {
  const dollarsToCents = (v) => {
    if (v === '' || v == null) return undefined;
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
  };
  const expiresAt = form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined;
  return {
    id: `new-${Math.random().toString(36).slice(2, 10)}`,
    category: form.category,
    title: String(form.title || '').trim(),
    merchant: String(form.merchant || '').trim(),
    url: String(form.url || '').trim(),
    source: { name: 'Curated', kind: 'curated' },
    fetchedAt: new Date(now).toISOString(),
    priceCents: dollarsToCents(form.price),
    listPriceCents: dollarsToCents(form.listPrice),
    code: form.code ? String(form.code).trim() : undefined,
    rewardType: form.rewardType || undefined,
    rewardValue: form.rewardValue === '' || form.rewardValue == null ? undefined : Number(form.rewardValue),
    area: form.area ? String(form.area).trim() : undefined,
    image: form.image ? String(form.image).trim() : undefined,
    expiresAt,
  };
}

// Same engine rules as every other offer — the insert form cannot smuggle in an
// invalid offer. Returns validateOffer's { ok, errors }.
export const validateInsertOffer = (offer) => validateOffer(offer);

// Offer object → the JSON row mk_insert expects. The client-side placeholder id is
// dropped (the database generates the real one); undefined fields are dropped so the
// database defaults apply (currency USD, source Curated/curated, fetched_at now).
export function mapOfferToInsertRow(offer) {
  const row = {
    title: offer.title,
    merchant: offer.merchant,
    category: offer.category,
    priceCents: offer.priceCents,
    listPriceCents: offer.listPriceCents,
    currency: 'USD',
    url: offer.url,
    image: offer.image,
    fetchedAt: offer.fetchedAt,
    expiresAt: offer.expiresAt,
    startsAt: offer.startsAt,
    code: offer.code,
    verifiedAt: offer.verifiedAt,
    rewardType: offer.rewardType,
    rewardValue: offer.rewardValue,
    progress: offer.progress,
    area: offer.area,
    sourceName: offer.source?.name,
    sourceKind: offer.source?.kind,
  };
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
}

// ---------- Admin list actions ----------
// Pure list update for the curated/reports panels: 'hide' marks the offer hidden,
// 'approve' clears the hidden flag (the offer becomes visible again). Unknown ids and
// unknown actions leave the list untouched; the input list is never mutated.
export function applyAdminAction(offers, id, action) {
  if (action !== 'hide' && action !== 'approve') return Array.isArray(offers) ? [...offers] : [];
  return (Array.isArray(offers) ? offers : []).map((o) =>
    o && o.id === id ? { ...o, hidden: action === 'hide' } : o,
  );
}
