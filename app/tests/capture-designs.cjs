// Screenshots of Home, Add expense, Reports and Bills in every design (for review, not a pass/fail test).
// OUT_DIR=folder node tests/capture-designs.cjs
const L = require('./lib.cjs');
const path = require('path');
const fs = require('fs');
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
(async () => {
  const out = process.env.OUT_DIR || '.'; fs.mkdirSync(out, { recursive: true });
  await L.launch();
  const P = await L.phone('P');
  await L.onboard(P, 'Sam');
  const db = await L.readStore(P, 'family_budget_db_v1');
  const now = new Date().toISOString();
  const r = (o) => ({ id: Math.random().toString(36).slice(2), created_date: now, ...o });
  db.Income = [...(db.Income || []), r({ amount: 1850, type: 'paycheck', source: 'Paycheck', date: day(-3) }), r({ amount: 2200, type: 'paycheck', source: 'Paycheck', date: day(-17) })];
  db.Expense = [...(db.Expense || []),
    r({ amount: 85, category: 'bills', merchant: 'Phone', date: day(-29), is_recurring: true, recurring_frequency: 'monthly' }),
    r({ amount: 15.49, category: 'bills', merchant: 'Netflix', date: day(-29), is_recurring: true, recurring_frequency: 'monthly' }),
    r({ amount: 118.4, category: 'bills', merchant: 'Electric', date: day(-28), is_recurring: true, recurring_frequency: 'monthly' }),
    r({ amount: 1650, category: 'bills', merchant: 'Rent', date: day(-24), is_recurring: true, recurring_frequency: 'monthly' }),
    r({ amount: 64.18, category: 'groceries', merchant: "Trader Joe's", date: day(-1), is_recurring: false }),
    r({ amount: 48.2, category: 'gas', merchant: 'Shell', date: day(-2), is_recurring: false }),
    r({ amount: 132.55, category: 'groceries', merchant: 'Costco', date: day(-5), is_recurring: false }),
    r({ amount: 36.9, category: 'kids', merchant: 'Target', date: day(-6), is_recurring: false }),
    r({ amount: 71.3, category: 'other', merchant: 'Amazon', date: day(-9), is_recurring: false }),
  ];
  await L.writeStore(P, 'family_budget_db_v1', db);
  for (const id of ['classic', 'mint', 'gold', 'family', 'trust', 'clean']) {
    await P.goto(L.BASE + '#/'); await P.reload(); await P.waitForTimeout(600);
    await P.click('[data-testid="design-button"]'); await P.click(`[data-design-option="${id}"]`);
    if (id === 'classic') await P.screenshot({ path: path.join(out, `picker.png`) });
    await P.keyboard.press('Escape'); await P.waitForTimeout(300);
    await P.screenshot({ path: path.join(out, `${id}-home.png`) });
    for (const [r2, n] of [['addexpense', 'add'], ['reports', 'reports'], ['bills', 'bills']]) {
      await P.goto(L.BASE + '#/' + r2); await P.waitForTimeout(500);
      await P.screenshot({ path: path.join(out, `${id}-${n}.png`) });
    }
  }
  await L.browser.close();
  console.log('saved to', out);
})().catch(async (e) => { console.error('CRASHED', e); process.exitCode = 1; try { await L.browser.close(); } catch {} });
