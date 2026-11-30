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

// ---------- Admin path (Phase 11) ----------
// The managed insert / moderation path Phase 3 promised for the admin phase. These
// functions call the admin RPCs added to supabase/market_offers.sql (mk_insert,
// mk_admin_offers, mk_reports, mk_set_hidden) — SQL only, the migration is NOT
// applied, so nothing here runs until the owner applies it AND flips the flag.
// The dashboard gates every call on curatedAdminEnabled(); the functions themselves
// take an injected rpc so tests run them with a fake server and no network.
//
// Access model: every admin RPC needs the OWNER KEY (a long secret the owner sets in
// the Supabase SQL editor with mk_set_admin_key). The public anon key alone is refused
// ({error:'not_allowed'}). The dashboard keeps the owner key in memory only, for the
// current visit: it is never saved on the phone. It is not a login; see
// docs/MARKET_QA_SECURITY.md (O-3).
import { mapOfferToInsertRow } from './admin.js';

// The server answers {error:'not_allowed'} when the owner key is missing or wrong.
export class OwnerKeyError extends Error {
  constructor() { super('not_allowed'); this.name = 'OwnerKeyError'; }
}
const checkAllowed = (res) => {
  if (res && typeof res === 'object' && !Array.isArray(res) && res.error === 'not_allowed') throw new OwnerKeyError();
  return res;
};

// Insert one owner-entered offer. The offer must already pass the engine rules
// (validateInsertOffer in admin.js); the database CHECK constraints are the second
// gate. The server stores it HIDDEN; the owner approves it in the curated panel.
// Returns the new offer's id.
export async function insertCuratedOffer(offer, { rpc = supabaseRpc, adminKey = '' } = {}) {
  const row = mapOfferToInsertRow(offer);
  const res = checkAllowed(await rpc('mk_insert', { p_admin_key: adminKey, p_offer: row }));
  if (!res || typeof res !== 'object' || !res.id) throw new Error('Bad response from mk_insert');
  return res.id;
}

// All curated offers, visible AND hidden, for the admin panel (approve / hide).
// mk_offers only returns visible ones — the admin list needs the hidden ones too.
export async function listAdminOffers({ rpc = supabaseRpc, adminKey = '' } = {}) {
  const rows = checkAllowed(await rpc('mk_admin_offers', { p_admin_key: adminKey }));
  if (!Array.isArray(rows)) throw new Error('Bad response from mk_admin_offers');
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    merchant: r.merchant,
    category: r.category,
    hidden: r.hidden === true,
    reports: typeof r.reports === 'number' ? r.reports : 0,
    createdAt: r.created_at || null,
  }));
}

// Offers with at least one report, for the reports panel (review + hide / unhide).
export async function listReportedOffers({ rpc = supabaseRpc, adminKey = '' } = {}) {
  const rows = checkAllowed(await rpc('mk_reports', { p_admin_key: adminKey }));
  if (!Array.isArray(rows)) throw new Error('Bad response from mk_reports');
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    merchant: r.merchant,
    category: r.category,
    hidden: r.hidden === true,
    reports: typeof r.reports === 'number' ? r.reports : 0,
    reasons: Array.isArray(r.reasons) ? r.reasons : [],
    createdAt: r.created_at || null,
  }));
}

// Hide (hidden = true) or approve / unhide (hidden = false) one curated offer.
export async function setOfferHidden(id, hidden, { rpc = supabaseRpc, adminKey = '' } = {}) {
  const res = checkAllowed(await rpc('mk_set_hidden', { p_admin_key: adminKey, p_id: id, p_hidden: hidden === true }));
  if (!res || typeof res !== 'object' || res.ok !== true) throw new Error('Bad response from mk_set_hidden');
  return res.hidden === true;
}

// The one live instance. It joins SOURCES in sources.js but never runs while the flag is off.
export const curatedSource = createCuratedSource();
