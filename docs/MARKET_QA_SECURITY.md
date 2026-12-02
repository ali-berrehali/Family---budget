# Family Market — QA & Security report (Phase 12)

Quality gate before the final release (Phase 13). Covers the whole market module
(Phases 01–11): the client code in `app/src/market/` and `app/src/pages/Market*.jsx`,
the Market routes in `app/src/App.jsx`, the bottom-nav entry and Home section, and
the curated-deals migration `supabase/market_offers.sql` (SQL only — **not applied**
to the live project).

Review + verification run: 30 Nov 2026, local branch `claude/family-market-phase-12`
(base: Phase 11 branch `claude/family-market-phase-11`). Tests live in `app/tests/`
and run on every change in `.github/workflows/security-tests.yml` (which now also
runs `market-security`). The repo's live security suite `app/tests/security-live.mjs`
was run against the live Supabase project and live site on the same day (51 checks,
0 failures on the clean run — see "Live run" below).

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

## Review checklist

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
| 1 | No XSS sinks in the module: no `dangerouslySetInnerHTML`, no `innerHTML`, no `eval` / `new Function` | PASS | grep over `app/src/market/` + `app/src/pages/Market*.jsx`; pinned by static guards in `market-security.mjs` |
| 2 | URL gate: only `https:`, no credentials — `safeUrl` rejects `javascript:`, `data:`, `http:`, protocol-relative, `ftp:`, empty/non-string | PASS | `market-security.mjs` (48 checks): safeUrl, `outboundUrl` → null, `buildAffiliateUrl` → null, `merchantWebsite` ignores unsafe URLs |
| 3 | Affiliate tag injection: a tag carrying extra parameters is never added | PASS | `buildAffiliateUrl` with tag `evil-20&admin=1` returns the URL untagged; `validTag` rejects it |
| 4 | External links: every `target="_blank"` carries `rel="sponsored noopener noreferrer"` or `rel="noopener noreferrer"` | PASS | 3 links: `ui.jsx` (2, Visit Store) + `MarketMerchants.jsx` (1, merchant website) |
| 5 | Client input validation mirrors the database: title ≤ 140, merchant ≤ 80 (Phase 12), image https-or-empty (Phase 12), area ≤ 120, coupon code pattern, reward type + value > 0, list price > price, https only, Amazon offers only from amazon.com with an amazon source | PASS | `validateOffer` in `offers.js`; `market-security.mjs` |
| 6 | SQL input validation: table CHECKs (title 1–140, merchant 1–80, category enum, `url ~ '^https://'`, image `''` or `^https://`, code pattern, reward checks, list > price, coupons need a code, rewards need type + value) | PASS | `supabase/market_offers.sql` (reviewed; not executed — see O-2) |
| 7 | `mk_insert` hardening: source forced to Curated, category `amazon` rejected, id always DB-generated | PASS | Phase 12 SQL change (reviewed; not executed — see O-2) |
| 8 | RLS + RPC grants: tables RLS on with no policies, `revoke all` from anon/authenticated; all access through security-definer RPCs; `mk_limit` internal only, never granted | PASS | `supabase/market_offers.sql` (reviewed; not executed — see O-2) |
| 9 | Rate limits: `mk_offers` 500 reads/network/day (unchanged); new caps — insert 50, set_hidden 100, report 50, admin-read 500 per network per day | PASS | Phase 12 SQL change (`market_offer_limits` + `mk_limit()`); (reviewed; not executed — see O-2) |
| 10 | Caller identity: `mk_caller()` hashes the LAST X-Forwarded-For entry (gateway-appended = real address); the first entry was client-spoofable | PASS | Phase 12 SQL change; live `security-live.mjs` §9 confirms forged `CF-Connecting-IP` is refused by Cloudflare and faked XFF does not reset per-network limits |
| 11 | No secrets in the client: no service-role key anywhere in the app; only the public anon publishable key + project URL (same as sync); Amazon tag via `VITE_AMAZON_TAG` env var, never hard-coded | PASS | grep; live `security-live.mjs` §8: no secret keys, no service-role JWT in the shipped JS (154 KB scanned) |
| 12 | No family-data leakage: no market module imports `api/store` or `sync/sync`; only `curated.js` imports `sync/config` (URL + anon key) | PASS | grep; pinned by a static guard in `market-security.mjs` |
| 13 | Demo isolation: `demo.js` imported by the preview route only; demo offers flagged `demo: true` and badged; real routes show no offers with nothing configured | PASS | Static guard in `market-security.mjs`; market-ui demo runs pass; default run shows an honest empty state |
| 14 | No new localStorage keys: all market state lives in fields of the existing `family_budget_device_v1` prefs key (`marketCache`, `marketUsedCoupons`, `marketClaimedRewards`, `marketDisabledSources`, `marketSourceStatus`) | PASS | `market-ui.cjs` asserts it on every run |
| 15 | No outside requests on any Market screen | PASS | `market-ui.cjs` default + demo + tagged demo |
| 16 | Rollback: `MARKET_ENABLED=false` hides the Home tile/section and the bottom-nav entry; `#/market` lands on Home | PASS | One-off verification 30 Nov 2026 (4/4 checks, flag flipped → build → serve → revert → rebuild). Not yet automated in CI — see O-8 |
| 17 | Accessibility — keyboard/focus: visible `:focus-visible` outline on every Market control (`.mk-root :focus-visible`, gold 2px); all controls are native buttons/links | PASS | `market.css`; spot-checked in the browser runs (no focus traps observed) |
| 18 | Accessibility — announcements: status changes announced via `role="status"` / `aria-live="polite"` (copy, claim, share, status row, admin errors/notices) | PASS | `ui.jsx`, `MarketAdmin.jsx` |
| 19 | Accessibility — contrast of Market text on card surfaces | PASS | Measured: white 16.72:1, gray-300 11.35:1, gray-400 6.59:1, amber-400 10.02:1, rose-400 6.21:1, emerald-400 8.70:1, teal-300 11.30:1 on card `#151b3d` — all pass WCAG AA 4.5:1 |
| 20 | Accessibility — contrast of white text on the accent teal | FAIL (open item) | White on teal-500 `#14b8a6` is **2.49:1** — fails WCAG AA 4.5:1 (and 3:1 for large text). App-wide token, not a market regression — see O-1 |
| 21 | Performance: main chunk under the 500 kB warning; Market routes lazy-loaded | PASS | Before: `App-*.js` 543.51 kB + warning. After (React.lazy, no new dependency): 486.96 kB, warning gone; Market chunks 1.96–16.87 kB load on demand; demo code stays out of the initial bundle |
| 22 | Full regression (this phase): build + all unit suites + browser suites + repo security suites | PASS | See "Regression run" below |

