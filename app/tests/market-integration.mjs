// Family Market app integration tests (Phase 10). Pure logic: share links + share
// fallback, Home top deals, deep-link classification. Run:
// node app/tests/market-integration.mjs
import { dealLink, previewDealLink, shareOffer } from '../src/market/share.js';
import { topHomeDeals, parseMarketHash } from '../src/market/integration.js';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures++; console.log('FAIL:', name); } else console.log('ok:', name); };

const BASE = 'http://localhost:4173/';

// ---------- share links: internal Market links only, no tracking ----------
check('deal link keeps the current origin + path and appends the deal route',
  dealLink('abc', BASE) === 'http://localhost:4173/#/market/deal/abc');
check('deal link strips an existing hash (never nests a second #)',
  dealLink('abc', `${BASE}#/market`) === 'http://localhost:4173/#/market/deal/abc');
check('deal link URL-encodes the id', dealLink('a b/c', BASE) === 'http://localhost:4173/#/market/deal/a%20b%2Fc');
check('deal link carries no tracking parameters', !/[?&](utm_|tag=|ref=)/.test(dealLink('abc', BASE)));
check('preview link points at the preview route, never the real deal route',
  previewDealLink('demo-1', BASE) === 'http://localhost:4173/#/market/preview/demo-1');
check('preview link strips an existing hash too',
  previewDealLink('demo-1', `${BASE}#/market/preview`) === 'http://localhost:4173/#/market/preview/demo-1');
check('deal link with no page URL still yields a usable hash link', dealLink('abc', '') === '#/market/deal/abc');

// ---------- shareOffer: Web Share first, copy fallback when absent ----------
const calls = [];
const shareStub = async (d) => { calls.push(['share', d]); };
const copyOk = async (text) => { calls.push(['copy', text]); return true; };
const copyFail = async (text) => { calls.push(['copy', text]); return false; };

let r = await shareOffer({ title: 'T', text: 'T', url: 'http://x/#/market/deal/a' }, { share: shareStub, copy: copyOk });
check('Web Share present: shares, does not copy', r === 'shared' && calls.length === 1 && calls[0][0] === 'share');
check('Web Share receives title, text and the internal link',
  calls[0][1].title === 'T' && calls[0][1].text === 'T' && calls[0][1].url === 'http://x/#/market/deal/a');
calls.length = 0;
r = await shareOffer({ title: 'T', text: 'T', url: 'http://x/#/market/deal/a' }, { copy: copyOk });
check('Web Share absent: falls back to copying the link', r === 'copied' && calls.length === 1 && calls[0][0] === 'copy' && calls[0][1] === 'http://x/#/market/deal/a');
calls.length = 0;
r = await shareOffer({ title: 'T', text: 'T', url: 'http://x/#/market/deal/a' }, { copy: copyFail });
check('copy failing reports failed, never throws', r === 'failed');
calls.length = 0;
r = await shareOffer({ title: 'T', text: 'T', url: 'http://x/#/market/deal/a' }, { share: async () => { throw new Error('AbortError'); }, copy: copyOk });
check('cancelled/failed share reports failed and does NOT silently copy', r === 'failed' && calls.length === 0);
r = await shareOffer({ title: 'T', text: 'T', url: 'http://x/#/market/deal/a' }, { copy: async () => { throw new Error('no clipboard'); } });
check('copy throwing reports failed, never throws', r === 'failed');

// ---------- Home top deals: engine best deals, capped ----------
// compareOffers ranks: biggest pctOff, then freshest fetchedAt, then ending soonest.
const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const deal = (id, pct, h = -2) => ({ id, category: 'deals', title: id, merchant: 'M', url: 'https://m.example.com/x', source: { name: 'M', kind: 'merchant' }, fetchedAt: iso(h), priceCents: 1000, pctOff: pct });
const homeOffers = [
  deal('d1', 10), deal('d2', 50), deal('d3', 30), deal('d4', 40),
  { ...deal('c1', 90), category: 'coupons', code: 'X', expiresAt: iso(100) },
];
check('Home shows the top 3 deals in engine order (biggest discount first)',
  JSON.stringify(topHomeDeals(homeOffers).map((o) => o.id)) === JSON.stringify(['d2', 'd4', 'd3']));
