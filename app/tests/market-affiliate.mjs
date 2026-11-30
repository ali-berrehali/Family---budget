// Family Market Affiliate Engine tests (Phase 6). Pure logic: the network registry, the
// generic link builder, the tag rules, the outbound link at render time, and affiliate
// offers through the engine. Amazon stays the only registered network.
// Run: node app/tests/market-affiliate.mjs
import {
  AFFILIATE_NETWORKS, networkById, networkForUrl, validTag, validAmazonTag,
  tagForNetwork, buildAffiliateUrl, buildAmazonUrl, isAmazonUrl,
} from '../src/market/affiliate.js';
import { validateOffer, displayOffer, outboundUrl, earnsCommission } from '../src/market/offers.js';
import { runEngine } from '../src/market/engine.js';
import { AFFILIATE } from '../src/market/config.js';
import { t } from '../src/market/i18n.js';

let failures = 0;
const check = (name, ok, detail = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const NOW = Date.parse('2026-11-30T12:00:00Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const tagOf = (url, param = 'tag') => new URL(url).searchParams.get(param);

console.log('Family Market Affiliate Engine\n');

// ---------- registry: Amazon is the first and ONLY registered network ----------
check('registry has exactly one network: Amazon', AFFILIATE_NETWORKS.length === 1 && AFFILIATE_NETWORKS[0].id === 'amazon');
check('networkById finds Amazon, nothing else',
  networkById('amazon')?.name === 'Amazon Associates' && networkById('cj') === null && networkById('') === null);
check('registry entry carries the tag param name and env var',
  networkById('amazon').tagParam === 'tag' && networkById('amazon').envVar === 'VITE_AMAZON_TAG');
check('no tag is hard-coded: default Amazon tag is empty until the owner sets VITE_AMAZON_TAG',
  AFFILIATE.amazonTag === '');

// ---------- network resolution by host ----------
check('amazon.com hosts resolve to the Amazon network',
  networkForUrl('https://www.amazon.com/dp/B1')?.id === 'amazon' &&
  networkForUrl('https://amazon.com/dp/B1')?.id === 'amazon' &&
  networkForUrl('https://smile.amazon.com/dp/B1')?.id === 'amazon');
check('other amazon regions resolve to no network',
  networkForUrl('https://www.amazon.co.uk/dp/B1') === null && networkForUrl('https://www.amazon.de/dp/B1') === null);
check('lookalike hosts resolve to no network',
  networkForUrl('https://amazon.com.evil.io/x') === null && networkForUrl('https://notamazon.com/x') === null);
check('non-network stores resolve to no network', networkForUrl('https://shop.example.com/x') === null);
check('non-https / unparsable urls resolve to no network',
  networkForUrl('http://www.amazon.com/dp/B1') === null && networkForUrl('not a url') === null && networkForUrl(null) === null);
check('isAmazonUrl still works through the registry',
  isAmazonUrl('https://www.amazon.com/dp/B1') && !isAmazonUrl('https://shop.example.com/x'));

// ---------- tag validity ----------
const amazon = networkById('amazon');
check('valid Amazon tags pass', validTag('family-20', amazon) && validTag('my-store-21', amazon));
check('invalid Amazon tags rejected',
  !validTag('', amazon) && !validTag('family', amazon) && !validTag('bad tag', amazon) && !validTag(null, amazon));
check('no network means no tag is ever valid', !validTag('family-20', null) && !validTag('family-20', undefined));
check('validAmazonTag still works', validAmazonTag('family-20') && !validAmazonTag('family'));

// ---------- tag lookup from the affiliate config ----------
check('tagForNetwork reads the Amazon tag from AFFILIATE.amazonTag',
  tagForNetwork(amazon, { amazonTag: 'family-20' }) === 'family-20' && tagForNetwork(amazon, {}) === '');
check('tagForNetwork prefers a per-network tags map when one is given',
  tagForNetwork(amazon, { amazonTag: '', tags: { amazon: 'map-20' } }) === 'map-20');
check('tagForNetwork returns empty for an unknown network',
  tagForNetwork({ id: 'cj' }, { tags: { cj: 'x' } }) === '' && tagForNetwork(null, {}) === '');

// ---------- generic link builder ----------
const amz = 'https://www.amazon.com/dp/B000000000?tag=someone-else-20&ref=sr_1_1';
check('generic builder adds the tag on the network domain',
  tagOf(buildAffiliateUrl(amz, 'amazon', 'family-20')) === 'family-20');
check('existing tag is replaced, never duplicated',
  (() => { const u = new URL(buildAffiliateUrl(amz, 'amazon', 'family-20')); return u.searchParams.getAll('tag').join() === 'family-20'; })());
check('other query params are preserved', new URL(buildAffiliateUrl(amz, 'amazon', 'family-20')).searchParams.get('ref') === 'sr_1_1');
check('no tag configured: foreign tag removed, none added', tagOf(buildAffiliateUrl(amz, 'amazon', '')) === null);
check('invalid tag: foreign tag removed, none added', tagOf(buildAffiliateUrl(amz, 'amazon', 'not a tag')) === null);
check('tag never added outside the network domain',
  buildAffiliateUrl('https://shop.example.com/x', 'amazon', 'family-20') === 'https://shop.example.com/x' &&
  tagOf(buildAffiliateUrl('https://www.amazon.co.uk/dp/B1', 'amazon', 'family-20')) === null);
check('unknown network: link returned unchanged, never tagged',
  buildAffiliateUrl(amz, 'cj', 'family-20') === amz &&
  buildAffiliateUrl('https://shop.example.com/x', 'cj', 'family-20') === 'https://shop.example.com/x');
check('unsafe links give no link (null)',
  buildAffiliateUrl('http://www.amazon.com/dp/B1', 'amazon', 'family-20') === null &&
  buildAffiliateUrl('javascript:alert(1)', 'amazon', 'family-20') === null &&
  buildAffiliateUrl('https://a:b@www.amazon.com/dp/B1', 'amazon', 'family-20') === null &&
  buildAffiliateUrl(null, 'amazon', 'family-20') === null);
check('buildAmazonUrl still works (Phase 5 entry point)',
  tagOf(buildAmazonUrl(amz, 'family-20')) === 'family-20' && tagOf(buildAmazonUrl(amz, '')) === null);

// ---------- outbound link + commission label (render time) ----------
const affOffer = {
  id: 'f1', category: 'affiliate', title: 'Water bottle', merchant: 'Amazon',
  url: 'https://www.amazon.com/dp/B000000000?tag=someone-else-20',
  source: { name: 'Amazon Associates', kind: 'affiliate-network' }, fetchedAt: iso(-3),
  priceCents: 2499, listPriceCents: 3999,
};
check('outboundUrl tags an affiliate offer only with a real tag',
  tagOf(outboundUrl(affOffer, { amazonTag: 'family-20' })) === 'family-20' &&
  tagOf(outboundUrl(affOffer, { amazonTag: '' })) === null);
check('outboundUrl leaves a non-network link untagged',
  outboundUrl({ ...affOffer, url: 'https://example.com/deals/x' }, { amazonTag: 'family-20' }) === 'https://example.com/deals/x');
check('outboundUrl returns null for an unsafe link', outboundUrl({ ...affOffer, url: 'http://www.amazon.com/dp/B1' }, {}) === null);
const merchantAmz = { ...affOffer, source: { name: 'Amazon', kind: 'merchant' } };
check('commission label needs a real tag on a network link',
  earnsCommission(merchantAmz, { amazonTag: 'family-20' }) && !earnsCommission(merchantAmz, {}) && !earnsCommission(merchantAmz, { amazonTag: '' }));
check('affiliate-network source kind still earns the label (Phase 1 rule, unchanged)',
  earnsCommission(affOffer, {}) === true);
check('non-network merchant link never earns the label',
  !earnsCommission({ ...affOffer, url: 'https://example.com/deals/x', source: { name: 'FitLife', kind: 'merchant' } }, { amazonTag: 'family-20' }));

// ---------- affiliate offers through the engine ----------
// The tag is applied at render time only: the engine never stores a tag in offer data.
const { offers } = runEngine([affOffer], { now: NOW });
check('engine passes an affiliate offer through', offers.length === 1 && offers[0].id === 'f1');
check('engine passes the source url through unchanged (the tag is a render-time decision, not stored data)',
  offers[0].url === affOffer.url);
check('rendering the engine output tags it only with the configured tag',
  tagOf(outboundUrl(offers[0], { amazonTag: 'family-20' })) === 'family-20' &&
  tagOf(outboundUrl(offers[0], { amazonTag: '' })) === null);
check('affiliate offer shows its price-checked time (store prices can change)',
  displayOffer(affOffer, NOW).priceCheckedAt === affOffer.fetchedAt && displayOffer(affOffer, NOW).priceCents === 2499);

// ---------- offer rules unchanged ----------
check('affiliate offer from an affiliate-network source passes validation', validateOffer(affOffer).ok);
check('amazon-category rule still requires an amazon source + amazon.com link',
  !validateOffer({ ...affOffer, category: 'amazon' }).ok);

// ---------- disclosure strings name the network ----------
check('generic disclosure names the network',
  t('en', 'affiliate.disclosure', { network: 'Amazon Associates' }).includes('Amazon Associates') &&
  t('en', 'affiliate.disclosure', { network: 'Amazon Associates' }).includes('commission'));
check('generic no-tag disclosure names the network and says no commission yet',
  t('en', 'affiliate.noTag', { network: 'Amazon Associates' }).includes('Amazon Associates') &&
  /plain links/.test(t('en', 'affiliate.noTag', { network: 'Amazon Associates' })));
check('general affiliate disclosure exists in both languages',
  t('en', 'affiliate.general').includes('commission') && t('ar', 'affiliate.general').includes('عمولة'));

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed');
process.exitCode = failures ? 1 : 0;
