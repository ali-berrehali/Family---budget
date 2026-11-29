import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { Expense, Settings, useDB } from '@/api/store';
import { addPaidByMe } from '@/components/domain/split';
import { CATEGORY_META, EXPENSE_CATEGORIES } from '@/api/selectors';
import { Button, Card, Chip, Field, Input, PageHeader, Select, Textarea, Toggle, confirmDialog } from '@/components/ui';
import { todayISO } from '@/utils';
import { CategoryGlyph } from '@/components/icons';

export default function AddExpense() {
  const db = useDB();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const editId = params.get('id');
  const existing = editId ? Expense.get(editId) : null;

  const [form, setForm] = useState(() =>
    existing
      ? { ...existing, amount: String(existing.amount ?? '') }
      : {
          amount: params.get('amount') || '',
          category: params.get('category') || 'other',
          merchant: params.get('merchant') || '',
          date: todayISO(),
          split_with: '',
          note: '',
          is_recurring: params.get('recurring') === '1',
          recurring_frequency: 'monthly',
        }
  );
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const isBill = form.is_recurring;

  function save(e) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(Math.round(amount * 100) > 0)) return setError('Enter an amount greater than 0.');
    if (!form.date) return setError('Pick a date.');
    if (isBill && !form.merchant.trim()) return setError('Give the bill a name (e.g. Rent).');
    const data = {
      amount: Math.round(amount * 100) / 100,
      category: form.category,
      merchant: form.merchant.trim(),
      date: form.date,
      card_last_four: form.card_last_four || '',
      split_with: form.split_with || '',
      note: form.note || '',
      is_recurring: !!form.is_recurring,
      recurring_frequency: form.is_recurring ? form.recurring_frequency : undefined,
      budget: form.budget,
    };
    if (existing) Expense.update(existing.id, data);
    else {
      Expense.create(data);
      // "Split with" also puts it on the Split page, so the other people's share shows up there.
      if (!isBill && data.split_with.trim()) {
        const next = addPaidByMe(db.settings.splitLedger, {
          names: data.split_with, desc: data.merchant || CATEGORY_META[data.category]?.label, cents: Math.round(data.amount * 100), date: data.date,
          newId: () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)),
        });
        if (next) Settings.update({ splitLedger: next });
      }
    }
    navigate(-1);
  }

  async function remove() {
    if (!existing) return;
    if (await confirmDialog(`Delete this ${isBill ? 'bill' : 'expense'}?`)) {
      Expense.delete(existing.id);
      navigate(-1);
    }
  }

  return (
    <div>
      <PageHeader
        title={existing ? (isBill ? 'Edit Bill' : 'Edit Expense') : isBill ? 'Add Bill' : 'Add Expense'}
        right={existing && (
          <button onClick={remove} className="w-10 h-10 rounded-full bg-rose-500/15 flex items-center justify-center" aria-label="Delete">
            <Trash2 className="w-5 h-5 text-rose-400" />
          </button>
        )}
      />
      <form onSubmit={save} className="px-4 space-y-4">
        <Card className="text-center">
          <p className="text-sm text-gray-400">Amount</p>
          <div className="flex items-center justify-center gap-1 mt-1">
            <span className="text-3xl font-bold text-gray-400">{db.settings.currencySymbol}</span>
            <input
              inputMode="decimal"
              autoFocus={!existing}
              value={form.amount}
              onChange={(e) => set('amount', e.target.value.replace(/[^0-9.]/g, ''))}
              placeholder="0.00"
              className="bg-transparent text-4xl font-bold w-48 text-center focus:outline-none placeholder-gray-600"
              aria-label="Amount"
            />
          </div>
        </Card>

        <div>
          <p className="text-sm text-gray-400 mb-2">Category</p>
          <div className="flex flex-wrap gap-2">
            {EXPENSE_CATEGORIES.map((c) => (
              <Chip key={c} active={form.category === c} onClick={() => set('category', c)}>
                <span className="inline-flex items-center gap-1.5"><CategoryGlyph id={c} />{CATEGORY_META[c].label}</span>
              </Chip>
            ))}
          </div>
        </div>

        <Card className="space-y-4">
          <Field label={isBill ? 'Bill name' : 'Merchant / place'}>
            <Input value={form.merchant} onChange={(e) => set('merchant', e.target.value)} placeholder={isBill ? 'Rent, Netflix, Electric…' : 'Costco, Shell…'} />
          </Field>
          <Field label={isBill ? 'Next due date' : 'Date'}>
            <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          {!isBill && (
            <Field label="Split with (optional)">
              <Input value={form.split_with} onChange={(e) => set('split_with', e.target.value)} placeholder="e.g. Sarah" />
            </Field>
          )}
          <Field label="Note (optional)">
            <Textarea value={form.note} onChange={(e) => set('note', e.target.value)} />
          </Field>
        </Card>

        <Card>
          <Toggle checked={!!form.is_recurring} onChange={(v) => set('is_recurring', v)} label="Recurring bill" />
          {isBill && (
            <div className="mt-3">
              <Field label="Repeats">
                <Select value={form.recurring_frequency} onChange={(e) => set('recurring_frequency', e.target.value)}>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </Select>
              </Field>
              <p className="text-xs text-gray-500 mt-2">Bills show on the Bills page and are held back from "Safe to Spend" the week they're due.</p>
            </div>
          )}
        </Card>

        {error && <p className="text-sm text-rose-400">{error}</p>}
        <Button type="submit" className="w-full">{existing ? 'Save changes' : isBill ? 'Add bill' : 'Add expense'}</Button>
      </form>
    </div>
  );
}
