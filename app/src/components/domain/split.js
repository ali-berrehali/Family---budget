// Shared expenses between family members: who paid, who owes whom, and the fewest payments to settle up.

// ledger: { members: [{id, name}], items: [{id, kind: 'expense'|'payment', desc, cents, paidBy, among: [ids], shares?: {id: cents}, date}] }

export function shareOf(item) {
  if (item.shares) return item.shares;
  const ids = item.among?.length ? item.among : [];
  if (!ids.length) return {};
  const base = Math.floor(item.cents / ids.length);
  let rest = item.cents - base * ids.length;
  const out = {};
  for (const id of ids) {
    out[id] = base + (rest > 0 ? 1 : 0);
    rest -= 1;
  }
  return out;
}

// Positive balance = others owe this person. Negative = this person owes.
export function balances(ledger) {
  const bal = Object.fromEntries((ledger.members || []).map((m) => [m.id, 0]));
  for (const it of ledger.items || []) {
    if (it.kind === 'payment') {
      bal[it.paidBy] = (bal[it.paidBy] || 0) + it.cents;
      bal[it.to] = (bal[it.to] || 0) - it.cents;
      continue;
    }
    bal[it.paidBy] = (bal[it.paidBy] || 0) + it.cents;
    for (const [id, c] of Object.entries(shareOf(it))) bal[id] = (bal[id] || 0) - c;
  }
  return bal;
}

// Greedy: biggest debtor pays biggest creditor until everyone is even.
export function settleUp(bal) {
  const debt = Object.entries(bal).filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v })).sort((a, b) => b.v - a.v);
  const cred = Object.entries(bal).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const pay = Math.min(debt[i].v, cred[j].v);
    if (pay > 0) out.push({ from: debt[i].id, to: cred[j].id, cents: pay });
    debt[i].v -= pay;
    cred[j].v -= pay;
    if (debt[i].v === 0) i++;
    if (cred[j].v === 0) j++;
  }
  return out;
}
