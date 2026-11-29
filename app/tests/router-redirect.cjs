// react-router 6.30.6 advisory GHSA-wrjc-x8rr-h8h6 (open redirect via backslash in <Link>/useNavigate).
// Checks that crafted app URLs keep the user on the app (HashRouter only ever changes the part after #),
// and that no link on the main pages points to an unexpected outside site.
const L = require('./lib.cjs');
const { check, log } = L;
const ALLOWED = /^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/|https:\/\/(www\.)?(zillow\.com|apartments\.com|realtor\.com|openstreetmap\.org|github\.com|malother\.github\.io)\/|mailto:|tel:|sms:|blob:|data:)/;

(async () => {
  log(`Router open-redirect test at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  const outside = [];
  P.on('request', (r) => { if (/evil\.example/.test(r.url())) outside.push(r.url()); });
  await L.onboard(P, 'Sam');
  for (const h of ['#/\\evil.example', '#/%5Cevil.example', '#//evil.example', '#/\\/evil.example/x', '#/%5C%5Cevil.example', '#/addexpense?id=\\\\evil.example']) {
    await P.goto(L.BASE + h); await P.waitForTimeout(400);
    const origin = await P.evaluate(() => location.origin);
    check(`Visiting ${h} stays on the app`, origin.startsWith('http://localhost'), origin);
  }
  check('No request ever went to the outside host', outside.length === 0, outside.join(','));
  const bad = new Set();
  for (const route of ['', '#/bills', '#/family', '#/rentals', '#/familysync', '#/accountsettings', '#/split', '#/report', '#/guide']) {
    await P.goto(L.BASE + route); await P.waitForTimeout(500);
    for (const href of await P.$$eval('a[href]', (as) => as.map((a) => a.href))) if (!ALLOWED.test(href)) bad.add(href);
  }
  check('Every link on the main pages points to the app or an expected site', bad.size === 0, [...bad].slice(0, 5).join(' '));
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
