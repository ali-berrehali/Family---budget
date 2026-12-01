# Handoff for Claude Code — Family Market (malother/Family---budget)

**Date:** 1 December 2026
**Written by:** Muse (the agent that implemented Phases 02–13 below)
**Read this first, then `docs/FAMILY_MARKET.md`, `docs/MARKET_RELEASE.md`, and `docs/MARKET_QA_SECURITY.md`.**

## What happened

You (Claude Code) built Phase 01 and the earlier app work. Muse then implemented
Phases 02–13 of the Family Market roadmap on top of your Phase 01, one stacked
feature branch per phase, one PR per phase. **Nothing has been merged to `main`.
Nothing has been published or tagged. The migration has NOT been applied.**
Merging / publishing is the owner's decision — do NOT merge anything yourself.

## Update 30 Nov 2026

The owner's review found four merge blockers; they are fixed on `claude/project-thread-84h8ci`
(see "Blocker fixes" at the top of `docs/MARKET_RELEASE.md`). Market is now English only.

## The roadmap and where it stands

| Phase | What | Branch | PR | Status |
|---|---|---|---|---|
| 01 | Project Audit + market skeleton (offers rules, Market hub) | `claude/project-thread-22bwqo` | #8 | Done (yours) |
| 02 | UI/UX Design (design system, pages, i18n EN+AR, demo gated) | `claude/family-market-phase-02` | #13 | Done |
| 03 | Deals Engine (ingest → validate → display → dedupe → rank) | `claude/family-market-phase-03` | #14 | Done |
| 04 | Coupons Engine (verification, lifecycle, used state) | `claude/family-market-phase-04` | #15 | Done |
| 05 | Amazon Associates (link builder, tag via env only) | `claude/family-market-phase-05` | #16 | Done |
| 06 | Affiliate Engine (generic network registry, Amazon only) | `claude/family-market-phase-06` | #17 | Done |
| 07 | Rewards & Bonuses (no invented balances) | `claude/family-market-phase-07` | #18 | Done |
| 08 | Merchant & Property (directory + property gateway) | `claude/family-market-phase-08` | #19 | Done |
| 09 | — (does not exist; the roadmap jumps 08 → 10) | — | — | — |
| 10 | App Integration (nav, Home section, deep links, share) | `claude/family-market-phase-10` | #20 | Done |
| 11 | Admin Dashboard (sources, curated offers, reports, stats) | `claude/family-market-phase-11` | #21 | Done |
| 12 | QA & Security (review, fixes, security tests, report) | `claude/family-market-phase-12` | #22 | Done |
| 13 | Final Release (merge check, final verification, release notes) | `claude/family-market-phase-13` | #23 | Done |

**Merge order (verified clean on a local integration branch):**
`#8 → #13 → #14 → #15 → #16 → #17 → #18 → #19 → #20 → #21 → #22 → #23`
Two conflicts were resolved as unions (see `docs/MARKET_RELEASE.md`):
`Home.jsx` lucide imports and `prefs.js` `load()` defaults. After merging, run
`npm ci` before building (main added `@capacitor/browser` after the chain forked).

## Architecture facts you need

- Market lives behind `MARKET_ENABLED` in `app/src/market/config.js` (9 sections:
  deals, discounts, coupons, flash, amazon, affiliate, rewards, property, merchants).
  Rollback: set it to `false` → Home tile disappears, `#/market` goes Home.
- `app/src/market/offers.js` — pure offer rules: named source + `fetchedAt`
  required, prices older than 24h hidden, expired hidden, list price must exceed
  price, coupons/flash need an end date, https only, Amazon tag only on
  amazon.com with a real tag.
- `app/src/market/engine.js` — ingest → validate → display → dedupe → rank;
  hidden-reason counters `{invalid, expired, stalePrice, duplicate, total}`;
  24h per-phone cache inside the EXISTING `family_budget_device_v1` prefs key
  (`marketCache` field) — the market adds NO new localStorage key.
- Per-phone state in the same prefs key: `marketUsedCoupons`,
  `marketClaimedRewards`, `marketDisabledSources`, `marketSourceStatus`.
