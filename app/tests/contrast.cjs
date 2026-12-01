// Contrast (WCAG AA) on accent surfaces: every visible text element on every screen, in each design
// x light/dark. Fails if text on an accent fill or gradient, accent-colored text or Market gold text is
// under 4.5:1 (3:1 for large text). Other low-contrast text is listed as info only.
// Build with VITE_MARKET_DEMO=1 to include the Market demo prices.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const ROUTES = ['', 'bills', 'addexpense', 'addincome', 'quickadd', 'budget', 'bankaccounts', 'accountsettings', 'locationinsights', 'family', 'transactions', 'reports', 'familysync', 'scanreceipt', 'subscriptions', 'goals', 'split', 'advisor', 'guide',
  'market', 'market?c=deals', 'market?c=coupons', 'market?c=rewards', 'market?c=property', 'market?c=merchants', 'market/categories', 'market/coupons', 'market/rewards', 'market/favorites', 'market/search', 'market/preview', 'market/admin'];
const DESIGNS = ['classic', 'mint', 'gold', 'family', 'trust'];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['Pixel 7'] });
  const P = await ctx.newPage();
  await P.goto(BASE);
  await P.getByPlaceholder('Your name').fill('Sam');
  await P.getByRole('button', { name: 'Get started' }).click();
  await P.getByRole('button', { name: /Skip for now|Next/ }).click();
  await P.getByRole('button', { name: /Skip for now|Next/ }).click();
  await P.getByRole('button', { name: 'Go to my budget' }).click();
  await P.waitForTimeout(400);
  // demo deal ids from preview links
  await P.goto(BASE + '#/market/preview'); await P.waitForTimeout(500);
  const extra = (await P.$$eval('a[href*="market/preview/"]', (as) => as.map((a) => a.getAttribute('href').replace(/^#\//, '')))).slice(0, 2);
  const routes = [...ROUTES, ...extra];
  const res = [];
  for (const d of DESIGNS) for (const theme of ['dark', 'light']) {
    await P.evaluate(([d, theme]) => { const k = 'family_budget_device_v1'; const p = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...p, design: d, theme })); }, [d, theme]);
    for (const r of routes) {
      await P.goto(BASE + '#/' + r); await P.reload(); await P.waitForTimeout(450);
      const found = await P.evaluate(audit);
      for (const f of found) res.push({ design: d, theme, route: r, ...f });
    }
  }
  const accent = (f) => /teal|accent|mk-/.test(f.cls) || /#14b8a6|#e2b65a|#1f5eff|#4f3fe0/.test(f.fg + f.bg);
  const bad = res.filter(accent);
  for (const f of bad) console.log(`FAIL  ${f.design}/${f.theme} #/${f.route}  "${f.text}"  ${f.fg} on ${f.bg} = ${f.ratio}:1 (needs ${f.need})`);
  console.log(`info: ${res.length - bad.length} other low-contrast text spots (gray text, outside this check)`);
  console.log(bad.length ? `\n${bad.length} check(s) FAILED` : '\nAll checks passed');
  process.exitCode = bad.length ? 1 : 0;
  await b.close();
})();

function audit() {
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const allColors = (s) => [...s.matchAll(/rgba?\([^)]+\)/g)].map((m) => parse(m[0]));
  const over = (top, base) => { const a = top.a; return { r: top.r * a + base.r * (1 - a), g: top.g * a + base.g * (1 - a), b: top.b * a + base.b * (1 - a), a: 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  const out = []; const seen = new Set();
  const els = document.querySelectorAll('#root *');
  for (const el of els) {
    const txt = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (!txt) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const rect = el.getBoundingClientRect(); if (rect.width < 2 || rect.height < 2) continue;
    if (el.closest('[disabled],[aria-hidden="true"],.sr-only')) continue;
    // background layers up the tree
    const layers = []; let base = null; let n = el; let opacity = 1; let grad = false;
    while (n && n.nodeType === 1) {
      const s = getComputedStyle(n);
      opacity *= parseFloat(s.opacity);
      if (s.backgroundImage && s.backgroundImage !== 'none' && /gradient/.test(s.backgroundImage)) {
        const cols = allColors(s.backgroundImage).filter((c) => c.a > 0.5);
        if (cols.length) { base = cols; grad = true; break; }
      }
      const bg = parse(s.backgroundColor);
      if (bg && bg.a > 0) { if (bg.a >= 1) { base = [bg]; break; } layers.push(bg); }
      n = n.parentElement;
    }
    if (!base) base = [parse(getComputedStyle(document.body).backgroundColor)];
    let fg = parse(cs.color);
    let worst = 99, wbg = null;
    for (const b0 of base) {
      let bg = { ...b0, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) bg = over(layers[i], bg);
      const f = over({ ...fg, a: fg.a * opacity }, bg);
      const r = ratio(f, bg);
      if (r < worst) { worst = r; wbg = bg; }
    }
    const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;
    if (worst + 0.005 < need) {
      const key = el.className + '|' + txt.slice(0, 20);
      if (seen.has(key)) continue; seen.add(key);
      out.push({ text: txt.slice(0, 40), cls: String(el.className).slice(0, 120), tag: el.tagName, fg: hex(fg), bg: hex(wbg), ratio: +worst.toFixed(2), need, grad });
    }
  }
  return out;
}
