// Where Family Market offers come from. Each source is a separate module entry so it can be added, tested or
// removed on its own. A source only runs when it is configured; with nothing configured the market is empty and
// says so. There is no built-in sample data.
import { AFFILIATE } from './config.js';
import { validAmazonTag, visibleOffers } from './offers.js';

// Phase 1 has no live feeds yet. Later phases add, for example:
//   { id: 'amazon', configured: () => validAmazonTag(AFFILIATE.amazonTag) && <PA-API access>, load: async () => [...] }
//   { id: 'merchants', configured: () => true, load: () => rpc('mk_offers') }   // Supabase, same project
export const SOURCES = [];

export function sourceStatus(affiliate = AFFILIATE) {
  return {
    amazonTagSet: validAmazonTag(affiliate.amazonTag),
    liveSources: SOURCES.filter((s) => s.configured()).map((s) => s.id),
  };
}

// Loads every configured source. A failing source never breaks the others or the rest of the app.
export async function loadOffers({ category, now = Date.now(), sources = SOURCES } = {}) {
  const active = sources.filter((s) => s.configured());
  const results = await Promise.allSettled(active.map((s) => s.load({ category })));
  const offers = results.flatMap((r) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : []));
  return {
    configured: active.length > 0,
    failed: results.filter((r) => r.status === 'rejected').length,
    offers: visibleOffers(offers, { category, now }),
  };
}
