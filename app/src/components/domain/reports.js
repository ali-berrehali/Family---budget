// Monthly report numbers, computed from transactions (income > 0, expenses < 0, in cents).
const pad = (n) => String(n).padStart(2, '0');
export const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
export function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return monthKey(d);
}
export function monthLabel(key, opts = { month: 'long', year: 'numeric' }) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', opts);
}
export const daysInMonth = (key) => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };

export function summarizeMonth(transactions, key) {
  const rows = transactions.filter((t) => t.dateISO.slice(0, 7) === key);
  let income = 0, spent = 0;
  const byCat = {}, byMerchant = {}, byDay = new Array(daysInMonth(key)).fill(0);
  for (const t of rows) {
    if (t.amountCents > 0) { income += t.amountCents; continue; }
    const v = -t.amountCents;
    spent += v;
    byCat[t.categoryId] = (byCat[t.categoryId] || 0) + v;
    const m = t.merchantDisplay || 'Other';
    byMerchant[m] = byMerchant[m] || { name: m, cents: 0, count: 0 };
    byMerchant[m].cents += v; byMerchant[m].count += 1;
    byDay[Number(t.dateISO.slice(8, 10)) - 1] += v;
  }
  return {
    key, income, spent, net: income - spent,
    savingsRate: income > 0 ? (income - spent) / income : null,
    byCat, byDay,
    merchants: Object.values(byMerchant).sort((a, b) => b.cents - a.cents),
    count: rows.length,
  };
}

export function trend(transactions, endKey, months = 6) {
  const out = [];
  for (let i = months - 1; i >= 0; i--) {
    const k = shiftMonth(endKey, -i);
    const s = summarizeMonth(transactions, k);
    out.push({ key: k, income: s.income, spent: s.spent });
  }
  return out;
}

export const pctChange = (now, before) => (before > 0 ? (now - before) / before : null);
