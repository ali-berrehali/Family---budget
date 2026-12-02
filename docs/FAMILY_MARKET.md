# Family Market

Deals, coupons, affiliate offers, rewards and property deals inside Family Budget.

## Owner sign-in (O-3, 2 Dec 2026)

The shared owner key is replaced by an email-code owner sign-in, an owner allowlist
and an append-only audit log. See [MARKET_OWNER_SIGNIN.md](MARKET_OWNER_SIGNIN.md). This
supersedes the owner-key notes below. Not applied to the live project yet.

## Blocker fixes (30 Nov 2026, owner review)

Branch `claude/project-thread-84h8ci`, on top of Phase 13. Nothing merged, published,
tagged or applied. These supersede the matching notes elsewhere in this file.

1. **Old Android WebViews no longer blank the app.** `t()` in `app/src/market/i18n.js`
   fills variables with `split/join` instead of `String.prototype.replaceAll` (missing
   before Chrome 85). Since Phase 10 the Home Market section ran it on app start, so the
   whole app rendered nothing there (the Android emulator CI job failed from PR #20).
2. **Market is English only (owner decision).** No Arabic strings, no language toggle,
   no RTL / `dir` handling, US/USD only (the country/currency picker and the other
   locations are gone). An old saved `marketLang: 'ar'` is ignored. This replaces the
   Phase 02 EN+AR spec.
3. **Migration (`supabase/market_offers.sql`, still NOT applied):**
   - `mk_offers` is `VOLATILE`; as `STABLE` it failed on every call ("INSERT is not
     allowed in a non-volatile function"). All counters go through `mk_limit()`;
     the `market_offer_reads` table is gone. Closes O-5.
   - New offers start **hidden** (column default and `mk_insert`); the owner approves.
   - `mk_insert` ignores caller `verifiedAt` (always null), `fetchedAt` (server time)
     and source (Curated).
   - The admin RPCs need the **owner key**: `mk_insert(p_admin_key, p_offer)`,
     `mk_admin_offers(p_admin_key)`, `mk_reports(p_admin_key)`,
     `mk_set_hidden(p_admin_key, p_id, p_hidden)`. Without it they return
     `{error:'not_allowed'}`. The owner sets it once in the SQL editor:
     `select public.mk_set_admin_key('<random secret, 24+ characters>');` (only its
     sha256 is stored; not callable by anon). Wrong keys: 20 per network per day.
     The dashboard asks for the key, keeps it in memory for the visit only (never
     saved), and sends it only to these RPCs.
   - Tested on a throwaway Postgres 16: `supabase/tests/market_offers_test.sql`
     (23 checks), now run in CI. Closes O-2 for syntax; still check in the Supabase
     SQL editor when the owner applies it.
   - **O-3 is reduced, not closed.** The functions are still executable by anon (the
     app has no Supabase Auth, so PostgREST could not reach them otherwise), but they
     do nothing without the owner key. The owner key is one shared secret, not a
     login: whoever learns it can moderate until it is rotated with
     `mk_set_admin_key`, and there are no per-person accounts or audit trail. The real
     fix is still Supabase Auth with an owner login and authenticated-only grants.
4. **CI:** the demo/tagged browser tests ran `node app/tests/...` after `cd app` and never
   ran; they now run from the repo root. New CI steps: owner-dashboard test against a
   mocked Supabase (`app/tests/market-admin-ui.cjs`, curated build) and the migration
   test on the runner's Postgres.

## Rules the module follows
- No fake data. Offers appear only from a configured, real source. Each offer needs a named source and the time
  its price was checked. Prices older than 24 hours are hidden. Expired offers are hidden. "Was" prices must be
  above the price. Coupons and flash sales need an end date.
- No new backend. Later phases use the existing Supabase project (same RLS-closed tables + security-definer RPC
  pattern as `rental_listings.sql`).
- Separate from budget data. The market does not read or write `family_budget_db_v1`, the sync state, or the
  encryption keys, and adds no saved keys (checked by `tests/market-ui.cjs`).
- Property deals link to the existing Find a home / Post rental board. Listings are not copied.
- Affiliate links: the Amazon tag is added only to amazon.com links and only when a real tag is set in
  `src/market/config.js`. Links open with `rel="sponsored noopener noreferrer"`. A disclosure is on every screen.

## Phase 2 — UI/UX Design (done, not merged)
Design system + all Market screens, no new data sources, no backend changes.

- **Design system** (`app/src/market/market.css`): Premium Luxury / Modern Fintech / Minimalist.
  Reuses the app's shared tokens (`--c-primary` / `--c-card` / `--c-line`, `bg-card`, `border-line`,
  `text-accent`) and primitives (`Card`, `PageHeader`, `Empty`, `Button`, `Chip`, `Sheet`, `IconTile`),
  so Market follows the phone's chosen design and light/dark mode. Market-only premium touches are
  scoped gold accents for deal highlights and badges. No new dependencies, no new fonts.
  Note: this branch predates the design switcher (PR #9, on `main` only); market.css uses only
  the shared `--c-*` vars, so it adapts to any design that redefines them once the branches join.
- **Pages** (HashRouter, all behind `MARKET_ENABLED`): `#/market` hub (header, search bar, location
  selector, Today's Best Deals, Hot Deals, Flash Sales, Coupons, Amazon Deals, Rewards, Property
  Deals, Featured Merchants), `#/market/categories` (10 product categories), `#/market/deal/:id`,
  `#/market/coupons`, `#/market/rewards`, `#/market/favorites`, `#/market/search`,
  `#/market/preview` (demo only). The Phase 1 `#/market?c=<section>` behaviour still works.
  Home keeps the Phase 1 Market tile; the bottom nav is unchanged.
- **Language + RTL** (`app/src/market/i18n.js`): EN + AR dictionaries for Market screens only.
  Language toggle in the Market header, stored as per-phone pref `marketLang` (default `en`).
  AR sets `document.documentElement` `dir="rtl"` / `lang="ar"` while on Market screens and restores
  on leave. Layouts use flex and logical properties, no hard-coded left/right.
- **Location** (`marketLocation` per-phone pref, default US/USD): country/currency selector in the
  Market header and in Search filters. It is a preference only — no source tags offers by country
  or currency yet, so it does not filter results.
- **Data separation**: `app/src/market/data.js` is a thin adapter over `loadOffers`/`visibleOffers`
  (all Phase 1 rules still apply). `app/src/market/demo.js` holds sample content for design review
  only, gated by `MARKET_DEMO` (default off; build with `VITE_MARKET_DEMO=1`), rendered only on
  `#/market/preview` with a visible "Demo preview — sample content, not a real deal" badge on every
  card. Demo data never appears on real routes (checked by `tests/market-ui.cjs` in both modes).
  Product imagery is local CSS/SVG placeholder tiles only — zero external requests.
- **Favorites** are kept in memory only for the visit (`app/src/market/favorites.js`): Phase 2
  deliberately adds no saved keys and touches no budget data. Persistence is the already-planned
  Phase 5 work (saved deals and alerts, per phone, in the existing secure store). A deal saved
  from the demo preview stays on the preview — even a favorited demo deal never appears on the
  real Favorites route (the demo-leak rule).
- **Product categories** are a browse taxonomy (10 categories). Offers carry no product-category
  tag yet, so choosing one honestly shows an empty state instead of invented matches.
- **States + accessibility**: every screen has loading (skeleton), empty (honest) and error
  (message + retry) states; semantic landmarks/headings, aria-labels on icon-only buttons,
  visible focus styles, keyboard-navigable controls.
- **Tests**: `app/tests/market-design.mjs` (unit: i18n parity, demo gating, filter rules, routes),
  `app/tests/market-ui.cjs` (browser: new screens, empty states, language toggle + RTL, location
  pref, preview badge in demo mode, no demo leak to real routes, budget data unchanged, no new
  saved keys, no outside requests). CI also builds a demo preview and runs `market-ui` against it
  (`MARKET_DEMO=1`, port 4174).

## Phase 3 — Deals Engine (done, not merged)

The engine feeds every Market page with real offers, from ingestion to display. It invents
nothing: with no source configured the market stays honestly empty, and a failing source never
breaks the others or the app.

**Pipeline** (`app/src/market/engine.js`, pure functions, no React/storage/network):
ingest → validate (Phase 1 `offers.js` rules, unchanged) → display (stale price hidden, offer
kept) → dedupe → rank → show. `runEngine` returns `{ offers, hidden }` where `hidden` counts
why offers never reached the screen — `{ invalid, expired, stalePrice, duplicate, total }`,
diagnostics only, no user data. A stale-priced offer is shown without a price, so it is counted
in `stalePrice` but not in `total`.

**Dedupe:** identity is merchant + normalized URL (lowercased, trailing slash stripped, tracking
parameters `tag`, `utm_*`, `fbclid`, `gclid`, `msclkid`, `ref`, `ref_*` removed, other parameters
sorted). Winner: freshest price check, then biggest verified discount, then ending soonest,
then lowest id.

**Ranking:** one deterministic order for both ranked sections — biggest verified discount first,
then freshest price check, then ending soonest (no end date sorts last), then id. "Today's Best
Deals" is that order over the deals category; "Hot Deals" is the same order over verified
discounts of at least 20% (`HOT_MIN_PCT`).

**Cache + refresh** (`app/src/market/data.js`): per-phone cache with a 24h TTL (matches
`PRICE_MAX_AGE_HOURS`), kept inside the existing `family_budget_device_v1` prefs key
(`marketCache` field — no new saved keys), at most 8 categories / 100 offers each.
Stale-while-revalidate: saved deals show immediately (re-run through the engine so expired ones
hide), a background fetch refreshes them, and a failed fetch never clears the saved deals.
When nothing is configured, nothing is cached — the market never shows a fabricated
"last checked" time for a check that never happened. A configured source returning zero
offers is real data and is cached.
Every screen has a manual refresh button and shows the last-checked time; offline, the saved
deals stay on screen with a clearly shown "last checked" time. With nothing configured and
nothing saved, the market never shows a misleading offline banner — the state is "empty".

**Deal lifecycle:** ingest → validate → display → expire (automatic hiding on expiry or stale
price), with the hidden-reason counter above.

**Curated deals** (`app/src/market/curated.js`, `supabase/market_offers.sql`): the adapter reads
owner-curated offers through the `mk_offers` RPC (same POST pattern as family sync) and joins
`SOURCES`, but it is OFF by default (`MK_CURATED_ENABLED`, flipped only with
`VITE_MK_CURATED=1`). The migration follows the `rental_listings.sql` pattern (RLS-closed
tables, no direct policies, security-definer functions, `mk_caller()` network hash,
`mk_public()` offer shape, `mk_offers()` read — live, non-hidden, newest first, limit ≤ 100,
500 reads per network per day — and `mk_report()`, 3 reports hide). It is **read-only in Phase 3:
there is no insert RPC** — the owner inserts offers directly in Supabase until the admin phase
(Phase 11). **The migration is NOT applied to the live project; applying it needs the owner's
explicit approval.** No secrets or keys were added.

**States on every Market screen:** loading skeleton, honest empty state, source-error state
(message + retry), offline state. Status updates are announced to screen readers (`role="status"`,
aria-live polite) and every button has a clear label.

**Tests:** `app/tests/market-engine.mjs` (55 checks: ingest, filter, rank, cache, expiry, curated
adapter with a fake rpc, display-state decisions) and new checks in `app/tests/market-ui.cjs`
(refresh control, aria-live status, offline-with-no-sources honesty); `market-offers.mjs`
updated for the curated source (no source configured, not "no sources"). CI runs
`market-engine` alongside the other market suites.

## Phase 4 — Coupons Engine (done, not merged)

The Coupons Engine sits on the Phase 3 engine and adds everything coupon-specific. It
invents nothing: coupons come only from configured sources through the engine, and with no
source configured the Coupons page stays honestly empty.

**Coupon model + validation** (`app/src/market/offers.js`, unchanged, plus
`app/src/market/coupons.js`): a coupon is an offer with category `coupons` — code 3–32
alphanumerics/dashes, end date mandatory, named merchant, named source, price-check time,
https only. A coupon with no code or no end date fails validation and is hidden by the
engine. The curated adapter (`curated.js`) and the migration (`supabase/market_offers.sql`)
carry the new `verifiedAt` field (column `verified_at`, included in `mk_public()`); the
migration is still **NOT applied to the live project**.

**Verification status** (`couponStatus`): four states — `verified`, `unverified`, `expired`,
`invalid`. "Verified" means ONLY that the source confirmed the code works (`verifiedAt`)
AND that confirmation is fresh (< 24h, the same freshness rule as prices). A coupon that
fails either condition is shown as "not verified" — the verified badge is never shown on
it. Expired coupons are hidden by the engine, never shown as expired.

**Lifecycle + ordering:** active → expiring soon (ends within 48h, `EXPIRING_SOON_MS`, clear
amber badge) → expired (auto-hidden by the engine). Coupons page order: ending soonest
first, then biggest verified discount, then freshest price check, then id.

**Grouping + filtering** (`filterCoupons`, `groupCouponsByMerchant`, through the engine's
output — no duplicated logic): group by merchant (alphabetical), filters (verified only,
expiring soon, by merchant), search within coupons (title, merchant or code). The
"Expiring soon" section leads the page; its coupons are not repeated in the merchant groups
below — one coupon appears once.

**Copy + use:** one-tap copy of the code (`copyCouponCode`: Clipboard API with a hidden-
textarea fallback; returns false, never throws, when the clipboard is unavailable — the UI
then shows "Couldn't copy — long-press the code to copy it yourself"). Marking a coupon
"used" is per-phone state in the EXISTING `family_budget_device_v1` prefs key
(`marketUsedCoupons` field, at most 200 ids — `data.js` `useUsedCoupons()`; no new saved
keys, no budget-data writes). Redemption instructions (copy code → visit store → paste at
checkout) appear on the Coupons page and on Deal Details. Copy and expiry are announced to
screen readers (`role="status"`, aria-live polite).

**Expiry alert (in-app only):** an "Expiring soon" section on the Coupons page, plus a
`CouponExpiryAlert` card on the Market home surfacing saved (favorited) coupons ending
within 48h when the market opens. No push infrastructure. Favorites are session-only
(Phase 2 decision), so the alert only ever lists coupons saved on this visit; persistence of saved deals is planned for a
later phase. The Favorites page's "Expiring soon" section
now uses the same 48h rule (it previously listed any saved offer with an end date).

**States:** loading skeleton, honest empty state (including per-filter empty text), source-
error state (message + retry), offline state — the same Phase 3 status row.

**Tests:** `app/tests/market-coupons.mjs` (39 checks: validation, verification states,
expiry, ordering, filtering, grouping, used state, copy fallback) and new checks in
`app/tests/market-ui.cjs` (demo preview: verified badge on the confirmed coupon, "not
verified" + "ends soon" on the unconfirmed one ending in 48h, one-tap copy confirms
"Copied", mark-as-used persists per phone across a reload, no expiry alert on the home
when nothing saved is expiring soon). CI runs `market-coupons` alongside the other market
suites. The expired-coupon-hides case is unit-tested (the engine drops it); it cannot be
exercised in the browser suite because no real source is configured in the test env.

## Phase 5 — Amazon Associates (done, not merged)

The Amazon Associates plumbing: tagged links + a clear disclosure, built so it is ready
the day the owner sets a tag and a source feeds Amazon offers. It invents nothing and
creates nothing on Amazon's side: no Associates account is created here, no Product
Advertising API is called (that needs an approved Associates account + API keys + the
owner's approval), and no Amazon prices are fetched automatically.

**Link builder** (`app/src/market/amazon.js`, pure): `buildAmazonUrl(url, tag)` builds the
link a "Visit Store" button opens. It adds `tag=xxx-xx` only on amazon.com hosts
(`amazon.com` and subdomains such as `www.`/`smile.`) and only when the tag is a real,
valid tag — never on any other domain (including other Amazon regions such as
`.co.uk`/`.de` and lookalike hosts such as `amazon.com.evil.io`), never inventing a tag.
An existing tag is replaced, never duplicated; all other query params are preserved.
Unsafe links (non-https, credentials, unparsable) return `null`, so no button renders.
`outboundUrl` in `offers.js` now delegates to it (same behaviour as before, same
exports); the Phase 1 Amazon validation rules are unchanged (category `amazon` requires
source kind `amazon` + an amazon.com link).

**Tag configuration** (`app/src/market/config.js`): the tag lives in
`AFFILIATE.amazonTag` and is set ONLY through the `VITE_AMAZON_TAG` environment variable
(build with `VITE_AMAZON_TAG=yourname-20`). No tag is hard-coded in the repo and no
secrets are stored. Default stays empty (`''`) until the owner sets it after joining the
program. **How the owner joins:** sign up at Amazon Associates
(https://affiliate-program.amazon.com), get approved, copy the tracking ID
(`yourname-20`), then rebuild the app with `VITE_AMAZON_TAG=<tracking ID>`. Reminder:
the program requires **3 qualifying sales within 180 days** of joining, or the account
is closed — so the tag should only be set once real Amazon offers are flowing.

**Amazon offers in the engine:** they flow through the Phase 3 engine like any other
offer (validation, freshness, dedupe, ranking, cache). The tag is applied at render
time only — it is never stored in offer data or in the per-phone cache, so changing the
tag never stales saved deals (the engine passes the source URL through unchanged; the
render layer is what guarantees the outgoing link only ever carries the configured
tag). Amazon cards show the "price checked at" time, because Amazon prices can change.

**Disclosure** (`AmazonDisclosure` in `ui.jsx`): clear disclosure text wherever an
Amazon link appears — the home Amazon preview, the Amazon section page, Amazon cards,
and Amazon deal details. With a tag configured it says Family Budget may earn a
commission from qualifying purchases through Amazon Associates; without a tag it says
plainly that the links are plain links and no commission is earned yet. No Amazon link
appears without a disclosure near it; a screen with no Amazon offers shows no Amazon
disclosure at all. External links open in a new tab (`target="_blank"`,
`rel="sponsored noopener noreferrer"`) and carry an `aria-label` ("Visit {merchant} —
opens in a new tab") so screen readers announce them; the disclosure itself is plain
readable text.

**States:** with no tag configured, Amazon links render untagged + the no-commission
disclosure; the Amazon section is honestly empty when there are no Amazon offers.

**Tests:** `app/tests/market-amazon.mjs` (27 checks: tag application, domain guard, tag
validity, preserving params, replacing an existing tag, unsafe links, default tag empty,
outbound link + commission label, engine passthrough, Amazon validation rules) and new
checks in `app/tests/market-ui.cjs` (Amazon section with no offers shows no Amazon
disclosure; demo preview: Amazon demo card with disclosure, link untagged when no tag
is configured, price-checked time + disclosure on demo deal details). CI runs
`market-amazon` alongside the other market suites, and adds a tagged demo run (build
with `VITE_AMAZON_TAG=teststore-20`, a test tag, not a real account) asserting the demo
Amazon link carries the configured tag.

## Phase 6 — Affiliate Engine (done, not merged)

The Phase 5 Amazon plumbing, generalised to any affiliate network: a network registry
+ a generic link builder + a generic disclosure. Amazon is the first and ONLY
registered network, with its Phase 5 rules unchanged. Nothing new is enabled by
default, no account is created anywhere, and no click tracking exists.

**Registry** (`app/src/market/affiliate.js`, pure): `AFFILIATE_NETWORKS` — one entry per
network, `{ id, name, hosts, tagParam, tagPattern, envVar }`. Amazon's entry: id
`amazon`, name `Amazon Associates`, hosts `amazon.com` + subdomains, tag param `tag`,
tag pattern (tracking IDs like `yourname-20`), env var `VITE_AMAZON_TAG`. No other
network is registered. `networkForUrl(url)` resolves a link to its network by host
(other Amazon regions and lookalike hosts resolve to no network); `networkById(id)`
looks one up; `validTag(tag, network)` checks a tag against that network's own pattern
— an unknown network never accepts a tag.

**Generic link builder** (`buildAffiliateUrl(url, networkId, tag)`, pure): adds the tag
param only on the network's own domains and only when a real, valid tag is configured
for that network; never a tag on any other domain or for an unknown network (the link
is then returned unchanged); never invents a tag; an existing tag param is replaced,
never duplicated; all other query params are preserved. Unsafe links (non-https,
credentials, unparsable) return `null`, so no button renders. `buildAmazonUrl` stays
as the Phase 5 entry point and now delegates to it; `amazon.js` is a re-export shim
so existing import sites do not change. `tagForNetwork(network, affiliate)` reads the
configured tag from the affiliate config (`tags` map for future networks; Amazon keeps
its existing `amazonTag` field) and returns `''` for any unregistered network, even if
a tags map names it.

**Affiliate offers in the engine:** they flow through the Phase 3 engine like any
other offer (validation, freshness, dedupe, ranking, cache). The tag is applied at
render time only — it is never stored in offer data or in the per-phone cache, so
changing a tag never stales saved deals (the engine passes the source URL through
unchanged). Affiliate cards show the "price checked at" time, because store prices
can change. The Phase 1 offer rules are unchanged, and `earnsCommission` is now
generic: an `affiliate-network` source kind, or a link on a registered network with a
real tag configured for it.

**Disclosure** (`AffiliateDisclosure` / `AffiliateDisclosureForOffers` /
`AffiliateGeneralDisclosure` in `ui.jsx`): clear disclosure text next to every
affiliate link, naming the network ("As a partner of {network}, Family Budget may
earn a commission…"); Amazon keeps its Phase 5 wording and test id through
`AmazonDisclosure`. With no tag configured for that network it says plainly that the
links are plain links and no commission is earned yet. A general affiliate disclosure
also sits on the Market home page. No affiliate link appears without a disclosure
near it; a screen with no affiliate links shows no affiliate disclosure at all. The
Affiliate section (`?c=affiliate`) lists affiliate offers from any configured network
with disclosure and tagged links; external links open in a new tab
(`target="_blank"`, `rel="sponsored noopener noreferrer"`) with an `aria-label`
("Visit {merchant} — opens in a new tab") so screen readers announce them; the
disclosure itself is plain readable text.

**Privacy — no click tracking in this phase:** building a link sends nothing to any
server; there are no external counters, no beacons, no click records. If the owner
later wants per-phone click counts, that is future work with his consent — documented
here, not built now.

**What this phase does NOT do:** no signup in any new affiliate network, no API keys,
no automatic price fetching. Adding a new network later is just a registry entry in
`affiliate.js` (id, name, domains, tag param name, tag pattern, env var name) + a tag
field in `config.js` `AFFILIATE` read from that env var — no other code changes.

**States:** with no tag configured anywhere, affiliate links render untagged + the
no-commission disclosure; the Affiliate section is honestly empty when there are no
affiliate offers.

**Tests:** `app/tests/market-affiliate.mjs` (41 checks: registry — only Amazon, entry
fields, host resolution, regions/lookalikes resolve to no network; tag validity +
lookup; generic builder — tag application, replacing an existing tag, preserving
params, unknown network = unchanged, unsafe links null; `buildAmazonUrl` compat;
outbound link + commission label; engine passthrough; offer rules unchanged;
disclosure strings name the network in both languages) and new checks in
`app/tests/market-ui.cjs` (affiliate section with no offers shows no affiliate
disclosure; market home shows the general affiliate disclosure; demo preview:
affiliate demo card on a registered network with the network disclosure, affiliate
card outside every network with no disclosure, affiliate link untagged when no tag is
configured — tagged in the tagged demo run — new tab + aria-label, network disclosure
+ price-checked time on the affiliate deal details). CI runs `market-affiliate`
alongside the other market suites; the tagged demo run now also asserts the demo
affiliate link carries the configured tag.

## Phase 7 — Rewards & Bonuses (done, not merged)

The Coupons Engine pattern, for rewards: a pure rewards engine on top of the Phase 3
Deals Engine — real rewards from real sources only.

**Reward model + validation** (`app/src/market/rewards.js`, pure; rules in
`app/src/market/offers.js`): a reward is an offer with category `rewards` — id, title,
merchant, type (`points` | `cashback` | `bonus`), value, end date, source, fetchedAt.
Validation requires a named source + price-check time, an end date (mandatory, like
coupons/flash), a real type, a real value > 0, and https only. A reward with no end
date or no real value fails validation and is hidden by the engine. `rewardValue` is a
plain number in the reward's own units, decided by its type: points are points (100 =
100 points), cashback is US dollars (5 = $5 cashback), bonus is bonus units. It is
never a price and never mixed with `priceCents`.

**THE HONESTY RULE — no invented balances:** the app NEVER shows a points balance or
a cash balance it made up. There is no balance number anywhere in the app: the Rewards
page shows a "No points program yet" note instead of a balance card, and the old "0
points" display is gone. A progress bar appears ONLY when the source itself provided a
real `{ current, target }` pair — `rewardProgress()` returns `{ current, target, pct }`
for a valid pair (both finite numbers, target > 0, 0 ≤ current ≤ target) and `null`
otherwise. With no progress data from the source — or malformed progress data
(missing/partial/non-numeric/negative/current above target) — the UI renders NO
progress bar and NO percentage: the reward is shown as-is, with no progress. Progress
is display-only data: a malformed progress pair never hides the reward itself.

**Lifecycle:** active → expiring soon (< 48h, clear badge, same 48h rule as coupons) →
expired (auto-hidden by the Phase 3 engine). Rewards page order: ending soonest
first, then biggest value, then freshest check.

**Claim** (`RewardClaimBlock` in `ui.jsx`): one tap on "Claim reward" marks the reward
claimed on this phone AND opens the redemption instructions (copy the code if there is
one — clipboard API with the Phase 4 textarea fallback — visit the store, follow the
merchant's steps). The claimed mark is per-phone, in the EXISTING device prefs key as
the `marketClaimedRewards` field (capped at 200 ids) — no new localStorage key, no
budget-data writes. An "Undo" button removes the mark. Claiming only marks the reward
on this phone; redeeming happens at the merchant, never in this app. Claim and expiry
are announced to screen readers (aria-live).

**Grouping + filtering:** grouped by merchant (alphabetical), filters (expiring soon,
claimed / unclaimed, by merchant, by type, search over title/merchant/code) — through
the Phase 3 engine's output, no duplicated logic. An "Expiring soon" section leads the
Rewards page; its rewards are not repeated in the merchant groups below.

**Sources:** rewards come only from configured sources via the Phase 3 engine; the
curated Supabase adapter carries the reward fields (`reward_type`, `reward_value`,
`progress_current`, `progress_target` in `mk_public()`) once the migration is applied
(it is NOT applied — stays off). No fake rewards, no new sources.

**States:** loading, honest empty, source error (message + retry), offline — the same
Phase 3 status row.

**What this phase does NOT do:** no points program is created or connected, no balance
is tracked anywhere, no reward is ever redeemed inside the app.

**Tests:** `app/tests/market-rewards.mjs` (48 checks: validation — no end date / no
value / value 0 or negative / non-numeric value / bad type / non-https / expired hidden
by the engine; status; the no-invented-progress rule — absent, partial, target 0,
negative, current above target, non-numeric progress all return null, and malformed
progress never hides the reward; expiring soon — within 48h, exactly 48h, 49h, expired,
no end date; ordering — soonest first, then biggest value, then freshest check;
filtering — expiring soon / merchant / type / claimed / unclaimed / search / combined;
grouping; claimed state — mark, dedupe, cap, undo) and new checks in
`app/tests/market-ui.cjs` (rewards page shows the no-balance note and no balance
number; demo preview: exactly 3 reward cards, progress bar with "40 of 100 points"
only on the reward with real progress, no bar and no percentage on the reward without
progress data, "ends soon" badge at 24h and none at 120h, cashback value shown, claim
shows the "Claimed" state + copy-code step, claimed ids stored in the existing prefs
key, claimed state survives a reload, deal details show the claimed state and the
redemption instructions, undo removes the claimed mark). CI runs `market-rewards`
alongside the other market suites.

## Phase 8 — Merchant & Property (done, not merged)

A merchant directory and a property gateway on top of the Phase 3 Deals Engine —
real merchants and real property offers from real sources only, no new data anywhere.

**Merchant directory** (`app/src/market/merchants.js`, pure; `MerchantDirectory` in
`app/src/pages/MarketMerchants.jsx`, route `#/market?c=merchants`, page
`/market/merchant/:name`): the directory is a VIEW over the engine's output — one
entry per merchant present in the live offers (`merchantsFromOffers`), alphabetical,
with search (name, case-insensitive) + filter by category. Each entry: name, its
categories (in config order), website, live offer count. **A merchant with no live
offers from a real source never appears** — there is no merchant data anywhere else,
and no merchant is ever invented. The website is the most common origin of the
merchant's own offer URLs (real source data, never invented); when no offer URL
parses, there is no website row instead of a made-up one.

**Merchant page:** all of one merchant's offers across categories (deals, coupons,
rewards, …) from the engine output — `merchantOffers` + `groupMerchantOffersByCategory`
— no new data. Affiliate disclosure appears next to affiliate links through
`OfferCard`, as in Phases 05–06.

**Merchant verification — THE HONESTY RULE:** a "verified" badge means ONLY that a
configured source confirmed the merchant AND the check is fresh (< 24h, same
freshness rule as prices, 5-minute clock-skew grace like coupons). The confirmation
is the offer's `verifiedAt` — the source's confirmation timestamp, already carried
by the curated adapter; a merchant is verified when at least one of its live offers
carries a fresh `verifiedAt` (`merchantVerifiedAt` / `isMerchantVerified`). Without
source confirmation, no badge — the card says "Not verified". No new field, no
migration change for verification.

**Property gateway — NO SECOND COPY OF RENTAL LISTINGS:** the "Property" section is
a gateway to the existing "Find a home" board (Find a home / Post rental links to
`#/locationinsights?tab=rentals`) — **no second copy of rental listings is kept
inside Market, and the rentals board itself is unchanged**. Below the gateway, live
property offers from the engine appear when a configured source provides any.

**Property offer rules:** property offers flow through the Phase 3 engine like any
other offer. Rent/price is shown only when the source provides it and it is fresh
(< 24h) — a stale price is hidden and the offer stays (`displayOffer` nulls the
stale price; `propertyPriceIsFresh` states the same rule for the display layer); an
expired offer is auto-hidden by the engine (`isPropertyLive`). Location/area is
shown exactly as the source provides it (`offer.area`) — never invented; `offers.js`
validation rejects a malformed area (non-string / empty / > 120 chars) rather than
letting the UI invent one, and when the source gives no area, no location is shown
at all. A new optional `area` column was added to the migration and to the curated
adapter's `mk_public()` (migration still NOT applied).

**Sources:** merchants and property come only from configured sources via the Phase 3
engine; the curated Supabase adapter supports the merchants and property categories
once the migration is applied (it is NOT applied — stays off). No fake merchants, no
fake property, no new sources.

**States:** loading, honest empty, source error (message + retry), offline — the same
Phase 3 status row. Status announcements for screen readers (aria-live), clear
buttons.

**What this phase does NOT do:** no second copy of rental listings, no change to the
rentals board, no merchant or property data stored anywhere, no new sources, no new
saved keys.

**Tests:** `app/tests/market-merchants.mjs` (46 checks: verification — freshest
verifiedAt wins, stale (> 24h) ignored, exactly 24h still fresh, none = not verified;
website — most common origin, http/unparsable ignored, none = null; directory —
grouping, alphabetical order, offer counts, categories in config order, verified flag,
website, merchant with no offers never appears; filtering — name search
case-insensitive, category filter, combined, empty returns all; merchant page —
all offers across categories, never another merchant's, unknown merchant empty,
grouping in config order; property rules — valid property, non-property rejected,
malformed area rejected, no area valid, expired not live, fresh rent shown, stale
rent hidden, no rent nothing to hide; engine end-to-end — stale-rent offer stays
with price nulled and area kept, fresh rent kept, expired hidden; demo end-to-end —
both demo property offers, stale rent hidden with area kept, City Rentals in the
directory with 2 property offers, all demo merchants flagged demo, Shoe Store
verified, City Rentals not verified) and new checks in `app/tests/market-ui.cjs`
(default run: merchants section honest empty with no merchant cards, unknown
merchant shows "not found", property section shows the gateway + no invented rent
prices; demo run: every demo offer AND merchant card carries the demo badge,
merchant directory lists all 13 demo merchants, verified/unverified badges, live
offer count, merchant card opens the preview merchant page, fresh rent $1,200 and
area shown, stale rent $900 hidden with the offer and area kept, demo merchants
never appear on the real merchant route) plus the two new routes in
`app/tests/market-design.mjs`. CI runs `market-merchants` alongside the other
market suites.

## Phase 10 — App Integration (done, not merged)

Market is wired into the app itself — navigation, Home, deep links, share,
PWA/Capacitor — with no change to budget data and no new feature outside the
integration.

**Navigation:** Market joins the bottom bar (`app/src/Layout.jsx`, between Add and
Rentals, ShoppingBag icon, active on every `/market*` route), gated by
`MARKET_ENABLED` — one entry, no duplicate: the Home "Shop & save" tiles (Family
Market, Coupons, Rewards, from Phase 1) still open the same market. Rentals stays:
the property gateway links to its board. The bar already respected the safe area
(`env(safe-area-inset-bottom)` on the nav, `env(safe-area-inset-top)` on the page)
and still does.

**Home:** a "Market" section on Home (`HomeMarketSection` in `app/src/market/ui.jsx`,
rendered by `app/src/pages/Home.jsx` after the section tiles, gated by
`MARKET_ENABLED`): the engine's top live deals (`topHomeDeals` — `bestDeals`,
capped at 3, the same content as the Market home's "Today's Best Deals" preview,
surfaced here only) with a "See all" link to `#/market`. With no sources
configured it shows the honest empty state from `SectionPreview` — never fake
offers. The section follows the Market language the user chose (default English,
the same as the rest of Home); `useMarketScreen` sets the document direction from
that preference while Home is shown, exactly as on Market screens. States are the
Phase 3 status row (compact) on the section.

**Deep links:** every Market route (`#/market`, `?c=<section>`, categories, deal
details, merchant page, coupons, rewards, favorites, search, preview) already
existed in `App.jsx` (HashRouter) and works from a cold start and from external
links — nothing new was routed. The contract is pinned in pure code:
`parseMarketHash` (`app/src/market/integration.js`) classifies a hash into the
route it opens, and an unknown section, an empty deal/merchant id, or any other
malformed Market link resolves to 'home' — the Phase 2 rule that an invalid link
goes Home (the app's catch-all route does the same for non-Market paths).

**Share:** a share button on deal details (`ShareOfferButton` in
`app/src/market/ui.jsx`, `app/src/market/share.js`): Web Share API when present,
copy-link fallback (Clipboard API, then the hidden-textarea fallback from
`coupons.js`) when absent. A cancelled/failed share reports "failed" and does NOT
silently copy — a cancelled share is not consent to copy. The shared link is the
internal Market link only — `dealLink` builds it from the current page URL with
the hash replaced by `#/market/deal/<id>`; no tracking parameters, no shortener,
no new external previews. Demo offers share their preview link
(`previewDealLink`, `#/market/preview/<id>`) because a demo deal has no real
route — sharing its real link would open a "not available" page. The result is
shown on the button and announced to screen readers (role="status", aria-live
polite).

**Main search — NOT BUILT, documented:** the app has NO global search. The
searches that exist are per-page (bank picker, transactions filter, the Market's
own search page). Per the Phase 10 prompt, no new search was built; live Market
offers are searchable on the Market search page (`#/market/search`) only. If a
global search is added later, it should read the same engine output
(`useMarketOffers` / `filterOffers`) so it never shows a second copy of the data.

**PWA/Capacitor:** no code change was needed and none was made. Market is plain
React routes under the same HashRouter, so it runs inside the Capacitor Android
shell (`capacitor.config.json`, `appId com.familybudget.app`) exactly as in the
browser: hash routing works under `capacitor://localhost`, the safe area is
respected by `Layout`, offline behaviour is the Phase 3 engine behaviour (saved
deals with a "last checked" time, honest empty state when nothing is saved), and
no new dependency was added. The Capacitor shell itself is exercised by the CI
Android APK build job, which builds the same bundle the web tests run. One
known limit: a link shared from inside the Capacitor shell points at the local
shell URL (`capacitor://localhost/#/market/deal/<id>`) — it opens in the
installed app, not in a recipient's browser; the shared link is still the
internal Market link, as specified.

**States:** loading, honest empty, source error, offline — the same Phase 3
status row on every new surface (the Home section reuses `SectionPreview`, so it
gets the row for free). Status announcements for screen readers (aria-live),
clear buttons.

**What this phase does NOT do:** no change to budget data, sync, or encryption;
no new saved keys; no fake/demo content on real routes (demo stays preview-only);
no network requests except from actually-configured sources; no new search; no
change to the rentals board; no new dependencies.

**Tests:** `app/tests/market-integration.mjs` (new, 41 checks: share links —
origin/path kept, existing hash stripped, id encoded, no tracking parameters,
preview link on the preview route; shareOffer — Web Share used when present with
title/text/internal link, copy fallback when absent, copy failing reports failed,
cancelled share reports failed without silently copying, copy throwing reports
failed; Home top deals — top 3 in engine order, other categories never included,
custom limit, empty with no offers; deep links — every Market route resolves,
unknown section falls back to Home, empty deal/merchant id falls back to Home,
id/name decoded, preview routes, unknown market path falls back to Home,
non-market hash is outside, malformed percent-encoding never throws) and new
checks in `app/tests/market-ui.cjs` (default run: bottom nav has a Market item
that opens `#/market`, safe-area style on the nav, Home Market section with an
honest empty state and no offers, "See all" link to the full market, the Family
Market tile still present exactly once, deep links from a cold start to coupons
and to an unknown merchant, invalid link goes Home, Home Market section still
renders offline; demo run: deal details show a share button, share falls back
to copying the internal link when Web Share is absent, share uses the Web Share
API when present and shares the internal preview link). CI runs
`market-integration` alongside the other market suites.

## Phase 12 — QA & Security (done, not merged)

Security review of the whole market module (Phases 01–11) + full regression +
written report in `docs/MARKET_QA_SECURITY.md` (every check, its result, and the
open items). Found and fixed: the admin RPCs had no rate limits — anyone holding
the public anon key could spam inserts, hide every offer in a sweep, or flood
reports — so the migration gains a `market_offer_limits` table + an internal-only
`mk_limit()` helper (never granted): insert 50, set_hidden 100, report 50,
admin-read 500 per network per day; `mk_caller()` now hashes the LAST
X-Forwarded-For entry (the first entry is client-supplied and trivially
spoofable — the gateway appends the real address last); `mk_insert` forces the
source to Curated and rejects category `amazon` outright (no fake Amazon offers,
no spoofed source). Client-side: `validateOffer` now rejects a non-https image
and a merchant name over 80 chars, mirroring the database CHECKs (the image is
never rendered today; validation happens at the boundary). No dangerouslySetInnerHTML,
no innerHTML, no eval anywhere in the module; React escapes all text; every
`target="_blank"` carries the right `rel`; no secrets in the client (only the
public anon key, same as sync); no market module imports budget data (pinned by
a static guard in the new `market-security.mjs`, 48 checks: URL gate, tag
injection, inert XSS/SQL strings, share-link encoding, deep-link parsing as
data, demo imported by the preview route only). Performance: the 10 Market
routes are `React.lazy` (no new dependency) — the main chunk was 543 kB, over
the 500 kB warning; it is now 487 kB and the warning is gone. Full regression:
build + all unit suites (offers 34, design 38, engine 56, coupons 39, amazon
27, affiliate 41, rewards 48, merchants 46, integration 41, admin 60, security
48) + browser suites (default 96, demo 151, tagged demo 151, 0 failures) +
smoke, router-redirect, encryption-web, sync-multiphone-mock + live
`security-live.mjs` 51/51 on the clean run + rollback verified one-off (4/4
checks with `MARKET_ENABLED=false`, flag reverted after). One test bug found
and fixed: the admin settings check asserted the Amazon tag is "Not set"
unconditionally and failed in the tagged demo build, where the tag IS set — the
check now branches on `AMAZON_TAG` like the Phase 5 checks. Open items (see the
QA report): O-1 white text on the accent teal-500 is 2.49:1 and fails WCAG AA —
an app-wide token issue, not patched market-only; O-2 the hardened SQL has not
been executed anywhere (no Postgres in this VM; migration still NOT applied —
syntax must be checked in the Supabase SQL editor when the owner applies it);
O-3 the admin RPCs remain granted to anon + authenticated (caps only bound the
damage — true protection needs Supabase Auth + an owner login, follow-up after
Phase 13); O-4 caller identity is best-effort (hashed XFF); O-5 the read RPCs
are marked STABLE yet bump counters (the file's existing convention); O-6 Web
Share on a real phone still needs a phone check; O-7 the source toggle and the
admin actions only run live after the migration is applied; O-8 the rollback
check is verified one-off, not automated in CI. No budget-data/sync/encryption
change, no new dependencies, no new saved keys, no auth system invented; CI
runs `market-security` with the other market suites.

## Phase 13 — Final Release (done, not merged)

The last phase in the roadmap: merge-readiness + final verification + written
release notes in `docs/MARKET_RELEASE.md` — no merge, no publish, no tag, no
migration application in this phase (merge/publish are the owner's call after
reading the release notes). Merge order verified on a LOCAL integration branch
(`market-release-check`, from `origin/main` @ `84e20e8`, NOT pushed to main):
the whole PR stack merges in order #8 → #13 → #14 → #15 → #16 → #17 → #18 →
#19 → #20 → #21 → #22, with exactly 2 conflicts — C-1 the Home.jsx lucide
import line (Phase 1 vs main: main added `MapPin` + `Palette`, Phase 1 added
`Sun`, `Moon`, `ShoppingBag`, `Ticket`, `Gift` — resolved as the union, both
sides' icons are used in the merged file) and C-2 the prefs.js `load()`
defaults (Phase 2 vs main: main added `design: 'classic'`, Phase 2 added
`marketLang` + `marketLocation` — resolved as the union); Phases 03–12
merged with no conflicts. One build issue on the merged tree, not a code
conflict: main added `@capacitor/browser` to `package.json` after the chain
forked and the working copy's `node_modules` predated it — fixed with
`npm ci`, no code change (after merging, run `npm ci` before building). The
merged tree also keeps main's newer work (PR #12 rent data, the design
system, `openLink.js`); the committed built-site output at the repo root is
stale relative to the merged source and is rebuilt by the deploy workflow on
push to `main`. Final verification on the merged tree, all passing, 0
failures: build (main chunk 486.96 kB, no warning) + all 11 unit suites
(security 48, admin 60, integration 41, merchants 46, offers 34, engine 56,
design 38, coupons 39, amazon 27, affiliate 41, rewards 48) + browser
suites (default 96, demo 151, tagged demo 151) + smoke, router-redirect,
encryption-web, rentals + rollback 4/4 with `MARKET_ENABLED=false` (flag
reverted after). Not re-run: `sync-multiphone-live` (LIVE=1, CI), the
Android emulator job (CI), `security-live.mjs` (Phase 12 ran it 51/51 and the
migration SQL and live project are unchanged since). No new CI test was
added — the full suite already runs in CI; merge-readiness is a one-off
release activity, and the rollback check stays a one-off (O-8). The release
notes record what is in the release (Phases 01–12), what is NOT in it
(migration not applied, no Associates account, no tag configured, no Supabase
Auth yet, no click tracking, no global search), the Phase 12 open items
(O-1 to O-8), the merge order, the rollback procedure, and the post-release
steps (apply migration → set `VITE_MK_CURATED=1` → join Associates → set
`VITE_AMAZON_TAG`). The roadmap is now complete — every listed phase is done.

## Files
| File | Purpose |
| --- | --- |
| `app/src/market/config.js` | `MARKET_ENABLED` switch, affiliate IDs (empty), the 9 sections |
| `app/src/market/offers.js` | Pure offer rules: validation, freshness, outbound links, commission label |
| `app/src/market/sources.js` | Source registry (empty in phase 1); loads sources in isolation |
| `app/src/pages/Market.jsx` | `#/market`, `#/market?c=<section>`, `#/market?c=about` |
| `app/tests/market-offers.mjs` | Unit tests for the rules |
| `app/tests/market-ui.cjs` | Browser tests for the screens |
| `app/src/market/engine.js` | Phase 3 Deals Engine: ingest → validate → dedupe → rank, cache, display states |
| `app/src/market/curated.js` | Phase 3 curated Supabase adapter (`mk_offers` RPC; OFF by default) |
| `app/src/market/coupons.js` | Phase 4 Coupons Engine: verification status, expiring soon, ordering, grouping, used state, copy |
| `app/src/market/amazon.js` | Phase 5 Amazon Associates plumbing: link builder, tag rules (pure, no React/storage/network) |
| `app/tests/market-amazon.mjs` | Unit tests for the Phase 5 Amazon link builder + engine rules |
| `app/src/market/affiliate.js` | Phase 6 Affiliate Engine: network registry + generic link builder (Amazon is one entry; pure) |
| `app/tests/market-affiliate.mjs` | Unit tests for the Phase 6 registry + generic builder + engine rules |
| `app/tests/market-engine.mjs` | Unit tests for the Phase 3 engine |
| `app/tests/market-coupons.mjs` | Unit tests for the Phase 4 coupons engine |
| `app/src/market/rewards.js` | Phase 7 Rewards Engine: validation, expiring soon, ordering, grouping, claimed state, progress honesty (pure) |
| `app/tests/market-rewards.mjs` | Unit tests for the Phase 7 rewards engine |
| `app/tests/market-security.mjs` | Unit tests for the Phase 12 security review (URL gate, injection strings as inert text, share-link encoding, static guards) |
| `docs/MARKET_QA_SECURITY.md` | Phase 12 QA & Security report (22 checks, 7 fixed, 8 open items O-1 to O-8) |
| `docs/MARKET_RELEASE.md` | Phase 13 release notes: merge readiness (2 conflicts resolved), final verification on the merged tree, what is / is not in the release, open items, merge order, rollback, post-release steps |
| `supabase/market_offers.sql` | Phase 3 migration (NOT applied): RLS-closed tables + `mk_offers` / `mk_report` RPCs; Phase 4 adds `verified_at`; Phase 7 adds `reward_type` / `reward_value` / `progress_current` / `progress_target`; Phase 11 adds the admin RPCs (`mk_insert`, `mk_admin_offers`, `mk_reports`, `mk_set_hidden`); Phase 12 adds `market_offer_limits` + `mk_limit()` caps, last-entry `mk_caller()`, forced Curated source in `mk_insert` |

## Phase 2 files (added)
| File | Purpose |
| --- | --- |
| `app/src/market/market.css` | Market design system (premium gold accents, skeletons, focus, RTL-safe) |
| `app/src/market/i18n.js` | EN + AR dictionaries for Market screens only |
| `app/src/market/data.js` | Data adapter over `loadOffers`/`visibleOffers`; `filterOffers` for Search |
| `app/src/market/demo.js` | Sample content for design review, gated by `MARKET_DEMO`, preview only |
| `app/src/market/favorites.js` | Favorites in memory only (no saved keys) |
| `app/src/market/ui.jsx` | Shared Market UI: header, search bar, OfferCard, DealDetails, skeletons |
| `app/src/pages/MarketCategories.jsx` | `#/market/categories` — 10 product categories |
| `app/src/pages/MarketDeal.jsx` | `#/market/deal/:id` — deal details |
| `app/src/pages/MarketCoupons.jsx` | `#/market/coupons` — coupons |
| `app/src/pages/MarketRewards.jsx` | `#/market/rewards` — points, rewards, history, conditions |
| `app/src/pages/MarketFavorites.jsx` | `#/market/favorites` — saved deals, expiring soon |
| `app/src/pages/MarketSearch.jsx` | `#/market/search` — search + filters |
| `app/src/pages/MarketPreview.jsx` | `#/market/preview` (+ `/:id`) — demo preview, flagged only |
| `app/tests/market-design.mjs` | Unit tests for Phase 2 |

## Rollback
Set `MARKET_ENABLED = false` in `app/src/market/config.js`: the Home tiles disappear and `#/market` goes Home.
No user data is involved, so nothing to migrate back.

## Phases (owner's roadmap, as sent — no Phase 09 was listed)
1. Project Audit (done, PR #8): module, screens, honest empty states, rules, tests. No network, no backend.
2. UI/UX Design (this work, not merged): design system, all screens, EN/AR + RTL, demo preview.
3. Deals Engine (done, not merged): ingestion pipeline with per-source isolation, validation +
   lifecycle + hidden-reason counters, dedupe + ranking (biggest discount, freshest check,
   ending soonest; Hot ≥ 20%), 24h per-phone cache with stale-while-revalidate + manual refresh
   + offline "last checked", curated Supabase adapter (`mk_offers`, migration NOT applied —
   needs owner approval), states + aria-live on every screen, engine unit tests + UI tests.
4. Coupons Engine (done, not merged): verification status (verified only when the source
   confirmed the code works AND the confirmation is fresh < 24h), expiring-soon (48h) badge
   + section, coupon order (ending soonest, then biggest verified discount), grouping by
   merchant + filters (verified only / expiring soon / merchant) + search, one-tap copy
   (clipboard API with textarea fallback), per-phone "used" state in the existing prefs key
   (`marketUsedCoupons`, no new saved keys), in-app expiry alert for saved coupons ending
   within 48h, curated adapter + migration carry `verifiedAt` (migration still NOT applied),
   coupon unit tests (39) + UI tests.
5. Amazon Associates (done, not merged): pure link builder (`buildAmazonUrl` — tag only on
   amazon.com, only with a real tag, existing tag replaced never duplicated, params
   preserved, unsafe links null), tag set only via `VITE_AMAZON_TAG` (default empty, never
   hard-coded), tag applied at render time only (never stored in offer data or cache),
   Amazon disclosure on cards / deal details / Amazon section / home Amazon preview (and
   none when there are no Amazon links), external links in a new tab with an aria-label,
   Amazon unit tests (27) + UI tests (untagged + tagged demo runs), no Associates account
   created, no Product Advertising API calls, no automatic price fetching. Owner setup:
   join Amazon Associates, rebuild with `VITE_AMAZON_TAG=<tracking ID>`; the program
   requires 3 qualifying sales within 180 days or the account closes.
6. Affiliate Engine (done, not merged): network registry (Amazon is the first and ONLY
   registered network, Phase 5 rules unchanged) + generic link builder (tag only on the
   network's own domains, only with a real tag, existing tag replaced never duplicated,
   params preserved, unknown network = unchanged, unsafe links null) + generic disclosure
   naming the network next to every affiliate link + general affiliate disclosure on the
   Market home page + Affiliate section listing offers from any configured network; tag
   applied at render time only (never stored); NO click tracking (no data sent, no
   counters, no beacons — per-phone click counts are future work with the owner's
   consent, not built); no new network signup, no API keys, no automatic price fetching;
   adding a network later is a registry entry + an env var. Affiliate unit tests (41) +
   UI tests (default + demo 91 + tagged demo 91).
7. Rewards & Bonuses (done, not merged): reward model (type points/cashback/bonus,
   real value > 0, end date mandatory) + validation in offers.js; THE HONESTY RULE — no
   invented balances: no balance number anywhere (the "0 points" display is gone, the
   Rewards page shows a "No points program yet" note), progress bar ONLY when the source
   provided a real { current, target } pair (malformed/absent progress = no bar, no
   percentage, reward still shown); lifecycle active → expiring soon (48h) → expired
   auto-hidden; order ending soonest, then biggest value; claim (one tap marks claimed
   per phone in the existing prefs key `marketClaimedRewards` + opens redemption
   instructions, with undo), grouping by merchant + filters (expiring soon / claimed /
   unclaimed / merchant / type) + search; curated adapter + migration carry the reward
   fields (migration still NOT applied); reward unit tests (48) + UI tests (default +
   demo 105).
8. Merchant & Property (done, not merged): merchant directory derived from the
   engine's real offers only (alphabetical, search + category filter; name, categories,
   website from the merchant's own offer URLs, live offer count — a merchant with no
   live offers never appears) + merchant page (all of one merchant's offers across
   categories from the engine output, affiliate disclosure next to affiliate links) +
   merchant verification (badge ONLY when a configured source confirmed the merchant
   AND the check is fresh < 24h, same honesty rule as coupons — no new field, no
   migration change) + property gateway (NO second copy of rental listings — the
   Property section links to the existing Find a home board, rentals board unchanged;
   live property offers below the gateway when a source provides any; rent shown
   only when provided and fresh < 24h, stale rent hidden and the offer stays, expired
   auto-hidden, area exactly as the source provides it, never invented; `area` column
   added to the migration + curated adapter, migration still NOT applied); no fake
   merchants, no fake property, no new sources, no new saved keys; merchant/property
   unit tests (46) + UI tests (default 68 + demo 119).
10. App Integration (done, not merged): Market in the bottom navigation (one entry,
   between Add and Rentals) + Home "Market" section (engine's top 3 live deals,
   honest empty state, "See all" to #/market) + deep links (every Market route works
   from a cold start, invalid links go Home — pinned by `parseMarketHash`) + share
   (Web Share API with copy-link fallback, internal Market link only, demo offers
   share their preview link) + PWA/Capacitor verified by inspection (HashRouter +
   safe-area + Phase 3 offline, no new dependency; shared links from the Capacitor
   shell point at the local shell URL) + main search documented as NOT built (the
   app has no global search; Market offers are searchable on #/market/search only);
   no budget-data/sync/encryption change, no new saved keys; integration unit tests
   (41) + UI tests.
11. Admin Dashboard (done, not merged): local owner tool inside Market (route
   #/market/admin, linked from the Market home, gated by MARKET_ENABLED — no new
   public route outside Market, no user/role management, no budget or family data
   on the page, ever) + sources panel (every source in the registry with status:
   last check fresh/stale/error/never, enable/disable per phone in the existing
   prefs key `marketDisabledSources` — a toggle affects THIS PHONE ONLY — manual
   refresh; the switch is disabled while a source is not configured) + stats panel
   (live offer count, engine hidden-reason counters invalid/expired/stalePrice/
   duplicate, per-source health, cache age, last refresh — all from the engine
   diagnostics + per-source check status recorded after every load in the existing
   prefs key `marketSourceStatus`) + curated panel (all curated offers incl. hidden
   ones, approve/hide, via the new admin RPCs mk_admin_offers / mk_set_hidden) +
   owner insert form (validated with the same engine rules, fetchedAt = now, source
   always Curated, client id dropped — the database generates the real id — via
   mk_insert) + reports panel (reported offers with reasons via mk_reports, hide /
   show again via mk_set_hidden; auto-hide after 3 reports unchanged) + settings
   display (MARKET_ENABLED, Amazon tag set-or-not — display only, the tag is an
   env var and is NOT editable here — registered affiliate networks with tag
   status). The migration gains the four admin RPCs (mk_insert, mk_admin_offers,
   mk_reports, mk_set_hidden) — SQL only, migration still NOT applied. Access
   model, documented: the admin RPCs are granted exactly like mk_report (anon +
   authenticated) because the app has no Supabase Auth login and the dashboard
   could not call them otherwise; stronger protection (authenticated-only + owner
   login) is Phase 12 work. No fake data on any panel; demo stays preview-only.
   Admin unit tests (new) + UI tests (default + demo).
12. QA & Security (done, not merged): full review + regression + written report
   in `docs/MARKET_QA_SECURITY.md` — admin RPCs capped per network per day, caller
   identity from the last XFF entry, `mk_insert` source forced to Curated, client
   validation mirrors the DB CHECKs, no XSS sinks, no secrets, no family-data
   leakage, demo isolated, lazy-loaded Market routes (main chunk 543 kB → 487 kB),
   all suites green (unit 11 suites, browser default 96 + demo 151 + tagged 151,
   live security 51/51, rollback verified one-off). Open items: accent-teal
   contrast 2.49:1 (app-wide token), hardened SQL not yet executed anywhere,
   admin RPCs still anon-granted until Supabase Auth exists (see the QA report).
13. Final Release (done, not merged): merge-readiness verified on a local
    integration branch (whole stack #8 → #13–#22 in order, 2 conflicts
    resolved as unions: Home.jsx lucide imports, prefs.js defaults) + final
    verification on the merged tree (build + 11 unit suites + browser
    default 96 / demo 151 / tagged demo 151 + smoke + router-redirect +
    encryption-web + rentals + rollback 4/4, 0 failures) + written release
    notes in `docs/MARKET_RELEASE.md` (what is / is not in the release, O-1
    to O-8, merge order, rollback, post-release steps). No merge, no
    publish, no tag, no migration application — those are the owner's call
    after reading the release notes.

**Roadmap complete — every listed phase (01–08, 10–13) is done.**

Earlier phase notes (kept for reference): merchant offers + curated deals in Supabase (tables closed
by RLS, RPCs with rate limits and reports, like community rentals) need owner approval before any
migration runs on the live project. Amazon: owner signs up to Amazon Associates; the tag is set
only via the `VITE_AMAZON_TAG` environment variable (never hard-coded). Live Amazon prices need
the Product Advertising API, which Amazon only opens after qualifying sales, so until then Amazon
offers stay link-only with no prices fetched from Amazon. Other affiliate networks (free to join, for
example CJ, Rakuten, Impact, ShareASale/Awin), coupons, rewards. Saved deals and alerts (per phone,
encrypted with the existing secure store) are planned for a later phase.
