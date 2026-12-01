// Family Market Affiliate Engine (Phase 6): a generic affiliate registry + link builder.
// Pure functions (no React, no storage, no network) so they can be unit tested.
//
// This generalises the Phase 5 Amazon plumbing: every network is one registry entry
// { id, name, hosts, tagParam, tagPattern, envVar }. The tag is applied at RENDER time
// only (outboundUrl in offers.js) — it is never stored in offer data or in the per-phone
// cache, so changing a tag never stales saved deals. No affiliate network account is
// created here, no API keys are used, and no prices are fetched automatically.
// Adding a new network later is just a registry entry here + a tag field in config.js
// (see docs/FAMILY_MARKET.md, Phase 6). No click tracking exists anywhere in this
// module: building a link sends nothing to any server (see the privacy note in the docs).

// Amazon Associates tracking IDs look like "yourname-20": letters/digits/dashes, ending
// in "-2" + one digit. The pattern lives on the registry entry so each future network
// can define its own tag format; a network without a pattern accepts no tag at all.
const AMAZON_TAG = /^[a-z0-9][a-z0-9-]{1,60}-2\d$/i;

// The registry. Amazon is the first and ONLY registered network, with its Phase 5 rules
// unchanged: tag via VITE_AMAZON_TAG (config.js AFFILIATE.amazonTag), amazon.com domains.
// No other network is registered or enabled by default.
export const AFFILIATE_NETWORKS = Object.freeze([
  Object.freeze({
    id: 'amazon',
    name: 'Amazon Associates',
    hosts: /(^|\.)amazon\.com$/i,
    tagParam: 'tag',
    tagPattern: AMAZON_TAG,
    envVar: 'VITE_AMAZON_TAG',
  }),
]);

export const networkById = (id) => AFFILIATE_NETWORKS.find((n) => n.id === id) || null;

export function safeUrl(u) {
  try {
    const url = new URL(u);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

// The network a URL belongs to, by host. Returns null for any URL outside every
// registered network (including other Amazon regions and lookalike hosts).
export function networkForUrl(u) {
  const hostname = safeUrl(u)?.hostname || '';
  return AFFILIATE_NETWORKS.find((n) => n.hosts.test(hostname)) || null;
}

export const isAmazonUrl = (u) => networkForUrl(u)?.id === 'amazon';

// A tag is valid only for its own network's pattern. Unknown network (or no network):
// no tag is ever valid, so no tag is ever added.
export const validTag = (tag, network) =>
  !!network && typeof tag === 'string' && network.tagPattern instanceof RegExp && network.tagPattern.test(tag);
export const validAmazonTag = (tag) => validTag(tag, networkById('amazon'));

// The configured tag for a network, from the affiliate config passed in (config.js
// AFFILIATE). `tags` is a per-network map for future networks; Amazon keeps its
// existing `amazonTag` field, so nothing about Phase 5 changes. Only a registered
// network ever has a tag — an unknown network id returns '' even if a tags map names it.
export function tagForNetwork(network, affiliate = {}) {
  if (!network || !AFFILIATE_NETWORKS.includes(network)) return '';
  const fromMap = affiliate?.tags?.[network.id];
  if (typeof fromMap === 'string') return fromMap;
  if (network.id === 'amazon') return affiliate?.amazonTag || '';
  return '';
}

// Build the link a "Visit Store" button opens for a product URL on one network.
// - Unsafe (non-https, credentials, unparsable) URLs: null — no button is rendered.
// - Unknown network: returned unchanged, never tagged.
// - Not the network's domain: returned unchanged, never tagged.
// - The network's domain: any existing tag param is removed first, then the configured
//   tag is added only when it is a real, valid tag — so a foreign tag is never passed
//   through and a tag is never duplicated. All other query params are preserved.
export function buildAffiliateUrl(u, networkId, tag) {
  const url = safeUrl(u);
  if (!url) return null;
  const network = networkById(networkId);
  if (!network) return url.toString();
  if (!network.hosts.test(url.hostname)) return url.toString();
  url.searchParams.delete(network.tagParam);
  if (validTag(tag, network)) url.searchParams.set(network.tagParam, tag);
  return url.toString();
}

// Amazon entry point, kept from Phase 5 so existing import sites do not change.
export function buildAmazonUrl(u, tag) {
  return buildAffiliateUrl(u, 'amazon', tag);
}
