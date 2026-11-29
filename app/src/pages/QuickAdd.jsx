import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Delete, Receipt, Banknote, CalendarPlus, Baby, ScanLine } from 'lucide-react';
import { Expense, useDB } from '@/api/store';
import { CATEGORY_META, EXPENSE_CATEGORIES } from '@/api/selectors';
import { Button, Chip, Input, PageHeader, Toast, useToast } from '@/components/ui';
import { createPageUrl, todayISO } from '@/utils';
import { CategoryGlyph, IconTile } from '@/components/icons';

export default function QuickAdd() {
  const db = useDB();
  const navigate = useNavigate();
  const [digits, setDigits] = useState('');
  const [category, setCategory] = useState('groceries');
  const [merchant, setMerchant] = useState('');
  const [toast, showToast] = useToast();
  const leaveTimer = useRef(null);
  useEffect(() => () => clearTimeout(leaveTimer.current), []);
  const cents = parseInt(digits || '0', 10);
  const display = `${db.settings.currencySymbol}${Math.floor(cents / 100).toLocaleString()}.${String(cents % 100).padStart(2, '0')}`;

  const press = (k) => {
    if (k === 'del') return setDigits((d) => d.slice(0, -1));
    setDigits((d) => (d + k).replace(/^0+/, '').slice(0, 8));
  };

  function save() {
    if (cents <= 0) return;
    Expense.create({
      amount: cents / 100, category, merchant: merchant.trim(), date: todayISO(),
      is_recurring: false,
    });
    showToast(`Saved ${display} · ${CATEGORY_META[category].label}`);
    setDigits('');
    setMerchant('');
    leaveTimer.current = setTimeout(() => navigate(createPageUrl('Home')), 700);
  }

  const links = [
    { label: 'Scan receipt', icon: ScanLine, tint: 'teal', to: createPageUrl('ScanReceipt') },
    { label: 'Full expense', icon: Receipt, tint: 'rose', to: createPageUrl('AddExpense') },
    { label: 'Income', icon: Banknote, tint: 'emerald', to: createPageUrl('AddIncome') },
    { label: 'New bill', icon: CalendarPlus, tint: 'sky', to: createPageUrl('AddExpense?recurring=1&category=bills') },
      ];

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Quick Add" subtitle="Log a purchase in seconds" />
      <div className="px-4 space-y-4">
        <div className="grid grid-cols-4 gap-2">
          {links.map((l) => (
            <Link key={l.label} to={l.to} className="bg-card border border-line rounded-2xl py-3 flex flex-col items-center gap-1.5">
              <IconTile icon={l.icon} tint={l.tint} size={36} />
              <span className="text-[11px] text-gray-300 text-center leading-tight">{l.label}</span>
            </Link>
          ))}
        </div>

        <div className="text-center py-3">
          <p className={`text-5xl font-bold tracking-tight ${cents ? 'text-white' : 'text-gray-600'}`}>{display}</p>
        </div>

        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
          {EXPENSE_CATEGORIES.filter((c) => c !== 'bills').map((c) => (
            <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
              <span className="inline-flex items-center gap-1.5"><CategoryGlyph id={c} />{CATEGORY_META[c].label}</span>
            </Chip>
          ))}
        </div>
        <Input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="Where? (optional)" />

        <div className="grid grid-cols-3 gap-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', 'del'].map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              className="h-14 rounded-2xl bg-card border border-line text-xl font-semibold active:bg-line flex items-center justify-center"
              aria-label={k === 'del' ? 'Delete digit' : k}
            >
              {k === 'del' ? <Delete className="w-6 h-6" /> : k}
            </button>
          ))}
        </div>
        <Button className="w-full" disabled={cents <= 0} onClick={save}>Save expense</Button>
      </div>
    </div>
  );
}
