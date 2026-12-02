// Family Market engine tests (Phase 3). Pure logic: ingest, filter, rank, cache, expiry,
// curated adapter, display-state decisions. Run: node app/tests/market-engine.mjs
import { validateOffer, displayOffer } from '../src/market/offers.js';
import {
  CACHE_TTL_MS, MAX_CACHE_ENTRIES, MAX_CACHE_OFFERS, HOT_MIN_PCT,
  normalizeUrl, offerIdentity, dedupeOffers, compareOffers, rankOffers,
  bestDeals, hotDeals, runEngine, isCacheFresh, buildCacheEntry, pruneCache,
  deriveStatus, resolveInitialCache, resolveAfterFetch,
} from '../src/market/engine.js';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures++; console.log('FAIL:', name); } else console.log('ok:', name); };

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const base = {
  id: 'o1', category: 'deals', title: 'Cast iron pan', merchant: 'Kitchen Co',
  url: 'https://shop.example.com/pan', priceCents: 1500, listPriceCents: 2000,
  fetchedAt: iso(-1), source: { name: 'Curated', kind: 'curated' },
};
// Ranking/dedupe work on display-shaped offers (pctOff computed by displayOffer),
// exactly as runEngine feeds them.
const shown = (o) => displayOffer(o, NOW);

// ---------- normalizeUrl / identity / dedupe ----------
check('normalizeUrl strips tracking params, hash, trailing slash, lowercases',
  normalizeUrl('https://Shop.Example.com/Pan/?utm_source=x&fbclid=abc&color=red#top') === 'https://shop.example.com/pan?color=red');
check('normalizeUrl sorts remaining params',
  normalizeUrl('https://a.com/x?b=2&a=1') === 'https://a.com/x?a=1&b=2');
check('normalizeUrl keeps the tag param out (affiliate tags are added later, never used as identity)',
  normalizeUrl('https://www.amazon.com/dp/B1?tag=x-20') === 'https://www.amazon.com/dp/b1');
check('same offer under different tracking links is one identity',
  offerIdentity({ ...base, url: 'https://shop.example.com/pan?utm_campaign=nov' }) === offerIdentity(base));
check('same URL, different merchant is a different offer',
  offerIdentity(base) !== offerIdentity({ ...base, merchant: 'Other Store' }));

const dupeA = shown({ ...base, id: 'a', fetchedAt: iso(-5), priceCents: 1600, listPriceCents: 2000 }); // 20%
const dupeB = shown({ ...base, id: 'b', url: 'https://shop.example.com/pan?utm_source=x', fetchedAt: iso(-1), priceCents: 1500, listPriceCents: 2000 }); // 25%, fresher
const deduped = dedupeOffers([dupeA, dupeB, { ...base, id: 'c', merchant: 'Other Store' }], { now: NOW });
check('duplicates merge to one, freshest check wins', deduped.offers.length === 2 && deduped.offers.find((o) => o.merchant === 'Kitchen Co').id === 'b');
check('dedupe reports how many duplicates it merged', deduped.duplicates === 1);
const dupeOld = shown({ ...dupeA, id: 'old', fetchedAt: iso(-2) });
const dupeNewCheap = shown({ ...dupeB, id: 'new', fetchedAt: iso(-2), priceCents: 1900, listPriceCents: 2000 }); // 5%
check('freshness tie: bigger discount wins', dedupeOffers([dupeOld, dupeNewCheap], { now: NOW }).offers[0].id === 'old');
const dupeSoon = shown({ ...dupeOld, id: 'soon', expiresAt: iso(2) });
const dupeLate = shown({ ...dupeOld, id: 'late', expiresAt: iso(20) });
check('discount + freshness tie: ending soonest wins', dedupeOffers([dupeLate, dupeSoon], { now: NOW }).offers[0].id === 'soon');