## Found and fixed

| Issue | Severity | Fix |
| --- | --- | --- |
| Admin RPCs had no rate limits: anyone holding the public anon key could spam inserts, hide every offer in a sweep, or flood reports | High | `market_offer_limits` table + `mk_limit()` helper (internal only, never granted): insert 50, set_hidden 100, report 50, admin-read 500 per network per day |
| `mk_caller()` used the FIRST X-Forwarded-For entry — client-supplied and trivially spoofable, so the per-network limits could be dodged | Medium | Hashes the LAST entry (appended by the gateway = real client address) |
| `mk_insert` accepted a caller-supplied source name/kind and category `amazon` — a fake Amazon offer or a spoofed source could be inserted | Medium | Source forced to `Curated`/`curated` in SQL; category `amazon` raises an exception |
| `validateOffer` did not validate the `image` field — a poisoned feed could carry an `http:`/`javascript:`/`data:` image | Low | Image, when present, must be an https URL with no credentials (mirrors the DB CHECK). The image is never rendered today; validation happens at the boundary, not at the renderer |
| `validateOffer` did not cap the merchant name — the DB CHECK (80 chars) was the only gate | Low | Client mirrors the 80-char cap |
| Main chunk 543 kB, over the 500 kB warning | Medium | The 10 Market routes are `React.lazy` (already in React, no new dependency): main chunk 487 kB, warning gone |
| Admin settings UI test asserted the Amazon tag is "Not set" unconditionally — it failed in the tagged demo build, where the tag IS set | Low | Test branches on `AMAZON_TAG` like the Phase 5 Amazon checks in the same file. The code was correct; the test was wrong (the check was added in Phase 11 and the tagged variant was not run locally there) |

## Regression run (30 Nov 2026, local)

