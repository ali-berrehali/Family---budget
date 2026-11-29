// Find a home: search opens filtered listing sites; the old "post a rental" board is gone.
const L = require('./lib.cjs');
const { check, log } = L;
(async () => {
  log(`Find a home test at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  // Don't really load the sites; just see which address each button opens.
  await P.context().route(/(zillow|apartments|realtor|trulia|craigslist|facebook)\.(com|org)/, (r) => r.fulfill({ contentType: 'text/html', body: 'ok' }));
  // Rent data fixture (the real file is written monthly by the rent-data workflow).
  const rents = { source: 'test', month: '2026-10', zip: { '78701': [2000, 3.5] }, city: { 'austin|TX': [1600, -1.2] } };
  await P.context().route(/\/rent\/rents\.json/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(rents) }));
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
  // Typical rent card: city data, max 1800 vs typical 1600 = 13% over.
  await P.locator('[data-testid="rent-prices"]').waitFor({ timeout: 5000 }).catch(() => {});
  check('Typical rent shown for the city', (await P.locator('[data-testid="typical-rent"]').innerText().catch(() => '')).includes('1,600'));
  check('Rent trend shown', /down 1.2% over the past year/.test(await P.locator('[data-testid="rent-trend"]').innerText().catch(() => '')));
  check('Max rent compared with typical', /13% over typical/.test(await P.locator('[data-testid="rent-vs-max"]').innerText().catch(() => '')));
  const listing = P.getByLabel('Listing rent');
  for (const [v, lvl] of [['1300', 'below'], ['1650', 'typical'], ['1900', 'above']]) {
    await listing.fill(v);
    check(`Listing $${v} is "${lvl}"`, (await P.locator('[data-testid="deal-check"]').getAttribute('data-level')) === lvl);
  }
  check('Shows the data month and source', /Zillow Observed Rent Index, October 2026/.test(await P.locator('[data-testid="rent-prices"]').innerText()));
  const expect = { zillow: ['zillow.com', '%22mp%22%3A%7B%22max%22%3A1800', '%22beds%22%3A%7B%22min%22%3A2'], apartments: ['apartments.com/austin-tx/2-bedrooms-under-1800/'], realtor: ['realtor.com/apartments/Austin_TX/beds-2/price-na-1800'], trulia: ['trulia.com/for_rent/Austin,TX/2p_beds/0-1800_price/'], craigslist: ['austin.craigslist.org/search/apa?', 'max_price=1800', 'min_bedrooms=2'], facebook: ['marketplace/category/propertyrentals', 'maxPrice=1800', 'minBedrooms=2'] };
  for (const [id, parts] of Object.entries(expect)) {
    const [pop] = await Promise.all([P.context().waitForEvent('page'), P.click(`[data-site="${id}"]`)]);
    await pop.waitForLoadState().catch(() => {});
    const url = pop.url();
    check(`${id} opens with filters`, parts.every((x) => url.includes(x)), url);
    await pop.close();
  }
  for (const [place, want] of [['78701', '2,000'], ['Nowhere, ZZ', null]]) {
    await P.getByPlaceholder('Austin, TX or 78701').fill(place);
    await P.getByRole('button', { name: /Find rentals/ }).click();
    await P.waitForTimeout(500);
    if (want) check(`ZIP ${place} uses ZIP data`, (await P.locator('[data-testid="typical-rent"]').innerText()).includes(want) && /ZIP 78701/.test(await P.locator('[data-testid="rent-prices"]').innerText()));
    else check('Unknown area says no data yet', (await P.locator('[data-testid="rent-prices-none"]').count()) === 1);
  }
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
