// Family Market merchant & property tests (Phase 8). Pure logic: merchant grouping,
// merchant verification, merchant website, ordering, search, property rules, demo
// offers end-to-end. Run: node app/tests/market-merchants.mjs
import { validateOffer, displayOffer } from '../src/market/offers.js';
import { runEngine } from '../src/market/engine.js';
import { demoOffers } from '../src/market/demo.js';
import {
  merchantVerifiedAt, isMerchantVerified, merchantWebsite,
  merchantsFromOffers, filterMerchants, merchantOffers, groupMerchantOffersByCategory,
  propertyOfferIsValid, isPropertyLive, propertyPriceIsFresh,
} from '../src/market/merchants.js';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures++; console.log('FAIL:', name); } else console.log('ok:', name); };

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const base = {
  id: 'o1', category: 'deals', title: 'Half-price sneakers', merchant: 'Shoe Store',
  url: 'https://shoestore.example.com/deal1',
  source: { name: 'Shoe Store', kind: 'merchant' }, fetchedAt: iso(-2),
  priceCents: 4000, listPriceCents: 8000,
};
const property = {
  id: 'p1', category: 'property', title: '2-bedroom apartment, Downtown', merchant: 'City Rentals',
  url: 'https://example.com/property/apt1',
  source: { name: 'City Rentals', kind: 'merchant' }, fetchedAt: iso(-2),
  priceCents: 120000, area: 'Downtown', expiresAt: iso(400), productCategory: 'real-estate',
};

// ---------- merchant verification (same honesty rule as coupons) ----------
check('verifiedAt fresh (< 24h) is returned, the freshest wins',
  merchantVerifiedAt([{ ...base, verifiedAt: iso(-2) }, { ...base, verifiedAt: iso(-5) }], NOW) === iso(-2));
check('verifiedAt older than 24h is ignored (no badge)', merchantVerifiedAt([{ ...base, verifiedAt: iso(-25) }], NOW) === null);
check('verifiedAt exactly 24h old is still fresh (boundary)',
  merchantVerifiedAt([{ ...base, verifiedAt: iso(-24) }], NOW) === iso(-24));
check('no verifiedAt anywhere means not verified', merchantVerifiedAt([base], NOW) === null);
check('isMerchantVerified is true only with a fresh confirmation',
  isMerchantVerified([{ ...base, verifiedAt: iso(-2) }], NOW) && !isMerchantVerified([{ ...base, verifiedAt: iso(-30) }], NOW));

// ---------- merchant website (from the merchant's own offer URLs, never invented) ----------
check('website is the most common origin of the merchant offer URLs',
  merchantWebsite([
    { ...base, url: 'https://shoestore.example.com/a' },
    { ...base, url: 'https://shoestore.example.com/b' },
    { ...base, url: 'https://other.example.com/c' },
  ]) === 'https://shoestore.example.com');
check('http and unparsable URLs are ignored for the website',
  merchantWebsite([{ ...base, url: 'http://shoestore.example.com/a' }, { ...base, url: 'not-a-url' }]) === null);
check('no offer URLs means no website (null, never invented)', merchantWebsite([]) === null);

// ---------- merchant directory (derived from engine output only) ----------
const dirOffers = [
  { ...base, id: 'o1', merchant: 'Shoe Store', category: 'deals', verifiedAt: iso(-2) },
  { ...base, id: 'o2', merchant: 'Shoe Store', category: 'coupons', code: 'SAVE20', expiresAt: iso(100), verifiedAt: iso(-2) },
  { ...base, id: 'o3', merchant: 'Clay & Co', category: 'discounts', url: 'https://clay.example.com/d1' },
  { ...base, id: 'o4', merchant: 'Zebra Market', category: 'rewards', rewardType: 'points', rewardValue: 50, expiresAt: iso(100), url: 'https://zebra.example.com/r1' },
];
const dir = merchantsFromOffers(dirOffers, NOW);
check('directory lists every merchant present in the engine output', dir.length === 3);
check('directory is alphabetical', dir.map((m) => m.merchant).join() === 'Clay & Co,Shoe Store,Zebra Market');
check('merchant entry counts its live offers', dir.find((m) => m.merchant === 'Shoe Store').offerCount === 2);
check('merchant categories are the sections of its offers, in config order',
  dir.find((m) => m.merchant === 'Shoe Store').categories.join() === 'deals,coupons');
check('verified merchant carries a fresh verifiedAt and the badge flag',
  dir.find((m) => m.merchant === 'Shoe Store').verified && dir.find((m) => m.merchant === 'Shoe Store').verifiedAt === iso(-2));
check('merchant without a fresh confirmation is not verified',
  !dir.find((m) => m.merchant === 'Clay & Co').verified && dir.find((m) => m.merchant === 'Clay & Co').verifiedAt === null);
check('merchant website comes from its own offer URLs',
  dir.find((m) => m.merchant === 'Shoe Store').website === 'https://shoestore.example.com');
check('a merchant with no offers never appears (empty input, empty directory)',
  merchantsFromOffers([], NOW).length === 0);

