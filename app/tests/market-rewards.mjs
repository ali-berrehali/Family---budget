// Family Market rewards tests (Phase 7). Pure logic: validation, the no-invented-progress
// rule, expiry, ordering, filtering, grouping, claimed state. Run: node app/tests/market-rewards.mjs
import { validateOffer, displayOffer } from '../src/market/offers.js';
import { runEngine } from '../src/market/engine.js';
import {
  REWARD_EXPIRING_SOON_MS, MAX_CLAIMED_REWARDS, REWARD_TYPES,
  rewardStatus, rewardProgress, hasRewardProgress, isRewardExpiringSoon, expiringSoonRewards,
  compareRewards, sortRewards, filterRewards, groupRewardsByMerchant,
  isRewardClaimed, markRewardClaimed, unmarkRewardClaimed,
} from '../src/market/rewards.js';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures++; console.log('FAIL:', name); } else console.log('ok:', name); };

const NOW = Date.parse('2026-11-30T12:00:00.000Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const base = {
  id: 'r1', category: 'rewards', title: 'Earn 100 points at Coffee Corner', merchant: 'Coffee Corner',
  url: 'https://example.com/rewards/coffeecorner',
  source: { name: 'Coffee Corner', kind: 'merchant' }, fetchedAt: iso(-2),
  rewardType: 'points', rewardValue: 100, expiresAt: iso(120),
};
const shown = (o) => displayOffer(o, NOW);

// ---------- validation (Phase 1 rules, extended by the prompt) ----------
check('reward types are points, cashback, bonus', REWARD_TYPES.join() === 'points,cashback,bonus');
check('reward with a named merchant, source, price-check time, https link, type and value is valid', validateOffer(base).ok);
check('reward with no end date is invalid (hidden by the engine)',
  !validateOffer({ ...base, expiresAt: undefined }).ok && runEngine([{ ...base, expiresAt: undefined }], { now: NOW }).offers.length === 0);
check('reward with no value is invalid (hidden by the engine)',
  !validateOffer({ ...base, rewardValue: undefined }).ok && runEngine([{ ...base, rewardValue: undefined }], { now: NOW }).offers.length === 0);
check('reward value 0 or negative is invalid', !validateOffer({ ...base, rewardValue: 0 }).ok && !validateOffer({ ...base, rewardValue: -5 }).ok);
check('reward value must be a finite number', !validateOffer({ ...base, rewardValue: '100' }).ok && !validateOffer({ ...base, rewardValue: NaN }).ok);
check('reward with no type or a bad type is invalid',
  !validateOffer({ ...base, rewardType: undefined }).ok && !validateOffer({ ...base, rewardType: 'miles' }).ok);
check('reward with a non-https link is invalid', !validateOffer({ ...base, url: 'http://example.com/r' }).ok);
check('expired reward is hidden by the engine (never shown as expired)',
  runEngine([{ ...base, id: 'old', expiresAt: iso(-1) }], { now: NOW }).offers.length === 0);
check('valid reward passes the engine and keeps its value and type',
  runEngine([base], { now: NOW }).offers[0].rewardValue === 100
  && runEngine([base], { now: NOW }).offers[0].rewardType === 'points');

// ---------- status ----------
check('active reward reports active', rewardStatus(base, NOW) === 'active');
check('expired reward reports expired', rewardStatus({ ...base, expiresAt: iso(-1) }, NOW) === 'expired');
check('invalid reward reports invalid (no value, no end date, wrong category)',
  rewardStatus({ ...base, rewardValue: 0 }, NOW) === 'invalid'
  && rewardStatus({ ...base, expiresAt: undefined }, NOW) === 'invalid'
  && rewardStatus({ ...base, category: 'deals' }, NOW) === 'invalid');

// ---------- progress: the honesty rule — no invented balances ----------
// A progress bar appears ONLY when the source provided a real { current, target } pair.
check('no progress data at all: no bar, no percentage (null)',
  rewardProgress(base) === null && !hasRewardProgress(base));
