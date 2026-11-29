// Find a home: search opens filtered listing sites; the old "post a rental" board is gone.
const L = require('./lib.cjs');
const { check, log } = L;
(async () => {
  log(`Find a home test at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  // Don't really load the sites; just see which address each button opens.
  await P.context().route(/(zillow|apartments|realtor|trulia|craigslist|facebook)\.(com|org)/, (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  await L.onboard(P, 'Sam');
  await P.goto(L.BASE + '#/'); await P.waitForTimeout(300);
  const home = await P.locator('#root').innerText();
  check('Home has no "Post rental" button', !/Post rental/i.test(home));
  check('Home still has "Find a home"', /Find a home/.test(home));
  await P.goto(L.BASE + '#/locationinsights?tab=rentals'); await P.waitForTimeout(400);
  check('No post-a-rental card', (await P.locator('[data-testid="post-cta"]').count()) === 0);
  await P.getByPlaceholder('Austin, TX or 78701').fill('Austin, TX');
  await P.getByPlaceholder('2000').fill('1800');
  await P.getByRole('button', { name: '2+' }).click();
  await P.getByRole('button', { name: /Find rentals/ }).click();
  await P.waitForTimeout(400);
  const sites = await P.locator('[data-testid="rental-results"] [data-site]').evaluateAll((els) => els.map((e) => e.dataset.site));
  check('Shows 7 sites', sites.join() === 'zillow,apartments,realtor,trulia,craigslist,facebook,gmaps', sites.join());
  const head = await P.locator('[data-testid="rental-results"] h2').innerText();
  check('Results title names the city', head.includes('Austin, TX'), head);
  const expect = { zillow: ['zillow.com', '%22mp%22%3A%7B%22max%22%3A1800', '%22beds%22%3A%7B%22min%22%3A2'], apartments: ['apartments.com/austin-tx/2-bedrooms-under-1800/'], realtor: ['realtor.com/apartments/Austin_TX/beds-2/price-na-1800'], trulia: ['trulia.com/for_rent/Austin,TX/2p_beds/0-1800_price/'], craigslist: ['austin.craigslist.org/search/apa?', 'max_price=1800', 'min_bedrooms=2'], facebook: ['marketplace/category/propertyrentals', 'maxPrice=1800', 'minBedrooms=2'] };
  for (const [id, parts] of Object.entries(expect)) {
    const [pop] = await Promise.all([P.context().waitForEvent('page'), P.click(`[data-site="${id}"]`)]);
    await pop.waitForLoadState().catch(() => {});
    const url = pop.url();
    check(`${id} opens with filters`, parts.every((x) => url.includes(x)), url);
    await pop.close();
  }
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