// ---------- filtering (search + category) ----------
check('search matches the merchant name, case-insensitive',
  filterMerchants(dir, { q: 'shoe' }).length === 1 && filterMerchants(dir, { q: 'SHOE' })[0].merchant === 'Shoe Store');
check('search with no match returns an empty list', filterMerchants(dir, { q: 'nope' }).length === 0);
check('category filter keeps only merchants with an offer in that section',
  filterMerchants(dir, { category: 'rewards' }).map((m) => m.merchant).join() === 'Zebra Market');
check('search + category combine',
  filterMerchants(dir, { q: 'store', category: 'coupons' }).length === 1);
check('empty search and no category returns every merchant', filterMerchants(dir, {}).length === 3);

// ---------- one merchant's offers ----------
const shoe = merchantOffers(dirOffers, 'Shoe Store');
check('merchant page lists all of the merchant offers across categories', shoe.length === 2);
check('merchant page never shows another merchant offers', merchantOffers(dirOffers, 'Shoe Store').every((o) => o.merchant === 'Shoe Store'));
check('unknown merchant has no offers', merchantOffers(dirOffers, 'Nobody').length === 0);
const groups = groupMerchantOffersByCategory(shoe);
check('merchant offers group by category in config order', groups.map((g) => g.category).join() === 'deals,coupons');
check('each group holds only its category offers', groups.every((g) => g.offers.every((o) => o.category === g.category)));

// ---------- property rules ----------
check('valid property offer passes validation', propertyOfferIsValid(property));
check('non-property offer is not a property offer', !propertyOfferIsValid(base));
check('property offer with a malformed area is invalid (never invent a location)',
  !propertyOfferIsValid({ ...property, area: '   ' }) && !propertyOfferIsValid({ ...property, area: 'x'.repeat(121) }));
check('property offer without an area is still valid (no location shown)',
  propertyOfferIsValid({ ...property, area: undefined }));
check('expired property offer is not live (auto-hidden)', !isPropertyLive({ ...property, expiresAt: iso(-1) }, NOW));
check('live property offer is live', isPropertyLive(property, NOW));
check('fresh rent may be shown', propertyPriceIsFresh(property, NOW));
check('stale rent (price checked > 24h ago) may NOT be shown', !propertyPriceIsFresh({ ...property, fetchedAt: iso(-30) }, NOW));
check('property offer without a rent has nothing to hide', propertyPriceIsFresh({ ...property, priceCents: undefined }, NOW));

// ---------- property offers through the engine (Phase 3 rules, Phase 8 reading) ----------
const engineProperty = runEngine([property, { ...property, id: 'p2', url: 'https://example.com/property/apt2', fetchedAt: iso(-30), priceCents: 90000, area: 'Old Town', title: '1-bedroom apartment, Old Town' }, { ...property, id: 'p3', expiresAt: iso(-1) }], { now: NOW });
check('engine keeps a property offer with a stale rent (offer stays)',
  engineProperty.offers.some((o) => o.id === 'p2'));
check('engine hides the stale rent (price null) but keeps the area',
  (() => { const o = engineProperty.offers.find((x) => x.id === 'p2'); return o && o.priceCents === null && o.area === 'Old Town'; })());
check('engine keeps the fresh rent', engineProperty.offers.find((o) => o.id === 'p1')?.priceCents === 120000);
check('engine auto-hides the expired property offer', !engineProperty.offers.some((o) => o.id === 'p3'));

// ---------- demo offers end-to-end (preview route only) ----------
// Demo timestamps are relative to the real clock at import time, so these checks use
// Date.now() rather than the fixed NOW above.
const REAL_NOW = Date.now();
const demo = demoOffers({ now: REAL_NOW });
const demoProperty = demo.filter((o) => o.category === 'property');
check('demo has both property offers (fresh + stale rent)', demoProperty.length === 2);
check('demo fresh property rent is shown', demoProperty.find((o) => o.id === 'demo-14')?.priceCents === 120000);
check('demo stale property rent is hidden, offer and area stay',
  (() => { const o = demoProperty.find((x) => x.id === 'demo-15'); return o && o.priceCents === null && o.area === 'Old Town'; })());
const demoDir = merchantsFromOffers(demo, REAL_NOW);
check('demo directory includes City Rentals with 2 property offers',
  (() => { const m = demoDir.find((x) => x.merchant === 'City Rentals'); return m && m.offerCount === 2 && m.categories.join() === 'property'; })());
check('demo merchant entries are flagged demo (preview-only badge)', demoDir.every((m) => m.demo === true));
check('demo merchant with a fresh source confirmation is verified (demo-4, Shoe Store)',
  demoDir.find((m) => m.merchant === 'Shoe Store')?.verified === true);
check('demo merchant without a source confirmation is never verified (City Rentals)',
  demoDir.find((m) => m.merchant === 'City Rentals')?.verified === false);

if (failures) { console.log(`\n${failures} FAILURES`); process.exitCode = 1; }
else console.log('\nAll market-merchants checks passed');
