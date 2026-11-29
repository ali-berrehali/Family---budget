// Local storage encryption in the browser/iPhone build: nothing sensitive is readable in storage, old plain
// data is migrated, the key cannot be exported, and a lost key is handled without crashing.
const L = require('./lib.cjs');
const { check, log } = L;
const MARK = 'SecretMarker7781';
const KEYS = ['family_budget_db_v1', 'family_budget_sync_v1', 'family_budget_my_listings_v1'];
const rawAll = (p) => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));

(async () => {
  log(`Local encryption test (browser engine) at ${new Date().toISOString()}\n`);
  await L.launch();
  const A = await L.phone('A');
  await L.onboard(A, 'Sam');
  await A.goto(L.BASE + '#/addexpense'); await A.waitForTimeout(300);
  await A.getByLabel('Amount').fill('42.50');
  await A.getByPlaceholder('Costco, Shell…').fill(MARK);
  await A.getByRole('button', { name: 'Add expense' }).click(); await A.waitForTimeout(800);
  await A.goto(L.BASE + '#/familysync'); await A.waitForTimeout(300);
  await A.getByRole('button', { name: 'Create family' }).click(); await A.waitForTimeout(2000);
  const code = await L.codeOn(A);
  await A.waitForTimeout(800);

  const raw = await rawAll(A);
  const dump = JSON.stringify(raw);
  log('   localStorage keys:', Object.keys(raw).join(', '));
  log('   family_budget_db_v1 starts with:', (raw.family_budget_db_v1 || '').slice(0, 40) + '…');
  check('Budget is stored encrypted (enc:v1: AES-GCM blob)', raw.family_budget_db_v1?.startsWith('enc:v1:'));
  check('Family sync state is stored encrypted', raw.family_budget_sync_v1?.startsWith('enc:v1:'));
  check('Expense text is not readable anywhere in localStorage', !dump.includes(MARK));
  check('Family code is not readable anywhere in localStorage', !!code && !dump.includes(code) && !dump.includes(code.replace(/-/g, '')));
  check('Owner key is not readable in localStorage', !/"ownerKey"/.test(dump));
  const dec = await L.readStore(A, 'family_budget_sync_v1');
  check('The app itself can still decrypt it (code and owner key present)', dec.code === code && (dec.ownerKey || '').length === 32);

  const keyInfo = await A.evaluate(async () => {
    const db = await new Promise((res) => { const r = indexedDB.open('family-budget-secure', 1); r.onsuccess = () => res(r.result); });
    const k = await new Promise((res) => { const r = db.transaction('keys').objectStore('keys').get('data-key'); r.onsuccess = () => res(r.result); });
    let exported = 'refused';
    try { await crypto.subtle.exportKey('raw', k); exported = 'EXPORTED'; } catch (e) { exported = `refused (${e.name})`; }
    return { type: k.type, algo: k.algorithm.name, len: k.algorithm.length, extractable: k.extractable, exported };
  });
  log('   key:', JSON.stringify(keyInfo));
  check('Key is AES-256-GCM and not extractable', keyInfo.algo === 'AES-GCM' && keyInfo.len === 256 && keyInfo.extractable === false && keyInfo.exported.startsWith('refused'));

  // Two encryptions of the same data differ (random IV each time).
  const iv1 = (await rawAll(A)).family_budget_db_v1.split('.')[0];
  await A.goto(L.BASE + '#/addexpense'); await A.waitForTimeout(300);
  await A.getByLabel('Amount').fill('1'); await A.getByRole('button', { name: 'Add expense' }).click(); await A.waitForTimeout(800);
  const iv2 = (await rawAll(A)).family_budget_db_v1.split('.')[0];
  check('A fresh random IV is used on every save', iv1 !== iv2);

  await A.reload(); await A.waitForTimeout(1000);
  await A.goto(L.BASE + '#/transactions').catch(() => {}); await A.waitForTimeout(500);
  const db = await L.readStore(A, 'family_budget_db_v1');
  check('After restart the data decrypts and is intact', db.Expense.some((e) => e.merchant === MARK));

  await A.goto(L.BASE + '#/accountsettings'); await A.waitForTimeout(500);
  const status = await A.getByTestId('encryption-status').innerText();
  log('   Settings shows:', status.replace(/\n/g, ' | '));
  check('Settings shows that data is encrypted', /Encrypted with a key/.test(status));
  await L.shot(A, 'encryption-settings.png');

  // Tampering: change one byte of the ciphertext -> rejected (GCM authentication), data set aside, no crash.
  const T = await L.phone('T');
  await L.onboard(T, 'Tess');
  await T.waitForTimeout(500);
  await T.evaluate(() => {
    const v = localStorage.getItem('family_budget_db_v1');
    const i = v.length - 5;
    localStorage.setItem('family_budget_db_v1', v.slice(0, i) + (v[i] === 'A' ? 'B' : 'A') + v.slice(i + 1));
  });
  await T.reload(); await T.waitForTimeout(1000);
  const traw = await rawAll(T);
  check('Tampered data is detected and set aside, app still opens', !!traw['family_budget_db_v1__unreadable'] && (await T.locator('#root').innerText()).length > 0);

  // Upgrade from an older version that saved plain text.
  const U = await L.phone('U');
  await U.goto(L.BASE); await U.waitForTimeout(800);
  await U.evaluate((m) => {
    localStorage.clear();
    localStorage.setItem('family_budget_db_v1', JSON.stringify({ settings: {}, User: [{ id: 'me', full_name: 'Old', onboarded: true }], Expense: [{ id: 'old1', amount: 9, merchant: m, category: 'other', date: '2026-11-20' }], Income: [] }));
    localStorage.setItem('family_budget_my_listings_v1', JSON.stringify([{ id: 'L1', code: 'EDITCODE' + m }]));
  }, MARK);
  await U.reload(); await U.waitForTimeout(1200);
  const uraw = await rawAll(U);
  check('Plain data from an older version is re-saved encrypted', uraw.family_budget_db_v1.startsWith('enc:v1:') && uraw.family_budget_my_listings_v1.startsWith('enc:v1:') && !JSON.stringify(uraw).includes(MARK));
  const udb = await L.readStore(U, 'family_budget_db_v1');
  check('...and nothing was lost', udb.Expense.some((e) => e.id === 'old1' && e.merchant === MARK));

  // Key lost (e.g. site data partly cleared): data is set aside with a warning instead of crashing.
  await U.evaluate(() => new Promise((res) => { const r = indexedDB.deleteDatabase('family-budget-secure'); r.onsuccess = r.onerror = r.onblocked = () => res(); }));
  await U.reload(); await U.waitForTimeout(1200);
  await U.goto(L.BASE + '#/accountsettings'); await U.waitForTimeout(500);
  const ust = await U.getByTestId('encryption-status').innerText();
  check('Lost key: warning shown, unreadable data kept aside', /could not be decrypted/.test(ust) && !!(await rawAll(U))['family_budget_db_v1__unreadable']);

  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