- Demo content is gated by `MARKET_DEMO` (default OFF), preview route only, badged,
  and never leaks to real routes.
- `supabase/market_offers.sql` — the curated-offers migration, **NOT applied**
  to the live project. It now also carries the admin RPCs (`mk_insert`,
  `mk_admin_offers`, `mk_reports`, `mk_set_hidden`) and rate limits
  (`market_offer_limits`, `mk_limit`). Do NOT apply it without the owner's
  explicit approval.
- Amazon tag comes from `VITE_AMAZON_TAG` only, default `''`. **No Amazon
  Associates account exists and no tag is configured.**
- Curated adapter (`app/src/market/curated.js`) is OFF by default
  (`MK_CURATED_ENABLED` / `VITE_MK_CURATED=1`). Until the migration is applied
  and the flag set, the market is honestly empty by design.
- Market routes are `React.lazy` + `Suspense` (Phase 12); main chunk 486.96 kB.
- Tests: `app/tests/market-*.mjs` (11 unit suites) + `market-ui.cjs`
  (default / demo / tagged demo) + `smoke-routes` + `router-redirect`.
  Run the browser suite with the Playwright runner via
  `NODE_PATH=/tmp/pw/node_modules` (see `docs/FAMILY_MARKET.md` for the
  `channel: 'chromium'` workaround — temporary patch, always revert it).
  The tagged-demo run needs `AMAZON_TAG=teststore-20` on the TEST command as
  well as `VITE_AMAZON_TAG=teststore-20` at build time.
- The pristine copy of the repo is kept separately and was never touched.
  Working copy: the `family-budget-phase02` checkout you are looking at.

## Rules the owner set — respect them

1. The phase prompts are approved execution instructions. No scope change,
   no invented features. Do NOT ask the owner to re-decide settled decisions.
2. **No production merge / publish / tag without the owner's approval.**
3. No change to the encryption system; do NOT migrate family data.
4. No swapping an existing technology for a new one without real technical
   necessity.
5. Honesty rules: no invented prices, balances, merchants, or verification.
   A "verified" badge means a configured source confirmed it AND the check is
   fresh (< 24h). A stale price is hidden, the offer stays. Expired offers
   auto-hide.
6. Property is a gateway to the existing "Find a home" board — NO second copy
   of rental listings inside Market, and the rentals board itself is untouched.
7. No fake/demo content on real routes. No new saved keys. No network requests
   except from actually-configured sources.

## Open items (from Phase 12, `docs/MARKET_QA_SECURITY.md`)

- **O-3 (High, residual): admin RPCs remain granted to anon + authenticated**
  — rate limits only bound the damage. True protection needs Supabase Auth +
  owner login (follow-up after this release).
- O-1 (Medium, app-wide): white on accent teal-500 is 2.49:1, fails WCAG AA
  4.5:1. Fix belongs at the token level (teal-700 `#0f766e`, 5.47:1); needs an
  app-level decision. Do NOT patch it market-only.
- O-2 (Medium): the hardened SQL has never been executed — check its syntax in
  the Supabase SQL editor when the owner applies it.
- O-4 (Low): caller identity is best-effort (hashed XFF). O-5 (Low): read RPCs
  marked `STABLE` yet bump counters. O-6 (Low): Web Share on a real phone
  still needs a phone check. O-7 (Low): admin actions only run live after the
  migration is applied. O-8 (Low): rollback check verified one-off, not
  automated in CI.

## What happens next (owner's call)

1. Owner reads `docs/MARKET_RELEASE.md` and decides: merge the stack in order
   (`#8 → #13 → #14 → #15 → #16 → #17 → #18 → #19 → #20 → #21 → #22 → #23`)
   or hold.
2. Post-release steps, in order: apply the migration → set `VITE_MK_CURATED=1`
   → join Amazon Associates → set `VITE_AMAZON_TAG`.
3. Follow-ups: Supabase Auth + owner login for the admin RPCs (O-3); the teal
   contrast token decision (O-1); a phone check of Web Share (O-6).
