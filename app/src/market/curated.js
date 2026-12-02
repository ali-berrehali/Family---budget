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
// The third argument is either a fetch function (tests) or { fetchFn, token }. With a
// token (the signed-in owner's access token, see ownerAuth.js) the request carries
// Authorization: Bearer <token>, which is how the database knows who is calling
// (auth.uid()). Without one only the public key is sent. A 401 (expired or bad token)
// raises OwnerAuthError so the dashboard can ask the owner to sign in again.
export async function supabaseRpc(fn, args, opts = fetch) {
  const { fetchFn = fetch, token = '' } = typeof opts === 'function' ? { fetchFn: opts } : (opts || {});
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetchFn(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(args),
    });
  } catch {
    const e = new Error('No connection');
    e.offline = true;
    throw e;
  }
  const body = await res.json().catch(() => null);
  if (token && res.status === 401) throw new OwnerAuthError('signed_out');
  if (!res.ok) throw new Error(body?.message || `Server error (${res.status})`);
  return body;
}

// One mk_offers row → one offer in the shape offers.js validates. mk_offers returns
// mk_public()'s camelCase shape (priceCents, fetchedAt, source: { name, kind },
// progress: { current, target }). The snake_case column names are accepted as a
// fallback only. (Fixed 2 Dec 2026: this used to read snake_case only, so every real
// row lost its price, time and source and validateOffer dropped it.) Bad rows are
// passed through; the engine's validateOffer drops them and counts them as invalid.
const pick = (row, camel, snake) => (row[camel] !== undefined ? row[camel] : row[snake]);
export function mapRowToOffer(row) {
  if (!row || typeof row !== 'object') return row;
  const src = row.source && typeof row.source === 'object' ? row.source : null;
  const rewardValue = pick(row, 'rewardValue', 'reward_value');
  const prog = row.progress && typeof row.progress === 'object'
    ? row.progress
    : (row.progress_current != null && row.progress_target != null
      ? { current: row.progress_current, target: row.progress_target } : null);
  const opt = (v) => (v == null ? undefined : v);
  return {
    id: row.id,
    category: row.category,
    title: row.title,
    merchant: row.merchant,
    url: row.url,
    image: opt(row.image) || undefined,
    source: src ? { name: src.name, kind: src.kind } : { name: row.source_name, kind: row.source_kind },
    fetchedAt: pick(row, 'fetchedAt', 'fetched_at'),
    priceCents: opt(pick(row, 'priceCents', 'price_cents')),
    listPriceCents: opt(pick(row, 'listPriceCents', 'list_price_cents')),
    code: opt(row.code),
    verifiedAt: opt(pick(row, 'verifiedAt', 'verified_at')),
    // Rewards (Phase 7): type + value + progress pair. A missing pair means the source
    // gave no progress data — the UI then shows no bar and no percentage (never invented).
    rewardType: pick(row, 'rewardType', 'reward_type') || undefined,
    rewardValue: rewardValue == null ? undefined : Number(rewardValue),
    progress: prog && prog.current != null && prog.target != null
      ? { current: Number(prog.current), target: Number(prog.target) }
      : undefined,
    // Property (Phase 8): area/location exactly as the source provided it. When the
    // row has none, no location is shown — never invented (see app/src/market/merchants.js).
    area: row.area || undefined,
    expiresAt: opt(pick(row, 'expiresAt', 'expires_at')),
    startsAt: opt(pick(row, 'startsAt', 'starts_at')),
    productCategory: pick(row, 'productCategory', 'product_category') || undefined,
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

// ---------- Admin path (Phase 11, owner sign-in since O-3) ----------
// The insert / moderation path for the owner dashboard. These call the admin RPCs in
// supabase/market_owner_auth.sql (mk_insert, mk_admin_offers, mk_reports,
// mk_set_hidden, mk_admin_audit). The dashboard gates every call on
// curatedAdminEnabled(); the functions take an injected rpc so tests run them with a
// fake server and no network.
//
// Access model: the owner signs in with an email code (ownerAuth.js) and every admin
// call carries that session's access token. The database checks the token's user
// against the market_owners allowlist. Not signed in → the RPCs are not even
// executable (anon has no grant); signed in but not an owner → {error:'not_allowed'}.
// The session lives in memory for this visit only; nothing is saved on the phone.
import { mapOfferToInsertRow } from './admin.js';

// Raised when the session is missing or expired (401), or the account is not on the
// owner allowlist ({error:'not_allowed'}). `reason` tells the two apart.
export class OwnerAuthError extends Error {
  constructor(reason = 'not_allowed') { super(reason); this.name = 'OwnerAuthError'; this.reason = reason; }
}
const checkAllowed = (res) => {
  if (res && typeof res === 'object' && !Array.isArray(res) && res.error === 'not_allowed') throw new OwnerAuthError('not_owner');
  return res;
};
const needToken = (token) => { if (!token) throw new OwnerAuthError('signed_out'); };

// Insert one owner-entered offer. The offer must already pass the engine rules
// (validateInsertOffer in admin.js); the database CHECK constraints are the second
// gate. The server stores it HIDDEN; the owner approves it in the curated panel.
// Returns the new offer's id.
export async function insertCuratedOffer(offer, { rpc = supabaseRpc, token = '' } = {}) {
  needToken(token);
  const row = mapOfferToInsertRow(offer);
  const res = checkAllowed(await rpc('mk_insert', { p_offer: row }, { token }));
  if (!res || typeof res !== 'object' || !res.id) throw new Error('Bad response from mk_insert');
  return res.id;
}

// All curated offers, visible AND hidden, for the admin panel (approve / hide).
// mk_offers only returns visible ones — the admin list needs the hidden ones too.
export async function listAdminOffers({ rpc = supabaseRpc, token = '' } = {}) {
  needToken(token);
  const rows = checkAllowed(await rpc('mk_admin_offers', {}, { token }));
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
export async function listReportedOffers({ rpc = supabaseRpc, token = '' } = {}) {
  needToken(token);
  const rows = checkAllowed(await rpc('mk_reports', {}, { token }));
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
export async function setOfferHidden(id, hidden, { rpc = supabaseRpc, token = '' } = {}) {
  needToken(token);
  const res = checkAllowed(await rpc('mk_set_hidden', { p_id: id, p_hidden: hidden === true }, { token }));
  if (!res || typeof res !== 'object' || res.ok !== true) throw new Error('Bad response from mk_set_hidden');
  return res.hidden === true;
}

// Newest audit-log entries (who did what, when) for the activity panel.
export const AUDIT_ACTIONS = Object.freeze(['insert', 'approve', 'hide', 'owner_added', 'owner_removed', 'denied']);
export async function listAuditLog({ rpc = supabaseRpc, token = '', limit = 50 } = {}) {
  needToken(token);
  const rows = checkAllowed(await rpc('mk_admin_audit', { p_limit: limit }, { token }));
  if (!Array.isArray(rows)) throw new Error('Bad response from mk_admin_audit');
  return rows
    .filter((r) => r && AUDIT_ACTIONS.includes(r.action))
    .map((r) => ({
      id: r.id,
      at: r.at || null,
      email: typeof r.email === 'string' ? r.email : '',
      action: r.action,
      offerId: r.offerId || null,
      title: r.detail && typeof r.detail.title === 'string' ? r.detail.title : '',
      target: r.detail && typeof r.detail.email === 'string' ? r.detail.email : '',
    }));
}

// The one live instance. It joins SOURCES in sources.js but never runs while the flag is off.
export const curatedSource = createCuratedSource();