check('real progress from the source: current, target and pct',
  JSON.stringify(rewardProgress({ ...base, progress: { current: 40, target: 100 } })) === JSON.stringify({ current: 40, target: 100, pct: 40 }));
check('progress at 0 of 100 is real progress (0% shown)', rewardProgress({ ...base, progress: { current: 0, target: 100 } })?.pct === 0);
check('progress complete (100 of 100) is 100%', rewardProgress({ ...base, progress: { current: 100, target: 100 } })?.pct === 100);
check('malformed progress never renders a bar: missing target',
  rewardProgress({ ...base, progress: { current: 40 } }) === null);
check('malformed progress never renders a bar: missing current',
  rewardProgress({ ...base, progress: { target: 100 } }) === null);
check('malformed progress never renders a bar: target 0',
  rewardProgress({ ...base, progress: { current: 0, target: 0 } }) === null);
check('malformed progress never renders a bar: negative current',
  rewardProgress({ ...base, progress: { current: -5, target: 100 } }) === null);
check('malformed progress never renders a bar: current above target',
  rewardProgress({ ...base, progress: { current: 120, target: 100 } }) === null);
check('malformed progress never renders a bar: non-numeric values',
  rewardProgress({ ...base, progress: { current: '40', target: 100 } }) === null
  && rewardProgress({ ...base, progress: { current: 40, target: NaN } }) === null);
check('malformed progress never hides the reward itself (validation ignores progress)',
  validateOffer({ ...base, progress: { current: 120, target: 100 } }).ok
  && runEngine([{ ...base, progress: { current: 120, target: 100 } }], { now: NOW }).offers.length === 1);

// ---------- expiring soon ----------
check('expiring soon: ends within 48h', isRewardExpiringSoon({ ...base, expiresAt: iso(47) }, NOW));
check('expiring soon: ends in exactly 48h counts', isRewardExpiringSoon({ ...base, expiresAt: iso(48) }, NOW));
check('expiring soon: ends in 49h does not count', !isRewardExpiringSoon({ ...base, expiresAt: iso(49) }, NOW));
check('expiring soon: already expired does not count', !isRewardExpiringSoon({ ...base, expiresAt: iso(-1) }, NOW));
check('expiring soon: no end date does not count', !isRewardExpiringSoon({ ...base, expiresAt: undefined }, NOW));
check('REWARD_EXPIRING_SOON_MS is 48h', REWARD_EXPIRING_SOON_MS === 48 * 3600e3);
const soonList = expiringSoonRewards([
  { ...base, id: 's1', expiresAt: iso(30) },
  { ...base, id: 's2', expiresAt: iso(10) },
  { ...base, id: 's3', expiresAt: iso(100) },
  { ...base, id: 's4', category: 'deals', expiresAt: iso(5) },
  { ...base, id: 's5', expiresAt: iso(-2) },
], NOW);
check('expiringSoonRewards returns only live rewards within 48h, ending soonest first',
  soonList.map((o) => o.id).join() === 's2,s1');

// ---------- ordering ----------
const oA = shown({ ...base, id: 'oa', url: 'https://a.example.com/1', expiresAt: iso(10), rewardValue: 50 });
const oB = shown({ ...base, id: 'ob', url: 'https://b.example.com/1', expiresAt: iso(5), rewardValue: 20 });
const oC = shown({ ...base, id: 'oc', url: 'https://c.example.com/1', expiresAt: iso(5), rewardValue: 200 });
check('reward order: ending soonest first (before value)', sortRewards([oA, oB, oC], NOW).map((o) => o.id).join() === 'oc,ob,oa');
const oD = shown({ ...base, id: 'od', url: 'https://d.example.com/1', expiresAt: iso(5), rewardValue: 20, fetchedAt: iso(-1) });
const oE = shown({ ...base, id: 'oe', url: 'https://e.example.com/1', expiresAt: iso(5), rewardValue: 20, fetchedAt: iso(-10) });
check('reward order tie on end date: biggest value first, then freshest check',
  sortRewards([oE, oD, oB], NOW).map((o) => o.id).join() === 'od,ob,oe');
check('compareRewards is deterministic on identical offers', compareRewards(oB, { ...oB }, NOW) === 0);

