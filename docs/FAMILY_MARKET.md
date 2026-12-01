# Family Market

Deals, coupons, affiliate offers, rewards and property deals inside Family Budget.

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
(Phase 2 decision), so the alert only ever lists coupons saved on this visit; persistence
of saved deals is the planned Phase 5 work. The Favorites page's "Expiring soon" section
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
| `app/tests/market-engine.mjs` | Unit tests for the Phase 3 engine |
| `app/tests/market-coupons.mjs` | Unit tests for the Phase 4 coupons engine |
| `supabase/market_offers.sql` | Phase 3 migration (NOT applied): RLS-closed tables + `mk_offers` / `mk_report` RPCs; Phase 4 adds `verified_at` |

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
5. Amazon Associates.
6. Affiliate Engine (multi-partner).
7. Rewards & Bonuses.
8. Merchant & Property.
10. App Integration.
11. Admin Dashboard.
12. QA & Security.
13. Final Release (after owner approval).

Earlier phase notes (kept for reference): merchant offers + curated deals in Supabase (tables closed
by RLS, RPCs with rate limits and reports, like community rentals) need owner approval before any
migration runs on the live project. Amazon: owner signs up to Amazon Associates; tag goes in config.
Live Amazon prices need the Product Advertising API, which Amazon only opens after qualifying sales,
so until then Amazon offers stay link-only with no prices. Other affiliate networks (free to join, for
example CJ, Rakuten, Impact, ShareASale/Awin), coupons, rewards. Saved deals and alerts (per phone,
encrypted with the existing secure store).
