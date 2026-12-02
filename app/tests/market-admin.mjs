// Family Market admin dashboard tests (Phase 11, owner sign-in since O-3). Pure logic: source toggle,
// per-source status, health, stats aggregation, insert validation + mapping,
// admin list actions, curated admin adapter (injected rpc, no network), deep link.
// Run: node app/tests/market-admin.mjs
import {
  toggleSourceId, isSourceDisabled, recordSourceStatus, sourceHealth,
  aggregateStats, buildInsertOffer, validateInsertOffer, mapOfferToInsertRow,
  applyAdminAction, INSERT_CATEGORIES, curatedAdminEnabled,
} from '../src/market/admin.js';
import {
  insertCuratedOffer, listAdminOffers, listReportedOffers, setOfferHidden, listAuditLog, OwnerAuthError,
  supabaseRpc,
} from '../src/market/curated.js';
import { parseMarketHash } from '../src/market/integration.js';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures++; console.log('FAIL:', name); } else console.log('ok:', name); };

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();

// ---------- source toggle: per phone, pure ----------
check('toggle adds an id that was not disabled', JSON.stringify(toggleSourceId([], 'curated')) === '["curated"]');
check('toggle removes an id that was disabled', toggleSourceId(['curated', 'amazon'], 'curated').length === 1);
check('toggle does not mutate the input list', (() => { const d = ['curated']; toggleSourceId(d, 'x'); return d.length === 1; })());
check('toggle on a non-array starts from empty', JSON.stringify(toggleSourceId(null, 'curated')) === '["curated"]');
check('isSourceDisabled reads the list', isSourceDisabled(['curated'], 'curated') && !isSourceDisabled(['curated'], 'amazon') && !isSourceDisabled(null, 'curated'));

// ---------- per-source check status ----------
const res = [
  { id: 'curated', ok: true, offers: [{ id: 'a' }, { id: 'b' }] },
  { id: 'amazon', ok: false, error: 'timeout' },
];
let st = recordSourceStatus({}, res, NOW);
check('status records the check time', st.curated.at === new Date(NOW).toISOString());
check('status records success + offer count', st.curated.ok === true && st.curated.offers === 2);
check('status records failure + error text', st.amazon.ok === false && st.amazon.error === 'timeout' && st.amazon.offers === 0);
check('status merge keeps sources that did not run this load', (() => {
  const next = recordSourceStatus(st, [{ id: 'curated', ok: true, offers: [] }], NOW + 1000);
  return next.amazon.error === 'timeout' && next.curated.offers === 0;
})());
check('status with no results returns the previous object unchanged', recordSourceStatus(st, [], NOW) === st);
check('status ignores entries without an id', recordSourceStatus({}, [{ ok: true }], NOW) === st || Object.keys(recordSourceStatus({}, [{ ok: true }], NOW)).length === 0);

// ---------- source health ----------
const fresh = { at: iso(-1), ok: true, offers: 3 };
check('health ok: configured, enabled, fresh successful check', sourceHealth({ configured: true, disabled: false, status: fresh }, NOW) === 'ok');
check('health not-configured beats everything', sourceHealth({ configured: false, disabled: true, status: fresh }, NOW) === 'not-configured');
check('health disabled beats a stale check', sourceHealth({ configured: true, disabled: true, status: { at: iso(-30), ok: true } }, NOW) === 'disabled');
check('health never: configured but never checked', sourceHealth({ configured: true, disabled: false, status: null }, NOW) === 'never');
check('health error: last check failed', sourceHealth({ configured: true, disabled: false, status: { at: iso(-1), ok: false, error: 'x' } }, NOW) === 'error');
check('health stale: last check over 24h old', sourceHealth({ configured: true, disabled: false, status: { at: iso(-25), ok: true } }, NOW) === 'stale');
check('health ok at exactly 24h (boundary is stale only past 24h)', sourceHealth({ configured: true, disabled: false, status: { at: iso(-24), ok: true } }, NOW) === 'ok');

