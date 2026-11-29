import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ImagePlus, RotateCcw, ScanLine, Check } from 'lucide-react';
import { Expense, useDB } from '@/api/store';
import { CATEGORY_META, EXPENSE_CATEGORIES } from '@/api/selectors';
import { readReceipt } from '@/components/domain/receipt';
import { Button, Card, Chip, Field, Input, PageHeader, Progress, Toast, useToast } from '@/components/ui';
import { todayISO } from '@/utils';

export default function ScanReceipt() {
  const db = useDB();
  const navigate = useNavigate();
  const camRef = useRef(null);
  const fileRef = useRef(null);
  const [preview, setPreview] = useState('');
  const [phase, setPhase] = useState('pick'); // pick | reading | review
  const [progress, setProgress] = useState({ p: 0, label: '' });
  const [error, setError] = useState('');
  const [form, setForm] = useState({ amount: '', merchant: '', date: todayISO(), category: 'other' });
  const [rawText, setRawText] = useState('');
  const [showText, setShowText] = useState(false);
  const [toast, showToast] = useToast();
  const cards = db.PaymentMethod || [];
  const defaultCard = cards.find((c) => c.is_default) || cards[0];

  async function onFile(file) {
    if (!file) return;
    setError('');
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));
    setPhase('reading');
    setProgress({ p: 0.02, label: 'Getting ready…' });
    try {
      const r = await readReceipt(file, (p, label) => setProgress({ p, label }));
      setRawText(r.text);
      setForm({
        amount: r.total ? r.total.toFixed(2) : '',
        merchant: r.merchant,
        date: r.date || todayISO(),
        category: r.category,
      });
      if (!r.total) setError('We could not find the total. Type it in below.');
      setPhase('review');
    } catch (e) {
      setError(e.message);
      setForm((f) => ({ ...f }));
      setPhase('review');
    }
  }

  function save(e) {
    e.preventDefault();
    const amount = parseFloat(form.amount);
    if (!(amount > 0)) return setError('Enter the total.');
    Expense.create({
      amount: Math.round(amount * 100) / 100,
      category: form.category,
      merchant: form.merchant.trim(),
      date: form.date || todayISO(),
      card_last_four: defaultCard?.card_number || '',
      split_with: '',
      note: 'Scanned receipt',
      is_recurring: false,
    });
    showToast('Expense added');
    setTimeout(() => navigate('/'), 700);
  }

  function again() {
    if (preview) URL.revokeObjectURL(preview);
    setPreview('');
    setPhase('pick');
    setError('');
    setRawText('');
  }

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Scan a receipt" subtitle="Snap a photo, we fill in the expense" />
      <div className="px-4 space-y-4">
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden data-testid="receipt-camera" onChange={(e) => { onFile(e.target.files[0]); e.target.value = ''; }} />
        <input ref={fileRef} type="file" accept="image/*" hidden data-testid="receipt-file" onChange={(e) => { onFile(e.target.files[0]); e.target.value = ''; }} />

        {phase === 'pick' && (
          <>
            <button onClick={() => camRef.current?.click()} className="w-full rounded-3xl p-8 bg-gradient-to-br from-teal-500 to-teal-700 flex flex-col items-center gap-3">
              <Camera className="w-10 h-10" />
              <span className="text-lg font-bold">Take a photo of the receipt</span>
              <span className="text-sm text-teal-50/90">Lay it flat in good light</span>
            </button>
            <Button variant="ghost" className="w-full flex items-center justify-center gap-2" onClick={() => fileRef.current?.click()}>
              <ImagePlus className="w-4 h-4" /> Choose from photos
            </Button>
            <Card>
              <p className="text-sm text-gray-300 flex gap-2"><ScanLine className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" /> The receipt is read on your phone. Nothing is uploaded, it's free, and it works without internet after the first use.</p>
            </Card>
          </>
        )}

        {preview && phase !== 'pick' && (
          <div className="rounded-2xl overflow-hidden border border-line bg-card max-h-64 flex justify-center">
            <img src={preview} alt="Receipt" className="max-h-64 object-contain" />
          </div>
        )}

        {phase === 'reading' && (
          <Card className="space-y-2">
            <p className="text-sm">{progress.label}</p>
            <Progress value={Math.round(progress.p * 100)} />
          </Card>
        )}

        {phase === 'review' && (
          <form onSubmit={save}>
            <Card className="space-y-4">
              <p className="text-sm text-gray-400">Check what we read and fix anything that's off.</p>
              <Field label="Total ($)">
                <Input inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="0.00" data-testid="scan-amount" />
              </Field>
              <Field label="Store"><Input value={form.merchant} onChange={(e) => setForm({ ...form, merchant: e.target.value })} placeholder="Store name" data-testid="scan-merchant" /></Field>
              <Field label="Date"><Input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
              <div>
                <p className="text-sm text-gray-400 mb-1.5">Category</p>
                <div className="flex gap-2 flex-wrap">
                  {EXPENSE_CATEGORIES.map((c) => <Chip key={c} active={form.category === c} onClick={() => setForm({ ...form, category: c })}>{CATEGORY_META[c]?.label || c}</Chip>)}
                </div>
              </div>
              {error && <p className="text-sm text-amber-400">{error}</p>}
              <Button type="submit" className="w-full flex items-center justify-center gap-2"><Check className="w-4 h-4" /> Add expense</Button>
              <button type="button" onClick={again} className="w-full text-sm text-gray-400 flex items-center justify-center gap-1.5"><RotateCcw className="w-3.5 h-3.5" /> Scan another</button>
              {rawText && (
                <div>
                  <button type="button" onClick={() => setShowText(!showText)} className="text-xs text-gray-500">{showText ? 'Hide' : 'Show'} text we read</button>
                  {showText && <pre className="mt-2 text-[11px] text-gray-400 whitespace-pre-wrap bg-primary rounded-lg p-2 max-h-48 overflow-auto">{rawText}</pre>}
                </div>
              )}
            </Card>
          </form>
        )}
      </div>
    </div>
  );
}
