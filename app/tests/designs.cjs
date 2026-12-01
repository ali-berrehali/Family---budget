// App designs: every design can be picked from Home and Settings, applies its colors and font,
// stays after reloading, and every screen still opens without errors in each design.
const L = require('./lib.cjs');
const { check, log } = L;
const fs = require('fs');
const path = require('path');
const DESIGNS = { classic: null, mint: 'Plus Jakarta Sans', gold: 'Manrope', family: 'Nunito', trust: 'Public Sans', clean: 'Plus Jakarta Sans' };
(async () => {
  log(`Design switcher test at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  const errs = [];
  P.on('pageerror', (e) => { if (!/reading 'update'/.test(e.message)) errs.push(`${P.url()} ${e.message}`); });
  await L.onboard(P, 'Sam');
  const routes = [...fs.readFileSync(path.join(__dirname, '../src/App.jsx'), 'utf8').matchAll(/path="\/([a-z]*)"/g)].map((m) => m[1]);

  check('Clean Air is the default design', (await P.evaluate(() => document.documentElement.dataset.design)) === 'clean');
  for (const [id, font] of Object.entries(DESIGNS)) {
    await P.goto(L.BASE + '#/'); await P.waitForTimeout(300);
    await P.click('[data-testid="design-button"]');
    await P.click(`[data-design-option="${id}"]`);
    await P.waitForTimeout(250);
    const s = await P.evaluate(() => ({ d: document.documentElement.dataset.design, f: getComputedStyle(document.body).fontFamily, a: getComputedStyle(document.documentElement).getPropertyValue('--t-500').trim() }));
    check(`${id}: picked from Home`, s.d === id, JSON.stringify(s));
    if (font) check(`${id}: uses ${font}`, s.f.includes(font), s.f);
    await P.reload(); await P.waitForTimeout(500);
    check(`${id}: kept after reload`, (await P.evaluate(() => document.documentElement.dataset.design)) === id);
    const before = errs.length;
    let bad = [];
    for (const r of routes) {
      await P.goto(L.BASE + '#/' + r); await P.waitForTimeout(150);
      const text = (await P.locator('#root').innerText()).trim();
      if (text.length < 20) bad.push(r);
    }
    check(`${id}: all ${routes.length} screens open`, !bad.length && errs.length === before, bad.join(',') + errs.slice(before).join(' | '));
  }
  // Settings has the same picker, and light/dark still works with a design.
  await P.goto(L.BASE + '#/accountsettings'); await P.waitForTimeout(400);
  await P.click('[data-testid="device-settings"] [data-design-option="gold"]');
  check('Settings picker switches design', (await P.evaluate(() => document.documentElement.dataset.design)) === 'gold');
  await P.click('[data-testid="device-settings"] button:not([data-design-option]):has-text("Light")');
  check('Light mode works with a design', await P.evaluate(() => document.documentElement.classList.contains('light') && document.documentElement.dataset.design === 'gold'));
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