// ---------- stats aggregation ----------
const stats = aggregateStats({
  offers: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
  hidden: { invalid: 1, expired: 2, stalePrice: 3, duplicate: 4, total: 10 },
  sourceStatuses: { curated: { at: iso(-2), ok: true, offers: 3 }, amazon: { at: iso(-1), ok: false, error: 'x', offers: 0 } },
  cache: { all: { at: iso(-3), offers: [] }, 'c:deals': { at: iso(-1), offers: [] } },
  now: NOW,
});
check('stats live count is the visible offer count', stats.live === 3);
check('stats hidden counters pass through', stats.hidden.invalid === 1 && stats.hidden.expired === 2 && stats.hidden.stalePrice === 3 && stats.hidden.duplicate === 4 && stats.hidden.total === 10);
check('stats per-source health lists every checked source', stats.perSource.length === 2 && stats.perSource.find((s) => s.id === 'curated').ok === true && stats.perSource.find((s) => s.id === 'amazon').ok === false);
check('stats last refresh is the newest cache time', stats.lastRefreshAt === iso(-1));
check('stats cache age is now minus newest cache time', stats.cacheAgeMs === 3600e3);
const emptyStats = aggregateStats({ offers: [], hidden: null, sourceStatuses: {}, cache: {}, now: NOW });
check('stats with nothing cached: age null, last refresh null, live 0',
  emptyStats.live === 0 && emptyStats.cacheAgeMs === null && emptyStats.lastRefreshAt === null && emptyStats.hidden.total === 0);

// ---------- insert: build + validate with the same engine rules ----------
const base = { title: 'Winter boots', merchant: 'Shoe Store', category: 'deals', url: 'https://shoe.example.com/boots', price: '49.99', listPrice: '99.99' };
let offer = buildInsertOffer(base, NOW);
check('insert builds a valid deal offer', validateInsertOffer(offer).ok);
check('insert sets fetchedAt to now and the curated source',
  offer.fetchedAt === new Date(NOW).toISOString() && offer.source.name === 'Curated' && offer.source.kind === 'curated');
check('insert converts dollars to cents', offer.priceCents === 4999 && offer.listPriceCents === 9999);
check('insert drops an empty price (no invented price)', buildInsertOffer({ ...base, price: '', listPrice: '' }, NOW).priceCents === undefined);
check('insert rejects a non-https link', !validateInsertOffer(buildInsertOffer({ ...base, url: 'http://x.example.com/a' }, NOW)).ok);
check('insert rejects a list price below the price', !validateInsertOffer(buildInsertOffer({ ...base, price: '99.99', listPrice: '49.99' }, NOW)).ok);
check('insert rejects a missing title', !validateInsertOffer(buildInsertOffer({ ...base, title: '' }, NOW)).ok);
check('insert coupon without a code is invalid', !validateInsertOffer(buildInsertOffer({ ...base, category: 'coupons', expiresAt: iso(100) }, NOW)).ok);
check('insert coupon with code + end date is valid',
  validateInsertOffer(buildInsertOffer({ ...base, category: 'coupons', code: 'SAVE10', expiresAt: iso(100) }, NOW)).ok);
check('insert flash sale without an end date is invalid', !validateInsertOffer(buildInsertOffer({ ...base, category: 'flash' }, NOW)).ok);
check('insert reward without a type/value is invalid', !validateInsertOffer(buildInsertOffer({ ...base, category: 'rewards', expiresAt: iso(100) }, NOW)).ok);
check('insert reward with type + value + end date is valid',
  validateInsertOffer(buildInsertOffer({ ...base, category: 'rewards', rewardType: 'cashback', rewardValue: '25', expiresAt: iso(100) }, NOW)).ok);
check('insert property area passes through when given', buildInsertOffer({ ...base, category: 'property', area: 'Algiers' }, NOW).area === 'Algiers');
check('amazon is not an insert category (an Amazon offer must come from Amazon)',
  !INSERT_CATEGORIES.includes('amazon') && INSERT_CATEGORIES.length === 8);

// ---------- insert row mapping ----------
const row = mapOfferToInsertRow(offer);
check('insert row drops the client placeholder id (the database generates the real one)', !('id' in row));
check('insert row keeps the offer fields', row.title === 'Winter boots' && row.merchant === 'Shoe Store' && row.url === 'https://shoe.example.com/boots' && row.priceCents === 4999);
check('insert row drops undefined fields so database defaults apply', !('code' in row) && !('expiresAt' in row));
check('insert row maps the progress pair through', (() => {
  const r = mapOfferToInsertRow({ ...offer, progress: { current: 40, target: 100 } });
  return r.progress.current === 40 && r.progress.target === 100;
})());

