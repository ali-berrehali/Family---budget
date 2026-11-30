// Family Market Amazon Associates primitives (Phase 5).
//
// The implementation moved to affiliate.js in Phase 6 (the generic Affiliate Engine);
// this module only re-exports the Phase 5 names so existing import sites
// (offers.js previously, app/tests/market-amazon.mjs) keep working unchanged.
export { safeUrl, isAmazonUrl, validAmazonTag, buildAmazonUrl } from './affiliate.js';