// ---------- ranking ----------
const r1 = shown({ ...base, id: 'r1', url: 'https://shop.example.com/a', priceCents: 1000, listPriceCents: 2000, fetchedAt: iso(-10) }); // 50%
const r2 = shown({ ...base, id: 'r2', url: 'https://shop.example.com/b', priceCents: 1500, listPriceCents: 2000, fetchedAt: iso(-1) }); // 25%
const r3 = shown({ ...base, id: 'r3', url: 'https://shop.example.com/c', priceCents: 1800, listPriceCents: 2000, fetchedAt: iso(-1), expiresAt: iso(2) }); // 10%, ends soon
const ranked = rankOffers([r3, r2, r1]);
check('rank: biggest verified discount first', ranked.map((o) => o.id).join() === 'r1,r2,r3');
const tieA = shown({ ...base, id: 'ta', priceCents: 1500, listPriceCents: 2000, fetchedAt: iso(-5) });
const tieB = shown({ ...base, id: 'tb', priceCents: 1500, listPriceCents: 2000, fetchedAt: iso(-1) });
check('rank tie on discount: freshest check first', rankOffers([tieA, tieB])[0].id === 'tb');
const tieC = shown({ ...tieB, id: 'tc', expiresAt: iso(48) });
const tieD = shown({ ...tieB, id: 'td', expiresAt: iso(3) });
check('rank tie on discount + freshness: ending soonest first', rankOffers([tieC, tieD])[0].id === 'td');
check('compareOffers is deterministic (same input, same order)', compareOffers(tieC, tieD) === compareOffers(tieC, tieD));
check('bestDeals keeps only the deals category', bestDeals([shown({ ...base, category: 'coupons' }), shown(base)]).length === 1);
check(`hotDeals keeps only verified discounts >= ${HOT_MIN_PCT}%`,
  hotDeals([shown({ ...base, id: 'h19', priceCents: 1620, listPriceCents: 2000 }), shown({ ...base, id: 'h20', priceCents: 1600, listPriceCents: 2000 }), shown({ ...base, id: 'h50', priceCents: 1000, listPriceCents: 2000 })]).map((o) => o.id).join() === 'h50,h20');
check('hotDeals is ranked, not just filtered', hotDeals([shown({ ...base, id: 'h20', priceCents: 1600, listPriceCents: 2000 }), shown({ ...base, id: 'h50', priceCents: 1000, listPriceCents: 2000 })])[0].id === 'h50');

// ---------- runEngine: ingest -> validate -> display -> expire ----------
const mixed = [
  base,
  { ...base, id: 'bad', source: { name: '', kind: 'curated' } }, // invalid: unnamed source
  { ...base, id: 'exp', expiresAt: iso(-1) }, // expired
  { ...base, id: 'future', startsAt: iso(2) }, // not started yet
  { ...base, id: 'stale', url: 'https://shop.example.com/kettle', fetchedAt: iso(-25) }, // stale price: offer stays, price hidden
  { ...base, id: 'dupe', url: 'https://shop.example.com/pan?gclid=zz', fetchedAt: iso(-3) }, // duplicate of base, older check loses
];
const run = runEngine(mixed, { now: NOW });
check('runEngine shows live valid offers only (base + stale-priced one)', run.offers.map((o) => o.id).sort().join() === 'o1,stale');
check('runEngine counts hidden reasons separately', run.hidden.invalid === 1 && run.hidden.expired === 2 && run.hidden.stalePrice === 1 && run.hidden.duplicate === 1);
check('runEngine hidden.total counts offers that never reached the screen (stale price is shown, not hidden)', run.hidden.total === 4);
check('stale-priced offer stays on screen without a price', run.offers.find((o) => o.id === 'stale').priceCents === null);
check('runEngine category filter', runEngine(mixed, { category: 'coupons', now: NOW }).offers.length === 0);
check('runEngine ranks the visible set', runEngine([r3, r2, r1], { now: NOW }).offers.map((o) => o.id).join() === 'r1,r2,r3');
check('runEngine on bad input returns empty, not a throw', runEngine(null, { now: NOW }).offers.length === 0 && runEngine('nope', { now: NOW }).hidden.total === 0);