// ---------- filtering ----------
const mix = [
  { ...base, id: 'f1', expiresAt: iso(10), rewardType: 'points', rewardValue: 100 },
  { ...base, id: 'f2', title: '$5 cashback at GreenGrocer', merchant: 'GreenGrocer', rewardType: 'cashback', rewardValue: 5, expiresAt: iso(100) },
  { ...base, id: 'f3', title: '$10 sign-up bonus at FreshMart', merchant: 'FreshMart', rewardType: 'bonus', rewardValue: 10, expiresAt: iso(200) },
  { ...base, id: 'f4', category: 'deals', title: 'Not a reward' },
];
check('expiring soon filter keeps only rewards ending within 48h',
  filterRewards(mix, { expiringSoon: true, now: NOW }).map((o) => o.id).join() === 'f1');
check('merchant filter is exact', filterRewards(mix, { merchant: 'GreenGrocer', now: NOW }).map((o) => o.id).join() === 'f2');
check('type filter keeps only that reward type',
  filterRewards(mix, { type: 'cashback', now: NOW }).map((o) => o.id).join() === 'f2'
  && filterRewards(mix, { type: 'bonus', now: NOW }).map((o) => o.id).join() === 'f3');
check('claimed filter keeps only claimed rewards',
  filterRewards(mix, { claimed: true, claimedIds: ['f2'], now: NOW }).map((o) => o.id).join() === 'f2');
check('unclaimed filter keeps only unclaimed rewards',
  filterRewards(mix, { claimed: false, claimedIds: ['f2'], now: NOW }).map((o) => o.id).join() === 'f1,f3');
check('search matches title, merchant or code (case-insensitive)',
  filterRewards(mix, { q: 'GREEN', now: NOW }).map((o) => o.id).join() === 'f2'
  && filterRewards(mix, { q: 'coffee', now: NOW }).map((o) => o.id).join() === 'f1');
check('filters combine (type + merchant)', filterRewards(mix, { type: 'bonus', merchant: 'FreshMart', now: NOW }).map((o) => o.id).join() === 'f3');
check('non-reward offers never pass the reward filter', filterRewards(mix, { now: NOW }).every((o) => o.category === 'rewards'));

// ---------- grouping ----------
const groups = groupRewardsByMerchant([
  { ...base, id: 'g1', merchant: 'Zeta', expiresAt: iso(10) },
  { ...base, id: 'g2', merchant: 'Alpha', expiresAt: iso(5) },
  { ...base, id: 'g3', merchant: 'Zeta', expiresAt: iso(3) },
], NOW);
check('grouping: merchants alphabetical, rewards in page order inside each group',
  groups.map((g) => g.merchant).join() === 'Alpha,Zeta'
  && groups.find((g) => g.merchant === 'Zeta').rewards.map((o) => o.id).join() === 'g3,g1');

// ---------- "claimed" state ----------
check('isRewardClaimed reads the list', isRewardClaimed(['x', 'y'], 'x') && !isRewardClaimed(['x'], 'z'));
check('markRewardClaimed adds the id first and dedupes', markRewardClaimed(['a', 'b'], 'c').join() === 'c,a,b' && markRewardClaimed(['a', 'b'], 'a').join() === 'a,b');
check('markRewardClaimed caps the list at MAX_CLAIMED_REWARDS',
  markRewardClaimed(Array.from({ length: MAX_CLAIMED_REWARDS }, (_, i) => `u${i}`), 'new').length === MAX_CLAIMED_REWARDS
  && markRewardClaimed(Array.from({ length: MAX_CLAIMED_REWARDS }, (_, i) => `u${i}`), 'new')[0] === 'new');
check('unmarkRewardClaimed removes the id (the undo)', unmarkRewardClaimed(['a', 'b', 'c'], 'b').join() === 'a,c');
check('unmarkRewardClaimed leaves the list alone when the id is absent', unmarkRewardClaimed(['a'], 'z').join() === 'a');

if (failures) { console.log(`\n${failures} check(s) failed`); process.exitCode = 1; }
else console.log('\nAll checks passed');
