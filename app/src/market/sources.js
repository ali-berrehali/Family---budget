// Where Family Market offers come from. Each source is a separate module entry so it can be added, tested or
// removed on its own. A source only runs when it is configured; with nothing configured the market is empty and
// says so. There is no built-in sample data.
//
// Phase 3: the ingestion pipeline. loadRawOffers() collects each configured source's raw offers with
// per-source isolation (a failing source never breaks the others); the engine (engine.js) then runs
// validation, lifecycle, dedupe and ranking over the merged list. loadOffers() is the Phase 1 API
// kept for compatibility: raw load + engine, same result shape plus the hidden-reason counters.
import { AFFILIATE } from './config.js';
import { validAmazonTag } from './offers.js';
import { runEngine } from './engine.js';
import { curatedSource } from './curated.js';

// Phase 1 has no live feeds yet. The curated Supabase source joins the registry in Phase 3
// but stays off (MK_CURATED_ENABLED is false) until the owner applies supabase/market_offers.sql
// to the live project and approves it. Later phases add, for example:
//   { id: 'amazon', configured: () => validAmazonTag(AFFILIATE.amazonTag) && <PA-API access>, load: async () => [...] }
export const SOURCES = [curatedSource];

export function sourceStatus(affiliate = AFFILIATE) {
  return {
    amazonTagSet: validAmazonTag(affiliate.amazonTag),
    liveSources: SOURCES.filter((s) => s.configured()).map((s) => s.id),
  };
}

// Raw per-source results, unfiltered: [{ id, ok, offers | error }]. The engine decides what is shown.
// `disabled` is the per-phone disabled-source list (Phase 11, admin dashboard): a
// disabled source is never loaded on this phone. It is passed in — sources.js reads
// no storage itself, so the data layer stays the only storage reader.
export async function loadRawOffers({ sources = SOURCES, disabled = [] } = {}) {
  const active = sources.filter((s) => s.configured() && !disabled.includes(s.id));
  const results = await Promise.allSettled(active.map((s) => s.load({})));
  return {
    configured: active.length > 0,
    results: active.map((s, i) => {
      const r = results[i];
      if (r.status === 'fulfilled' && Array.isArray(r.value)) return { id: s.id, ok: true, offers: r.value };
      return { id: s.id, ok: false, error: r.status === 'rejected' ? String(r.reason?.message || r.reason) : 'bad response' };
    }),
  };
}

// Loads every configured source, runs the engine, and returns what the screen may show.
// Shape: { configured, failed, offers, hidden, results }. `failed` counts sources that errored.
// `results` is the per-source detail (loadRawOffers shape) so the data layer can record
// each source's last check for the admin dashboard; `configured` counts sources that
// are configured AND not disabled on this phone.
export async function loadOffers({ category, now = Date.now(), sources = SOURCES, disabled = [] } = {}) {
  const raw = await loadRawOffers({ sources, disabled });
  const all = raw.results.flatMap((r) => (r.ok ? r.offers : []));
  const { offers, hidden } = runEngine(all, { category, now });
  return {
    configured: raw.configured,
    failed: raw.results.filter((r) => !r.ok).length,
    offers,
    hidden,
    results: raw.results,
  };
}
