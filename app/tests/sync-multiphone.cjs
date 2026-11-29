// Three phones share one family. All go offline, a month passes, and each phone adds the same paychecks,
// allowances, chore payout and bill payment on its own. After they reconnect there must be exactly one of each
// on every phone and on the server. Then edits/deletes must converge and only the owner can change the code.
const L = require('./lib.cjs');
const { check, log } = L;

const D0 = '2026-11-02T15:00:00';   // Monday: family set up
const D1 = '2026-11-30T15:00:00';   // four weeks later
const DB = 'family_budget_db_v1';

const seed = (db) => ({
  ...db,
  Income: [{ id: 'pay1', amount: 1000, type: 'paycheck', source: 'Work', date: '2026-11-02', frequency: 'weekly', created_date: D0 }],
  Kid: [{ id: 'kid1', name: 'Mia', age: 10, allowance_amount: 10, allowance_frequency: 'weekly', last_allowance_date: '2026-11-02', auto_deposit_chores: true, opening_balance: 0, balance_v2: true, card_number: '1234', card_locked: false, created_date: D0 }],
  KidTransaction: [],
  Chore: [{ id: 'chore1', kid_id: 'kid1', chore_name: 'Dishes', amount: 5, status: 'completed', due_date: '2026-11-02', created_date: D0 }],
  Expense: [{ id: 'bill1', amount: 120, category: 'bills', merchant: 'Electric', date: '2026-11-12', is_recurring: true, recurring_frequency: 'monthly', created_date: D0 }],
});

const ids = (rows) => rows.map((r) => r.id).sort();
const dupes = (rows) => rows.length - new Set(rows.map((r) => r.id)).size;
const balance = (db) => {
  const k = db.Kid[0];
  return Math.round(((k.opening_balance || 0) * 100) + db.KidTransaction.filter((t) => t.kid_id === k.id).reduce((s, t) => s + (t.kind === 'deposit' ? 1 : -1) * Math.round(t.amount * 100), 0)) / 100;
};