// ---------- admin list actions ----------
const list = [
  { id: 'a', title: 'A', hidden: false },
  { id: 'b', title: 'B', hidden: true },
];
check('hide marks one offer hidden', applyAdminAction(list, 'a', 'hide').find((o) => o.id === 'a').hidden === true);
check('approve clears the hidden flag', applyAdminAction(list, 'b', 'approve').find((o) => o.id === 'b').hidden === false);
check('action leaves other offers untouched', applyAdminAction(list, 'a', 'hide').find((o) => o.id === 'b').hidden === true);
check('action on an unknown id leaves the list unchanged', JSON.stringify(applyAdminAction(list, 'zz', 'hide')) === JSON.stringify(list));
check('unknown action leaves the list unchanged', JSON.stringify(applyAdminAction(list, 'a', 'delete')) === JSON.stringify(list));
check('action does not mutate the input list', (() => { applyAdminAction(list, 'a', 'hide'); return list[0].hidden === false; })());

// ---------- curated admin adapter (injected rpc, no network) ----------
const fakeRpc = (fn, args) => {
  if (fn === 'mk_insert') return Promise.resolve({ id: '11111111-1111-1111-1111-111111111111' });
  if (fn === 'mk_admin_offers') return Promise.resolve([
    { id: 'a', title: 'A', merchant: 'M', category: 'deals', hidden: false, reports: 0, created_at: iso(-2) },
    { id: 'b', title: 'B', merchant: 'M', category: 'coupons', hidden: true, reports: 3, created_at: iso(-5) },
  ]);
  if (fn === 'mk_reports') return Promise.resolve([
    { id: 'b', title: 'B', merchant: 'M', category: 'coupons', hidden: true, reports: 3, reasons: ['wrong price', 'expired'], created_at: iso(-5) },
  ]);
  if (fn === 'mk_set_hidden') return Promise.resolve({ ok: true, hidden: args.p_hidden });
  if (fn === 'mk_admin_audit') return Promise.resolve([
    { id: 3, at: iso(-1), email: 'owner@example.com', action: 'hide', offerId: 'a', detail: {} },
    { id: 2, at: iso(-2), email: 'owner@example.com', action: 'insert', offerId: 'a', detail: { title: 'A', merchant: 'M' } },
    { id: 1, at: iso(-3), email: '', action: 'owner_added', offerId: null, detail: { email: 'owner@example.com' } },
    { id: 0, at: iso(-4), email: 'x', action: 'drop_table', offerId: null, detail: {} },
  ]);
  throw new Error(`unexpected ${fn}`);
};
const TOKEN = 'header.payload.signature';
const rpc = (fn, args) => fakeRpc(fn, args);
const T = { token: TOKEN };
let inserted = await insertCuratedOffer(offer, { rpc, ...T });
check('insert returns the new offer id', inserted === '11111111-1111-1111-1111-111111111111');
let adminList = await listAdminOffers({ rpc, ...T });
check('admin list maps rows incl. hidden flag + report count', adminList.length === 2 && adminList[1].hidden === true && adminList[1].reports === 3);
check('admin list includes hidden offers (mk_offers would not)', adminList.some((o) => o.hidden));
let reports = await listReportedOffers({ rpc, ...T });
check('reports list maps rows incl. reasons', reports.length === 1 && reports[0].reports === 3 && reports[0].reasons.length === 2);
check('hide returns the new hidden state', (await setOfferHidden('a', true, { rpc, ...T })) === true);
check('approve (unhide) returns the new hidden state', (await setOfferHidden('b', false, { rpc, ...T })) === false);
let threw = false;
try { await insertCuratedOffer(offer, { rpc: async () => ({}), ...T }); } catch { threw = true; }
check('insert throws on a bad response (never pretends it worked)', threw);
threw = false;
try { await listAdminOffers({ rpc: async () => ({ nope: true }), ...T }); } catch { threw = true; }
check('admin list throws on a bad response', threw);
threw = false;
try { await setOfferHidden('a', true, { rpc: async () => ({ ok: false }), ...T }); } catch { threw = true; }
check('hide throws on a bad response', threw);

