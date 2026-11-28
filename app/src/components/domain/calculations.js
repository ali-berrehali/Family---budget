import { clampMin0 } from './money';
import { formatWeekday, getWeekEnd, isWithinInclusive, parseISODate, startOfDay, getWeekStart } from './time';

export function computeUpcomingBillsForWeek(opts) {
  const now = parseISODate(opts.nowISO);
  const weekEnd = getWeekEnd(now, opts.weekStartsOn);
  const upcoming = opts.bills
    .filter((b) => b.isActive)
    .map((b) => ({ bill: b, due: parseISODate(b.nextDueISO) }))
    .filter(({ due }) => isWithinInclusive(due, now, weekEnd))
    .sort((a, b) => a.due.getTime() - b.due.getTime())
    .map(({ bill }) => ({ billId: bill.id, name: bill.name, dueISO: bill.nextDueISO, amountCents: bill.amountCents }));
  const total = upcoming.reduce((sum, b) => sum + b.amountCents, 0);
  return { totalUpcomingBillsCents: total, upcomingBills: upcoming };
}

export function computeWeekSpending(opts) {
  const now = parseISODate(opts.nowISO);
  const weekEnd = getWeekEnd(now, opts.weekStartsOn);
  const weekStart = getWeekStart(now, opts.weekStartsOn);
  let income = 0, spent = 0;
  const byCat = {};
  for (const tx of opts.transactions) {
    const d = parseISODate(tx.dateISO);
    if (!isWithinInclusive(d, weekStart, weekEnd)) continue;
    if (tx.amountCents > 0) {
      income += tx.amountCents;
    } else {
      const expenseAbs = Math.abs(tx.amountCents);
      spent += expenseAbs;
      byCat[tx.categoryId] = (byCat[tx.categoryId] ?? 0) + expenseAbs;
    }
  }
  return { weekIncomeCents: income, weekSpentCents: spent, byCategorySpentCents: byCat };
}

export function computeSafeToSpendThisWeek(opts) {
  const { availableBalanceCents } = opts.account;
  const protectedCents = opts.upcomingBillsCents + opts.settings.weeklySavingsGoalCents + opts.settings.bufferCents;
  return clampMin0(availableBalanceCents - protectedCents);
}

export function computeDailyGuidance(opts) {
  const now = parseISODate(opts.nowISO);
  const weekEnd = getWeekEnd(now, opts.weekStartsOn);
  const today = startOfDay(now).getTime();
  const end = startOfDay(weekEnd).getTime();
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysRemaining = Math.max(1, Math.round((end - today) / msPerDay) + 1);
  const perDayCents = Math.floor(opts.safeToSpendCents / daysRemaining);
  const endLabel = formatWeekday(weekEnd);
  const sym = opts.currencySymbol ?? '$';
  return {
    perDayCents,
    daysRemaining,
    message: `You can spend ${sym}${Math.floor(perDayCents / 100).toLocaleString()}.${(perDayCents % 100)
      .toString()
      .padStart(2, '0')} per day until ${endLabel}.`,
  };
}

export function buildExpenseTracker(opts) {
  return opts.categories
    .filter((c) => c.type === 'flex')
    .map((c) => {
      const spent = opts.weekByCategorySpentCents[c.id] ?? 0;
      const budget = c.weeklyBudgetCents ?? 0;
      const left = Math.max(0, budget - spent);
      const usage = budget > 0 ? Math.min(1, spent / budget) : undefined;
      return { categoryId: c.id, label: c.label, spentCents: spent, budgetCents: budget, leftCents: budget > 0 ? left : undefined, usagePct: usage };
    });
}
