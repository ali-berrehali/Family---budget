# Family Market — Release Notes (Final Release, Phase 13)

Status: **ready for the owner's merge/publish decision — nothing is merged,
published, or tagged in this phase.** This document is the release record: what
was verified, what is in the release, what is NOT in it, and what the owner
still has to do after merging.

Date verified: 30 Nov 2026 (local integration branch `market-release-check`,
built from `origin/main` @ `84e20e8` + the whole PR stack, in order).
Release branch (local, unpushed): `claude/family-market-phase-13`, from
`claude/family-market-phase-12`.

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

## 1. Merge readiness — the whole PR stack, in order

Verified on a LOCAL integration branch only (`market-release-check`, from
`origin/main`). Nothing was merged to `main`, nothing was pushed to `main`,
no tag was created. Merge order (each step merged with `--no-ff`, then the
next):

| Step | PR | Branch | Result |
| --- | --- | --- | --- |
| 1 | #8 — Phase 1 | `claude/project-thread-22bwqo` | CONFLICT (1 file, resolved — see C-1) |
| 2 | #13 — Phase 2 | `claude/family-market-phase-02` | CONFLICT (1 file, resolved — see C-2) |
| 3 | #14 — Phase 3 | `claude/family-market-phase-03` | clean |
| 4 | #15 — Phase 4 | `claude/family-market-phase-04` | clean |
| 5 | #16 — Phase 5 | `claude/family-market-phase-05` | clean |
| 6 | #17 — Phase 6 | `claude/family-market-phase-06` | clean |
| 7 | #18 — Phase 7 | `claude/family-market-phase-07` | clean |
| 8 | #19 — Phase 8 | `claude/family-market-phase-08` | clean |
| 9 | #20 — Phase 10 | `claude/family-market-phase-10` | clean |
| 10 | #21 — Phase 11 | `claude/family-market-phase-11` | clean |
| 11 | #22 — Phase 12 | `claude/family-market-phase-12` | clean |

There is no Phase 09 in the owner's roadmap (it jumps 08 → 10); nothing was
invented to fill the gap.

### Conflicts found and resolved (2 — both unions, no behaviour dropped)

- **C-1 — `app/src/pages/Home.jsx`, lucide import line (Phase 1 vs main).**
  Main had added `MapPin` + `Palette` (rent/location + design work that landed
  on main after the phase chain forked); Phase 1 had added `Sun`, `Moon`,
  `ShoppingBag`, `Ticket`, `Gift`. Resolved as the union of both icon lists.
  Verified: both sides' icons are used in the merged file (`MapPin` → "Where
  I spend", `Palette` → design picker, `ShoppingBag`/`Ticket`/`Gift` → the
  Market tiles).
- **C-2 — `app/src/device/prefs.js`, `load()` defaults (Phase 2 vs main).**
  Main had added the `design: 'classic'` default; Phase 2 had added
  `marketLang: 'en'` + `marketLocation: { country: 'US', currency: 'USD' }`.
  Resolved as the union of both defaults, in both the try and the catch
  branches. No other file conflicted in the whole stack.

### Build note (not a code conflict)

The first build on the merged tree failed: Rollup could not resolve
`@capacitor/browser`, imported by `app/src/device/openLink.js`. Cause: main
added `@capacitor/browser` (^6.0.4) to `package.json` after the phase chain
forked, and this working copy's `node_modules` was installed from the
phase-12 `package.json`, which does not list it. Fix: `npm ci` on the merged
tree — no code change. **After merging, run `npm ci` before building.**
The merged tree then builds cleanly (see §2).

### What the merged tree contains beyond the phase chain

`main` moved ahead of the chain's fork point (`cab2715`) while the phases were
being built: PR #12 (Find a home — typical rent per area + listing price
check), rent data (`rent/rents.json`), the design system (`designs.js`,
`DesignPicker`, `design` pref), `openLink.js` (in-app browser), and the
committed built-site output at the repo root ("Build site [skip ci]" commits).
All of it is preserved in the merged tree. Note: the committed built-site
output at the repo root is stale relative to the merged source (it was built
from main before the market code) — the GitHub Pages deploy workflow rebuilds
the site on push to `main`, so this is expected, not a defect.

## 2. Final verification on the merged tree (all passing, 0 failures)

Run on `market-release-check` (the merged tree), 30 Nov 2026.

- **Build:** `npm run build` passes (6.26 s). Main chunk `App-*.js`
  **486.96 kB** — same as Phase 12, under the 500 kB warning (no warning).
  Market routes are lazy-loaded; demo code stays out of the initial bundle.
- **Unit suites (11):** market-security 48/48, market-admin 60/60,
  market-integration 41/41, market-merchants 46/46, market-offers 34/34,
  market-engine 56/56, market-design 38/38, market-coupons 39/39,
  market-amazon 27/27, market-affiliate 41/41, market-rewards 48/48.