- Build: `npm run build` passes; main chunk 486.96 kB (gzip 146.67 kB); no chunk-size warning.
- Unit suites (all pass, 0 failures): market-offers 34, market-design 38, market-engine 56,
  market-coupons 39, market-amazon 27, market-affiliate 41, market-rewards 48,
  market-merchants 46, market-integration 41, market-admin 60, market-security 48 (new).
- Browser (`market-ui.cjs`, Playwright): default **96 PASS, 0 FAIL**; demo (`MARKET_DEMO=1`)
  **151 PASS, 0 FAIL**; tagged demo (`VITE_AMAZON_TAG=teststore-20`) **151 PASS, 0 FAIL**.
  No JavaScript errors, no outside requests, budget data unchanged, no new saved keys.
- Repo suites: smoke-routes pass, router-redirect pass, encryption-web pass,
  sync-multiphone-mock pass.
- Rollback: verified one-off (4/4 checks) — see check 16.
- Live run: `app/tests/security-live.mjs` against the live Supabase project and live
  site — **51 checks, 0 failures** on the clean run (including §9: forged
  `CF-Connecting-IP` refused by Cloudflare; faked XFF does not reset per-network
  limits). A repeat run minutes later hit the daily per-network family-creation cap
  ("Too many new families from this network today") and 7 dependent checks failed
  for that reason only — the cap working as designed, not a regression.
- Not run here: `sync-multiphone-live` (needs `LIVE=1` against the live project;
  runs in CI) and the Android emulator job (needs an emulator; runs in CI).

## Remaining risks / open items

- **O-1 (Medium, app-wide): white text on the accent teal-500 `#14b8a6` is 2.49:1** —
  fails WCAG AA 4.5:1 for normal text. It affects Market's Visit Store / Claim
  buttons AND the app's shared `Button` primitive (same `accent` token). The fix
  belongs at the token level (darken `accent` to teal-700 `#0f766e`, 5.47:1 — passes
  AA) and changes the whole app's look, so it was NOT patched market-only: a
  market-only darker button would fork the design system while the shared Button
  still failed. Owner decision needed at the app level.
- **O-2 (Medium): the hardened migration SQL has not been executed anywhere.** There
  is no Postgres in this VM, and the migration is NOT applied to the live project.
  The SQL changes (new table, `mk_limit`, `mk_caller`, `mk_insert` guards, caps)
  must be syntax-checked in the Supabase SQL editor when the owner applies the
  migration — before applying, not after.
- **O-3: fixed in code on 2 Dec 2026, not applied yet.** `supabase/market_owner_auth.sql`
  revokes the admin RPCs from anon, grants them to authenticated only, checks an owner
  allowlist with `auth.uid()` and logs every change. See `docs/MARKET_OWNER_SIGNIN.md`.
  Original finding, kept for history:
- **O-3 (High, residual): the admin RPCs remain granted to anon + authenticated.**
  Anyone holding the public anon key can call them; the Phase 12 caps only bound
  the damage (50 inserts, 100 hide/unhide, 50 reports, 500 admin reads per network
  per day). True protection needs Supabase Auth + an owner login and
  authenticated-only grants. Follow-up after Phase 13 / when the owner decides on
  auth. Until then the dashboard stays a LOCAL owner tool, never a remote panel.
- **O-4 (Low): caller identity for the rate limits is best-effort** (hashed
  X-Forwarded-For last entry). A determined actor with many networks can spread
  abuse; the global caps are the backstop. Same pattern as the repo's known limits
  (see `SECURITY.md`).
- **O-5 (Low): `mk_offers` / `mk_admin_offers` / `mk_reports` are marked `STABLE`
  yet bump counters (side effects).** This follows the file's existing convention
  (`mk_offers` did this since Phase 3); each RPC call executes its body once.
  Left as-is to avoid churning the file.
- **O-6 (Low): Web Share sheet behaviour on a real phone still needs a phone
  check** (Phase 10 note, unchanged).
- **O-7 (Low): the source-toggle live behaviour and the insert / approve / hide
  actions only run live after the migration is applied** (Phase 11 note, unchanged).
- **O-8 (Low): the rollback check (`MARKET_ENABLED=false`) is verified one-off,
  not automated in CI** — it needs a second build variant. Automating it is a
  follow-up for the CI workflow.
