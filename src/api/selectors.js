// Turns stored entities into the shapes the domain calculations expect.
import { monthlyEquivalent, nextOccurrence } from '@/components/domain/time';
import { toCents, toISODate } from '@/utils';

export const CATEGORY_META = {
  groceries: { label: 'Groceries', color: '#14b8a6', emoji: '🛒' },
  gas: { label: 'Gas', color: '#f59e0b', emoji: '⛽' },
  kids: { label: 'Kids', color: '#a78bfa', emoji: '🧸' },
  bills: { label: 'Bills', color: '#f43f5e', emoji: '🧾' },
  other: { label: 'Other', color: '#60a5fa', emoji: '🛍️' },
};
export const EXPENSE_CATEGORIES = Object.keys(CATEGORY_META);

export function getCategories(settings) {
  return EXPENSE_CATEGORIES.map((id) => ({
    id,
    label: CATEGORY_META[id].label,
    type: id === 'bills' ? 'fixed' : 'flex',
    weeklyBudgetCents: id === 'bills' ? 0 : toCents(settings.categoryBudgets?.[id] ?? 0),
  }));
}

// Recurring expenses act as bills; their `date` is the anchor due date.
export function getBills(db) {
  return (db.Expense || [])
    .filter((e) => e.is_recurring)
    .map((e) => ({
      id: e.id,
      name: e.merchant || CATEGORY_META[e.category]?.label || 'Bill',
      category: e.category,
      frequency: e.recurring_frequency || 'monthly',
      amount: e.amount,
      amountCents: toCents(e.amount),
      monthlyCents: toCents(monthlyEquivalent(e.amount, e.recurring_frequency || 'monthly')),
      isActive: e.is_active !== false,
      nextDueISO: toISODate(nextOccurrence(e.date, e.recurring_frequency || 'monthly')),
      lastPaidISO: e.last_paid_date,
    }));
}

export function getTransactions(db) {
  const exp = (db.Expense || [])
    .filter((e) => !e.is_recurring)
    .map((e) => ({
      id: e.id, kind: 'expense', dateISO: e.date, amountCents: -toCents(e.amount), categoryId: e.category,
      merchantDisplay: e.merchant || CATEGORY_META[e.category]?.label || 'Expense', createdAt: e.created_date,
    }));
  const inc = (db.Income || []).map((i) => ({
    id: i.id, kind: 'income', dateISO: i.date, amountCents: toCents(i.amount), categoryId: 'income',
    merchantDisplay: i.source || (i.type === 'paycheck' ? 'Paycheck' : i.type === 'cash' ? 'Cash' : 'Income'), createdAt: i.created_date,
  }));
  return [...exp, ...inc];
}

// Starting balance + all income − all non-recurring expenses up to today.
export function getAvailableBalanceCents(db) {
  const today = toISODate(new Date());
  const start = toCents(db.User?.[0]?.current_balance ?? 0);
  return getTransactions(db)
    .filter((t) => t.dateISO <= today)
    .reduce((sum, t) => sum + t.amountCents, start);
}
