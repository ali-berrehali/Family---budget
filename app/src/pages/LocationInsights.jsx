import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Rentals from './Rentals';
import { MapPin, TrendingUp } from 'lucide-react';
import { useDB } from '@/api/store';
import { CATEGORY_META } from '@/api/selectors';
import { formatMoney } from '@/components/domain/money';
import { getWeekStart } from '@/components/domain/time';
import { Card, Chip, Empty, PageHeader, SectionTitle } from '@/components/ui';
import { createPageUrl, toCents, toISODate } from '@/utils';
import { CategoryGlyph } from '@/components/icons';

const PERIODS = [
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: '90', label: '90 days' },
  { id: 'all', label: 'All time' },
];

export default function LocationInsights() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const [period, setPeriod] = useState('month');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'rentals' ? 'rentals' : 'spending';

  const data = useMemo(() => {
    const now = new Date();
    let start = '0000-00-00';
    if (period === 'week') start = toISODate(getWeekStart(now, db.settings.weekStartsOn));
    if (period === 'month') start = toISODate(new Date(now.getFullYear(), now.getMonth(), 1));
    if (period === '90') start = toISODate(new Date(now.getTime() - 89 * 86400000));
    const today = toISODate(now);
    const rows = (db.Expense || []).filter((e) => !e.is_recurring && e.date >= start && e.date <= today);
    const places = new Map();
    const cats = {};
    let total = 0;
    for (const e of rows) {
      const name = (e.merchant || '').trim() || 'Unlabeled';
      const key = name.toLowerCase();
      const c = toCents(e.amount);
      total += c;
      cats[e.category] = (cats[e.category] || 0) + c;
      const p = places.get(key) || { name, cents: 0, visits: 0, last: '', cats: {} };
      p.cents += c; p.visits += 1; p.last = p.last > e.date ? p.last : e.date;
      p.cats[e.category] = (p.cats[e.category] || 0) + 1;
      places.set(key, p);
    }
    const list = [...places.values()].sort((a, b) => b.cents - a.cents).map((p) => ({
      ...p, category: Object.entries(p.cats).sort((a, b) => b[1] - a[1])[0]?.[0],
    }));
    return { total, list, cats, count: rows.length };
  }, [db, period]);

  const max = data.list[0]?.cents || 1;
  const top = data.list[0];

  return (
    <div>
      <PageHeader title="Location Insights" subtitle={tab === 'rentals' ? 'Find a rental that fits your budget' : 'Where your money goes'} back={false} />
      <div className="px-4 space-y-4">
        <div className="grid grid-cols-2 bg-card border border-line rounded-2xl p-1">
          {[['spending', 'Spending'], ['rentals', 'Find a rental']].map(([id, label]) => (
            <button key={id} onClick={() => setParams(id === 'rentals' ? { tab: 'rentals' } : {}, { replace: true })}
              className={`py-2 rounded-xl text-sm font-medium ${tab === id ? 'bg-teal-500 text-white' : 'text-gray-400'}`}>{label}</button>
          ))}
        </div>
        {tab === 'rentals' ? <Rentals autoPost={params.get('post') === '1'} onPostOpened={() => setParams({ tab: 'rentals' }, { replace: true })} /> : <>
        <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
          {PERIODS.map((p) => <Chip key={p.id} active={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</Chip>)}
        </div>

        {data.count === 0 ? (
          <Card><Empty icon={MapPin} title="No spending in this period" text="Add expenses with a merchant name to see where you spend most." /></Card>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              <Card className="p-3"><p className="text-[11px] text-gray-400">Spent</p><p className="font-bold">{formatMoney(data.total, sym)}</p></Card>
              <Card className="p-3"><p className="text-[11px] text-gray-400">Places</p><p className="font-bold">{data.list.length}</p></Card>
              <Card className="p-3"><p className="text-[11px] text-gray-400">Avg / visit</p><p className="font-bold">{formatMoney(Math.round(data.total / data.count), sym)}</p></Card>
            </div>

            {top && (
              <Card className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-amber-500/15 flex items-center justify-center"><TrendingUp className="w-5 h-5 text-amber-400" /></div>
                <p className="text-sm text-gray-300">
                  <span className="font-semibold text-white">{top.name}</span> is your top spot: {formatMoney(top.cents, sym)} over {top.visits} visit{top.visits > 1 ? 's' : ''} ({Math.round((top.cents / data.total) * 100)}% of spending).
                </p>
              </Card>
            )}

            <Card>
              <SectionTitle>Top places</SectionTitle>
              <div className="space-y-4">
                {data.list.slice(0, 10).map((p, i) => (
                  <Link key={p.name} to={createPageUrl('Transactions')} className="block">
                    <div className="flex items-center justify-between text-sm mb-1.5 gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-5 text-gray-500 text-xs">{i + 1}</span>
                        <span className="truncate font-medium inline-flex items-center gap-1.5"><CategoryGlyph id={p.category} />{p.name}</span>
                      </span>
                      <span className="text-gray-300 shrink-0">{formatMoney(p.cents, sym)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-line overflow-hidden ml-7">
                      <div className="h-full rounded-full" style={{ width: `${(p.cents / max) * 100}%`, background: CATEGORY_META[p.category]?.color || '#14b8a6' }} />
                    </div>
                    <p className="text-[11px] text-gray-500 ml-7 mt-1">{p.visits} visit{p.visits > 1 ? 's' : ''} · last {new Date(p.last + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</p>
                  </Link>
                ))}
              </div>
            </Card>

            <Card>
              <SectionTitle>By category</SectionTitle>
              <div className="flex h-3 rounded-full overflow-hidden mb-4">
                {Object.entries(data.cats).map(([c, v]) => (
                  <div key={c} style={{ width: `${(v / data.total) * 100}%`, background: CATEGORY_META[c]?.color }} />
                ))}
              </div>
              <div className="space-y-2">
                {Object.entries(data.cats).sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                  <div key={c} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: CATEGORY_META[c]?.color }} />{CATEGORY_META[c]?.label || c}</span>
                    <span className="text-gray-300">{formatMoney(v, sym)} · {Math.round((v / data.total) * 100)}%</span>
                  </div>
                ))}
              </div>
            </Card>
          </>
        )}
        </>}
      </div>
    </div>
  );
}
