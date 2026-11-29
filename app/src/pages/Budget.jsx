import React, { useMemo, useState } from 'react';
import { Plus, Target, Trash2 } from 'lucide-react';
import { BudgetGoal, Settings, useDB } from '@/api/store';
import { getCategories, getTransactions, CATEGORY_META } from '@/api/selectors';
import { computeWeekSpending } from '@/components/domain/calculations';
import { formatMoney } from '@/components/domain/money';
import { getWeekEnd, getWeekStart, parseISODate } from '@/components/domain/time';
import { Button, Card, Empty, Field, Input, PageHeader, Progress, SectionTitle, Select, Sheet, confirmDialog } from '@/components/ui';
import { todayISO, toISODate, toCents } from '@/utils';
import { CategoryGlyph } from '@/components/icons';

const GOAL_LABEL = {
  weekly_income: 'Weekly income target',
  monthly_income: 'Monthly income target',
  weekly_expense: 'Weekly spending limit',
  monthly_expense: 'Monthly spending limit',
};

function periodFor(goal, weekStartsOn) {
  const now = new Date();
  if (goal.period_start && goal.period_end) return [goal.period_start, goal.period_end];
  if (goal.type.startsWith('weekly')) return [toISODate(getWeekStart(now, weekStartsOn)), toISODate(getWeekEnd(now, weekStartsOn))];
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return [toISODate(start), toISODate(end)];
}