// ---------- cache ----------
check('cache TTL is 24h (matches PRICE_MAX_AGE_HOURS)', CACHE_TTL_MS === 24 * 3600e3);
const entry = buildCacheEntry({ offers: [base], configured: true, failed: 0, hidden: { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 } }, NOW);
check('buildCacheEntry keeps the shape the hooks expect', entry.at === new Date(NOW).toISOString() && entry.offers.length === 1 && entry.configured === true);
check('buildCacheEntry caps offers at 100 per category', buildCacheEntry({ offers: Array.from({ length: 150 }, (_, i) => ({ ...base, id: `x${i}` })) }, NOW).offers.length === MAX_CACHE_OFFERS);
check('isCacheFresh: fresh inside 24h', isCacheFresh(entry, NOW + 23 * 3600e3) === true);
check('isCacheFresh: stale after 24h', isCacheFresh(entry, NOW + 25 * 3600e3) === false);
check('isCacheFresh: no cache is not fresh', isCacheFresh(null, NOW) === false);
const many = {};
for (let i = 0; i < MAX_CACHE_ENTRIES + 3; i++) many[`k${i}`] = { at: new Date(NOW - i * 1000).toISOString(), offers: [base], hidden: { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 }, configured: true, failed: 0 };
const pruned = pruneCache(many);
check('pruneCache keeps at most 8 categories (newest)', Object.keys(pruned).length === MAX_CACHE_ENTRIES && pruned.k0 && !pruned.k10);

// ---------- deriveStatus ----------
const S = (o) => deriveStatus({ hasOffers: false, hasCache: false, cacheFresh: true, configured: false, failed: 0, online: true, loading: false, ...o });
check('status: loading when nothing yet', S({ loading: true }) === 'loading');
check('status: empty when nothing configured and nothing saved', S({}) === 'empty');
check('status: offline is NEVER shown when nothing is configured (no misleading banner)', S({ online: false }) === 'empty');
check('status: offline with saved deals', S({ online: false, hasOffers: true }) === 'offline');
check('status: offline with nothing saved but a source configured', S({ online: false, configured: true }) === 'offline');
check('status: error when sources failed and nothing to show', S({ failed: 1, configured: true }) === 'error');
check('status: error even with saved deals (the refresh failed)', S({ failed: 1, hasOffers: true, configured: true }) === 'error');
check('status: ready with fresh deals', S({ hasOffers: true }) === 'ready');
check('status: stale when the cache is old', S({ hasOffers: true, cacheFresh: false }) === 'stale');

// ---------- resolveInitialCache / resolveAfterFetch ----------
const cached = buildCacheEntry({ offers: [base, { ...base, id: 'gone', expiresAt: iso(-1) }], configured: true, failed: 0, hidden: { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 } }, NOW - 3600e3);
check('resolveInitialCache: null with no cache', resolveInitialCache({ cached: null }) === null);
const init = resolveInitialCache({ cached, category: 'deals', now: NOW });
check('resolveInitialCache: expired cached offer is hidden right away', init.offers.map((o) => o.id).join() === 'o1' && init.hidden.expired === 1);
check('resolveInitialCache: fresh cache is not stale', init.stale === false);
check('resolveInitialCache: old cache is stale', resolveInitialCache({ cached: buildCacheEntry({ offers: [base] }, NOW - 25 * 3600e3), now: NOW }).stale === true);

