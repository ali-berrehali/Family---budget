import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Trash2, Briefcase, Banknote, Sparkles } from 'lucide-react';
import { Income, useDB } from '@/api/store';
import { Button, Card, Chip, Field, Input, PageHeader, Select, Textarea, confirmDialog } from '@/components/ui';
import { todayISO } from '@/utils';

const TYPES = [
  { id: 'paycheck', label: 'Paycheck', icon: Briefcase },
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'other', label: 'Other', icon: Sparkles },
];

export default function AddIncome() {
  const db = useDB();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const existing = params.get('id') ? Income.get(params.get('id')) : null;
  const [form, setForm] = useState(() =>
    existing
      ? { ...existing, amount: String(existing.amount ?? ''), frequency: existing.frequency || '' }
      : { amount: params.get('amount') || '', type: 'paycheck', frequency: '', source: '', date: todayISO(), note: '' }
  );
  const [error, setError] = useState('');
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  function save(e) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(Math.round(amount * 100) > 0)) return setError('Enter an amount greater than 0.');
    if (!form.date) return setError('Pick a date.');
    const data = {
      amount: Math.round(amount * 100) / 100,
      type: form.type,
      frequency: form.frequency || undefined,
      source: form.source.trim(),
      date: form.date,
      note: form.note || '',
    };
    if (existing) Income.update(existing.id, data);
    else Income.create(data);
    navigate(-1);
  }

  async function remove() {
    if (existing && await confirmDialog('Delete this income?')) {
      Income.delete(existing.id);
      navigate(-1);
    }
  }

  return (
    <div>
      <PageHeader
        title={existing ? 'Edit Income' : 'Add Income'}
        right={existing && (
          <button onClick={remove} className="w-10 h-10 rounded-full bg-rose-500/15 flex items-center justify-center" aria-label="Delete">
            <Trash2 className="w-5 h-5 text-rose-400" />
          </button>
        )}
      />
      <form onSubmit={save} className="px-4 space-y-4">
        <Card className="text-center">
          <p className="text-sm text-gray-400">Amount received</p>
          <div className="flex items-center justify-center gap-1 mt-1">
            <span className="text-3xl font-bold text-teal-400">+{db.settings.currencySymbol}</span>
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
        <div className="flex gap-2">
          {TYPES.map((t) => (
            <Chip key={t.id} active={form.type === t.id} onClick={() => set('type', t.id)}><span className="inline-flex items-center gap-1.5"><t.icon className="w-4 h-4" />{t.label}</span></Chip>
          ))}
        </div>
        <Card className="space-y-4">
          <Field label="Source">
            <Input value={form.source} onChange={(e) => set('source', e.target.value)} placeholder="Employer, side job, gift…" />
          </Field>
          <Field label="Date received">
            <Input type="date" value={form.date} onChange={(e) => set('date', e.target.value)} />
          </Field>
          <Field label="Repeats">
            <Select value={form.frequency} onChange={(e) => set('frequency', e.target.value)}>
              <option value="">One time</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every 2 weeks</option>
              <option value="monthly">Monthly</option>
            </Select>
            {form.frequency && !existing?.series_id && <p className="text-xs text-gray-500 mt-1.5">We'll add it again on each payday, so you don't have to.</p>}
          </Field>
          <Field label="Note (optional)">
            <Textarea value={form.note} onChange={(e) => set('note', e.target.value)} />
          </Field>
        </Card>
        {error && <p className="text-sm text-rose-400">{error}</p>}
        <Button type="submit" className="w-full">{existing ? 'Save changes' : 'Add income'}</Button>
      </form>
    </div>
  );
}
