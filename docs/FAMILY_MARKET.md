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

## Files
| File | Purpose |
| --- | --- |
| `app/src/market/config.js` | `MARKET_ENABLED` switch, affiliate IDs (empty), the 9 sections |
| `app/src/market/offers.js` | Pure offer rules: validation, freshness, outbound links, commission label |
| `app/src/market/sources.js` | Source registry (empty in phase 1); loads sources in isolation |
| `app/src/pages/Market.jsx` | `#/market`, `#/market?c=<section>`, `#/market?c=about` |
| `app/tests/market-offers.mjs` | Unit tests for the rules |
| `app/tests/market-ui.cjs` | Browser tests for the screens |

## Rollback
Set `MARKET_ENABLED = false` in `app/src/market/config.js`: the Home tiles disappear and `#/market` goes Home.
No user data is involved, so nothing to migrate back.

## Phases
1. Foundation (this PR): module, screens, honest empty states, rules, tests. No network, no backend.
2. Merchant offers + curated deals in Supabase (tables closed by RLS, RPCs with rate limits and reports, like
   community rentals). Needs owner approval before the migration runs on the live project.
3. Amazon: owner signs up to Amazon Associates; tag goes in config. Live Amazon prices need the Product
   Advertising API, which Amazon only opens after qualifying sales, so until then Amazon offers stay link-only
   with no prices.
4. Other affiliate networks (free to join, for example CJ, Rakuten, Impact, ShareASale/Awin), coupons, rewards.
5. Saved deals and alerts (per phone, encrypted with the existing secure store).