check('Home top deals never include other categories', topHomeDeals(homeOffers).every((o) => o.category === 'deals'));
check('Home top deals honour a custom limit', topHomeDeals(homeOffers, 2).length === 2);
check('Home top deals with no offers is empty (honest empty state)', topHomeDeals([]).length === 0);
check('Home top deals with no deals at all is empty', topHomeDeals([{ ...deal('c1', 90), category: 'coupons', code: 'X', expiresAt: iso(100) }]).length === 0);

// ---------- deep links: every Market route resolves, invalid ones go Home ----------
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
check('market home', eq(parseMarketHash('#/market'), { kind: 'home' }));
check('market home without hash', eq(parseMarketHash('/market'), { kind: 'home' }));
check('category route', eq(parseMarketHash('#/market?c=deals'), { kind: 'category', category: 'deals' }));
check('all nine sections resolve', ['deals', 'discounts', 'coupons', 'flash', 'amazon', 'affiliate', 'rewards', 'property', 'merchants'].every((c) => parseMarketHash(`#/market?c=${c}`).kind === 'category'));
check('about route', eq(parseMarketHash('#/market?c=about'), { kind: 'about' }));
check('unknown section falls back to Home', eq(parseMarketHash('#/market?c=nope'), { kind: 'home' }));
check('categories page', eq(parseMarketHash('#/market/categories'), { kind: 'categories' }));
check('coupons page', eq(parseMarketHash('#/market/coupons'), { kind: 'coupons' }));
check('rewards page', eq(parseMarketHash('#/market/rewards'), { kind: 'rewards' }));
check('favorites page', eq(parseMarketHash('#/market/favorites'), { kind: 'favorites' }));
check('search page keeps its query', parseMarketHash('#/market/search?q=shoes').kind === 'search' && parseMarketHash('#/market/search?q=shoes').query.get('q') === 'shoes');
check('deal route', eq(parseMarketHash('#/market/deal/abc'), { kind: 'deal', id: 'abc' }));
check('deal route with an empty id falls back to Home', eq(parseMarketHash('#/market/deal/'), { kind: 'home' }));
check('deal route decodes the id', eq(parseMarketHash('#/market/deal/a%20b'), { kind: 'deal', id: 'a b' }));
check('merchant route decodes the name', eq(parseMarketHash('#/market/merchant/Shoe%20Store'), { kind: 'merchant', name: 'Shoe Store' }));
check('merchant route with an empty name falls back to Home', eq(parseMarketHash('#/market/merchant/'), { kind: 'home' }));
check('preview route', eq(parseMarketHash('#/market/preview'), { kind: 'preview' }));
check('preview deal route', eq(parseMarketHash('#/market/preview/demo-1'), { kind: 'preview-deal', id: 'demo-1' }));
check('preview merchant route', eq(parseMarketHash('#/market/preview/merchant/City%20Rentals'), { kind: 'preview-merchant', name: 'City Rentals' }));
check('unknown market path falls back to Home', eq(parseMarketHash('#/market/nope'), { kind: 'home' }));
check('non-market hash is outside Market', eq(parseMarketHash('#/bills'), { kind: 'outside' }));
check('empty hash is outside Market', eq(parseMarketHash(''), { kind: 'outside' }));
check('malformed percent-encoding falls back to Home, never throws',
  eq(parseMarketHash('#/market/deal/%E0%A4%A'), { kind: 'home' }));

console.log(failures === 0 ? '\nAll market-integration checks passed' : `\n${failures} market-integration checks FAILED`);
process.exitCode = failures === 0 ? 0 : 1;
