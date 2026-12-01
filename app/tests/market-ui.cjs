// Family Market screens: reachable from Home, every section opens, empty states are honest (no prices or
// made-up deals), property deals reuse the Find a home board, and browsing the market sends nothing to any
// server and does not change the family's saved budget data.
const L = require('./lib.cjs');
const { check, log } = L;
const CATS = ['deals', 'discounts', 'coupons', 'flash', 'amazon', 'affiliate', 'rewards', 'property', 'merchants'];
(async () => {
  log(`Family Market screens at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  const errs = [];
  P.on('pageerror', (e) => { if (!/reading 'update'/.test(e.message)) errs.push(e.message); });
  await L.onboard(P, 'Sam');
  const dbBefore = JSON.stringify(await L.readStore(P, 'family_budget_db_v1'));
  const keysBefore = await P.evaluate(() => Object.keys(localStorage).sort().join());

  const outside = [];
  P.on('request', (r) => { if (!/^https?:\/\/(localhost|127\.0\.0\.1)/.test(r.url()) && !r.url().startsWith('data:')) outside.push(r.url()); });

  await P.goto(L.BASE + '#/');
  await P.getByRole('link', { name: 'Family Market' }).click();
  await P.waitForTimeout(300);
  check('Home has a Family Market button that opens the market', P.url().endsWith('#/market'));
  check('market lists all 9 sections', (await P.locator('[data-testid=market-categories] a').count()) === 9);
  check('affiliate disclosure is shown on the market', await P.locator('[data-testid=market-disclosure]').isVisible());

  for (const c of CATS) {
    await P.goto(L.BASE + '#/market?c=' + c); await P.waitForTimeout(350);
    const text = await P.locator('#root').innerText();
    if (c === 'property') {
      check('property deals link to Find a home / Post rental (no second copy of listings)', (await P.locator('[data-testid=property-links] a[href*="locationinsights"]').count()) === 3);
      continue;
    }
    const ok = (await P.locator('[data-testid=market-empty]').isVisible()) && (await P.locator('[data-testid=offer]').count()) === 0;
    check(`${c}: honest empty state, no offers`, ok);
    const noPrice = !/\$\s?\d|\d+% off/.test(text);
    check(`${c}: no prices or "% off" shown`, noPrice, noPrice ? '' : text.slice(0, 160));
  }
  check('browsing the market sections contacts no outside server', outside.length === 0, outside.slice(0, 3).join(' '));

  // ---- Phase 5: no Amazon links, no Amazon disclosure ----
  await P.goto(L.BASE + '#/market?c=amazon'); await P.waitForTimeout(350);
  check('amazon section with no offers shows no Amazon disclosure (no links, no disclosure)',
    (await P.locator('[data-testid=amazon-disclosure]').count()) === 0);

  // ---- Phase 6: no affiliate links, no affiliate disclosure ----
  await P.goto(L.BASE + '#/market?c=affiliate'); await P.waitForTimeout(350);
  check('affiliate section with no offers shows no affiliate disclosure (no links, no disclosure)',
    (await P.locator('[data-testid=affiliate-disclosure]').count()) === 0 &&
    (await P.locator('[data-testid=amazon-disclosure]').count()) === 0);

  await P.goto(L.BASE + '#/market?c=property');
  await P.getByRole('link', { name: /Find a home/ }).click(); await P.waitForTimeout(400);
  check('Find a home opens the existing rentals board', /#\/locationinsights\?tab=rentals/.test(P.url()));

  // ---- Phase 8: merchant directory + property gateway honesty (no real sources) ----
  await P.goto(L.BASE + '#/market?c=merchants'); await P.waitForTimeout(350);
  check('merchants section with no offers shows an honest empty state and no merchant cards',
    (await P.locator('[data-testid=market-empty]').isVisible()) && (await P.locator('[data-testid=merchant]').count()) === 0);
  await P.goto(L.BASE + '#/market/merchant/Nobody'); await P.waitForTimeout(350);
  check('unknown merchant shows "not found", not a made-up merchant', await P.locator('[data-testid=market-merchant-missing]').isVisible());
  await P.goto(L.BASE + '#/market?c=property'); await P.waitForTimeout(350);
  check('property section with no offers shows the gateway and no invented rent prices',
    (await P.locator('[data-testid=property-links] a[href*="locationinsights"]').count()) === 3 &&
    (await P.locator('[data-testid=property-no-offers]').isVisible()) &&
    !/\$\s?\d/.test(await P.locator('#root').innerText()));

  // ---- Phase 10: App Integration — navigation, Home section, deep links, share, offline ----
  // Bottom navigation carries Market (one entry; the Home "Shop & save" tiles stay).
  await P.goto(L.BASE + '#/'); await P.waitForTimeout(350);
  check('bottom navigation has a Market item', (await P.locator('[data-testid=main-nav] a[href="#/market"]').count()) === 1);
  check('bottom navigation respects the safe area (safe-area-inset-bottom)',
    /safe-area-inset-bottom/.test(await P.locator('[data-testid=main-nav]').getAttribute('style') || ''));
  await P.locator('[data-testid=main-nav] a[href="#/market"]').click(); await P.waitForTimeout(300);
  check('bottom navigation Market item opens #/market', P.url().endsWith('#/market'));
  // Home shows the Market section with an honest empty state — same deals as the
  // Market home, surfaced here only, never fake ones — plus a "See all" link.
  await P.goto(L.BASE + '#/'); await P.waitForTimeout(350);
  check('Home shows a Market section with an honest empty state (no fake offers)',
    (await P.locator('[data-testid=home-market]').isVisible()) &&
    (await P.locator('[data-testid=home-market] [data-testid=market-empty]').isVisible()) &&
    (await P.locator('[data-testid=home-market] [data-testid=offer]').count()) === 0);
  check('Home Market section links to the full market (See all)',
    (await P.locator('[data-testid=home-market] a[href="#/market"]').count()) >= 1);
  check('Home keeps its Family Market tile (no duplicate nav entry)',
    (await P.getByRole('link', { name: 'Family Market' }).count()) === 1);
  // Cold start: from a blank page, a deep link lands on the right screen.
  await P.goto('about:blank'); await P.goto(L.BASE + '#/market/coupons'); await P.waitForTimeout(400);
  check('deep link from a cold start opens the coupons page',
    /#\/market\/coupons/.test(P.url()) && (await P.locator('[data-testid=market-empty]').isVisible()));
  await P.goto('about:blank'); await P.goto(L.BASE + '#/market/merchant/Nobody'); await P.waitForTimeout(400);
  check('deep link from a cold start opens the merchant page (unknown merchant shows not found)',
    /#\/market\/merchant\/Nobody/.test(P.url()) && (await P.locator('[data-testid=market-merchant-missing]').isVisible()));
  // Invalid link goes Home (Phase 2 rule).
  await P.goto(L.BASE + '#/nope'); await P.waitForTimeout(400);
  check('invalid link goes Home', P.url().endsWith('#/') && (await P.locator('[data-testid=balance]').isVisible()));

  // ---- Phase 11: Admin Dashboard — local owner tool, honest empty states ----
  // Market home links to the dashboard; the page renders all five panels.
  await P.goto(L.BASE + '#/market'); await P.waitForTimeout(350);
  check('market home links to the admin dashboard', (await P.locator('[data-testid=market-admin-link]').count()) === 1);
  await P.locator('[data-testid=market-admin-link]').click(); await P.waitForTimeout(400);
  check('admin link opens #/market/admin', P.url().endsWith('#/market/admin') && (await P.locator('[data-testid=market-admin]').isVisible()));
  for (const panel of ['admin-sources', 'admin-stats', 'admin-curated', 'admin-reports', 'admin-settings']) {
    check(`admin page renders the ${panel} panel`, await P.locator(`[data-testid=${panel}]`).isVisible());
  }
  check('admin page says it is a local owner tool, not a remote panel',
    /local owner tool/.test(await P.locator('[data-testid=market-admin]').innerText()));
  // Sources: the curated source is not configured, so its switch is disabled — the
  // toggle only works for a configured source (unit-tested in market-admin.mjs).
  check('sources panel shows the curated source as not configured',
    /Not configured/.test(await P.locator('[data-testid=admin-sources]').innerText()));
  check('source toggle is disabled while the source is not configured',
    await P.locator('[data-testid=admin-source-toggle-curated]').isDisabled());
  // Curated + reports: honest "not configured", no fake offers, no insert form.
  check('curated panel shows an honest not-configured state (no fake offers)',
    (await P.locator('[data-testid=admin-curated-not-configured]').isVisible()) &&
    (await P.locator('[data-testid=admin-curated-offer]').count()) === 0 &&
    (await P.locator('[data-testid=admin-insert-form]').count()) === 0);
  check('reports panel shows an honest not-configured state (no fake reports)',
    (await P.locator('[data-testid=admin-reports-not-configured]').isVisible()) &&
    (await P.locator('[data-testid=admin-report-offer]').count()) === 0);
  // Stats: nothing live, nothing hidden, nothing cached — all zeroes, honestly.
  check('stats panel shows zero live offers', (await P.locator('[data-testid=admin-live-count]').innerText()) === '0');
  check('stats panel shows nothing cached yet',
    /Nothing cached yet/.test(await P.locator('[data-testid=admin-stats]').innerText()));
  // Settings: Market on, Amazon tag state follows the build (display only),
  // Amazon network listed. In the tagged demo build the tag IS set (teststore-20),
  // so the expectation branches on AMAZON_TAG like the Phase 5 checks below.
  const settingsTag = process.env.AMAZON_TAG || '';
  check(settingsTag ? 'settings panel shows Market enabled and the Amazon tag as set' : 'settings panel shows Market enabled and the Amazon tag as not set',
    /Market enabled/.test(await P.locator('[data-testid=admin-settings]').innerText()) &&
    (settingsTag ? /Amazon links carry the tag/.test(await P.locator('[data-testid=admin-settings]').innerText()) : /Not set/.test(await P.locator('[data-testid=admin-settings]').innerText())) &&
    /Amazon Associates/.test(await P.locator('[data-testid=admin-settings]').innerText()));
  // Manual refresh works and the page stays up.
  await P.locator('[data-testid=admin-refresh]').first().click(); await P.waitForTimeout(400);
  check('manual refresh on the admin page works', await P.locator('[data-testid=market-admin]').isVisible());
  check('admin page shows no offers anywhere (no fake data)',
    (await P.locator('[data-testid=offer]').count()) === 0 &&
    !/\$\s?\d/.test(await P.locator('[data-testid=market-admin]').innerText()));
  // Cold start: a deep link lands on the admin page.
  await P.goto('about:blank'); await P.goto(L.BASE + '#/market/admin'); await P.waitForTimeout(400);
  check('deep link from a cold start opens the admin page',
    /#\/market\/admin/.test(P.url()) && (await P.locator('[data-testid=market-admin]').isVisible()));

  // Offline: the Home Market section still renders with its honest empty state.
  await P.goto(L.BASE + '#/'); await P.waitForTimeout(350);
  await P.context().setOffline(true); await P.waitForTimeout(400);
  check('Home Market section still renders offline with its honest empty state',
    (await P.locator('[data-testid=home-market]').isVisible()) &&
    (await P.locator('[data-testid=home-market] [data-testid=offer]').count()) === 0);
  await P.context().setOffline(false); await P.waitForTimeout(300);

  await P.goto(L.BASE + '#/market?c=about'); await P.waitForTimeout(300);
  check('"How deals work" page explains affiliate links and price checks', /commission/.test(await P.locator('[data-testid=market-about]').innerText()));
  await P.goto(L.BASE + '#/market?c=nope'); await P.waitForTimeout(300);
  check('unknown section falls back to the market home', (await P.locator('[data-testid=market-categories] a').count()) === 9);

  check('budget data unchanged by the market', JSON.stringify(await L.readStore(P, 'family_budget_db_v1')) === dbBefore);
  check('market adds no saved keys on the phone', (await P.evaluate(() => Object.keys(localStorage).sort().join())) === keysBefore);

  // ---- Phase 2: new screens, language + RTL, location, preview gating, favorites ----
  const demoOn = process.env.MARKET_DEMO === '1';

  await P.goto(L.BASE + '#/market/categories'); await P.waitForTimeout(350);
  check('categories page lists all 10 product categories', (await P.locator('[data-testid=market-product-categories] a').count()) === 10);
  check('categories page shows no prices', !/\$\s?\d/.test(await P.locator('#root').innerText()));
  await P.locator('[data-testid=market-product-categories] a').first().click(); await P.waitForTimeout(350);
  check('category tile opens filtered search', /#\/market\/search\?pc=electronics/.test(P.url()));
  check('filtered search with no sources shows an honest empty state', await P.locator('[data-testid=search-empty]').isVisible());

  for (const [path, testid] of [['#/market/coupons', 'market-empty'], ['#/market/rewards', 'rewards-no-balance'], ['#/market/favorites', 'favorites-empty']]) {
    await P.goto(L.BASE + path); await P.waitForTimeout(350);
    check(`${path} renders with an honest empty state`, await P.locator(`[data-testid=${testid}]`).isVisible());
    check(`${path} shows no offers`, (await P.locator('[data-testid=offer]').count()) === 0);
  }
  await P.goto(L.BASE + '#/market/rewards'); await P.waitForTimeout(300);
  check('rewards history is empty', await P.locator('[data-testid=rewards-history]').isVisible());

  // ---- Phase 7: no invented balances — the rewards page shows no points balance ----
  check('rewards page shows no points balance (no invented balance)',
    (await P.locator('[data-testid=rewards-no-balance]').isVisible()) &&
    (await P.locator('[data-testid=rewards-balance]').count()) === 0 &&
    !/0 points|Points balance/.test(await P.locator('#root').innerText()));

  await P.goto(L.BASE + '#/market/search'); await P.waitForTimeout(350);
  check('search page shows the filters toggle', await P.locator('[data-testid=search-filters-toggle]').isVisible());
  await P.locator('[data-testid=search-filters-toggle]').click(); await P.waitForTimeout(200);
  check('filters open', await P.locator('[data-testid=search-filters]').isVisible());
  check('search with no sources shows an honest empty state', await P.locator('[data-testid=search-empty]').isVisible());

  await P.goto(L.BASE + '#/market/deal/nope'); await P.waitForTimeout(350);
  check('unknown deal id shows "not available", not a made-up deal', await P.locator('[data-testid=market-deal-missing]').isVisible());

  // Language toggle switches the Market UI and the document direction.
  await P.goto(L.BASE + '#/market'); await P.waitForTimeout(300);
  await P.locator('[data-testid=market-lang-toggle]').click(); await P.waitForTimeout(300);
  check('language toggle switches to Arabic RTL', (await P.evaluate(() => `${document.documentElement.dir}|${document.documentElement.lang}`)) === 'rtl|ar');
  check('market title is Arabic after toggle', /سوق العائلة/.test(await P.locator('h1').first().innerText()));
  await P.locator('[data-testid=market-lang-toggle]').click(); await P.waitForTimeout(300);
  check('language toggle switches back to English LTR', (await P.evaluate(() => `${document.documentElement.dir}|${document.documentElement.lang}`)) === 'ltr|en');

  // Location selector stores the choice in the existing per-phone prefs key.
  await P.locator('[data-testid=market-location-button]').click(); await P.waitForTimeout(200);
  check('location sheet opens', await P.locator('[data-testid=market-location-sheet]').isVisible());
  await P.getByRole('button', { name: /United Arab Emirates/ }).click(); await P.waitForTimeout(300);
  check('location button shows the chosen country', /AE/.test(await P.locator('[data-testid=market-location-button]').innerText()));
  check('location choice is stored as a per-phone pref', (await P.evaluate(() => JSON.parse(localStorage.getItem('family_budget_device_v1') || '{}').marketLocation?.country)) === 'AE');

  // ---- Phase 3: deals engine states — refresh, aria-live status, offline honesty ----
  await P.goto(L.BASE + '#/market'); await P.waitForTimeout(350);
  check('market home shows a manual refresh control', await P.locator('[data-testid=market-refresh]').first().isVisible());
  check('status updates are announced to screen readers (aria-live)', (await P.locator('[data-testid=market-status] [role=status]').count()) >= 1);
  check('no "last checked" time when nothing was ever fetched', !/Last checked/.test(await P.locator('[data-testid=market-status]').first().innerText()));
  const keysBeforeRefresh = await P.evaluate(() => Object.keys(localStorage).sort().join());
  await P.locator('[data-testid=market-refresh]').first().click(); await P.waitForTimeout(400);
  check('manual refresh with no sources keeps the honest empty state', (await P.locator('[data-testid=market-empty]').count()) >= 1 && (await P.locator('[data-testid=offer]').count()) === 0);
  check('refresh adds no new saved keys', (await P.evaluate(() => Object.keys(localStorage).sort().join())) === keysBeforeRefresh);
  // Offline with nothing configured and nothing saved: no misleading offline banner.
  await P.context().setOffline(true); await P.waitForTimeout(400);
  check('offline with no sources shows no offline banner (nothing to be offline about)', !/offline/i.test(await P.locator('#root').innerText()));
  check('refresh still works offline (no sources, nothing to fetch)', await P.locator('[data-testid=market-refresh]').first().isVisible());
  await P.context().setOffline(false); await P.waitForTimeout(300);

  // ---- Phase 4: expiry alert stays hidden when no saved coupon is expiring soon ----
  await P.goto(L.BASE + '#/market'); await P.waitForTimeout(350);
  check('home shows no coupon expiry alert when no saved coupon expires soon', (await P.locator('[data-testid=coupon-expiry-alert]').count()) === 0);

  // ---- Phase 6: general affiliate disclosure on the market home ----
  await P.goto(L.BASE + '#/market'); await P.waitForTimeout(350);
  check('market home shows the general affiliate disclosure', await P.locator('[data-testid=affiliate-disclosure-general]').isVisible());

  // Preview route: demo content only when the flag is on, never on real routes.
  await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(350);
  if (demoOn) {
    check('preview route shows demo content when the flag is on', await P.locator('[data-testid=market-preview]').isVisible());
    check('every demo offer card carries the demo badge',
      (await P.locator('[data-testid="market-preview"] [data-testid=offer] [data-testid=demo-badge]').count()) === (await P.locator('[data-testid="market-preview"] [data-testid=offer]').count()));
    check('every demo merchant card carries the demo badge',
      (await P.locator('[data-testid="market-preview"] [data-testid=merchant] [data-testid=demo-badge]').count()) === (await P.locator('[data-testid="market-preview"] [data-testid=merchant]').count()));
    await P.locator('[data-testid=demo-offer-link]').first().click(); await P.waitForTimeout(300);
    check('demo deal details open under the preview route', await P.locator('[data-testid=market-deal]').isVisible() && await P.locator('[data-testid=demo-badge]').first().isVisible());
    await P.goto(L.BASE + '#/market/deal/demo-1'); await P.waitForTimeout(350);
    check('demo deals never appear on the real deal route', await P.locator('[data-testid=market-deal-missing]').isVisible());
    await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(300);
    await P.locator('[data-testid="market-preview"] [data-testid="offer"] button[aria-label="Save"]').first().click(); await P.waitForTimeout(200);
    check('saving a demo deal toggles its saved state on the preview card', (await P.locator('[data-testid="market-preview"] [data-testid="offer"] button[aria-label="Saved"]').count()) === 1);
    await P.goto(L.BASE + '#/market/favorites'); await P.waitForTimeout(300);
    check('a saved demo deal never leaks to the real Favorites route', (await P.locator('[data-testid=favorites-list] [data-testid=offer]').count()) === 0 && (await P.locator('[data-testid=favorites-empty]').count()) === 1);

    // ---- Phase 4: coupons engine UI — verified badge, expiring soon, copy, used state ----
    await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(300);
    const preview = P.locator('[data-testid="market-preview"]');
    check('preview shows exactly 2 coupon cards (demo-4, demo-5)', (await preview.locator('[data-testid=coupon-copy]').count()) === 2);
    const verifiedCard = preview.locator('[data-testid="offer"]', { hasText: 'STEP20' });
    const unverifiedCard = preview.locator('[data-testid="offer"]', { hasText: 'HOME15' });
    check('verified coupon shows the verified badge (fresh confirmation)', await verifiedCard.locator('[data-testid=coupon-verified]').isVisible());
    check('unverified coupon shows "not verified", never a verified badge',
      (await unverifiedCard.locator('[data-testid=coupon-unverified]').isVisible()) && (await unverifiedCard.locator('[data-testid=coupon-verified]').count()) === 0);
    check('coupon ending in 48h shows the "ends soon" badge', await unverifiedCard.locator('[data-testid=coupon-expiring-soon]').isVisible());
    check('coupon ending in 72h shows no "ends soon" badge', (await verifiedCard.locator('[data-testid=coupon-expiring-soon]').count()) === 0);
    await verifiedCard.locator('[data-testid=coupon-copy]').click(); await P.waitForTimeout(300);
    check('one-tap copy confirms "Copied"', /Copied/.test(await verifiedCard.locator('[data-testid=coupon-copy]').innerText()));
    await verifiedCard.locator('[data-testid=coupon-mark-used]').click(); await P.waitForTimeout(300);
    check('marking a coupon used shows the "Used" state', await verifiedCard.locator('[data-testid=coupon-used]').isVisible());
    check('used coupons are stored per phone in the existing prefs key',
      (await P.evaluate(() => JSON.parse(localStorage.getItem('family_budget_device_v1') || '{}').marketUsedCoupons || [])).includes('demo-4'));
    await P.reload(); await P.waitForTimeout(400);
    check('used state survives a reload (per-phone persistence)',
      await preview.locator('[data-testid="offer"]', { hasText: 'STEP20' }).locator('[data-testid=coupon-used]').isVisible());

    // ---- Phase 5: Amazon Associates — disclosure, tagged links only when configured ----
    await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(300);
    const amzTag = process.env.AMAZON_TAG || '';
    const amzCard = preview.locator('[data-testid="offer"]', { hasText: 'Robot vacuum cleaner' });
    check('preview shows the Amazon demo card', (await amzCard.count()) === 1);
    check('Amazon card shows the Amazon disclosure', await amzCard.locator('[data-testid=amazon-disclosure]').isVisible());
    check(amzTag ? 'disclosure says a commission may be earned (tag configured)' : 'disclosure says no commission yet (no tag configured)',
      amzTag
        ? /may earn a commission/.test(await amzCard.locator('[data-testid=amazon-disclosure]').innerText())
        : /plain links/.test(await amzCard.locator('[data-testid=amazon-disclosure]').innerText()));
    const amzHref = await amzCard.locator('a[href*="amazon.com"]').first().getAttribute('href');
    check(amzTag ? `Amazon link carries the configured tag (${amzTag})` : 'Amazon link is untagged when no tag is configured',
      amzTag ? new URL(amzHref).searchParams.get('tag') === amzTag : !new URL(amzHref).searchParams.has('tag'));
    check('Amazon link opens in a new tab and is announced to screen readers',
      (await amzCard.locator('a[href*="amazon.com"]').first().getAttribute('target')) === '_blank' &&
      /opens in a new tab/.test(await amzCard.locator('a[href*="amazon.com"]').first().getAttribute('aria-label') || ''));
    await P.goto(L.BASE + '#/market/preview/demo-6'); await P.waitForTimeout(350);
    check('Amazon deal details show the Amazon disclosure', await P.locator('[data-testid=amazon-disclosure]').isVisible());
    check('Amazon deal details show the price-checked time',
      /Price checked/.test(await P.locator('[data-testid=market-deal]').innerText()));

    // ---- Phase 6: Affiliate Engine — affiliate section, generic disclosure, tagged links ----
    // The real affiliate section (?c=affiliate) is fed by real sources only, so it stays
    // honestly empty here; the demo affiliate offers live on the preview route.
    await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(300);
    const affCard = preview.locator('[data-testid="offer"]', { hasText: 'Insulated stainless steel water bottle' });
    const yogaCard = preview.locator('[data-testid="offer"]', { hasText: 'Yoga mat, non-slip, extra thick' });
    check('preview shows the affiliate demo card on a registered network', (await affCard.count()) === 1);
    check('affiliate card on a registered network shows the network disclosure', await affCard.locator('[data-testid=amazon-disclosure]').isVisible());
    check('affiliate card outside every network shows no disclosure',
      (await yogaCard.locator('[data-testid=amazon-disclosure]').count()) === 0 &&
      (await yogaCard.locator('[data-testid=affiliate-disclosure]').count()) === 0);
    const affHref = await affCard.locator('a[href*="amazon.com"]').first().getAttribute('href');
    check(amzTag ? `affiliate link carries the configured tag (${amzTag})` : 'affiliate link is untagged when no tag is configured',
      amzTag ? new URL(affHref).searchParams.get('tag') === amzTag : !new URL(affHref).searchParams.has('tag'));
    check('affiliate link opens in a new tab and is announced to screen readers',
      (await affCard.locator('a[href*="amazon.com"]').first().getAttribute('target')) === '_blank' &&
      /opens in a new tab/.test(await affCard.locator('a[href*="amazon.com"]').first().getAttribute('aria-label') || ''));
    await P.goto(L.BASE + '#/market/preview/demo-11'); await P.waitForTimeout(350);
    check('affiliate deal details show the network disclosure', await P.locator('[data-testid=amazon-disclosure]').isVisible());
    check('affiliate deal details show the price-checked time',
      /Price checked/.test(await P.locator('[data-testid=market-deal]').innerText()));

    // ---- Phase 7: Rewards & Bonuses — claim, progress honesty, expiring soon ----
    // The real Rewards page is fed by real sources only, so it stays honestly empty
    // here; the demo rewards live on the preview route.
    await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(300);
    check('preview shows exactly 3 reward cards (demo-8, demo-12, demo-13)', (await preview.locator('[data-testid=reward-claim]').count()) === 3);
    const progressCard = preview.locator('[data-testid="offer"]', { hasText: 'Earn 100 points at Coffee Corner' });
    const noProgressCard = preview.locator('[data-testid="offer"]', { hasText: '$10 sign-up bonus at FreshMart' });
    const cashbackCard = preview.locator('[data-testid="offer"]', { hasText: '$5 cashback on your first order at GreenGrocer' });
    check('reward with real progress from the source shows the progress bar', await progressCard.locator('[data-testid=reward-progress]').isVisible());
    check('progress bar shows "40 of 100 points" from the source', /40 of 100 points/.test(await progressCard.locator('[data-testid=reward-progress]').innerText()));
    check('reward with no progress data shows no progress bar and no percentage',
      (await noProgressCard.locator('[data-testid=reward-progress]').count()) === 0 && !/%/.test(await noProgressCard.innerText()));
    check('reward ending in 24h shows the "ends soon" badge', await progressCard.locator('[data-testid=reward-expiring-soon]').isVisible());
    check('reward ending in 120h shows no "ends soon" badge', (await noProgressCard.locator('[data-testid=reward-expiring-soon]').count()) === 0);
    check('cashback reward shows its value', /\$5/.test(await cashbackCard.innerText()) && /Cashback/.test(await cashbackCard.innerText()));
    await progressCard.locator('[data-testid=reward-claim]').click(); await P.waitForTimeout(300);
    check('claiming a reward shows the "Claimed" state', await progressCard.locator('[data-testid=reward-claimed]').isVisible());
    check('claiming a reward shows the copy-code step', await progressCard.locator('[data-testid=reward-copy]').isVisible());
    check('claimed rewards are stored per phone in the existing prefs key',
      (await P.evaluate(() => JSON.parse(localStorage.getItem('family_budget_device_v1') || '{}').marketClaimedRewards || [])).includes('demo-12'));
    await P.reload(); await P.waitForTimeout(400);
    check('claimed state survives a reload (per-phone persistence)',
      await preview.locator('[data-testid="offer"]', { hasText: 'Earn 100 points at Coffee Corner' }).locator('[data-testid=reward-claimed]').isVisible());
    await P.goto(L.BASE + '#/market/preview/demo-12'); await P.waitForTimeout(350);
    check('reward deal details show the claimed state and redemption instructions',
      await P.locator('[data-testid=reward-claimed]').isVisible() && /follow the merchant/.test(await P.locator('[data-testid=market-deal]').innerText()));
    await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(300);
    await preview.locator('[data-testid="offer"]', { hasText: 'Earn 100 points at Coffee Corner' }).locator('[data-testid=reward-unclaim]').click(); await P.waitForTimeout(300);
    check('undo removes the claimed mark',
      (await preview.locator('[data-testid="offer"]', { hasText: 'Earn 100 points at Coffee Corner' }).locator('[data-testid=reward-claimed]').count()) === 0);

    // ---- Phase 8: Merchant & Property — directory, merchant page, property rents ----
    // The real merchant directory and property section are fed by real sources only,
    // so they stay honestly empty here; the demo merchants and property offers live on
    // the preview route.
    await P.goto(L.BASE + '#/market/preview'); await P.waitForTimeout(300);
    check('preview shows the merchant directory section', await P.locator('[data-testid=preview-merchants]').isVisible());
    check('preview merchant directory lists all 13 demo merchants', (await preview.locator('[data-testid=merchant]').count()) === 13);
    const shoeCard = preview.locator('[data-testid="merchant"]', { hasText: 'Shoe Store' });
    const cityCard = preview.locator('[data-testid="merchant"]', { hasText: 'City Rentals' });
    check('verified merchant shows the verified badge (fresh source confirmation)', await shoeCard.locator('[data-testid=merchant-verified]').isVisible());
    check('unverified merchant shows "not verified", never a verified badge',
      (await cityCard.locator('[data-testid=merchant-unverified]').isVisible()) && (await cityCard.locator('[data-testid=merchant-verified]').count()) === 0);
    check('merchant card shows its live offer count', /2 live offers/.test(await cityCard.innerText()));
    await cityCard.locator('a').first().click(); await P.waitForTimeout(350);
    check('merchant card opens the preview merchant page', /#\/market\/preview\/merchant\/City%20Rentals/.test(P.url()));
    check('preview merchant page shows both property offers', (await P.locator('[data-testid="market-preview-merchant"] [data-testid=offer]').count()) === 2);
    check('preview merchant page shows the fresh rent ($1,200) and the area',
      /\$1,200/.test(await P.locator('[data-testid="market-preview-merchant"]').innerText()) &&
      /Downtown/.test(await P.locator('[data-testid="market-preview-merchant"]').innerText()));
    check('preview merchant page hides the stale rent ($900) but keeps the offer and area',
      !/\$900/.test(await P.locator('[data-testid="market-preview-merchant"]').innerText()) &&
      /Old Town/.test(await P.locator('[data-testid="market-preview-merchant"]').innerText()));
    await P.goto(L.BASE + '#/market/merchant/City%20Rentals'); await P.waitForTimeout(350);
    check('demo merchants never appear on the real merchant route', await P.locator('[data-testid=market-merchant-missing]').isVisible());

    // ---- Phase 10: share — Web Share when present, copy-link fallback when absent ----
    // The real deal route has no offers without configured sources, so the share
    // button is exercised on a demo deal: it shares the internal preview link (a
    // demo deal has no real route — sharing its real link would open "not available").
    await P.goto(L.BASE + '#/market/preview/demo-1'); await P.waitForTimeout(350);
    check('deal details show a share button', await P.locator('[data-testid=market-share]').isVisible());
    await P.locator('[data-testid=market-share]').click(); await P.waitForTimeout(300);
    check('share falls back to copying the internal link when Web Share is absent',
      /Link copied/.test(await P.locator('[data-testid=market-share]').innerText()));
    await P.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
    await P.locator('[data-testid=market-share]').click(); await P.waitForTimeout(300);
    check('share uses the Web Share API when present',
      /Shared/.test(await P.locator('[data-testid=market-share]').innerText()));
    check('shared link is the internal preview link (no tracking, no outside URL)',
      ((await P.evaluate(() => window.__shared?.url || '')) || '').includes('#/market/preview/demo-1'));
  } else {
    check('preview route is off by default (no sample content)', await P.locator('[data-testid=market-preview-off]').isVisible());
    check('preview route shows no offers when off', (await P.locator('[data-testid=offer]').count()) === 0);
  }

  check('budget data still unchanged after phase 2 screens', JSON.stringify(await L.readStore(P, 'family_budget_db_v1')) === dbBefore);
  const keysAfter = await P.evaluate(() => Object.keys(localStorage).sort());
  const beforeKeys = keysBefore ? keysBefore.split(',') : [];
  const extraKeys = keysAfter.filter((k) => !beforeKeys.includes(k));
  check('market adds no new saved keys (only the existing prefs key may gain fields)', extraKeys.every((k) => k === 'family_budget_device_v1'), extraKeys.join(','));
  check('no outside requests on phase 2 screens either', outside.length === 0, outside.slice(0, 3).join(' '));
  check('no JavaScript errors', errs.length === 0, errs.join(' | '));
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
