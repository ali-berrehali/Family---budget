// Family Market Amazon Associates plumbing (Phase 5). Pure functions (no React, no storage,
// no network) so they can be unit tested.
//
// The associate tag is configured ONLY through the VITE_AMAZON_TAG environment variable
// (config.js AFFILIATE.amazonTag); it is never hard-coded and never invented. Until the
// owner joins Amazon Associates and sets the tag, Amazon links render untagged and the
// disclosure says so. The tag is applied at RENDER time only (outboundUrl in offers.js) —
// it is never stored in offer data or in the per-phone cache, so changing the tag never
// stales saved deals. No Amazon Associates account is created here, no Product Advertising
// API is called, and no Amazon prices are fetched automatically.

const AMAZON_HOSTS = /(^|\.)amazon\.com$/i;
const AMAZON_TAG = /^[a-z0-9][a-z0-9-]{1,60}-2\d$/i;

export function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

export const isAmazonUrl = (u) => AMAZON_HOSTS.test(safeUrl(u)?.hostname || '');
export const validAmazonTag = (tag) => typeof tag === 'string' && AMAZON_TAG.test(tag);

// Build the link a "Visit Store" button opens for a product URL.
// - Unsafe (non-https, credentials, unparsable) URLs: null — no button is rendered.
// - Not amazon.com: returned unchanged, never tagged.
// - amazon.com: any existing tag is removed first, then the configured tag is added only
//   when it is a real, valid tag — so a foreign tag is never passed through and a tag is
//   never duplicated. All other query params are preserved.
export function buildAmazonUrl(u, tag) {
  const url = safeUrl(u);
  if (!url) return null;
  if (!AMAZON_HOSTS.test(url.hostname)) return url.toString();
  url.searchParams.delete('tag');
  if (validAmazonTag(tag)) url.searchParams.set('tag', tag);
  return url.toString();
}