- **Browser suites (`market-ui.cjs`):** default **96 PASS, 0 FAIL**; demo
  (`VITE_MARKET_DEMO=1`) **151 PASS, 0 FAIL**; tagged demo
  (`VITE_AMAZON_TAG=teststore-20` at build time **and**
  `AMAZON_TAG=teststore-20` on the test command — the test branches on
  `process.env.AMAZON_TAG`; without it the 4 "no tag" checks fail against the
  tagged build, which is a harness mistake, not a code bug) **151 PASS,
  0 FAIL**. No JavaScript errors, no outside requests.
- **Other suites:** smoke-routes ✓, router-redirect ✓, encryption-web ✓,
  rentals ✓ (the rent board main added is intact and its tests pass).
- **Rollback (verified one-off on the merged tree):** with
  `MARKET_ENABLED=false`, `#/market` goes Home, no Market nav item, no
  Market section on Home — **4/4 checks**; flag reverted and the normal
  build restored afterwards.
- **Not re-run here:** `sync-multiphone-live` (needs `LIVE=1`; runs in CI),
  the Android emulator job (runs in CI), `security-live.mjs` (Phase 12 ran
  it against the live Supabase project + live site — 51 checks, 0 failures
  on the clean run — and the migration SQL and the live project are unchanged
  since, so it was not re-run).
- **Hygiene:** the merged tree has no new localStorage keys (the market
  still uses only the existing `family_budget_device_v1` prefs key), no
  fake/demo content on real routes (demo stays preview-only), no changes to
  encryption, sync, or budget data, no new dependencies beyond main's own
  `@capacitor/browser`, no new saved keys.

## 3. What is in the release (Phases 01–12)

- **Phase 1 — Project Audit:** the market module behind `MARKET_ENABLED`,
  the 9 sections, the pure offer rules (named source + `fetchedAt` required,
  prices older than 24 h hidden, expired hidden, list price must exceed
  price, coupons/flash need an end date, https only, Amazon tag only on
  amazon.com with a real tag).
- **Phase 2 — UI/UX Design:** design system, all screens, EN+AR + RTL,
  demo preview (preview route only, badged, never leaks to real routes),
  session-only favorites.
- **Phase 3 — Deals Engine:** ingest → validate → display → dedupe → rank
  (biggest verified discount → freshest check → ending soonest; Hot Deals
  ≥ 20%), hidden-reason counters, 24 h per-phone cache in the existing prefs
  key, stale-while-revalidate, manual refresh, offline behaviour (a failed
  fetch never clears saved deals), curated Supabase adapter (OFF by
  default) + migration (NOT applied).
- **Phase 4 — Coupons Engine:** verification status (verified ONLY = source
  confirmed the code works AND the check is fresh < 24 h), lifecycle,
  ordering, grouping/filtering, one-tap copy with fallback, per-phone "used"
  state, expiry alerts.
- **Phase 5 — Amazon Associates:** pure link builder (tag only on amazon.com
  with a real tag, existing tag replaced never duplicated, unsafe links
  null), tag via `VITE_AMAZON_TAG` only, applied at render time only,
  Amazon disclosure next to every Amazon link. No Associates account, no
  Product Advertising API.
- **Phase 6 — Affiliate Engine:** generic network registry (Amazon is the
  first and ONLY registered network), generic builder + disclosures, no
  click tracking.
- **Phase 7 — Rewards & Bonuses:** reward model (points/cashback/bonus),
  the NO-INVENTED-BALANCES honesty rule (no balance number anywhere; a
  progress bar ONLY when the source provides a real `{current, target}`
  pair), lifecycle, per-phone "claimed" state with undo.
- **Phase 8 — Merchant & Property:** merchant directory from the engine's
  live offers only (a merchant with no live offers never appears),
  merchant pages, verification only when a configured source confirmed the
  merchant AND the check is fresh < 24 h, property as a gateway to the
  existing Find a home board — **no second copy of rental listings**; rent
  shown only when provided and fresh < 24 h.
- **Phase 10 — App Integration:** Market in the bottom navigation (one
  entry), Home "Market" section (top 3 live deals + "See all"), deep links
  (every Market route works from a cold start; malformed links go Home),
  share (Web Share API with copy-link fallback; a cancelled share does NOT
  silently copy), PWA/Capacitor (no code change needed; known limit: a link
  shared from the Capacitor shell is `capacitor://localhost/...` and opens
  in the installed app). Main search NOT built — the app has no global
  search.
- **Phase 11 — Admin Dashboard:** local owner tool inside Market
  (`#/market/admin`, gated by `MARKET_ENABLED`): sources panel (per-phone
  enable/disable, manual refresh), stats panel (live count, hidden-reason
  counters, per-source health, cache age), curated panel (approve/hide +
  owner insert form validated by the same engine rules), reports panel
  (auto-hide after 3 reports), settings display. No user/role management,
  no budget data on the page, ever.
