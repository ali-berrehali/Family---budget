// Owner dashboard with the curated adapter ON (build with VITE_MK_CURATED=1) against a
// MOCKED Supabase (owner sign-in, O-3): nothing admin-related is requested before the
// owner signs in with an email code, every admin call carries the session token, a
// signed-in non-owner is turned away, the session is never saved on the phone, and the
// activity log shows the owner's changes. Never talks to the real project: every Auth
// and RPC request is answered by the mocks below.
const L = require('./lib.cjs');
const { check, log } = L;
const OWNER = 'owner@example.com';
const OTHER = 'someone@example.com';
const CODE = '123456';
const tokenFor = (email) => `tok-${email}`;
(async () => {
  log(`Market owner dashboard (owner sign-in) at ${new Date().toISOString()}\n`);
  await L.launch();
  const P = await L.phone('P');
  const errs = [];
  P.on('pageerror', (e) => errs.push(e.message));
  await L.onboard(P, 'Sam');
  const calls = [];
  const auth = [];
  let offers = [{ id: 'o1', title: 'Boots', merchant: 'Shoe', category: 'deals', hidden: true, reports: 0, created_at: new Date().toISOString() }];
  const audit = [];
  const BASE_API = 'https://tltyotphmunrcwtpugcc.supabase.co';
  await P.route(`${BASE_API}/auth/v1/**`, async (r) => {
    const url = r.request().url();
    const a = JSON.parse(r.request().postData() || '{}');
    auth.push({ url, body: a, authz: r.request().headers().authorization || '' });
    let status = 200; let body = {};
    if (url.endsWith('/auth/v1/otp')) body = {};
    else if (url.endsWith('/auth/v1/verify')) {
      if (a.token !== CODE) { status = 403; body = { msg: 'Token has expired or is invalid' }; }
      else body = { access_token: tokenFor(a.email), refresh_token: 'r', expires_in: 3600, user: { id: a.email, email: a.email } };
    } else if (url.includes('/auth/v1/logout')) { status = 204; body = null; }
    await r.fulfill({ status, contentType: 'application/json', body: body == null ? '' : JSON.stringify(body) });
  });
  await P.route(`${BASE_API}/rest/v1/rpc/mk_*`, async (r) => {
    const fn = r.request().url().split('/').pop();
    const a = JSON.parse(r.request().postData() || '{}');
    const authz = r.request().headers().authorization || '';
    calls.push({ fn, authz, args: a });
    let status = 200; let body;
    if (fn === 'mk_offers') body = [];
    else if (!authz) { status = 401; body = { message: 'permission denied' }; }
    else if (authz !== `Bearer ${tokenFor(OWNER)}`) body = { error: 'not_allowed' };
    else if (fn === 'mk_admin_offers') body = offers;
    else if (fn === 'mk_reports') body = [];
    else if (fn === 'mk_admin_audit') body = audit;
    else if (fn === 'mk_set_hidden') {
      offers = offers.map((o) => (o.id === a.p_id ? { ...o, hidden: a.p_hidden } : o));
      audit.unshift({ id: audit.length + 1, at: new Date().toISOString(), email: OWNER, action: a.p_hidden ? 'hide' : 'approve', offerId: a.p_id, detail: {} });
      body = { ok: true, hidden: a.p_hidden };
    } else if (fn === 'mk_insert') body = { id: 'o2', hidden: true };
    await r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const count = (sel) => P.locator(sel).count();
  const signIn = async (email, code) => {
    await P.fill('#mk-owner-email', email); await P.click('[data-testid=admin-send-code]'); await P.waitForTimeout(500);
    await P.fill('#mk-owner-code', code); await P.click('[data-testid=admin-verify-code]'); await P.waitForTimeout(900);
  };
  const adminCalls = () => calls.filter((c) => c.fn !== 'mk_offers');

  await P.goto(L.BASE + '#/market/admin'); await P.waitForTimeout(1200);
  check('owner sign-in is shown', (await count('[data-testid=admin-sign-in]')) === 1);
  check('the old owner-key field is gone', (await count('#mk-owner-key')) === 0);
  check('curated + reports panels ask for a sign-in', (await count('[data-testid=admin-curated-needs-sign-in]')) === 1 && (await count('[data-testid=admin-reports-needs-sign-in]')) === 1);
  check('no admin request before signing in', adminCalls().length === 0);

  // A wrong code keeps the owner on the code step.
  await signIn(OWNER, '000000');
  check('a wrong code is refused', (await P.locator('text=That code is wrong or has expired.').count()) === 1 && (await count('[data-testid=admin-signed-in]')) === 0);
  check('the code request never creates an account', auth.filter((x) => x.url.endsWith('/otp')).every((x) => x.body.create_user === false));
  check('still no admin request', adminCalls().length === 0);

  // Signed in, but not on the owner list.
  await P.click('text=Use another email'); await P.waitForTimeout(200);
  await signIn(OTHER, CODE);
  check('a signed-in non-owner is turned away', (await P.locator('text=This account is not a Market owner.').count()) === 1 && (await count('[data-testid=admin-sign-in]')) === 1);
  check('the non-owner session is signed out', auth.some((x) => x.url.includes('/logout') && x.authz === `Bearer ${tokenFor(OTHER)}`));

  // The owner.
  await signIn(OWNER, CODE);
  check('the owner is signed in', (await P.locator(`text=Signed in as ${OWNER}`).count()) === 1);
  check('the owner sees curated offers', (await count('[data-testid=admin-curated-offer]')) === 1);
  const ownerCalls = adminCalls().filter((c) => c.authz === `Bearer ${tokenFor(OWNER)}`);
  check('admin requests carry the owner token and no owner key', ownerCalls.length > 0 && ownerCalls.every((c) => !('p_admin_key' in c.args)));
  check('the activity log panel is shown (empty at first)', (await count('[data-testid=admin-audit-empty]')) === 1);
  await P.click('[data-testid=admin-approve-o1]'); await P.waitForTimeout(500);
  check('approve is sent with the owner token', calls.some((c) => c.fn === 'mk_set_hidden' && c.authz === `Bearer ${tokenFor(OWNER)}` && c.args.p_hidden === false));
  check('the approved offer shows as visible', (await P.locator('[data-testid=admin-curated-offer] >> text=Visible').count()) === 1);
  check('the activity log shows the approve', (await P.locator('[data-testid=admin-audit-entry] >> text=Approved an offer').count()) === 1);
  check('the session token is never saved on the phone', !(await P.evaluate((k) => JSON.stringify({ ...localStorage }).includes(k) || JSON.stringify({ ...sessionStorage }).includes(k), tokenFor(OWNER))));

  // Sign out, then a reload: signed out, nothing requested.
  await P.click('[data-testid=admin-sign-out]'); await P.waitForTimeout(500);
  check('sign out returns to the sign-in panel', (await count('[data-testid=admin-sign-in]')) === 1);
  check('sign out calls /logout with the owner token', auth.some((x) => x.url.includes('/logout') && x.authz === `Bearer ${tokenFor(OWNER)}`));
  const n = adminCalls().length;
  await P.reload(); await P.waitForTimeout(1000);
  check('after a reload the owner must sign in again', (await count('[data-testid=admin-sign-in]')) === 1 && adminCalls().length === n);
  check('no JavaScript errors', errs.length === 0, errs.join(' | '));
  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
