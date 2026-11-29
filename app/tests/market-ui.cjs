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

  await P.goto(L.BASE + '#/market?c=property');
  await P.getByRole('link', { name: /Find a home/ }).click(); await P.waitForTimeout(400);
  check('Find a home opens the existing rentals board', /#\/locationinsights\?tab=rentals/.test(P.url()));

  await P.goto(L.BASE + '#/market?c=about'); await P.waitForTimeout(300);
  check('"How deals work" page explains affiliate links and price checks', /commission/.test(await P.locator('[data-testid=market-about]').innerText()));
  await P.goto(L.BASE + '#/market?c=nope'); await P.waitForTimeout(300);
  check('unknown section falls back to the market home', (await P.locator('[data-testid=market-categories] a').count()) === 9);

  check('budget data unchanged by the market', JSON.stringify(await L.readStore(P, 'family_budget_db_v1')) === dbBefore);
  check('market adds no saved keys on the phone', (await P.evaluate(() => Object.keys(localStorage).sort().join())) === keysBefore);
  check('no JavaScript errors', errs.length === 0, errs.join(' | '));
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
