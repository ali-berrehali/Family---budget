// The on-device money advisor: plain rules over your own data, no AI service, nothing leaves the phone.
import { CATEGORY_META, getBills } from '@/api/selectors';
import { findSubscriptions } from './subscriptions';
import { estimateMonthlyIncomeCents } from './rentals';

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const money = (cents) => '$' + (Math.round(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
const cents = (a) => Math.round((a || 0) * 100);
const label = (cat) => CATEGORY_META[cat]?.label || cat;

const COFFEE = /starbucks|dunkin|coffee|caf[eé]|peet|dutch bros/i;
const TAKEOUT = /chipotle|mcdonald|doordash|uber ?eats|grubhub|pizza|taco bell|wendy|burger|subway|chick-?fil-?a|panera|kfc|popeyes|domino/i;

export function getInsights(db, now = new Date()) {
  const out = [];
  const today = iso(now);
  const spend = (db.Expense || []).filter((e) => !e.is_recurring && e.date <= today && e.amount > 0);
  const since = (days) => iso(new Date(now.getTime() - days * DAY));
  const inRange = (from, to) => spend.filter((e) => e.date > from && e.date <= to);

  // 1) This week vs a usual week, per category.
  const week = inRange(since(7), today);
  const prior = inRange(since(35), since(7));
  const cats = [...new Set(spend.map((e) => e.category))].filter((c) => c !== 'bills');
  for (const c of cats) {
    const now7 = week.filter((e) => e.category === c).reduce((a, e) => a + cents(e.amount), 0);
    const usual = prior.filter((e) => e.category === c).reduce((a, e) => a + cents(e.amount), 0) / 4;
    if (usual < 1500) continue;
    const diff = now7 - usual;
    const ratio = diff / usual;
    if (ratio > 0.25 && diff > 1500) {
      out.push({ id: `up-${c}`, tone: 'warn', icon: '📈', score: diff, title: `${label(c)} spending is up ${pct(ratio)} this week`, detail: `${money(now7)} in the last 7 days vs about ${money(usual)} in a usual week (+${money(diff)}).`, action: { label: 'See spending', to: '/transactions' } });
    } else if (ratio < -0.25 && -diff > 1500) {
      out.push({ id: `down-${c}`, tone: 'good', icon: '🎉', score: -diff / 2, title: `${pct(ratio)} less ${label(c).toLowerCase()} spending this week`, detail: `You spent ${money(now7)} vs about ${money(usual)} usually. That's ${money(-diff)} kept.` });
    }
  }

  // 2) Habits: coffee and takeout over the last 30 days.
  const month = inRange(since(30), today);
  for (const [re, name, tip] of [[COFFEE, 'coffee shops', 'Making coffee at home 3 days a week'], [TAKEOUT, 'takeout', 'Cooking 2 more dinners a week']]) {
    const hits = month.filter((e) => re.test(e.merchant || ''));
    const total = hits.reduce((a, e) => a + cents(e.amount), 0);
    if (hits.length >= 4 && total >= 3000) {
      const save = name === 'coffee shops' ? (total / hits.length) * 13 : total * 0.4;
      out.push({ id: `habit-${name}`, tone: 'tip', icon: name === 'coffee shops' ? '☕' : '🥡', score: save * 0.8, title: `${hits.length} ${name} visits this month`, detail: `${money(total)} in 30 days. ${tip} could save about ${money(save)} a month.`, action: { label: 'Try a challenge', to: '/goals' } });
    }
  }

  // 3) Budget pace for this week.
  const budgets = db.settings.categoryBudgets || {};
  const dow = now.getDay();
  const weekStartsOn = Number(db.settings.weekStartsOn || 0);
  const daysIn = ((dow - weekStartsOn + 7) % 7) + 1;
  const weekStart = iso(new Date(now.getTime() - (daysIn - 1) * DAY));
  for (const [c, b] of Object.entries(budgets)) {
    const limit = cents(b);
    if (!limit) continue;
    const spent = spend.filter((e) => e.category === c && e.date >= weekStart).reduce((a, e) => a + cents(e.amount), 0);
    const pace = (spent / daysIn) * 7;
    if (spent > limit) out.push({ id: `over-${c}`, tone: 'warn', icon: '⚠️', score: (spent - limit) * 1.5, title: `${label(c)} budget is used up`, detail: `${money(spent)} spent of your ${money(limit)} weekly ${label(c).toLowerCase()} budget, with ${7 - daysIn} days to go.`, action: { label: 'Adjust budget', to: '/budget' } });
    else if (daysIn >= 2 && pace > limit * 1.15) out.push({ id: `pace-${c}`, tone: 'warn', icon: '⏱️', score: pace - limit, title: `On pace to go over on ${label(c).toLowerCase()}`, detail: `At this rate you'll spend about ${money(pace)} this week. Budget: ${money(limit)}. Try to keep the rest of the week under ${money(limit - spent)}.`, action: { label: 'See budget', to: '/budget' } });
  }

  // 4) Big bills coming up.
  const bills = getBills(db).filter((b) => b.isActive);
  const soon = bills.filter((b) => b.nextDueISO >= today && b.nextDueISO <= since(-7)).sort((a, b) => b.amountCents - a.amountCents);
  if (soon.length) {
    const total = soon.reduce((a, b) => a + b.amountCents, 0);
    out.push({ id: 'bills-soon', tone: 'tip', icon: '🗓️', score: total / 20, title: `${money(total)} in bills this week`, detail: soon.slice(0, 3).map((b) => `${b.name} ${money(b.amountCents)} (${b.nextDueISO.slice(5).replace('-', '/')})`).join(', ') + '.', action: { label: 'See bills', to: '/bills' } });
  }

  // 5) Unusual purchase: much bigger than normal for its category.
  for (const e of week) {
    const same = spend.filter((x) => x.category === e.category && x.id !== e.id && x.date > since(120));
    if (same.length < 5) continue;
    const sorted = same.map((x) => x.amount).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (e.amount > median * 3 && e.amount - median > 40) {
      out.push({ id: `big-${e.id}`, tone: 'tip', icon: '🔎', score: cents(e.amount - median) / 2, title: `Bigger than usual: ${e.merchant || label(e.category)}`, detail: `${money(cents(e.amount))} on ${e.date.slice(5).replace('-', '/')}. Your typical ${label(e.category).toLowerCase()} purchase is about ${money(cents(median))}.` });
    }
  }

  // 6) Savings rate this month.
  const income = estimateMonthlyIncomeCents(db.Income || [], now);
  if (income > 0) {
    const monthStart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
    const day = now.getDate();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const spentMonth = spend.filter((e) => e.date >= monthStart).reduce((a, e) => a + cents(e.amount), 0);
    const billsMonth = bills.reduce((a, b) => a + b.monthlyCents, 0);
    const projected = (spentMonth / day) * daysInMonth + billsMonth * (spend.some((e) => e.category === 'bills' && e.date >= monthStart) ? 0 : 1);
    const rate = (income - projected) / income;
    if (day >= 5) {
      if (rate >= 0.15) out.push({ id: 'rate-good', tone: 'good', icon: '💪', score: 400, title: `On track to save ${pct(rate)} of income`, detail: `About ${money(income - projected)} left over this month if you keep this pace. Put some toward a goal?`, action: { label: 'Open goals', to: '/goals' } });
      else if (rate < 0.05) out.push({ id: 'rate-low', tone: 'warn', icon: '🧯', score: 2500, title: rate < 0 ? 'Spending more than you earn this month' : 'Very little left over this month', detail: `Projected spending ${money(projected)} vs income of about ${money(income)}. Look at the biggest category first.`, action: { label: 'See report', to: '/reports' } });
    }
  }

  // 7) Subscriptions to review.
  const subs = findSubscriptions(db, db.settings.subscriptionReview || {}, now).filter((s) => s.status !== 'cancel' && s.flags.length);
  if (subs.length) {
    const yearly = subs.reduce((a, s) => a + s.yearly, 0);
    out.push({ id: 'subs', tone: 'tip', icon: '🔁', score: cents(yearly) / 12, title: `${subs.length} subscription${subs.length > 1 ? 's' : ''} to check`, detail: `${subs.slice(0, 3).map((s) => s.name).join(', ')}. Together ${money(cents(yearly))} a year.`, action: { label: 'Review', to: '/subscriptions' } });
  }

  // 8) Family goal pace.
  for (const g of db.FamilyGoal || []) {
    if (!g.target_date || (g.current_amount || 0) >= g.target_amount) continue;
    const daysLeft = Math.ceil((new Date(g.target_date + 'T12:00:00') - now) / DAY);
    if (daysLeft <= 0) continue;
    const perWeek = cents((g.target_amount - (g.current_amount || 0)) / Math.max(1, daysLeft / 7));
    out.push({ id: `goal-${g.id}`, tone: 'tip', icon: '🎯', score: 300, title: `${g.name}: ${money(perWeek)} a week`, detail: `${money(cents(g.current_amount))} of ${money(cents(g.target_amount))} saved, ${daysLeft} days to go.`, action: { label: 'Add money', to: '/goals' } });
  }

  if (!out.length) out.push({ id: 'quiet', tone: 'good', icon: '✅', score: 0, title: 'All quiet this week', detail: 'No spikes, no budget trouble. Keep logging expenses and tips will show up here.' });
  return out.sort((a, b) => b.score - a.score);
}

// "Seen" marks so the Home card can show a fresh tip.
export function weekKey(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() - d.getDay());
  return iso(d);
}