const afterErr = resolveAfterFetch({ cached, error: new Error('down'), online: true, category: 'deals', now: NOW });
check('resolveAfterFetch: failed fetch keeps the saved deals', afterErr.offers.map((o) => o.id).join() === 'o1' && afterErr.shouldCache === false && afterErr.failed === 1);
check('resolveAfterFetch: failed fetch with no cache shows nothing', resolveAfterFetch({ cached: null, error: new Error('down'), online: true, now: NOW }).offers.length === 0);
const afterTotalFail = resolveAfterFetch({ cached, result: { configured: true, failed: 1, offers: [], hidden: { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 } }, online: true, category: 'deals', now: NOW });
check('resolveAfterFetch: total source failure keeps saved deals, does not overwrite cache', afterTotalFail.offers.length === 1 && afterTotalFail.shouldCache === false);
const afterOk = resolveAfterFetch({ cached, result: { configured: true, failed: 0, offers: [r1], hidden: { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 } }, online: true, category: 'deals', now: NOW });
check('resolveAfterFetch: success replaces with fresh offers and caches', afterOk.offers[0].id === 'r1' && afterOk.shouldCache === true && afterOk.lastCheckedAt === new Date(NOW).toISOString());
const afterUnconfigured = resolveAfterFetch({ cached: null, result: { configured: false, failed: 0, offers: [], hidden: { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 } }, online: true, now: NOW });
check('resolveAfterFetch: nothing configured means nothing to cache (no fabricated last-checked time)', afterUnconfigured.shouldCache === false);
const afterPartial = resolveAfterFetch({ cached: null, result: { configured: true, failed: 1, offers: [r1], hidden: { invalid: 0, expired: 0, stalePrice: 0, duplicate: 0, total: 0 } }, online: true, now: NOW });
check('resolveAfterFetch: partial failure still shows the offers that loaded', afterPartial.offers.length === 1 && afterPartial.failed === 1 && afterPartial.status === 'error');

// ---------- curated adapter + source isolation (Node fallback for Vite-style imports) ----------
const { curatedSource, createCuratedSource, mapRowToOffer, supabaseRpc } = await import('../src/market/curated.js').catch(async () => {
  const fs = await import('fs'); const path = await import('path'); const os = await import('os'); const url = await import('url');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-engine-'));
  const marketSrc = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../src/market');
  const syncSrc = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../src/sync');
  fs.mkdirSync(path.join(dir, 'sync'), { recursive: true });
  for (const f of ['config.js', 'offers.js', 'engine.js', 'sources.js', 'curated.js'])
    fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(marketSrc, f), 'utf8')
      .replace(/from '\.\/(\w+)'/g, "from './$1.js'")
      .replace(/from '\.\.\/sync\/(\w+)'/g, "from '../sync/$1.js'"));
  fs.writeFileSync(path.join(dir, 'sync', 'config.js'), fs.readFileSync(path.join(syncSrc, 'config.js'), 'utf8'));
  return import(url.pathToFileURL(path.join(dir, 'curated.js')).href);
});
const { loadRawOffers, loadOffers } = await import('../src/market/sources.js').catch(async () => {
  const fs = await import('fs'); const path = await import('path'); const os = await import('os'); const url = await import('url');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-engine2-'));
  const marketSrc = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../src/market');
  const syncSrc = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../src/sync');
  fs.mkdirSync(path.join(dir, 'sync'), { recursive: true });
  for (const f of ['config.js', 'offers.js', 'engine.js', 'sources.js', 'curated.js'])
    fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(marketSrc, f), 'utf8')
      .replace(/from '\.\/(\w+)'/g, "from './$1.js'")
      .replace(/from '\.\.\/sync\/(\w+)'/g, "from '../sync/$1.js'"));
  fs.writeFileSync(path.join(dir, 'sync', 'config.js'), fs.readFileSync(path.join(syncSrc, 'config.js'), 'utf8'));
  return import(url.pathToFileURL(path.join(dir, 'sources.js')).href);
});