(async () => {
  log(`Multi-phone sync test (${L.LIVE ? 'LIVE Supabase' : 'mock server'}) at ${new Date().toISOString()}\n`);
  await L.launch();
  const A = await L.phone('A', { time: D0 });
  const B = await L.phone('B', { time: D0 });
  const C = await L.phone('C', { time: D0 });

  // A sets up, adds the family's data and creates the family (A is the owner).
  await L.onboard(A, 'Sam');
  await A.waitForTimeout(500);
  await L.writeStore(A, DB, seed(await L.readStore(A, DB)));
  await A.reload(); await A.waitForTimeout(800);
  await A.goto(L.BASE + '#/familysync'); await A.waitForTimeout(300);
  await A.getByRole('button', { name: 'Create family' }).click(); await A.waitForTimeout(2500);
  const code = await L.codeOn(A);
  check('A created a family and got a code', !!code);

  for (const P of [B, C]) {
    await P.goto(L.BASE);
    await P.getByRole('button', { name: /already uses the app/ }).click(); await P.waitForTimeout(300);
    await P.getByPlaceholder('ABCD-EFGH-JKLM-NPQR').fill(code);
    await P.getByRole('button', { name: 'Join family' }).click(); await P.waitForTimeout(800);
    await P.getByRole('dialog').getByRole('button', { name: 'Join family' }).click().catch(() => {});
    await P.waitForTimeout(2500);
    const db = await L.readStore(P, DB);
    check(`${P.label} joined and received the family data`, db.Income.length === 1 && db.Kid.length === 1 && db.Chore.length === 1, `income=${db.Income.length}`);
  }

  // ---- Everyone offline, four weeks pass.
  log('\n-- All phones offline, clock moved forward 4 weeks; each phone catches up on its own --');
  for (const P of [A, B, C]) { await P.setNet(false); await P.ctx.clock.setFixedTime(new Date(D1)); }
  for (const P of [A, B, C]) { await P.reload(); await P.waitForTimeout(1500); }
  for (const P of [A, B, C]) {
    const db = await L.readStore(P, DB);
    log(`   ${P.label} offline: income=${db.Income.length} kidTx=${db.KidTransaction.length} expenses=${db.Expense.length}`);
  }
  // A and B both mark the electric bill paid; B and C both approve the chore.
  for (const P of [A, B]) {
    await P.goto(L.BASE + '#/bills'); await P.waitForTimeout(500);
    await P.getByRole('button', { name: 'Mark paid' }).first().click(); await P.waitForTimeout(400);
  }
  for (const P of [B, C]) {
    await P.goto(L.BASE + '#/family'); await P.waitForTimeout(500);
    await P.getByRole('button', { name: /^Chores/ }).click(); await P.waitForTimeout(300);
    await P.getByRole('button', { name: 'Approve', exact: true }).first().click(); await P.waitForTimeout(400);
  }

  // ---- Back online.
  log('\n-- All phones back online --');
  for (const P of [A, B, C]) await P.setNet(true);
  for (let i = 0; i < 3; i++) await L.syncRound([A, B, C], 1800);

  const dbs = {};
  for (const P of [A, B, C]) dbs[P.label] = await L.readStore(P, DB);
  for (const [n, db] of Object.entries(dbs)) {
    const paychecks = db.Income.filter((r) => r.series_id === 'pay1');
    const allowance = db.KidTransaction.filter((t) => t.merchant === 'Allowance');
    const chore = db.KidTransaction.filter((t) => /^Chore/.test(t.merchant));
    const billPay = db.Expense.filter((e) => e.id.startsWith('bill1~paid~'));
    check(`${n}: 4 automatic paychecks, no duplicates`, paychecks.length === 4 && dupes(db.Income) === 0, `paychecks=${paychecks.length}`);
    check(`${n}: 4 allowance payments`, allowance.length === 4, `allowance=${allowance.length}`);
    check(`${n}: chore paid once although approved on two phones`, chore.length === 1, `chore payouts=${chore.length}`);
    check(`${n}: bill paid once although marked paid on two phones`, billPay.length === 1, `payments=${billPay.length}`);
    check(`${n}: 7 expenses (bill, payment, 4 allowances, chore)`, db.Expense.length === 7, `expenses=${db.Expense.length}`);
    check(`${n}: kid balance is $45`, balance(db) === 45, `balance=${balance(db)}`);
  }
  const same = (e) => JSON.stringify(ids(dbs.A[e])) === JSON.stringify(ids(dbs.B[e])) && JSON.stringify(ids(dbs.B[e])) === JSON.stringify(ids(dbs.C[e]));
  check('All three phones hold the same records', ['Income', 'Expense', 'KidTransaction', 'Chore', 'Kid'].every(same));
  const rows = (await L.serverRows(code)).filter((r) => !r.deleted);
  const count = (e) => rows.filter((r) => r.entity === e).length;
  check('Server: no duplicate records', dupes(rows.map((r) => ({ id: `${r.entity}|${r.id}` }))) === 0);
  check('Server: 5 incomes, 7 expenses, 5 kid transactions', count('Income') === 5 && count('Expense') === 7 && count('KidTransaction') === 5, `income=${count('Income')} expense=${count('Expense')} kidTx=${count('KidTransaction')}`);

  // ---- Edits and deletes converge.
  log('\n-- Edits and deletes --');
  const paycheckId = 'pay1~2026-11-09';
  await A.goto(L.BASE + `#/addincome?id=${encodeURIComponent(paycheckId)}`); await A.waitForTimeout(500);
  const amountBox = A.getByLabel('Amount').first();
  await amountBox.fill('1100');
  await A.getByRole('button', { name: /Save/ }).click(); await A.waitForTimeout(600);
  const allowExp = dbs.C.Expense.find((e) => e.id.endsWith('~exp') && e.id.startsWith('allow~'));
  await C.goto(L.BASE + `#/addexpense?id=${encodeURIComponent(allowExp.id)}`); await C.waitForTimeout(500);
  await C.getByLabel('Delete').click(); await C.waitForTimeout(300);
  await C.getByRole('dialog').getByRole('button').last().click(); await C.waitForTimeout(600);
  for (let i = 0; i < 3; i++) await L.syncRound([A, B, C], 1800);
  for (const P of [A, B, C]) {
    const db = await L.readStore(P, DB);
    check(`${P.label}: sees the edited paycheck ($1,100)`, db.Income.find((r) => r.id === paycheckId)?.amount === 1100);
    check(`${P.label}: the deleted expense is gone and did not come back`, !db.Expense.some((e) => e.id === allowExp.id) && db.Expense.length === 6, `expenses=${db.Expense.length}`);
  }
  // A phone reopening later does not re-create the deleted record or repeat paychecks.
  for (const P of [A, B, C]) { await P.reload(); await P.waitForTimeout(1500); }
  await L.syncRound([A, B, C], 1500);
  const after = await L.readStore(B, DB);
  check('After every phone restarts: still 5 incomes and 6 expenses', after.Income.length === 5 && after.Expense.length === 6, `income=${after.Income.length} expense=${after.Expense.length}`);

  // ---- Family code: only the owner can replace it, and the old one stops working.
  log('\n-- Changing the family code --');
  await B.goto(L.BASE + '#/familysync'); await B.waitForTimeout(400);
  check('B (not the owner) is told only the owner can change the code', /Only the family owner/.test(await B.getByTestId('owner-note').innerText()));
  await B.getByRole('button', { name: /Make a new code/ }).click(); await B.waitForTimeout(200);
  await B.getByRole('dialog').getByRole('button', { name: 'Make new code' }).click(); await B.waitForTimeout(1200);
  check('B cannot change the code (server refuses)', /Only the family owner can make a new code/.test(await B.locator('body').innerText()) && (await L.codeOn(B)) === code);
  await A.goto(L.BASE + '#/familysync'); await A.waitForTimeout(400);
  await A.getByRole('button', { name: /Make a new code/ }).click(); await A.waitForTimeout(200);
  await A.getByRole('dialog').getByRole('button', { name: 'Make new code' }).click(); await A.waitForTimeout(1500);
  const newCode = await L.codeOn(A);
  check('A (owner) made a new code', newCode && newCode !== code, `${code} -> ${newCode}`);
  check('Old code no longer reads the family on the server', (await L.serverRows(code)) === null);
  check('New code reads the same family', ((await L.serverRows(newCode)) || []).filter((r) => !r.deleted).length === rows.length - 1);
  await C.goto(L.BASE + '#/familysync'); await C.waitForTimeout(300);
  await C.getByRole('button', { name: 'Sync now' }).click(); await C.waitForTimeout(1500);
  check('C (still on the old code) is told the code was changed', /code (was|has been) changed|no longer works|join again/i.test(await C.locator('body').innerText()));
  await L.shot(C, 'sync-C-old-code.png');
  await L.shot(B, 'sync-B-not-owner.png');
  await L.shot(A, 'sync-A-owner-new-code.png');

  await L.browser.close();
  L.done();
})().catch(async (e) => { console.error('TEST CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
