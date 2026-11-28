import React, { useState } from 'react';
import { CreditCard, Plus, Trash2 } from 'lucide-react';
import { PaymentMethod, useDB } from '@/api/store';
import { Button, Card, Empty, Field, Input, PageHeader, Select, Sheet, Toggle, confirmDialog } from '@/components/ui';

const GRADIENTS = {
  visa: 'from-indigo-500 to-blue-700',
  mastercard: 'from-orange-500 to-rose-600',
  amex: 'from-sky-400 to-cyan-700',
  discover: 'from-amber-400 to-orange-600',
};
const blank = { card_name: '', card_holder_name: '', card_number: '', expiration_date: '', card_type: 'visa', is_default: false };

export default function ManageCards() {
  const db = useDB();
  const cards = db.PaymentMethod || [];
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(blank);
  const [editId, setEditId] = useState(null);
  const [error, setError] = useState('');

  const startNew = () => { setForm({ ...blank, is_default: cards.length === 0 }); setEditId(null); setError(''); setOpen(true); };
  const startEdit = (c) => { setForm(c); setEditId(c.id); setError(''); setOpen(true); };

  function save(e) {
    e.preventDefault();
    if (!form.card_name.trim()) return setError('Give the card a name.');
    if (!/^\d{4}$/.test(form.card_number)) return setError('Enter the last 4 digits of the card.');
    const data = {
      card_name: form.card_name.trim(), card_holder_name: form.card_holder_name.trim(), card_number: form.card_number,
      expiration_date: form.expiration_date, card_type: form.card_type, is_default: !!form.is_default,
    };
    if (data.is_default) cards.forEach((c) => c.id !== editId && c.is_default && PaymentMethod.update(c.id, { is_default: false }));
    if (editId) PaymentMethod.update(editId, data);
    else PaymentMethod.create(data);
    setOpen(false);
  }

  const expLabel = (v) => (v ? `${v.slice(5, 7)}/${v.slice(2, 4)}` : '--/--');

  return (
    <div>
      <PageHeader title="Cards" subtitle="Payment methods for tagging expenses" right={
        <button onClick={startNew} className="w-10 h-10 rounded-full bg-teal-500 flex items-center justify-center" aria-label="Add card"><Plus className="w-5 h-5" /></button>
      } />
      <div className="px-4 space-y-4">
        {cards.length === 0 ? (
          <Card><Empty icon={CreditCard} title="No cards" text="Add the cards you pay with so you can see spending per card." action={<Button onClick={startNew}>Add card</Button>} /></Card>
        ) : (
          cards.map((c) => (
            <button key={c.id} onClick={() => startEdit(c)} className={`w-full text-left rounded-2xl p-5 bg-gradient-to-br ${GRADIENTS[c.card_type] || GRADIENTS.visa} shadow-lg`}>
              <div className="flex justify-between items-start">
                <p className="font-semibold">{c.card_name}</p>
                {c.is_default && <span className="text-[11px] bg-white/25 rounded-full px-2 py-0.5">Default</span>}
              </div>
              <p className="text-xl tracking-[0.2em] mt-6 font-mono">•••• •••• •••• {c.card_number}</p>
              <div className="flex justify-between mt-4 text-sm text-white/85">
                <span>{c.card_holder_name || '—'}</span>
                <span>{expLabel(c.expiration_date)}</span>
                <span className="uppercase font-bold">{c.card_type}</span>
              </div>
            </button>
          ))
        )}
        <p className="text-xs text-gray-500 text-center px-6">For your safety only the last 4 digits are stored. Full card numbers and CVV are never saved.</p>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title={editId ? 'Edit card' : 'Add card'}>
        <form onSubmit={save} className="space-y-4">
          <Field label="Card nickname"><Input value={form.card_name} onChange={(e) => setForm({ ...form, card_name: e.target.value })} placeholder="Family Visa" /></Field>
          <Field label="Name on card"><Input value={form.card_holder_name} onChange={(e) => setForm({ ...form, card_holder_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Last 4 digits"><Input inputMode="numeric" maxLength={4} value={form.card_number} onChange={(e) => setForm({ ...form, card_number: e.target.value.replace(/\D/g, '') })} placeholder="4242" /></Field>
            <Field label="Expires"><Input type="month" value={form.expiration_date} onChange={(e) => setForm({ ...form, expiration_date: e.target.value })} /></Field>
          </div>
          <Field label="Network">
            <Select value={form.card_type} onChange={(e) => setForm({ ...form, card_type: e.target.value })}>
              <option value="visa">Visa</option><option value="mastercard">Mastercard</option><option value="amex">Amex</option><option value="discover">Discover</option>
            </Select>
          </Field>
          <Toggle checked={!!form.is_default} onChange={(v) => setForm({ ...form, is_default: v })} label="Default card" />
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full">{editId ? 'Save' : 'Add card'}</Button>
          {editId && (
            <Button type="button" variant="danger" className="w-full flex items-center justify-center gap-2"
              onClick={async () => { if (await confirmDialog('Remove this card?')) { PaymentMethod.delete(editId); setOpen(false); } }}>
              <Trash2 className="w-4 h-4" /> Remove card
            </Button>
          )}
        </form>
      </Sheet>
    </div>
  );
}
