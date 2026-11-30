// Family Market coupons tests (Phase 4). Pure logic: verification status, expiring soon,
// ordering, filtering, grouping, used state, copy fallback. Run: node app/tests/market-coupons.mjs
import { validateOffer, displayOffer } from '../src/market/offers.js';
import { runEngine } from '../src/market/engine.js';
import {
  EXPIRING_SOON_MS, MAX_USED_COUPONS, COUPON_CODE_RE,
  couponStatus, isCouponVerified, isExpiringSoon, expiringSoonCoupons,
  compareCoupons, sortCoupons, filterCoupons, groupCouponsByMerchant,
  expiringFavorites, isCouponUsed, markCouponUsed, copyCouponCode,
} from '../src/market/coupons.js';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures++; console.log('FAIL:', name); } else console.log('ok:', name); };

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const base = {
  id: 'c1', category: 'coupons', title: '20% off shoes', merchant: 'Shoe Store',
  url: 'https://shop.example.com/coupons/shoes', code: 'STEP20',
  source: { name: 'Shoe Store', kind: 'merchant' }, fetchedAt: iso(-2), expiresAt: iso(72),
};
const shown = (o) => displayOffer(o, NOW);

// ---------- validation (Phase 1 rules, extended by the prompt) ----------
check('coupon code pattern accepts 3-32 alphanumerics/dashes', COUPON_CODE_RE.test('SAVE-20') && COUPON_CODE_RE.test('a'.repeat(32)));
check('coupon code pattern rejects too short, too long, spaces, underscores',
  !COUPON_CODE_RE.test('AB') && !COUPON_CODE_RE.test('a'.repeat(33)) && !COUPON_CODE_RE.test('SAVE 20') && !COUPON_CODE_RE.test('SAVE_20'));
check('coupon with no code is invalid (hidden by the engine)',
  !validateOffer({ ...base, code: undefined }).ok && runEngine([{ ...base, code: undefined }], { now: NOW }).offers.length === 0);
check('coupon with no end date is invalid (hidden by the engine)',
  !validateOffer({ ...base, expiresAt: undefined }).ok && runEngine([{ ...base, expiresAt: undefined }], { now: NOW }).offers.length === 0);
check('coupon with a bad code is invalid', !validateOffer({ ...base, code: 'x' }).ok);
check('coupon with a named merchant, source, price-check time and https link is valid', validateOffer(base).ok);
check('expired coupon is hidden by the engine (never shown as expired)',
  runEngine([{ ...base, id: 'old', expiresAt: iso(-1) }], { now: NOW }).offers.length === 0);

// ---------- verification status ----------
check('verified: source confirmed the code works AND the check is fresh (< 24h)',
  couponStatus({ ...base, verifiedAt: iso(-2) }, NOW) === 'verified');
check('verified at exactly 24h is still fresh (same freshness rule as prices)',
  couponStatus({ ...base, verifiedAt: iso(-24) }, NOW) === 'verified');
check('stale confirmation (> 24h) is NOT verified', couponStatus({ ...base, verifiedAt: iso(-25) }, NOW) === 'unverified');
check('no confirmation at all is NOT verified', couponStatus(base, NOW) === 'unverified');
check('a future confirmation beyond the 5-minute grace is NOT verified',
  couponStatus({ ...base, verifiedAt: iso(1) }, NOW) === 'unverified');
check('expired coupon reports expired, never verified',
  couponStatus({ ...base, verifiedAt: iso(-2), expiresAt: iso(-1) }, NOW) === 'expired');
check('invalid coupon reports invalid (no code, no end date, wrong category)',
  couponStatus({ ...base, code: 'x' }, NOW) === 'invalid'
  && couponStatus({ ...base, expiresAt: undefined }, NOW) === 'invalid'
  && couponStatus({ ...base, category: 'deals' }, NOW) === 'invalid');
check('isCouponVerified is true only for the verified state',
  isCouponVerified({ ...base, verifiedAt: iso(-2) }, NOW) && !isCouponVerified(base, NOW));

// ---------- expiring soon ----------
check('expiring soon: ends within 48h', isExpiringSoon({ ...base, expiresAt: iso(47) }, NOW));
check('expiring soon: ends in exactly 48h counts', isExpiringSoon({ ...base, expiresAt: iso(48) }, NOW));
check('expiring soon: ends in 49h does not count', !isExpiringSoon({ ...base, expiresAt: iso(49) }, NOW));
check('expiring soon: already expired does not count', !isExpiringSoon({ ...base, expiresAt: iso(-1) }, NOW));
check('expiring soon: no end date does not count', !isExpiringSoon({ ...base, expiresAt: undefined }, NOW));
check('EXPIRING_SOON_MS is 48h', EXPIRING_SOON_MS === 48 * 3600e3);
const soonList = expiringSoonCoupons([
  { ...base, id: 's1', expiresAt: iso(30) },
  { ...base, id: 's2', expiresAt: iso(10) },
  { ...base, id: 's3', expiresAt: iso(100) },
  { ...base, id: 's4', category: 'deals', expiresAt: iso(5) },
  { ...base, id: 's5', expiresAt: iso(-2) },
], NOW);
check('expiringSoonCoupons returns only live coupons within 48h, ending soonest first',
  soonList.map((o) => o.id).join() === 's2,s1');

