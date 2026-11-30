// Curated-deals source (Phase 3): reads owner-curated offers from the Supabase project
// through the mk_offers RPC defined in supabase/market_offers.sql.
//
// The adapter is OFF by default (MK_CURATED_ENABLED is false): it makes no network request
// until the owner applies that migration to the live project AND flips the flag. Applying the
// migration needs the owner's explicit approval — see docs/FAMILY_MARKET.md, Phase 3.
// No secrets are stored here: the request uses the same public project URL and publishable
// key as family sync (src/sync/config.js); the database only answers through the RPC.
//
// The RPC function is injected so tests can run the adapter with a fake server and no network.
import { SUPABASE_URL, SUPABASE_KEY } from '../sync/config.js';
import { MK_CURATED_ENABLED } from './config.js';

// Same POST pattern as src/sync/sync.js rpc(): fetch errors are marked offline.
export async function supabaseRpc(fn, args, fetchFn = fetch) {
  let res;
  try {
    res = await fetchFn(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
  } catch {
    const e = new Error('No connection');
    e.offline = true;
    throw e;
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message || `Server error (${res.status})`);
  return body;
}

// One database row → one offer in the shape offers.js validates. Bad rows are passed through
// untouched; the engine's validateOffer drops them (and counts them as invalid).
export function mapRowToOffer(row) {
  if (!row || typeof row !== 'object') return row;
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    merchant: row.merchant,
    url: row.url,
    source: { name: row.source_name, kind: row.source_kind },
    fetchedAt: row.fetched_at,
    priceCents: row.price_cents,
    listPriceCents: row.list_price_cents,
    code: row.code,
    verifiedAt: row.verified_at,
    // Rewards (Phase 7): type + value + progress pair. A missing pair means the source
    // gave no progress data — the UI then shows no bar and no percentage (never invented).
    rewardType: row.reward_type || undefined,
    rewardValue: row.reward_value == null ? undefined : Number(row.reward_value),
    progress: row.progress_current != null && row.progress_target != null
      ? { current: Number(row.progress_current), target: Number(row.progress_target) }
      : undefined,
    // Property (Phase 8): area/location exactly as the source provided it. When the
    // row has none, no location is shown — never invented (see app/src/market/merchants.js).
    area: row.area || undefined,
    expiresAt: row.expires_at,
    startsAt: row.starts_at,
    productCategory: row.product_category || undefined,
  };
}

export function createCuratedSource({ rpc = supabaseRpc } = {}) {
  return {
    id: 'curated',
    // The flag gates the live instance; an explicitly injected rpc is an explicit
    // configuration (used by tests and later phases).
    configured: () => MK_CURATED_ENABLED === true || rpc !== supabaseRpc,
    load: async ({ category } = {}) => {
      const rows = await rpc('mk_offers', { p_category: category || null, p_limit: 100 });
      if (!Array.isArray(rows)) throw new Error('Bad response from mk_offers');
      return rows.map(mapRowToOffer);
    },
  };
}

// The one live instance. It joins SOURCES in sources.js but never runs while the flag is off.
export const curatedSource = createCuratedSource();
