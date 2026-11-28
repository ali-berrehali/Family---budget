import React, { useState } from 'react';
import { Landmark, Plus, Star, Trash2 } from 'lucide-react';
import { BankAccount, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { Button, Card, Empty, Field, Input, PageHeader, Select, Sheet, Toggle, confirmDialog } from '@/components/ui';
import { toCents } from '@/utils';

const blank = { bank_name: '', account_type: 'checking', account_number_last_four: '', balance: '', is_primary: false };

export default function BankAccounts() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const accounts = [...(db.BankAccount || [])].sort((a, b) => (b.is_primary ? 1 : 0) - (a.is_primary ? 1 : 0));
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');
  const total = accounts.reduce((s, a) => s + toCents(a.balance), 0);

  const startNew = () => { setForm({ ...blank, is_primary: accounts.length === 0 }); setEditId(null); setError(''); setOpen(true); };
  const startEdit = (a) => { setForm({ ...a, balance: String(a.balance ?? '') }); setEditId(a.id); setError(''); setOpen(true); };

  function save(e) {
    e.preventDefault();
    if (!form.bank_name.trim()) return setError('Bank name is required.');
    if (form.account_number_last_four && !/^\d{4}$/.test(form.account_number_last_four)) return setError('Last four must be 4 digits.');
    const data = {
      bank_name: form.bank_name.trim(), account_type: form.account_type,
      account_number_last_four: form.account_number_last_four, balance: parseFloat(form.balance) || 0,
      is_primary: !!form.is_primary, last_synced: new Date().toISOString(),
    };
    if (data.is_primary) accounts.forEach((a) => a.id !== editId && a.is_primary && BankAccount.update(a.id, { is_primary: false }));
    if (editId) BankAccount.update(editId, data);
    else BankAccount.create(data);
    setOpen(false);
  }

  async function remove() {
    if (editId && await confirmDialog('Remove this account?')) {
      BankAccount.delete(editId);
      setOpen(false);
    }
  }

  return (
    <div>
      <PageHeader title="Bank Accounts" right={
        <button onClick={startNew} className="w-10 h-10 rounded-full bg-teal-500 flex items-center justify-center" aria-label="Add account"><Plus className="w-5 h-5" /></button>
      } />
      <div className="px-4 space-y-4">
        <Card>
          <p className="text-sm text-gray-400">Total across accounts</p>
          <p className="text-3xl font-bold mt-1">{formatMoney(total, sym)}</p>
          <p className="text-xs text-gray-500 mt-1">{accounts.length} account{accounts.length === 1 ? '' : 's'} · balances entered manually</p>
        </Card>
        {accounts.length === 0 ? (
          <Card><Empty icon={Landmark} title="No accounts" text="Add your checking and savings accounts to see everything in one place." action={<Button onClick={startNew}>Add account</Button>} /></Card>
        ) : (
          accounts.map((a) => (
            <button key={a.id} onClick={() => startEdit(a)} className="w-full text-left">
              <Card className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-teal-500/15 flex items-center justify-center"><Landmark className="w-5 h-5 text-teal-400" /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold flex items-center gap-1.5 truncate">
                    {a.bank_name} {a.is_primary && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />}
                  </p>
                  <p className="text-xs text-gray-400 capitalize">{a.account_type}{a.account_number_last_four ? ` •••• ${a.account_number_last_four}` : ''}</p>
                  {a.last_synced && <p className="text-[11px] text-gray-500">Updated {new Date(a.last_synced).toLocaleDateString()}</p>}
                </div>
                <p className="font-bold">{formatMoney(toCents(a.balance), sym)}</p>
              </Card>
            </button>
          ))
        )}
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={editId ? 'Edit account' : 'Add account'}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Bank name"><Input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} placeholder="Chase, Wells Fargo…" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={form.account_type} onChange={(e) => setForm({ ...form, account_type: e.target.value })}>
                <option value="checking">Checking</option><option value="savings">Savings</option><option value="other">Other</option>
              </Select>
            </Field>
            <Field label="Last 4 digits"><Input inputMode="numeric" maxLength={4} value={form.account_number_last_four} onChange={(e) => setForm({ ...form, account_number_last_four: e.target.value.replace(/\D/g, '') })} placeholder="1234" /></Field>
          </div>
          <Field label={`Current balance (${sym})`}><Input inputMode="decimal" value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value.replace(/[^0-9.-]/g, '') })} placeholder="0.00" /></Field>
          <Toggle checked={!!form.is_primary} onChange={(v) => setForm({ ...form, is_primary: v })} label="Primary account" />
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full">{editId ? 'Save' : 'Add account'}</Button>
          {editId && <Button type="button" variant="danger" className="w-full flex items-center justify-center gap-2" onClick={remove}><Trash2 className="w-4 h-4" /> Remove account</Button>}
        </form>
      </Sheet>
    </div>
  );
}
