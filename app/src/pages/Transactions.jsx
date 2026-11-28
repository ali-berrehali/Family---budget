import React, { useMemo, useState } from 'react';
import { Receipt } from 'lucide-react';
import { useDB } from '@/api/store';
import { getTransactions, CATEGORY_META, EXPENSE_CATEGORIES } from '@/api/selectors';
import { formatMoney } from '@/components/domain/money';
import { Card, Chip, Empty, Input, PageHeader } from '@/components/ui';
import { TxRow } from './Home';

export default function Transactions() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    let tx = getTransactions(db);
    if (filter === 'income') tx = tx.filter((t) => t.amountCents > 0);
    else if (filter !== 'all') tx = tx.filter((t) => t.categoryId === filter);
    if (q.trim()) tx = tx.filter((t) => t.merchantDisplay.toLowerCase().includes(q.trim().toLowerCase()));
    tx.sort((a, b) => (a.dateISO < b.dateISO ? 1 : a.dateISO > b.dateISO ? -1 : (b.createdAt || '').localeCompare(a.createdAt || '')));
    const map = new Map();
    for (const t of tx) {
      const key = t.dateISO.slice(0, 7);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(t);
    }
    return [...map.entries()].map(([month, items]) => ({
      month,
      label: new Date(month + '-01T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
      net: items.reduce((s, t) => s + t.amountCents, 0),
      items: items.map((t) => ({
        id: t.id, kind: t.kind, categoryId: t.categoryId, merchant: t.merchantDisplay, positive: t.amountCents > 0,
        dateText: new Date(t.dateISO + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: '2-digit' }),
        amountText: formatMoney(t.amountCents, sym),
      })),
    }));
  }, [db, filter, q, sym]);

  return (
    <div>
      <PageHeader title="All Activity" subtitle="Income and expenses" />
      <div className="px-4 space-y-4">
        <Input placeholder="Search merchant or source" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
          <Chip active={filter === 'all'} onClick={() => setFilter('all')}>All</Chip>
          <Chip active={filter === 'income'} onClick={() => setFilter('income')}>Income</Chip>
          {EXPENSE_CATEGORIES.map((c) => (
            <Chip key={c} active={filter === c} onClick={() => setFilter(c)}>{CATEGORY_META[c].label}</Chip>
          ))}
        </div>
        {groups.length === 0 ? (
          <Empty icon={Receipt} title="Nothing here" text="No transactions match this filter." />
        ) : (
          groups.map((g) => (
            <Card key={g.month}>
              <div className="flex justify-between mb-1">
                <h3 className="font-semibold">{g.label}</h3>
                <span className={`text-sm ${g.net >= 0 ? 'text-teal-400' : 'text-gray-300'}`}>Net {formatMoney(g.net, sym)}</span>
              </div>
              <div className="divide-y divide-line">
                {g.items.map((t) => <TxRow key={t.id} t={t} />)}
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
