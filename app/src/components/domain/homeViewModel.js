import { formatMoney } from './money';
import {
  buildExpenseTracker,
  computeDailyGuidance,
  computeSafeToSpendThisWeek,
  computeUpcomingBillsForWeek,
  computeWeekSpending,
} from './calculations';

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function buildHomeViewModel(opts) {
  const currencySymbol = opts.currencySymbol ?? '$';
  const formatDate =
    opts.monthDayYearFormatter ??
    ((iso) => new Date(iso).toLocaleDateString(undefined, { month: 'long', day: '2-digit', year: 'numeric' }));
  const { totalUpcomingBillsCents, upcomingBills } = computeUpcomingBillsForWeek({
    bills: opts.bills, nowISO: opts.nowISO, weekStartsOn: opts.settings.weekStartsOn,
  });
  const weekSpend = computeWeekSpending({
    transactions: opts.transactions, nowISO: opts.nowISO, weekStartsOn: opts.settings.weekStartsOn,
  });
  const safeToSpendCents = computeSafeToSpendThisWeek({
    account: opts.account, upcomingBillsCents: totalUpcomingBillsCents, settings: opts.settings,
  });
  const daily = computeDailyGuidance({
    safeToSpendCents, nowISO: opts.nowISO, weekStartsOn: opts.settings.weekStartsOn, currencySymbol,
  });
  const expenseRows = buildExpenseTracker({
    categories: opts.categories, weekByCategorySpentCents: weekSpend.byCategorySpentCents,
  });
  const recent = [...opts.transactions]
    .sort((a, b) => (a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : (b.createdAt || '').localeCompare(a.createdAt || '')))
    .slice(0, 5)
    .map((t) => ({
      id: t.id,
      kind: t.kind,
      categoryId: t.categoryId,
      merchant: t.merchantDisplay,
      positive: t.amountCents > 0,
      dateText: new Date(t.dateISO + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: '2-digit' }),
      amountText: formatMoney(t.amountCents, currencySymbol),
    }));

  return {
    headerTitle: 'Family Budget',
    headerDate: formatDate(opts.nowISO + 'T00:00:00'),
    weeklyBalance: {
      label: 'Weekly Balance',
      balanceText: formatMoney(opts.account.availableBalanceCents, currencySymbol),
      incomeText: `Weekly Income: ${formatMoney(weekSpend.weekIncomeCents, currencySymbol)}`,
      spentText: `Spent: ${formatMoney(weekSpend.weekSpentCents, currencySymbol)}`,
      message: daily.message,
    },
    billsRecurring: {
      title: 'Bills & Recurring',
      totalUpcomingText: formatMoney(totalUpcomingBillsCents, currencySymbol),
      items: upcomingBills.map((b) => {
        const [year, month, day] = b.dueISO.split('-');
        const dueText = month ? `Due ${monthNames[parseInt(month) - 1]} ${parseInt(day)}, ${year}` : 'Invalid date';
        return { id: b.billId, name: b.name, dueText, amountText: formatMoney(b.amountCents, currencySymbol) };
      }),
    },
    safeToSpend: {
      title: 'Safe to Spend This Week',
      amountText: formatMoney(safeToSpendCents, currencySymbol),
      statusText: safeToSpendCents > 0 ? "You're on track" : 'Spending is tight',
      ok: safeToSpendCents > 0,
      perDayText: formatMoney(daily.perDayCents, currencySymbol),
      daysRemaining: daily.daysRemaining,
    },
    expenseTracker: {
      title: 'Expense Tracker',
      rows: expenseRows.map((r) => ({
        id: r.categoryId,
        label: r.label,
        spentText: formatMoney(r.spentCents, currencySymbol),
        leftText: r.leftCents !== undefined ? `${formatMoney(r.leftCents, currencySymbol)} Left` : undefined,
        subText: r.budgetCents && r.budgetCents > 0
          ? `${formatMoney(r.spentCents, currencySymbol)} of ${formatMoney(r.budgetCents, currencySymbol)} Budget`
          : undefined,
        usagePct: r.usagePct,
      })),
    },
    recentActivity: { title: 'Recent Activity', items: recent },
  };
}
