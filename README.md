# Family Budget

Family budgeting app rebuilt and completed from the code shown in the video
(entities, Layout, domain utilities). Dark theme, mobile first.

**Get the app (one link for everyone):** https://ali-berrehali.github.io/Family---budget/get/
It detects the phone and shows the right option.

## Install

| Phone | How |
|---|---|
| **Android** | Download [FamilyBudget.apk](https://github.com/ali-berrehali/Family---budget/releases/latest/download/FamilyBudget.apk) and open it. Allow installs from your browser if asked. |
| **iPhone / iPad** | Open https://ali-berrehali.github.io/Family---budget/ in **Safari**, tap **Share**, then **Add to Home Screen** › **Add**. It opens full screen from the Home Screen, works offline, and supports Face ID lock and bill reminders (iOS 16.4+). An in-app card walks through these steps. |
| **Computer** | Use it in any browser: https://ali-berrehali.github.io/Family---budget/ |

Free for everyone: no App Store or Play Store fees, no ads, no account.

## Product catalog & visual guide

| | |
|---|---|
| **Visual guide (in the app)** | [Open the guide](https://ali-berrehali.github.io/Family---budget/#/guide). Also from the **?** button on Home, or Settings › Visual guide |
| **Product catalog (PDF, 25 pages)** | [Family-Budget-Product-Catalog.pdf](docs/catalog/Family-Budget-Product-Catalog.pdf) |
| **Product showcase (PDF, 14 slides)** | [Family-Budget-Showcase.pdf](docs/catalog/Family-Budget-Showcase.pdf) |

<p>
<img src="docs/catalog/preview/cover.jpg" width="49%" alt="Catalog cover">
<img src="docs/catalog/preview/overview.jpg" width="49%" alt="Overview page with numbered callouts">
<img src="docs/catalog/preview/add-entries.jpg" width="49%" alt="Adding income and expenses">
<img src="docs/catalog/preview/bank-accounts.jpg" width="49%" alt="Bank accounts and statuses">
<img src="docs/catalog/preview/reports.jpg" width="49%" alt="Monthly report">
<img src="docs/catalog/preview/privacy.jpg" width="49%" alt="Privacy, security and offline">
</p>

All screens are real screenshots of the current version. The household, names and amounts shown are fictional examples.
Automatic bank linking is shown as "coming soon" in the app and is not switched on.

## Pages
- **Home**: weekly balance, weekly income/spent, Safe to Spend this week with a per‑day guide,
  bills due this week, expense tracker per category, recent activity.
- **Bills**: recurring bills, monthly total, mark paid (logs the payment and moves the due date), pause.
- **Quick Add** (center +): keypad to log a purchase in seconds, links to full forms.
- **Add Expense / Add Income**: full forms with edit and delete.
- **Budget**: weekly category limits (editable) and budget goals (weekly/monthly income or spending).
- **Bank Accounts**: smart US bank search (107 banks, credit unions and online banks, logos, type-ahead and keyboard
  navigation), accounts added by hand or linked through Plaid (statuses: Connected, Pending, Failed, Reconnect required;
  refresh, reconnect, import transactions, disconnect). See "Bank linking" below. No card numbers are collected.
- **Settings** (balance, savings goal, buffer,
  currency, week start, backup export/import, start fresh).
- **Location Insights**: where money goes, top places, visits, category split by period.
- **Family**: kids (card balance, lock card, send money, purchases to review, savings goals,
  automatic allowance), chores (to do → done → approve and auto‑pay), family goals.
- **Bill reminders**: banner on Home for bills due soon, phone notifications (sent when the app opens),
  and "Add bills to my calendar" (.ics with repeat rules and alerts) for reminders even when the app is closed.
- **Monthly Report**: income, spending, net saved, per-day pace, category donut, daily spending chart,
  budget check, top places, and a 6-month income vs spending trend.
- **Family sharing** (Settings > Family sharing): start a family or join with a 16-character family code;
  every phone with the code shares the same data. Offline-first: changes are saved locally and synced
  in the background (Supabase, `app/src/sync/`). Database functions are in `supabase/family_sync.sql`.
- **All Activity**: searchable, filterable history by month.

## Data
Stored in the browser (and, when Family sharing is on, synced to Supabase) (localStorage) through `src/api/store.js`, which mirrors the Base44 entity API
(`list / filter / get / create / update / delete`), so it can be swapped for Base44 or a real backend.

## Layout
- `app/`: the source (Vite + React + Tailwind).
- Repository root: the built site that GitHub Pages serves (Settings > Pages > Deploy from a branch: `main` / root).
  It is rebuilt and committed automatically by `.github/workflows/deploy.yml` whenever `app/` changes.

## Run
```
cd app
npm install
npm run dev      # local dev server
npm run build    # static build in dist/
```

## Deploy
Every push to `main` that changes `app/` rebuilds the site at the repository root, and GitHub Pages publishes it.
The app is an installable PWA (manifest + service worker). After the first visit the app shell and
budget data work offline; requests to other sites always go to the network.


## Find a home (free, inside the app)
Enter a city and state or ZIP (or use your location / closest to your saved places), a max rent and bedrooms. The app checks
the rent against the 30% rule and opens already-filtered results with photos and prices on Zillow, Apartments.com,
Realtor.com, Trulia, Craigslist (common metro areas), Facebook Marketplace and Google Maps, inside the app
(Capacitor in-app browser on Android, a new tab on the web). Places and Compare apartments rank options by cost and distance.

Why links and not listings inside the app: none of these sites offers a free API or widget that lets a public app show their
listings and photos. The only feeds available are paid (RentCast and similar) or scrapers that break the sites' terms, which
could get the app removed. The old "post a rental" board was removed from the app (its Supabase tables were left untouched).

## More features (all free, on-device)
- **Scan receipt** (Home, Quick Add): on-device OCR (Tesseract, files self-hosted in `ocr/`) reads total, store, date and guesses the category.
- **Subscriptions**: finds subscriptions from bills and repeating charges; flags "still using it?", price increases and duplicate services.
- **Goals & challenges**: family savings goals, auto-checked challenges (coffee, takeout, no-spend weekend, grocery budget, 52-week), kid badges (also on each kid's page).
- **Split**: shared expenses between people, balances and the fewest settle-up payments.
- **Designs** (palette button on Home, or Settings): Classic, Fresh Mint, Graphite & Gold, Playful Family, Classic Trust; same layout, each with light/dark/auto.
- **Look & security** (Settings): Face ID / fingerprint lock via WebAuthn (per phone, a privacy screen).
- **Advisor**: rule-based weekly tips (spending spikes, budget pace, habits, bills, subscriptions, goal pace); top tip on Home.

## Bank linking (Plaid)

Linking runs through the `plaid` Supabase Edge Function (`supabase/functions/plaid`, tables in `supabase/plaid.sql`).
The phone only ever holds an opaque item reference; Plaid access tokens are AES-256-GCM encrypted in the database and
never leave the server. Requests are origin-checked and rate limited per IP.

Until the function's secrets are set, the app shows "Automatic linking is coming soon" and everything else works by hand.
To switch it on, add these in Supabase > Edge Functions > Secrets:

| Secret | Value |
| --- | --- |
| `PLAID_CLIENT_ID` | from dashboard.plaid.com > Developers > Keys |
| `PLAID_SECRET` | the Sandbox secret (later the Production secret) |
| `PLAID_ENV` | `sandbox` (free test banks) or `production` |
| `TOKEN_ENC_KEY` | 32 random bytes, base64 (`openssl rand -base64 32`) |
| `PLAID_REDIRECT_URI` | optional; needed for OAuth banks in production |

Moving to real banks is a config change only: set `PLAID_ENV=production` and the Production secret once Plaid approves the app.
Sandbox test login: `user_good` / `pass_good`.