// ---------- owner sign-in (O-3) ----------
const seen = [];
const recRpc = (fn, args, opts) => { seen.push({ fn, args, opts }); return fakeRpc(fn, args); };
await insertCuratedOffer(offer, { rpc: recRpc, ...T });
await listAdminOffers({ rpc: recRpc, ...T });
await listReportedOffers({ rpc: recRpc, ...T });
await setOfferHidden('a', true, { rpc: recRpc, ...T });
await listAuditLog({ rpc: recRpc, ...T });
check('every admin RPC sends the signed-in token', seen.length === 5 && seen.every((c) => c.opts && c.opts.token === TOKEN));
check('no admin RPC sends an owner key any more', seen.every((c) => !('p_admin_key' in c.args)));
const insertRow = seen[0].args.p_offer;
check('insert row does not send verifiedAt / fetchedAt / source (the server sets them)',
  !('verifiedAt' in insertRow) && !('fetchedAt' in insertRow) && !('sourceName' in insertRow) && !('sourceKind' in insertRow));
for (const [name, call] of [
  ['insert', (r, o) => insertCuratedOffer(offer, { rpc: r, ...o })],
  ['admin list', (r, o) => listAdminOffers({ rpc: r, ...o })],
  ['reports list', (r, o) => listReportedOffers({ rpc: r, ...o })],
  ['hide', (r, o) => setOfferHidden('a', true, { rpc: r, ...o })],
  ['activity log', (r, o) => listAuditLog({ rpc: r, ...o })],
]) {
  let err = null;
  try { await call(async () => ({ error: 'not_allowed' }), T); } catch (e) { err = e; }
  check(`${name}: a signed-in non-owner raises OwnerAuthError(not_owner)`, err instanceof OwnerAuthError && err.reason === 'not_owner');
  err = null;
  let called = false;
  try { await call(async () => { called = true; return []; }, {}); } catch (e) { err = e; }
  check(`${name}: without a sign-in nothing is requested`, !called && err instanceof OwnerAuthError && err.reason === 'signed_out');
}
const audit = await listAuditLog({ rpc, ...T });
check('activity log keeps known actions only, newest first', audit.length === 3 && audit[0].action === 'hide' && audit[2].action === 'owner_added');
check('activity log maps the insert title and the added owner', audit[1].title === 'A' && audit[2].target === 'owner@example.com');

// supabaseRpc: the token goes in the Authorization header, a 401 means signed out.
const reqs = [];
const fakeFetch = (status, body) => async (url, init) => { reqs.push({ url, init }); return { ok: status < 400, status, json: async () => body }; };
await supabaseRpc('mk_admin_offers', {}, { fetchFn: fakeFetch(200, []), token: TOKEN });
check('supabaseRpc sends Authorization: Bearer <token>', reqs[0].init.headers.Authorization === `Bearer ${TOKEN}` && typeof reqs[0].init.headers.apikey === 'string');
await supabaseRpc('mk_offers', {}, fakeFetch(200, []));
check('supabaseRpc without a token sends no Authorization header (public feed)', !('Authorization' in reqs[1].init.headers));
let e401 = null;
try { await supabaseRpc('mk_admin_offers', {}, { fetchFn: fakeFetch(401, { message: 'JWT expired' }), token: TOKEN }); } catch (e) { e401 = e; }
check('supabaseRpc: a 401 with a token raises OwnerAuthError(signed_out)', e401 instanceof OwnerAuthError && e401.reason === 'signed_out');

// ---------- deep link: /market/admin ----------
check('deep link #/market/admin resolves to admin', parseMarketHash('#/market/admin').kind === 'admin');
check('admin link with extra segments falls back to home', parseMarketHash('#/market/admin/x').kind === 'home');

// ---------- adapter is off by default (no network without the flag) ----------
check('curated admin path is off by default', curatedAdminEnabled() === false);

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll market-admin checks passed');
process.exitCode = failures ? 1 : 0;