// ---------- ordering ----------
const oA = shown({ ...base, id: 'oa', url: 'https://a.example.com/1', expiresAt: iso(10), priceCents: 8000, listPriceCents: 10000 }); // 20%
const oB = shown({ ...base, id: 'ob', url: 'https://b.example.com/1', expiresAt: iso(5), priceCents: 9000, listPriceCents: 10000 }); // 10%
const oC = shown({ ...base, id: 'oc', url: 'https://c.example.com/1', expiresAt: iso(5), priceCents: 5000, listPriceCents: 10000 }); // 50%
check('coupon order: ending soonest first (before discount)', sortCoupons([oA, oB, oC], NOW).map((o) => o.id).join() === 'oc,ob,oa');
const oD = shown({ ...base, id: 'od', url: 'https://d.example.com/1', expiresAt: iso(5), priceCents: 9000, listPriceCents: 10000, fetchedAt: iso(-1) });
const oE = shown({ ...base, id: 'oe', url: 'https://e.example.com/1', expiresAt: iso(5), priceCents: 9000, listPriceCents: 10000, fetchedAt: iso(-10) });
check('coupon order tie on end date: biggest verified discount first, then freshest check',
  sortCoupons([oE, oD, oB], NOW).map((o) => o.id).join() === 'od,ob,oe');
check('compareCoupons is deterministic on identical offers', compareCoupons(oB, { ...oB }, NOW) === 0);

// ---------- filtering ----------
const mix = [
  { ...base, id: 'f1', verifiedAt: iso(-2), expiresAt: iso(10) },
  { ...base, id: 'f2', title: '$15 off orders over $75', merchant: 'HomeGoods', code: 'HOME15', expiresAt: iso(100) },
  { ...base, id: 'f3', title: '50% off home goods', merchant: 'HomeGoods', code: 'HOME50', verifiedAt: iso(-3), expiresAt: iso(200) },
  { ...base, id: 'f4', category: 'deals', title: 'Not a coupon' },
];
check('verified only keeps coupons with a fresh confirmation',
  filterCoupons(mix, { verifiedOnly: true, now: NOW }).map((o) => o.id).join() === 'f1,f3');
check('expiring soon filter keeps only coupons ending within 48h',
  filterCoupons(mix, { expiringSoon: true, now: NOW }).map((o) => o.id).join() === 'f1');
check('merchant filter is exact', filterCoupons(mix, { merchant: 'HomeGoods', now: NOW }).map((o) => o.id).join() === 'f2,f3');
check('search matches title, merchant or code (case-insensitive)',
  filterCoupons(mix, { q: 'home15', now: NOW }).map((o) => o.id).join() === 'f2'
  && filterCoupons(mix, { q: 'SHOE', now: NOW }).map((o) => o.id).join() === 'f1');
check('filters combine (verified + merchant)', filterCoupons(mix, { verifiedOnly: true, merchant: 'HomeGoods', now: NOW }).map((o) => o.id).join() === 'f3');
check('non-coupon offers never pass the coupon filter', filterCoupons(mix, { now: NOW }).every((o) => o.category === 'coupons'));

// ---------- grouping ----------
const groups = groupCouponsByMerchant([
  { ...base, id: 'g1', merchant: 'Zeta', expiresAt: iso(10) },
  { ...base, id: 'g2', merchant: 'Alpha', expiresAt: iso(5) },
  { ...base, id: 'g3', merchant: 'Zeta', expiresAt: iso(3) },
], NOW);
check('grouping: merchants alphabetical, coupons in page order inside each group',
  groups.map((g) => g.merchant).join() === 'Alpha,Zeta'
  && groups.find((g) => g.merchant === 'Zeta').coupons.map((o) => o.id).join() === 'g3,g1');

// ---------- expiry alert (saved coupons) ----------
const alertList = expiringFavorites([
  { ...base, id: 'a1', expiresAt: iso(10) },
  { ...base, id: 'a2', expiresAt: iso(100) },
  { ...base, id: 'a3', expiresAt: iso(20) },
], ['a1', 'a2', 'a3'], NOW);
check('expiring favorites: only saved coupons ending within 48h, soonest first',
  alertList.map((o) => o.id).join() === 'a1,a3');
check('expiring favorites: unsaved coupons never alert',
  expiringFavorites([{ ...base, id: 'a1', expiresAt: iso(10) }], [], NOW).length === 0);

// ---------- "used" state ----------
check('isCouponUsed reads the list', isCouponUsed(['x', 'y'], 'x') && !isCouponUsed(['x'], 'z'));
check('markCouponUsed adds the id first and dedupes', markCouponUsed(['a', 'b'], 'c').join() === 'c,a,b' && markCouponUsed(['a', 'b'], 'a').join() === 'a,b');
check('markCouponUsed caps the list at MAX_USED_COUPONS',
  markCouponUsed(Array.from({ length: MAX_USED_COUPONS }, (_, i) => `u${i}`), 'new').length === MAX_USED_COUPONS
  && markCouponUsed(Array.from({ length: MAX_USED_COUPONS }, (_, i) => `u${i}`), 'new')[0] === 'new');

// ---------- copy (no DOM in this runner) ----------
const copied = await copyCouponCode('STEP20');
check('copy returns false (never throws) with no DOM available', copied === false);
check('copy with an empty code returns false', (await copyCouponCode('')) === false);

if (failures) { console.log(`\n${failures} check(s) failed`); process.exitCode = 1; }
else console.log('\nAll checks passed');
