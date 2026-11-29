import React, { useMemo, useState } from 'react';
import { Plus, Users, ArrowRight, Trash2, HandCoins, UserPlus, X } from 'lucide-react';
import { Expense, Settings, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { balances, settleUp, shareOf } from '@/components/domain/split';
import { Button, Card, Chip, Field, Input, PageHeader, SectionTitle, Sheet, Toast, Toggle, useToast, confirmDialog } from '@/components/ui';
import { todayISO } from '@/utils';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
const DEFAULT = { members: [{ id: 'me', name: 'Me' }], items: [] };

export default function Split() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const ledger = db.settings.splitLedger || DEFAULT;
  const members = ledger.members;
  const nameOf = (id) => members.find((m) => m.id === id)?.name || 'Someone';
  const save = (next) => Settings.update({ splitLedger: next });
  const [toast, showToast] = useToast();

  const bal = useMemo(() => balances(ledger), [ledger]);
  const plan = useMemo(() => settleUp(bal), [bal]);

  const [memberOpen, setMemberOpen] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ desc: '', amount: '', paidBy: 'me', among: [], alsoExpense: true });
  const [error, setError] = useState('');

  function addMember(e) {
    e.preventDefault();
    const name = memberName.trim();
    if (!name) return;
    save({ ...ledger, members: [...members, { id: newId(), name: name.slice(0, 24) }] });
    setMemberName('');
    setMemberOpen(false);
  }

  async function removeMember(m) {
    if (bal[m.id]) return showToast(`${m.name} still has a balance`);
    if (!(await confirmDialog(`Remove ${m.name}?`, { okText: 'Remove' }))) return;
    save({ ...ledger, members: members.filter((x) => x.id !== m.id) });
  }

  function openAdd() {
    setForm({ desc: '', amount: '', paidBy: 'me', among: members.map((m) => m.id), alsoExpense: true });
    setError('');
    setAdding(true);
  }

  function addItem(e) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!form.desc.trim()) return setError('What was it for?');
    if (!(amount > 0)) return setError('Enter the amount.');
    if (!form.among.length) return setError('Pick who shares it.');
    const cents = Math.round(amount * 100);
    const item = { id: newId(), kind: 'expense', desc: form.desc.trim().slice(0, 60), cents, paidBy: form.paidBy, among: form.among, date: todayISO() };
    save({ ...ledger, items: [item, ...ledger.items] });
    if (form.alsoExpense && form.paidBy === 'me') {
      Expense.create({ amount, category: 'other', merchant: item.desc, date: item.date, is_recurring: false, split_with: form.among.filter((x) => x !== 'me').map(nameOf).join(', '), note: 'Shared expense' });
    }
    setAdding(false);
    showToast('Shared expense added');
  }

  function recordPayment(p) {
    const item = { id: newId(), kind: 'payment', desc: 'Settled up', cents: p.cents, paidBy: p.from, to: p.to, date: todayISO() };
    save({ ...ledger, items: [item, ...ledger.items] });
    showToast(`${nameOf(p.from)} paid ${nameOf(p.to)}`);
  }

  async function removeItem(it) {
    if (!(await confirmDialog('Delete this entry?'))) return;
    save({ ...ledger, items: ledger.items.filter((x) => x.id !== it.id) });
  }

  const toggleAmong = (id) => setForm((f) => ({ ...f, among: f.among.includes(id) ? f.among.filter((x) => x !== id) : [...f.among, id] }));
  const preview = form.among.length && parseFloat(form.amount) > 0 ? shareOf({ cents: Math.round(parseFloat(form.amount) * 100), among: form.among }) : null;

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Split expenses" subtitle="Who paid, who owes" />
      <div className="px-4 space-y-4">
        <Card>
          <SectionTitle action={<button onClick={() => setMemberOpen(true)} className="text-xs text-accent flex items-center gap-1"><UserPlus className="w-3.5 h-3.5" /> Add person</button>}>People</SectionTitle>
          <div className="space-y-2 -mt-1">
            {members.map((m) => {
              const v = bal[m.id] || 0;
              return (
                <div key={m.id} className="flex items-center gap-3" data-testid="member">
                  <span className="w-9 h-9 rounded-full bg-teal-500/15 text-teal-300 flex items-center justify-center font-bold">{m.name[0]?.toUpperCase()}</span>
                  <span className="flex-1 font-medium">{m.name}</span>
                  <span className={`text-sm ${v > 0 ? 'text-teal-300' : v < 0 ? 'text-rose-300' : 'text-gray-500'}`}>
                    {v > 0 ? `gets back ${formatMoney(v, sym)}` : v < 0 ? `owes ${formatMoney(-v, sym)}` : 'even'}
                  </span>
                  {m.id !== 'me' && <button onClick={() => removeMember(m)} aria-label={`Remove ${m.name}`} className="text-gray-600"><X className="w-4 h-4" /></button>}
                </div>
              );
            })}
          </div>
          {members.length < 2 && <p className="text-xs text-gray-500 mt-3">Add your partner, roommates or older kids to start splitting.</p>}
        </Card>

        <Button className="w-full flex items-center justify-center gap-2" onClick={openAdd} disabled={members.length < 2}><Plus className="w-4 h-4" /> Add a shared expense</Button>

        {plan.length > 0 && (
          <Card>
            <SectionTitle>Settle up</SectionTitle>
            <div className="space-y-2 -mt-1">
              {plan.map((p) => (
                <div key={p.from + p.to} className="flex items-center gap-2 rounded-xl bg-primary border border-line p-3" data-testid="settle">
                  <span className="font-medium">{nameOf(p.from)}</span>
                  <ArrowRight className="w-4 h-4 text-gray-500" />
                  <span className="font-medium flex-1">{nameOf(p.to)}</span>
                  <span className="font-semibold">{formatMoney(p.cents, sym)}</span>
                  <button onClick={() => recordPayment(p)} className="ml-1 text-xs px-2.5 py-1.5 rounded-full bg-teal-500/15 text-teal-300 flex items-center gap-1"><HandCoins className="w-3.5 h-3.5" /> Paid</button>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-gray-500 mt-2">The fewest payments that make everyone even.</p>
          </Card>
        )}

        <Card>
          <SectionTitle>History</SectionTitle>
          {ledger.items.length === 0 ? <p className="text-sm text-gray-400 -mt-1">No shared expenses yet.</p> : (
            <div className="divide-y divide-line -mt-1">
              {ledger.items.map((it) => (
                <div key={it.id} className="flex items-center gap-3 py-2.5">
                  <span className="w-8 h-8 rounded-lg bg-line flex items-center justify-center">{it.kind === 'payment' ? <HandCoins className="w-4 h-4 text-teal-300" /> : <Users className="w-4 h-4 text-gray-300" />}</span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{it.kind === 'payment' ? `${nameOf(it.paidBy)} paid ${nameOf(it.to)}` : it.desc}</p>
                    <p className="text-xs text-gray-400">{it.date}{it.kind === 'expense' ? ` · ${nameOf(it.paidBy)} paid · split ${it.among.length} ways` : ''}</p>
                  </div>
                  <span className="text-sm font-semibold">{formatMoney(it.cents, sym)}</span>
                  <button onClick={() => removeItem(it)} aria-label="Delete entry" className="text-gray-600"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Sheet open={memberOpen} onClose={() => setMemberOpen(false)} title="Add a person">
        <form onSubmit={addMember} className="space-y-4">
          <Field label="Name"><Input autoFocus value={memberName} onChange={(e) => setMemberName(e.target.value)} placeholder="Sarah" /></Field>
          <Button type="submit" className="w-full">Add</Button>
        </form>
      </Sheet>

      <Sheet open={adding} onClose={() => setAdding(false)} title="Shared expense">
        <form onSubmit={addItem} className="space-y-4">
          <Field label="What for?"><Input value={form.desc} onChange={(e) => setForm({ ...form, desc: e.target.value })} placeholder="Dinner, groceries, utilities…" /></Field>
          <Field label="Amount ($)"><Input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="60" /></Field>
          <div>
            <p className="text-sm text-gray-400 mb-1.5">Who paid?</p>
            <div className="flex gap-2 flex-wrap">{members.map((m) => <Chip key={m.id} active={form.paidBy === m.id} onClick={() => setForm({ ...form, paidBy: m.id })}>{m.name}</Chip>)}</div>
          </div>
          <div>
            <p className="text-sm text-gray-400 mb-1.5">Split between</p>
            <div className="flex gap-2 flex-wrap">{members.map((m) => <Chip key={m.id} active={form.among.includes(m.id)} onClick={() => toggleAmong(m.id)}>{m.name}</Chip>)}</div>
            {preview && <p className="text-xs text-gray-400 mt-2">{Object.entries(preview).map(([id, c]) => `${nameOf(id)} ${formatMoney(c, sym)}`).join(' · ')}</p>}
          </div>
          {form.paidBy === 'me' && <Toggle checked={form.alsoExpense} onChange={(v) => setForm({ ...form, alsoExpense: v })} label="Also add to my expenses" />}
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full">Add</Button>
        </form>
      </Sheet>
    </div>
  );
}
