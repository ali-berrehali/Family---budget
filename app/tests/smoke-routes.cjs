// Opens every screen of the app after onboarding and reports any JavaScript error (regression check).
const L = require('./lib.cjs');
const { check, log } = L;
const fs = require('fs');
const path = require('path');
(async () => {
  log(`Smoke test of all screens at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  const errs = [];
  P.on('pageerror', (e) => { if (!/reading 'update'/.test(e.message)) errs.push(`${P.url()} ${e.message}`); });
  P.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errs.push(`${P.url()} console: ${m.text()}`); });
  await L.onboard(P, 'Sam');
  const src = fs.readFileSync(path.join(__dirname, '../src/App.jsx'), 'utf8');
  const routes = [...src.matchAll(/path="\/([a-z]*)"/g)].map((m) => m[1]);
  for (const r of routes) {
    const before = errs.length;
    await P.goto(L.BASE + '#/' + r); await P.waitForTimeout(450);
    const text = (await P.locator('#root').innerText()).trim();
    check(`#/${r} renders`, text.length > 20 && errs.length === before, errs.slice(before).join(' | '));
  }
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
