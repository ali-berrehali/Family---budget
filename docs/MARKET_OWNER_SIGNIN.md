# Family Market owner sign-in (O-3)

Owners sign in to the Market dashboard with their email and a 6-digit code. Only
signed-in owners on an allowlist can add, approve, hide or review offers, and every
change is written to an append-only audit log. This replaces the shared owner key,
which was never set on the live project.

Status (4 Dec 2026): **live.** All 9 owner setup steps below are done on the live
Supabase project. The `market_owner_auth` migration was applied on 3 Dec, PR #27 was
merged, and owner sign-in was verified on a phone on 4 Dec (sign in with the emailed
code, add, approve and hide a test offer, activity log, sign out). Sign-in codes are
sent through custom SMTP set in the Supabase dashboard (no secret is in this repo).

## What is in the repo

| Part | File |
| --- | --- |
| Follow-up migration (allowlist, key-less admin RPCs, audit log, drops the owner key) | `supabase/market_owner_auth.sql` |
| SQL tests (stub `auth` schema, runs on plain Postgres in CI) | `supabase/tests/market_owner_auth_setup.sql`, `supabase/tests/market_owner_auth_test.sql` |
| Email-code sign-in (plain fetch, no new dependency) | `app/src/market/ownerAuth.js` |
| Admin RPC calls with `Authorization: Bearer <token>` | `app/src/market/curated.js` |
| Sign-in panel and activity log | `app/src/pages/MarketAdmin.jsx` |
| Tests | `app/tests/market-owner-auth.mjs`, `app/tests/market-admin.mjs`, `app/tests/market-admin-ui.cjs` |

## How it works

1. The owner enters their email. The app calls `POST /auth/v1/otp` with
   `create_user: false`, so an unknown email can never create an account. The screen
   gives the same answer for any email, so it does not reveal who is an owner.
2. Supabase emails a 6-digit code. The owner types it; the app calls
   `POST /auth/v1/verify` and gets an access token (1 hour) and a refresh token.
3. Admin RPCs are called with that token. The database reads `auth.uid()` and checks
   `market_owners`. Anonymous sign-ins are refused.
4. The session lives in memory only (never saved on the phone). The app refreshes the
   token a minute before it expires. Sign out calls `/auth/v1/logout`.

Database rules (`supabase/market_owner_auth.sql`):

- `mk_insert(p_offer)`, `mk_admin_offers()`, `mk_reports()`, `mk_set_hidden(p_id, p_hidden)`,
  `mk_admin_audit(p_limit)`: revoked from anon, granted to authenticated only, and each
  refuses a user who is not in `market_owners`.
- Same offer rules as before: new offers start hidden, source is forced to Curated,
  `verified_at` is null, `fetched_at` is server time, category `amazon` is refused.
- Daily caps per owner account: 50 inserts, 100 hide/approve, 500 reads.
- `market_audit` records `insert`, `approve`, `hide`, `owner_added`, `owner_removed`
  and `denied` (a signed-in non-owner tried an admin call, at most 20 logged per
  account per day). It is written in the same transaction as the change and a trigger
  refuses UPDATE, DELETE and TRUNCATE.
- `mk_add_owner(email)` / `mk_remove_owner(email)` run in the SQL editor only.
- Dropped: `mk_admin_ok`, `mk_set_admin_key`, `market_admin`, and the key versions of
  the admin RPCs. `mk_offers` and `mk_report` (the public feed) are unchanged.

Free tier: the built-in Supabase email service only sends to email addresses of the
Supabase organization's team members, and only a few emails per hour. That fits an
owner login: owners must be team members, and no one else can receive a code. No
custom SMTP or paid service is needed.

## Owner setup steps (9 steps)

Steps 1 to 7 set up the live project. Step 8 turns the dashboard on and step 9 checks
it on a phone; both wait for the owner's go-ahead after step 7 passes.

1. **Confirm the owner email** is a team member of the Supabase organization that owns
   the project. The free built-in email only sends codes to team members.
2. **Authentication > Sign In / Providers**: Email provider on. **Allow new users to
   sign up: off.** Anonymous sign-ins: off. Email OTP expiration: 600 seconds. Email
   OTP length: 6.
3. **Authentication > Emails > Magic Link** template: the body includes `{{ .Token }}`,
   for example `Your Family Market owner code is {{ .Token }}`.
4. **Authentication > Users > Add user**: the owner's email, "Auto confirm user" on,
   no password.
5. Apply `supabase/market_owner_auth.sql` as is, as one migration named
   `market_owner_auth`, on top of the live `market_offers` migration. Do not re-run
   `market_offers`.
6. SQL editor: `select public.mk_add_owner('owner@example.com');`
7. Read-only checks, and stop if any of them differs:
   a. the `market_owner_auth` migration is recorded;
   b. per-role function privileges: anon can execute only `mk_offers` and `mk_report`;
      the admin RPCs are executable by authenticated only;
   c. the `market_admin` table is gone;
   d. `market_owners` has exactly one row and `market_audit` has exactly one
      `owner_added` row;
   e. family row counts (`families`, `family_records`) are the same as before step 5.
8. Merge PR #27 (`VITE_MK_CURATED=1`) so the dashboard turns on.
9. On the phone: sign in with the emailed code, add one test offer, approve it, hide
   it, check the activity log, and sign out.

Rollback, from lightest to heaviest (there is no rollback to the owner key, on purpose):

1. Switch the admin path off; the public feed keeps working:

   ```sql
   revoke execute on function public.mk_insert(jsonb), public.mk_admin_offers(),
     public.mk_reports(), public.mk_set_hidden(uuid, boolean),
     public.mk_admin_audit(integer) from authenticated;
   ```

2. Remove the owner: `select public.mk_remove_owner('owner@example.com');`
3. Turn the Email provider off and delete the owner user.
4. Revert the PR #27 merge.

## Also fixed here

`mapRowToOffer` in `app/src/market/curated.js` read snake_case fields, but the live
`mk_offers` returns `mk_public()`'s camelCase shape. Every real offer lost its price,
time and source and was dropped as invalid. It now reads the camelCase shape (snake_case
kept as a fallback), with a regression test in `app/tests/market-engine.mjs` that uses a
real `mk_public` row.
