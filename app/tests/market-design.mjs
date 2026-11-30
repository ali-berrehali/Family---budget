// Unit tests for Family Market Phase 2 (design system, i18n, demo gating, data adapter).
// No browser needed. The react-dependent modules (data.js, favorites.js) are loaded
// dynamically so the pure checks still run without node_modules (run `npm ci` first for full coverage).
import fs from 'node:fs';
import { STRINGS, t, marketLang, marketDir } from '../src/market/i18n.js';
import { MARKET_ENABLED, MARKET_DEMO, CATEGORIES, PRODUCT_CATEGORIES, LOCATIONS, locationByCountry } from '../src/market/config.js';
import { validateOffer, visibleOffers } from '../src/market/offers.js';
import { DEMO_OFFERS, demoOffers, demoDeal } from '../src/market/demo.js';

let failures = 0;
const check = (name, ok, detail = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

let data = null;
let fav = null;
try { data = await import('../src/market/data.js'); } catch { console.log('SKIP data.js checks (run npm ci first so react resolves)'); }
try { fav = await import('../src/market/favorites.js'); } catch { console.log('SKIP favorites.js checks (run npm ci first so react resolves)'); }

console.log('Family Market design (phase 2)\n');

// ---- i18n: both languages complete ----
const enKeys = Object.keys(STRINGS.en).sort();
const arKeys = Object.keys(STRINGS.ar).sort();
check('i18n: EN and AR have the same keys', JSON.stringify(enKeys) === JSON.stringify(arKeys), `${enKeys.length} vs ${arKeys.length}`);
check('i18n: no empty strings', [...enKeys].every((k) => STRINGS.en[k].trim() && STRINGS.ar[k].trim()));
check('i18n: AR differs from EN (actually translated)', enKeys.filter((k) => STRINGS.ar[k] !== STRINGS.en[k]).length >= enKeys.length - 3, `${enKeys.filter((k) => STRINGS.ar[k] === STRINGS.en[k]).join(',')}`);
check('t(): falls back to English for unknown language', t('xx', 'market.title') === STRINGS.en['market.title']);
check('t(): falls back to the key when missing', t('en', 'no.such.key') === 'no.such.key');
check('t(): interpolates {vars}', t('en', 'coupons.instructions', { merchant: 'Shop' }).includes('Shop'));
check('marketLang(): ar only for ar, else en', marketLang({ marketLang: 'ar' }) === 'ar' && marketLang({ marketLang: 'en' }) === 'en' && marketLang({}) === 'en' && marketLang() === 'en');
check('marketDir(): ar -> rtl, en -> ltr', marketDir('ar') === 'rtl' && marketDir('en') === 'ltr');

// ---- config: sections untouched, taxonomy + locations present ----
check('MARKET_ENABLED is true', MARKET_ENABLED === true);
check('MARKET_DEMO is off by default', MARKET_DEMO === false);
check('the 9 sections are unchanged (ids and order)', JSON.stringify(CATEGORIES.map((c) => c.id)) === JSON.stringify(['deals', 'discounts', 'coupons', 'flash', 'amazon', 'affiliate', 'rewards', 'property', 'merchants']));
check('product taxonomy has exactly the 10 prompt categories', JSON.stringify(PRODUCT_CATEGORIES.map((c) => c.id)) === JSON.stringify(['electronics', 'home-kitchen', 'computers', 'furniture', 'baby-kids', 'beauty', 'fashion', 'sports', 'travel', 'real-estate']));
check('locations include US/USD default and DZ/DZD', locationByCountry('US').currency === 'USD' && locationByCountry('DZ').currency === 'DZD' && locationByCountry('XX').country === 'US');

// ---- demo: sample content, valid, clearly flagged, gated ----
check('demo: every offer is flagged demo', DEMO_OFFERS.length > 0 && DEMO_OFFERS.every((o) => o.demo === true), `${DEMO_OFFERS.length} offers`);
check('demo: every offer passes the real offer rules', DEMO_OFFERS.every((o) => validateOffer(o).ok), DEMO_OFFERS.filter((o) => !validateOffer(o).ok).map((o) => `${o.id}: ${validateOffer(o).errors.join(',')}`).join(' | '));
check('demo: all links are https', DEMO_OFFERS.every((o) => o.url.startsWith('https://')));
check('demo: demoOffers() returns them through the same visibility rules', demoOffers({}).length === DEMO_OFFERS.length);
check('demo: demoDeal() finds one by id', demoDeal('demo-1')?.title === 'Wireless noise-cancelling headphones' && demoDeal('nope') === null);
check('demo: covers several sections', new Set(DEMO_OFFERS.map((o) => o.category)).size >= 5);

// ---- data adapter: no demo leak, real filter rules ----
const dataSrc = fs.readFileSync(new URL('../src/market/data.js', import.meta.url), 'utf8');
check('data adapter never imports demo.js', !/from ['"]\.\/demo/.test(dataSrc));
const uiSrc = fs.readFileSync(new URL('../src/market/ui.jsx', import.meta.url), 'utf8');
check('shared UI never imports demo.js', !/from ['"]\.\/demo/.test(uiSrc));
if (data) {
  const now = Date.now();
  const iso = (h) => new Date(now + h * 3600e3).toISOString();
  const real = [
    { id: 'r1', category: 'deals', title: 'Kids rain boots', merchant: 'Shoe Store', url: 'https://shop.example.com/boots', source: { name: 'Shoe Store', kind: 'merchant' }, fetchedAt: iso(-1), priceCents: 2000, listPriceCents: 4000 },
    { id: 'r2', category: 'deals', title: 'Laptop stand', merchant: 'TechZone', url: 'https://shop.example.com/stand', source: { name: 'TechZone', kind: 'merchant' }, fetchedAt: iso(-1), priceCents: 5000, listPriceCents: 6000 },
  ];
  const shown = visibleOffers(real, { now });
  check('filterOffers: text query matches title/merchant', data.filterOffers(shown, { q: 'boots' }).length === 1 && data.filterOffers(shown, { q: 'techzone' }).length === 1);
  check('filterOffers: minPct uses the real discount', data.filterOffers(shown, { minPct: 50 }).length === 1 && data.filterOffers(shown, { minPct: 60 }).length === 0);
  check('filterOffers: price range uses the fresh price', data.filterOffers(shown, { minPriceCents: 3000 }).length === 1 && data.filterOffers(shown, { maxPriceCents: 3000 }).length === 1);
  check('filterOffers: merchant filter is exact', data.filterOffers(shown, { merchant: 'TechZone' }).length === 1);
  check('filterOffers: product category honestly matches nothing yet (offers carry no tag)', data.filterOffers(shown, { productCategory: 'electronics' }).length === 0);
  check('merchantsOf: lists merchants sorted', JSON.stringify(data.merchantsOf(shown)) === JSON.stringify(['Shoe Store', 'TechZone']));
}

// ---- favorites: in-memory only ----
if (fav) {
  fav._resetFavorites();
  check('favorites: starts empty', !fav.isFavorite('x'));
  check('favorites: toggle saves and unsaves', fav.toggleFavorite('x') === true && fav.isFavorite('x') && fav.toggleFavorite('x') === false && !fav.isFavorite('x'));
  fav.toggleFavorite('a'); fav.toggleFavorite('b');
  check('favorites: favoriteOffers filters by id', JSON.stringify(fav.favoriteOffers([{ id: 'a' }, { id: 'c' }]).map((o) => o.id)) === JSON.stringify(['a']));
  fav._resetFavorites();
  const favSrc = fs.readFileSync(new URL('../src/market/favorites.js', import.meta.url), 'utf8');
  check('favorites: no localStorage, no storage writes (session only)', !/localStorage|sessionStorage|secureStore/.test(favSrc));
}

// ---- routes: all Phase 2 routes exist in App.jsx, plus the Phase 8 merchant routes ----
const appSrc = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
for (const r of ['/market', '/market/categories', '/market/deal/:id', '/market/coupons', '/market/rewards', '/market/merchant/:name', '/market/favorites', '/market/search', '/market/preview', '/market/preview/:id', '/market/preview/merchant/:name', '/market/admin']) {
  check(`route ${r} is registered`, appSrc.includes(`path="${r}"`));
}
check('market.css is imported', appSrc.includes("market.css"));

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
