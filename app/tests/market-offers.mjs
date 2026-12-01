// Unit tests for the Family Market offer rules (src/market/offers.js and sources.js). No browser needed.
import { validateOffer, visibleOffers, outboundUrl, earnsCommission, displayOffer, validAmazonTag } from '../src/market/offers.js';

let failures = 0;
const check = (name, ok, detail = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const NOW = Date.parse('2026-11-29T15:00:00Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const base = { id: 'o1', category: 'deals', title: 'Kids rain boots', merchant: 'Shoe Store', url: 'https://shop.example.com/boots', source: { name: 'Shoe Store', kind: 'merchant' }, fetchedAt: iso(-1) };

console.log('Family Market offer rules\n');
check('valid offer passes', validateOffer(base).ok, validateOffer(base).errors.join(','));
check('offer without a source is rejected', !validateOffer({ ...base, source: undefined }).ok);
check('offer without fetchedAt is rejected', !validateOffer({ ...base, fetchedAt: undefined }).ok);
check('http (not https) link is rejected', !validateOffer({ ...base, url: 'http://shop.example.com' }).ok);
check('javascript: link is rejected', !validateOffer({ ...base, url: 'javascript:alert(1)' }).ok);
check('link with user:password is rejected', !validateOffer({ ...base, url: 'https://a:b@shop.example.com' }).ok);
check('unknown category is rejected', !validateOffer({ ...base, category: 'casino' }).ok);
check('"was" price not above price is rejected (fake discount)', !validateOffer({ ...base, priceCents: 2000, listPriceCents: 2000 }).ok);
check('"was" price without a price is rejected', !validateOffer({ ...base, listPriceCents: 2000 }).ok);
check('fractional cents rejected', !validateOffer({ ...base, priceCents: 19.5 }).ok);
check('coupon without code is rejected', !validateOffer({ ...base, category: 'coupons', expiresAt: iso(5) }).ok);
check('coupon without end date is rejected', !validateOffer({ ...base, category: 'coupons', code: 'SAVE10' }).ok);
check('coupon with code and end date passes', validateOffer({ ...base, category: 'coupons', code: 'SAVE10', expiresAt: iso(5) }).ok);
check('flash sale without end date is rejected', !validateOffer({ ...base, category: 'flash' }).ok);
check('amazon offer not from amazon.com is rejected', !validateOffer({ ...base, category: 'amazon', source: { name: 'Amazon', kind: 'amazon' } }).ok);
check('amazon offer from amazon.com passes', validateOffer({ ...base, category: 'amazon', url: 'https://www.amazon.com/dp/B000000000', source: { name: 'Amazon', kind: 'amazon' } }).ok);

const list = [
  base,
  { ...base, id: 'expired', expiresAt: iso(-1) },
  { ...base, id: 'future', startsAt: iso(2) },
  { ...base, id: 'bad', url: 'ftp://x' },
  { ...base, id: 'other', category: 'rewards', rewardType: 'points', rewardValue: 50, expiresAt: iso(72) },
];
const vis = visibleOffers(list, { now: NOW });
check('expired, not-started and invalid offers are hidden', vis.map((o) => o.id).sort().join() === 'o1,other', vis.map((o) => o.id).join());
check('category filter works', visibleOffers(list, { now: NOW, category: 'rewards' }).map((o) => o.id).join() === 'other');
check('empty / bad input gives an empty list', visibleOffers(null).length === 0 && visibleOffers(undefined, {}).length === 0);

const priced = { ...base, priceCents: 1500, listPriceCents: 2000 };
const d = displayOffer(priced, NOW);
check('fresh price shown with discount (25% off)', d.priceCents === 1500 && d.pctOff === 25 && d.priceCheckedAt === priced.fetchedAt);
const stale = displayOffer({ ...priced, fetchedAt: iso(-25) }, NOW);
check('price older than 24 hours is hidden', stale.priceCents === null && stale.listPriceCents === null && stale.pctOff === null);
const futureStamp = displayOffer({ ...priced, fetchedAt: iso(3) }, NOW);
check('price "checked" in the future is hidden', futureStamp.priceCents === null);

const amz = { ...base, category: 'amazon', url: 'https://www.amazon.com/dp/B000000000?tag=someone-else-20', source: { name: 'Amazon', kind: 'amazon' } };
check('no Amazon tag configured: foreign tag removed, none added', !new URL(outboundUrl(amz, { amazonTag: '' })).searchParams.has('tag'));
check('invalid Amazon tag is never added', !new URL(outboundUrl(amz, { amazonTag: 'not a tag' })).searchParams.has('tag'));
check('valid Amazon tag is added', new URL(outboundUrl(amz, { amazonTag: 'family-20' })).searchParams.get('tag') === 'family-20');
check('Amazon tag never added to other stores', !new URL(outboundUrl(base, { amazonTag: 'family-20' })).searchParams.has('tag'));
check('lookalike host (amazon.com.evil.io) gets no tag', !new URL(outboundUrl({ ...base, url: 'https://amazon.com.evil.io/x' }, { amazonTag: 'family-20' })).searchParams.has('tag'));
check('unsafe link gives no button', outboundUrl({ ...base, url: 'javascript:alert(1)' }) === null);
check('commission label only when it can really earn', !earnsCommission(amz, {}) && earnsCommission(amz, { amazonTag: 'family-20' }) && !earnsCommission(base, { amazonTag: 'family-20' }) && earnsCommission({ ...base, source: { name: 'CJ', kind: 'affiliate-network' } }, {}));
check('tag format check', validAmazonTag('family-20') && validAmazonTag('my-store-21') && !validAmazonTag('') && !validAmazonTag('family'));

// Sources: with nothing configured the market is empty, and one failing source does not break the others.
const { loadOffers, SOURCES, sourceStatus } = await import('../src/market/sources.js').catch(async () => {
  // sources.js imports './config' without extension (Vite style); load it through a tiny resolver for Node.
  // Phase 3: sources.js also pulls in engine.js and curated.js, and curated.js pulls in
  // ../sync/config.js — mirror the src/ layout in the temp dir so the relative imports resolve.
  const fs = await import('fs'); const path = await import('path'); const os = await import('os'); const url = await import('url');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mk-'));
  const src = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../src/market');
  const syncSrc = path.join(path.dirname(url.fileURLToPath(import.meta.url)), '../src/sync');
  fs.mkdirSync(path.join(dir, 'sync'), { recursive: true });
  for (const f of ['config.js', 'offers.js', 'engine.js', 'sources.js', 'curated.js']) fs.writeFileSync(path.join(dir, f), fs.readFileSync(path.join(src, f), 'utf8').replace(/from '\.\/(\w+)'/g, "from './$1.js'").replace(/from '\.\.\/sync\/(\w+)'/g, "from '../sync/$1.js'"));
  fs.writeFileSync(path.join(dir, 'sync', 'config.js'), fs.readFileSync(path.join(syncSrc, 'config.js'), 'utf8'));
  return import(url.pathToFileURL(path.join(dir, 'sources.js')).href);
});
check('no live sources are configured in this build', SOURCES.every((s) => !s.configured()) && sourceStatus().liveSources.length === 0);
check('shipped config has no Amazon tag yet (no affiliate links until the owner signs up)', sourceStatus().amazonTagSet === false);
const empty = await loadOffers({ now: NOW });
check('nothing configured: empty, not configured', empty.offers.length === 0 && empty.configured === false);
const mixed = await loadOffers({ now: NOW, sources: [
  { id: 'ok', configured: () => true, load: async () => [base, { ...base, id: 'x', fetchedAt: undefined }] },
  { id: 'broken', configured: () => true, load: async () => { throw new Error('down'); } },
  { id: 'off', configured: () => false, load: async () => [{ ...base, id: 'never' }] },
] });
check('failing source is isolated; invalid offers dropped; unconfigured source not called', mixed.offers.map((o) => o.id).join() === 'o1' && mixed.failed === 1 && mixed.configured === true);

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