export default function Budget() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const [editing, setEditing] = useState(false);
  const [budgets, setBudgets] = useState(db.settings.categoryBudgets);
  const [goalOpen, setGoalOpen] = useState(false);
  const [goal, setGoal] = useState({ type: 'monthly_expense', target_amount: '', period_start: '', period_end: '' });

  const tx = useMemo(() => getTransactions(db), [db]);
  const week = useMemo(() => computeWeekSpending({ transactions: tx, nowISO: todayISO(), weekStartsOn: db.settings.weekStartsOn }), [tx, db.settings.weekStartsOn]);
  const categories = getCategories(db.settings).filter((c) => c.type === 'flex');
  const totalBudget = categories.reduce((s, c) => s + c.weeklyBudgetCents, 0);
  const totalSpent = categories.reduce((s, c) => s + (week.byCategorySpentCents[c.id] || 0), 0);

  const goals = (db.BudgetGoal || []).map((g) => {
    const [start, end] = periodFor(g, db.settings.weekStartsOn);
    const isIncome = g.type.includes('income');
    const actual = tx
      .filter((t) => t.dateISO >= start && t.dateISO <= end && (isIncome ? t.amountCents > 0 : t.amountCents < 0))
      .reduce((s, t) => s + Math.abs(t.amountCents), 0);
    const target = toCents(g.target_amount);
    return { ...g, start, end, isIncome, actual, target, pct: target > 0 ? actual / target : 0 };
  });

  function saveBudgets() {
    const clean = {};
    for (const [k, v] of Object.entries(budgets)) clean[k] = Math.max(0, parseFloat(v) || 0);
    Settings.update({ categoryBudgets: clean });
    setEditing(false);
  }

  function addGoal(e) {
    e.preventDefault();
    const amt = parseFloat(goal.target_amount);
    if (!(amt > 0)) return;
    BudgetGoal.create({
      type: goal.type, target_amount: amt,
      period_start: goal.period_start || undefined, period_end: goal.period_end || undefined,
    });
    setGoal({ type: 'monthly_expense', target_amount: '', period_start: '', period_end: '' });
    setGoalOpen(false);
  }

  const fmtD = (iso) => parseISODate(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div>
      <PageHeader title="Budget" subtitle="Weekly category limits and goals" />
      <div className="px-4 space-y-4">
        <Card>
          <p className="text-sm text-gray-400">This week's flexible spending</p>
          <div className="flex items-end justify-between mt-1 mb-3">
            <p className="text-2xl font-bold">{formatMoney(totalSpent, sym)}</p>
            <p className="text-sm text-gray-400">of {formatMoney(totalBudget, sym)}</p>
          </div>
          <Progress value={totalBudget ? totalSpent / totalBudget : 0} />
        </Card>

        <Card>
          <SectionTitle action={
            editing
              ? <button onClick={saveBudgets} className="text-sm text-teal-400 font-semibold">Save</button>
              : <button onClick={() => { setBudgets(db.settings.categoryBudgets); setEditing(true); }} className="text-sm text-teal-400">Edit limits</button>
          }>Weekly category limits</SectionTitle>
          <div className="space-y-4">
            {categories.map((c) => {
              const spent = week.byCategorySpentCents[c.id] || 0;
              return (
                <div key={c.id}>
                  <div className="flex items-center justify-between text-sm mb-1.5 gap-3">
                    <span className="font-medium inline-flex items-center gap-2"><CategoryGlyph id={c.id} />{c.label}</span>
                    {editing ? (
                      <div className="flex items-center gap-1">
                        <span className="text-gray-400">{sym}</span>
                        <input
                          inputMode="decimal"
                          value={budgets[c.id] ?? ''}
                          onChange={(e) => setBudgets((b) => ({ ...b, [c.id]: e.target.value.replace(/[^0-9.]/g, '') }))}
                          className="w-20 bg-primary border border-line rounded-lg px-2 py-1 text-right focus:outline-none focus:border-accent"
                          aria-label={`${c.label} weekly limit`}
                        />
                      </div>
                    ) : (
                      <span className="text-gray-300">{formatMoney(spent, sym)} / {formatMoney(c.weeklyBudgetCents, sym)}</span>
                    )}
                  </div>
                  {!editing && <Progress value={c.weeklyBudgetCents ? spent / c.weeklyBudgetCents : 0} />}
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <SectionTitle action={<button onClick={() => setGoalOpen(true)} className="text-sm text-teal-400 flex items-center gap-1"><Plus className="w-4 h-4" /> Add</button>}>
            Budget goals
          </SectionTitle>
          {goals.length === 0 ? (
            <Empty icon={Target} title="No goals yet" text="Set a monthly spending limit or an income target." />
          ) : (
            <div className="space-y-5">
              {goals.map((g) => {
                const over = !g.isIncome && g.actual > g.target;
                return (
                  <div key={g.id}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{GOAL_LABEL[g.type]}</p>
                        <p className="text-xs text-gray-400">{fmtD(g.start)} – {fmtD(g.end)}</p>
                      </div>
                      <button onClick={() => confirmDialog('Delete this goal?').then((ok) => ok && BudgetGoal.delete(g.id))} aria-label="Delete goal">
                        <Trash2 className="w-4 h-4 text-gray-500" />
                      </button>
                    </div>
                    <div className="flex justify-between text-sm mt-2 mb-1.5">
                      <span className={over ? 'text-rose-400' : 'text-gray-300'}>{formatMoney(g.actual, sym)} {g.isIncome ? 'earned' : 'spent'}</span>
                      <span className="text-gray-400">{formatMoney(g.target, sym)}</span>
                    </div>
                    <Progress value={g.pct} color={g.isIncome ? (g.pct >= 1 ? 'rgb(var(--t-500))' : '#60a5fa') : undefined} />
                    <p className="text-xs mt-1 text-gray-500">
                      {g.isIncome
                        ? g.pct >= 1 ? 'Target reached 🎉' : `${formatMoney(g.target - g.actual, sym)} to go`
                        : over ? `Over by ${formatMoney(g.actual - g.target, sym)}` : `${formatMoney(g.target - g.actual, sym)} left`}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <Sheet open={goalOpen} onClose={() => setGoalOpen(false)} title="New budget goal">
        <form onSubmit={addGoal} className="space-y-4">
          <Field label="Goal type">
            <Select value={goal.type} onChange={(e) => setGoal({ ...goal, type: e.target.value })}>
              {Object.entries(GOAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </Select>
          </Field>
          <Field label={`Target amount (${sym})`}>
            <Input inputMode="decimal" value={goal.target_amount} onChange={(e) => setGoal({ ...goal, target_amount: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="0.00" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start (optional)"><Input type="date" value={goal.period_start} onChange={(e) => setGoal({ ...goal, period_start: e.target.value })} /></Field>
            <Field label="End (optional)"><Input type="date" value={goal.period_end} onChange={(e) => setGoal({ ...goal, period_end: e.target.value })} /></Field>
          </div>
          <p className="text-xs text-gray-500">Leave dates empty to track the current week or month automatically.</p>
          <Button type="submit" className="w-full">Add goal</Button>
        </form>
      </Sheet>
    </div>
  );
}