check('curated source is OFF by default (migration not applied yet)', curatedSource.configured() === false);
const fakeRpc = async () => ([
  { id: 'db1', title: 'Kettle', merchant: 'Home Store', category: 'deals', price_cents: 900, list_price_cents: 1200, url: 'https://home.example.com/kettle', fetched_at: iso(-1), expires_at: null, starts_at: null, code: null, source_name: 'Curated', source_kind: 'curated' },
  { id: 'db2', title: '', merchant: 'No Name', category: 'deals', price_cents: 1, list_price_cents: 2, url: 'https://x.example.com/', fetched_at: iso(-1), expires_at: null, starts_at: null, code: null, source_name: 'Curated', source_kind: 'curated' },
]);
const testSource = createCuratedSource({ rpc: fakeRpc });
check('curated source with a fake rpc reports configured', testSource.configured() === true);
const loaded = await testSource.load();
check('curated adapter maps DB rows to the offer shape', loaded[0].id === 'db1' && loaded[0].title === 'Kettle' && loaded[0].source.kind === 'curated' && loaded[0].fetchedAt === iso(-1) && loaded[0].priceCents === 900);
check('bad DB row passes through for validateOffer to drop (adapter never invents data)', validateOffer(loaded[1]).ok === false);
const viaEngine = await loadOffers({ now: NOW, sources: [testSource] });
check('loadOffers runs the curated rows through the engine (bad row dropped)', viaEngine.offers.map((o) => o.id).join() === 'db1' && viaEngine.configured === true);
// The live mk_offers returns mk_public()'s camelCase shape (supabase/market_offers.sql).
// Regression (2 Dec 2026): the adapter read snake_case only, so every real offer lost
// its price, time and source and was dropped as invalid.
const livePublicRow = {
  id: '5b1e1a52-6d0e-4b77-9d6f-0c1b2a3d4e5f', title: 'Winter jackets', merchant: 'Coat Shop', category: 'deals',
  priceCents: 4999, listPriceCents: 7999, currency: 'USD', url: 'https://coats.example.com/sale', image: '',
  fetchedAt: iso(-1), expiresAt: null, startsAt: null, code: null, verifiedAt: null,
  rewardType: null, rewardValue: null, progress: null, area: null,
  source: { name: 'Curated', kind: 'curated' },
};
const liveRewardRow = { ...livePublicRow, id: 'r1', title: 'Coat Club points', url: 'https://coats.example.com/club', category: 'rewards', priceCents: null, listPriceCents: null,
  expiresAt: iso(48), rewardType: 'points', rewardValue: 500, progress: { current: 40, target: 100 } };
const liveSource = createCuratedSource({ rpc: async () => [livePublicRow, liveRewardRow] });
const liveLoaded = await liveSource.load();
check('live mk_offers row (camelCase) maps price, time and source', liveLoaded[0].priceCents === 4999 && liveLoaded[0].listPriceCents === 7999 && liveLoaded[0].fetchedAt === iso(-1) && liveLoaded[0].source.name === 'Curated' && liveLoaded[0].source.kind === 'curated');
check('live mk_offers row passes validateOffer', validateOffer(liveLoaded[0]).ok === true);
check('live reward row maps type, value and progress', liveLoaded[1].rewardType === 'points' && liveLoaded[1].rewardValue === 500 && liveLoaded[1].progress.current === 40 && liveLoaded[1].progress.target === 100);
const liveViaEngine = await loadOffers({ now: NOW, sources: [liveSource] });
check('live mk_offers rows survive the engine (none dropped as invalid)', liveViaEngine.offers.length === 2 && liveViaEngine.hidden.invalid === 0);
check('supabaseRpc marks a network failure as offline', await supabaseRpc('mk_offers', {}, async () => { throw new Error('no net'); }).catch((e) => e.offline === true));
const raw = await loadRawOffers({ sources: [
  { id: 'ok', configured: () => true, load: async () => [base] },
  { id: 'broken', configured: () => true, load: async () => { throw new Error('down'); } },
] });
check('loadRawOffers isolates a failing source (per-source results, no throw)', raw.configured === true && raw.results.length === 2 && raw.results[0].ok === true && raw.results[1].ok === false && raw.results[1].error === 'down');

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
