// Family Market Amazon Associates tests (Phase 5). Pure logic: the Amazon link builder,
// the tag rules, the outbound link at render time, and Amazon offers through the engine.
// Run: node app/tests/market-amazon.mjs
import { buildAmazonUrl, isAmazonUrl, validAmazonTag } from '../src/market/amazon.js';
import { validateOffer, displayOffer, outboundUrl, earnsCommission } from '../src/market/offers.js';
import { runEngine } from '../src/market/engine.js';
import { AFFILIATE } from '../src/market/config.js';

let failures = 0;
const check = (name, ok, detail = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const NOW = Date.parse('2026-11-30T12:00:00Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const tagOf = (url) => new URL(url).searchParams.get('tag');

console.log('Family Market Amazon Associates\n');

// ---------- tag format ----------
check('valid tags pass', validAmazonTag('family-20') && validAmazonTag('my-store-21') && validAmazonTag('ab-20'));
check('invalid tags rejected',
  !validAmazonTag('') && !validAmazonTag('family') && !validAmazonTag('bad tag') &&
  !validAmazonTag('a-20') && !validAmazonTag('family-2') && !validAmazonTag(null) && !validAmazonTag(undefined));

// ---------- amazon host guard ----------
check('amazon.com hosts recognised',
  isAmazonUrl('https://www.amazon.com/dp/B1') && isAmazonUrl('https://amazon.com/dp/B1') && isAmazonUrl('https://smile.amazon.com/dp/B1'));
check('other amazon regions are NOT amazon.com',
  !isAmazonUrl('https://www.amazon.co.uk/dp/B1') && !isAmazonUrl('https://www.amazon.de/dp/B1'));
check('lookalike hosts get no tag', !isAmazonUrl('https://amazon.com.evil.io/x') && !isAmazonUrl('https://notamazon.com/x'));
check('non-https amazon link is not an amazon link', !isAmazonUrl('http://www.amazon.com/dp/B1'));
check('unparsable / missing url is not an amazon link', !isAmazonUrl('not a url') && !isAmazonUrl(null) && !isAmazonUrl(undefined));

// ---------- link builder ----------
const amz = 'https://www.amazon.com/dp/B000000000?tag=someone-else-20&ref=sr_1_1';
check('valid tag is added to an amazon.com link', tagOf(buildAmazonUrl(amz, 'family-20')) === 'family-20');
check('existing tag is replaced, never duplicated',
  (() => { const u = new URL(buildAmazonUrl(amz, 'family-20')); return u.searchParams.getAll('tag').join() === 'family-20'; })());
check('other query params are preserved', new URL(buildAmazonUrl(amz, 'family-20')).searchParams.get('ref') === 'sr_1_1');
check('no tag configured: foreign tag removed, none added', tagOf(buildAmazonUrl(amz, '')) === null);
check('invalid tag: foreign tag removed, none added', tagOf(buildAmazonUrl(amz, 'not a tag')) === null);
check('tag never added to other stores',
  tagOf(buildAmazonUrl('https://shop.example.com/x?tag=someone-else-20', 'family-20')) === 'someone-else-20' &&
  buildAmazonUrl('https://shop.example.com/x', 'family-20') === 'https://shop.example.com/x');
check('tag never added to amazon.co.uk', tagOf(buildAmazonUrl('https://www.amazon.co.uk/dp/B1', 'family-20')) === null);
check('tag never added to a lookalike host', tagOf(buildAmazonUrl('https://amazon.com.evil.io/x', 'family-20')) === null);
check('unsafe links give no link (null)',
  buildAmazonUrl('http://www.amazon.com/dp/B1', 'family-20') === null &&
  buildAmazonUrl('javascript:alert(1)', 'family-20') === null &&
  buildAmazonUrl('https://a:b@www.amazon.com/dp/B1', 'family-20') === null &&
  buildAmazonUrl(null, 'family-20') === null && buildAmazonUrl(undefined, 'family-20') === null);

// ---------- tag configuration ----------
check('no tag is hard-coded: default tag is empty until the owner sets VITE_AMAZON_TAG',
  AFFILIATE.amazonTag === '');

// ---------- outbound link (render time) ----------
const amzOffer = {
  id: 'a1', category: 'amazon', title: 'Robot vacuum', merchant: 'Amazon',
  url: 'https://www.amazon.com/dp/B000000000?tag=someone-else-20',
  source: { name: 'Amazon', kind: 'amazon' }, fetchedAt: iso(-2),
  priceCents: 18999, listPriceCents: 24999,
};
check('outboundUrl tags an Amazon offer only with a real tag',
  tagOf(outboundUrl(amzOffer, { amazonTag: 'family-20' })) === 'family-20' &&
  tagOf(outboundUrl(amzOffer, { amazonTag: '' })) === null);
check('commission label only when a real tag is configured',
  earnsCommission(amzOffer, { amazonTag: 'family-20' }) && !earnsCommission(amzOffer, {}) && !earnsCommission(amzOffer, { amazonTag: '' }));

// ---------- Amazon offers through the engine ----------
// The tag is applied at render time only: the engine never stores a tag in offer data,
// so changing the tag cannot stale cached deals.
const { offers } = runEngine([amzOffer], { now: NOW });
check('engine passes an Amazon offer through', offers.length === 1 && offers[0].id === 'a1');
check('engine passes the source url through unchanged (the tag is a render-time decision, not stored data)',
  offers[0].url === amzOffer.url);
check('rendering the engine output tags it only with the configured tag',
  tagOf(outboundUrl(offers[0], { amazonTag: 'family-20' })) === 'family-20' &&
  tagOf(outboundUrl(offers[0], { amazonTag: '' })) === null);
check('Amazon offer shows its price-checked time (prices can change)',
  displayOffer(amzOffer, NOW).priceCheckedAt === amzOffer.fetchedAt && displayOffer(amzOffer, NOW).priceCents === 18999);

// ---------- Amazon validation rules (unchanged from Phase 1) ----------
const base = {
  id: 'o1', category: 'amazon', title: 'Kids rain boots', merchant: 'Amazon',
  url: 'https://www.amazon.com/dp/B000000000', source: { name: 'Amazon', kind: 'amazon' }, fetchedAt: iso(-1),
};
check('amazon offer from amazon.com with an amazon source passes', validateOffer(base).ok);
check('amazon offer from a non-amazon store is rejected',
  !validateOffer({ ...base, url: 'https://shop.example.com/x' }).ok);
check('amazon offer from a non-amazon source kind is rejected',
  !validateOffer({ ...base, source: { name: 'Amazon', kind: 'merchant' } }).ok);
check('amazon offer on amazon.co.uk is rejected (amazon.com only)',
  !validateOffer({ ...base, url: 'https://www.amazon.co.uk/dp/B000000000' }).ok);

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
