// Owner dashboard with the curated adapter ON (build with VITE_MK_CURATED=1) against a
// MOCKED Supabase: the admin RPCs need the owner key, a wrong key is refused, the key is
// never saved on the phone, and nothing admin-related is requested before it is entered.
// Never talks to the real project: every RPC is answered by the mock below.
const L = require('./lib.cjs');
const { check, log } = L;
const KEY = 'owner-secret-key-for-tests-0123456789';
(async () => {
  log(`Market owner dashboard (owner key) at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  const errs = [];
  P.on('pageerror', (e) => errs.push(e.message));
  await L.onboard(P, 'Sam');
  const calls = [];
  let offers = [{ id: 'o1', title: 'Boots', merchant: 'Shoe', category: 'deals', hidden: true, reports: 0, created_at: new Date().toISOString() }];
  await P.route('https://tltyotphmunrcwtpugcc.supabase.co/rest/v1/rpc/mk_*', async (r) => {
    const fn = r.request().url().split('/').pop();
    const a = JSON.parse(r.request().postData() || '{}');
    calls.push({ fn, key: a.p_admin_key });
    let body;
    if (fn === 'mk_offers') body = [];
    else if (a.p_admin_key !== KEY) body = { error: 'not_allowed' };
    else if (fn === 'mk_admin_offers') body = offers;
    else if (fn === 'mk_reports') body = [];
    else if (fn === 'mk_set_hidden') { offers = offers.map((o) => (o.id === a.p_id ? { ...o, hidden: a.p_hidden } : o)); body = { ok: true, hidden: a.p_hidden }; }
    else if (fn === 'mk_insert') body = { id: 'o2', hidden: true };
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const count = (sel) => P.locator(sel).count();
  const unlock = async (k) => { await P.fill('#mk-owner-key', k); await P.click('[data-testid=admin-owner-key] button[type=submit]'); await P.waitForTimeout(800); };

  await P.goto(L.BASE + '#/market/admin'); await P.waitForTimeout(1200);
  check('owner key field is shown', (await count('[data-testid=admin-owner-key]')) === 1);
  check('curated + reports panels ask for the owner key', (await count('[data-testid=admin-curated-needs-key]')) === 1 && (await count('[data-testid=admin-reports-needs-key]')) === 1);
  check('no admin request before the owner key is entered', calls.filter((c) => c.fn !== 'mk_offers').length === 0);

  await unlock('wrong-wrong-wrong-wrong-wrong');
  check('a wrong owner key is refused and the field comes back', (await count('[data-testid=admin-owner-key]')) === 1 && (await P.locator('text=That owner key was not accepted.').count()) === 1);

  await unlock(KEY);
  check('the right owner key lists curated offers', (await count('[data-testid=admin-curated-offer]')) === 1);
  check('every admin request carried the key that was typed', calls.filter((c) => c.fn !== 'mk_offers').every((c) => typeof c.key === 'string' && c.key.length > 0));
  await P.click('[data-testid=admin-approve-o1]'); await P.waitForTimeout(500);
  check('approve sends the owner key', calls.some((c) => c.fn === 'mk_set_hidden' && c.key === KEY));
  check('the approved offer shows as visible', (await P.locator('[data-testid=admin-curated-offer] >> text=Visible').count()) === 1);
  check('the owner key is never saved on the phone', !(await P.evaluate((k) => JSON.stringify({ ...localStorage }).includes(k) || JSON.stringify({ ...sessionStorage }).includes(k), KEY)));
  await P.reload(); await P.waitForTimeout(1000);
  check('after a reload the owner key must be entered again', (await count('[data-testid=admin-owner-key]')) === 1);
  check('no JavaScript errors', errs.length === 0, errs.join(' | '));
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
