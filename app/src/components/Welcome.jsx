import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Users, Wallet, Receipt, Check, X } from 'lucide-react';
import { Expense, Income, Settings, User, useDB } from '@/api/store';
import { Button, Field, Input, Select } from '@/components/ui';
import { todayISO, toISODate } from '@/utils';

const COMMON_BILLS = ['Rent or mortgage', 'Electric', 'Phone', 'Internet', 'Car payment', 'Car insurance'];

// Next date (today or later) that falls on this day of the month.
function nextDueISO(day) {
  const now = new Date();
  const d = Math.min(Math.max(1, Number(day) || 1), 28);
  let due = new Date(now.getFullYear(), now.getMonth(), d);
  if (toISODate(due) < todayISO()) due = new Date(now.getFullYear(), now.getMonth() + 1, d);
  return toISODate(due);
}

const money = (v) => v.replace(/[^0-9.]/g, '');

// Shown once on a new install: name, paycheck and regular bills. Every step can be skipped.
export function needsSetup(db) {
  return !db.settings.setupDone && !(db.Expense || []).length && !(db.Income || []).length && !(db.Kid || []).length;
}

export default function Welcome() {
  const db = useDB();
  const navigate = useNavigate();
  // Decided once at startup, so the screen stays open while the steps add income and bills.
  const [active] = useState(() => needsSetup(db));
  const [hidden, setHidden] = useState(false);
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [family, setFamily] = useState('');
  const [pay, setPay] = useState({ amount: '', frequency: 'biweekly', date: todayISO(), source: '' });
  const [bills, setBills] = useState(COMMON_BILLS.map((n) => ({ name: n, amount: '', day: '1' })));

  if (!active || hidden || db.settings.setupDone) return null;

  const finish = () => { Settings.update({ setupDone: true }); setHidden(true); navigate('/'); };
  const setBill = (i, k, v) => setBills((b) => b.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  function saveName() {
    if (name.trim()) User.updateMyUserData({ full_name: name.trim() });
    if (family.trim()) Settings.update({ familyName: family.trim() });
    setStep(1);
  }
  function savePay() {
    const amount = parseFloat(pay.amount);
    if (amount > 0) Income.create({ amount: Math.round(amount * 100) / 100, type: 'paycheck', frequency: pay.frequency, source: pay.source.trim() || 'Paycheck', date: pay.date || todayISO(), note: '' });
    setStep(2);
  }
  function saveBills() {
    for (const b of bills) {
      const amount = parseFloat(b.amount);
      if (!(amount > 0) || !b.name.trim()) continue;
      Expense.create({ amount: Math.round(amount * 100) / 100, category: 'bills', merchant: b.name.trim(), date: nextDueISO(b.day), is_recurring: true, recurring_frequency: 'monthly', note: '' });
    }
    setStep(3);
  }

  return (
    <div className="fixed inset-0 z-[90] bg-primary overflow-y-auto" role="dialog" aria-modal="true" aria-label="Set up Family Budget">
      <div className="max-w-md mx-auto px-5 pt-8 pb-10 min-h-full flex flex-col" style={{ paddingTop: 'max(2rem, env(safe-area-inset-top))', paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))' }}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex gap-1.5">
            {[0, 1, 2, 3].map((i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i <= step ? 'w-6 bg-accent' : 'w-3 bg-line'}`} />)}
          </div>
          {step < 3 && <button onClick={finish} className="text-sm text-gray-400 flex items-center gap-1">Skip setup <X className="w-4 h-4" /></button>}
        </div>

        {step === 0 && (
          <div className="flex-1 flex flex-col">
            <div className="w-14 h-14 rounded-2xl bg-teal-500/15 flex items-center justify-center mb-4"><Wallet className="w-7 h-7 text-teal-400" /></div>
            <h1 className="text-2xl font-bold">Welcome to Family Budget</h1>
            <p className="text-gray-400 mt-1">Two quick questions and you'll see how much you can safely spend this week. It's free, and your numbers stay on your phone.</p>
            <div className="space-y-4 mt-6">
              <Field label="Your first name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="given-name" /></Field>
              <Field label="Family name (optional)"><Input value={family} onChange={(e) => setFamily(e.target.value)} placeholder="e.g. The Johnsons" /></Field>
            </div>
            <div className="mt-auto pt-8 space-y-3">
              <Button className="w-full" onClick={saveName}>Get started</Button>
              <button onClick={() => { setHidden(true); navigate('/familysync'); }} className="w-full flex items-center justify-center gap-2 text-sm text-accent py-2">
                <Users className="w-4 h-4" /> My family already uses the app. Join them
              </button>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="flex-1 flex flex-col">
            <h1 className="text-2xl font-bold">Your paycheck</h1>
            <p className="text-gray-400 mt-1">What lands in your account after taxes. Add a second income later from Home.</p>
            <div className="space-y-4 mt-6">
              <Field label="Amount ($)"><Input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: money(e.target.value) })} placeholder="0.00" /></Field>
              <Field label="How often">
                <Select value={pay.frequency} onChange={(e) => setPay({ ...pay, frequency: e.target.value })}>
                  <option value="weekly">Every week</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Once a month</option>
                </Select>
              </Field>
              <Field label="Last payday"><Input type="date" value={pay.date} max={todayISO()} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></Field>
              <Field label="From (optional)"><Input value={pay.source} onChange={(e) => setPay({ ...pay, source: e.target.value })} placeholder="Employer" /></Field>
            </div>
            <div className="mt-auto pt-8 space-y-2">
              <Button className="w-full" onClick={savePay}>{parseFloat(pay.amount) > 0 ? 'Next' : 'Skip for now'}</Button>
              <button onClick={() => setStep(0)} className="w-full text-sm text-gray-400 py-2">Back</button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="flex-1 flex flex-col">
            <h1 className="text-2xl font-bold">Monthly bills</h1>
            <p className="text-gray-400 mt-1">Fill in the ones you pay. Leave the rest empty. We'll remind you before each one is due.</p>
            <div className="mt-5 space-y-2">
              <div className="grid grid-cols-[1fr_96px_72px] gap-2 text-xs text-gray-500 px-1"><span>Bill</span><span>Amount ($)</span><span>Due day</span></div>
              {bills.map((b, i) => (
                <div key={i} className="grid grid-cols-[1fr_96px_72px] gap-2">
                  <Input value={b.name} onChange={(e) => setBill(i, 'name', e.target.value)} aria-label="Bill name" className="!py-2.5" />
                  <Input inputMode="decimal" value={b.amount} onChange={(e) => setBill(i, 'amount', money(e.target.value))} placeholder="0" aria-label={`${b.name} amount`} className="!py-2.5" />
                  <Select value={b.day} onChange={(e) => setBill(i, 'day', e.target.value)} aria-label={`${b.name} due day`} className="!py-2.5 !px-2">
                    {Array.from({ length: 28 }, (_, d) => <option key={d} value={String(d + 1)}>{d + 1}</option>)}
                  </Select>
                </div>
              ))}
              <button onClick={() => setBills((b) => [...b, { name: '', amount: '', day: '1' }])} className="flex items-center gap-1 text-sm text-accent py-2"><Plus className="w-4 h-4" /> Add another bill</button>
            </div>
            <div className="mt-auto pt-6 space-y-2">
              <Button className="w-full" onClick={saveBills}>{bills.some((b) => parseFloat(b.amount) > 0) ? 'Next' : 'Skip for now'}</Button>
              <button onClick={() => setStep(1)} className="w-full text-sm text-gray-400 py-2">Back</button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex-1 flex flex-col">
            <div className="w-14 h-14 rounded-2xl bg-teal-500/15 flex items-center justify-center mb-4"><Check className="w-7 h-7 text-teal-400" /></div>
            <h1 className="text-2xl font-bold">You're all set{name.trim() ? `, ${name.trim()}` : ''}!</h1>
            <p className="text-gray-400 mt-1">A few ways to keep it up to date:</p>
            <ul className="mt-5 space-y-3 text-sm">
              <li className="flex gap-3"><span className="w-9 h-9 shrink-0 rounded-xl bg-accent/15 flex items-center justify-center"><Plus className="w-5 h-5 text-accent" /></span><span>Tap the <b>+</b> button whenever you spend money. It takes two seconds.</span></li>
              <li className="flex gap-3"><span className="w-9 h-9 shrink-0 rounded-xl bg-accent/15 flex items-center justify-center"><Receipt className="w-5 h-5 text-accent" /></span><span>Or <b>Scan receipt</b> and the amount fills in for you.</span></li>
              <li className="flex gap-3"><span className="w-9 h-9 shrink-0 rounded-xl bg-accent/15 flex items-center justify-center"><Users className="w-5 h-5 text-accent" /></span><span>Share with your partner from <b>Family</b> so you both see the same budget.</span></li>
            </ul>
            <div className="mt-auto pt-8">
              <Button className="w-full" onClick={finish}>Go to my budget</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