- **Phase 12 — QA & Security:** full review + regression + written report
  (`docs/MARKET_QA_SECURITY.md`): admin RPC rate limits (insert 50,
  set_hidden 100, report 50, admin-read 500 per network per day),
  `mk_caller` hashes the last X-Forwarded-For entry, `mk_insert` forces
  source Curated and rejects category `amazon`, client validation mirrors
  the DB CHECKs, no XSS sinks, no secrets, no family-data leakage, demo
  isolated, lazy-loaded Market routes (main chunk 543 kB → 487 kB).

## 4. What is NOT in the release

- **The migration is NOT applied** (`supabase/market_offers.sql` — RLS-closed
  tables + `mk_offers` / `mk_report` / admin RPCs + rate limits). Until the
  owner applies it and sets `VITE_MK_CURATED=1`, the curated adapter stays
  off and the market is honestly empty by design. Applying it needs the
  owner's explicit approval — see §6.
- **No Amazon Associates account and no tag configured** (`VITE_AMAZON_TAG`
  is empty by default). Amazon links are plain links with a disclosure that
  says plainly no commission is earned yet.
- **No Supabase Auth / owner login.** The admin RPCs remain granted to anon
  + authenticated (see O-3 below) — rate limits only bound the damage.
- **No click tracking** (deliberate — future work only with the owner's
  consent).
- **No global search** (the app has none; Market offers are searchable on
  `#/market/search` only).
- **No saved-deals/alerts encryption work** (planned for a later phase per
  the roadmap notes).
- The `market-release-check` integration branch itself is a local
  verification record — it is NOT pushed and is NOT part of the release.

## 5. Open items carried from Phase 12 (O-1 to O-8)

Full detail in `docs/MARKET_QA_SECURITY.md`.

- **O-1 (Medium, app-wide): white text on accent teal-500 `#14b8a6` is
  2.49:1 — fails WCAG AA 4.5:1.** Affects Market's Visit Store/Claim buttons
  AND the app's shared `Button` primitive (same token). NOT patched
  market-only — a market-only darker button would fork the design system
  while the shared Button still failed. Fix belongs at the token level
  (teal-700 `#0f766e`, 5.47:1); needs an app-level decision. All other
  Market text passes AA (6.21–16.72:1).
- **O-2 (Medium): the hardened migration SQL has never been executed
  anywhere** — no Postgres in this VM; migration NOT applied. Syntax must
  be checked in the Supabase SQL editor when the owner applies it.
- **O-3 (High, residual): admin RPCs remain granted to anon +
  authenticated** — caps only bound the damage. True protection needs
  Supabase Auth + owner login (follow-up after this release).
- **O-4 (Low):** caller identity for the rate limits is best-effort (hashed
  XFF).
- **O-5 (Low):** read RPCs (`mk_offers` / `mk_admin_offers` / `mk_reports`)
  are marked `STABLE` yet bump counters (the file's existing convention
  since Phase 3, left as-is).
- **O-6 (Low):** Web Share sheet behaviour on a real phone still needs a
  phone check.
- **O-7 (Low):** the source toggle's live behaviour and the insert /
  approve / hide / reports actions only run live after the migration is
  applied (unit-tested only until then).
- **O-8 (Low):** the rollback check (`MARKET_ENABLED=false`) is verified
  one-off (4/4 on the merged tree in this phase), not automated in CI.

## 6. Merge order (for the owner)

Merge the PRs in this order, one at a time, letting CI run on each:

`#8 → #13 → #14 → #15 → #16 → #17 → #18 → #19 → #20 → #21 → #22`

(Phase 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 10 → 11 → 12. There is no Phase 09.)
Each PR's base is the previous PR's branch, so merging in order is what the
stack was built for. After merging, run `npm ci` before building (see §1).

## 7. Rollback procedure

Set `MARKET_ENABLED = false` in `app/src/market/config.js`: the Home tile
and Home "Market" section disappear, the bottom-nav Market entry disappears,
and `#/market` goes Home. Verified 4/4 on the merged tree in this phase. No
user data is involved, so nothing has to be migrated back. The market's
per-phone prefs fields (`marketCache`, `marketUsedCoupons`,
`marketClaimedRewards`, `marketDisabledSources`, `marketSourceStatus`) stay
in the existing `family_budget_device_v1` key and are inert while the module
is off.

## 8. Post-release steps (owner, in order)

1. **Apply the migration** — run `supabase/market_offers.sql` in the
   Supabase SQL editor (owner's explicit approval required). Check the SQL
   syntax there first (see O-2 — it has never been executed anywhere).
2. **Set `VITE_MK_CURATED=1`** (and rebuild/redeploy) to enable the curated
   adapter. Until then the market stays honestly empty.
3. **Join Amazon Associates** (owner's account) — the program requires 3
   qualifying sales within 180 days or the account closes.
4. **Set `VITE_AMAZON_TAG=<tracking ID>`** and rebuild/redeploy — Amazon
   links then carry the tag at render time, and the disclosure changes to
   "a commission may be earned".
5. **Follow-ups (after the release):** Supabase Auth + owner login for the
   admin RPCs (O-3); the teal contrast token decision (O-1); a phone check
   of the Web Share sheet (O-6); automate the rollback check in CI (O-8).
