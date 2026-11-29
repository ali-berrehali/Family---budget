import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp, BarChart3 } from 'lucide-react';
import { useDB } from '@/api/store';
import { getCategories, getTransactions, CATEGORY_META } from '@/api/selectors';
import { formatMoney } from '@/components/domain/money';
import { daysInMonth, monthKey, monthLabel, pctChange, shiftMonth, summarizeMonth, trend } from '@/components/domain/reports';
import { Card, Empty, PageHeader, Progress, SectionTitle } from '@/components/ui';
import { CategoryGlyph } from '@/components/icons';

const short = (cents) => {
  const d = cents / 100;
  if (d >= 10000) return `$${Math.round(d / 1000)}k`;
  if (d >= 1000) return `$${(d / 1000).toFixed(1)}k`;
  return `$${Math.round(d)}`;
};

function Donut({ parts, total, label }) {
  const r = 52, c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg viewBox="0 0 140 140" className="w-36 h-36 shrink-0" role="img" aria-label="Spending by category">
      <circle cx="70" cy="70" r={r} fill="none" stroke="rgb(var(--c-line))" strokeWidth="18" />
      {total > 0 && parts.map((p) => {
        const len = (p.value / total) * c;
        const el = (
          <circle key={p.id} cx="70" cy="70" r={r} fill="none" stroke={p.color} strokeWidth="18"
            strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)" />
        );
        offset += len;
        return el;
      })}
      <text x="70" y="66" textAnchor="middle" fill="#9ca3af" fontSize="10">{label}</text>
      <text x="70" y="84" textAnchor="middle" fill="currentColor" fontSize="15" fontWeight="700">{short(total)}</text>
    </svg>
  );
}

function DailyBars({ byDay, avg }) {
  const W = 320, H = 120, padB = 18, padT = 8;
  const max = Math.max(...byDay, avg, 1);
  const bw = W / byDay.length;
  const y = (v) => padT + (H - padB - padT) * (1 - v / max);
  const today = new Date();
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32" role="img" aria-label="Spending per day">
      {[0.5, 1].map((f) => <line key={f} x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} stroke="rgb(var(--c-line))" strokeWidth="1" />)}
      <line x1="0" x2={W} y1={H - padB} y2={H - padB} stroke="rgb(var(--c-line))" />
      {byDay.map((v, i) => (
        <rect key={i} x={i * bw + bw * 0.18} width={bw * 0.64} y={y(v)} height={Math.max(0, H - padB - y(v))} rx="1.5" style={{ fill: v > avg * 1.5 && v > 0 ? '#f59e0b' : 'rgb(var(--t-500))' }} opacity={v ? 1 : 0} />
      ))}
      {avg > 0 && <>
        <line x1="0" x2={W} y1={y(avg)} y2={y(avg)} stroke="#e5e7eb" strokeDasharray="3 3" strokeWidth="1" opacity=".5" />
        <text x={W - 2} y={y(avg) - 3} textAnchor="end" fill="#9ca3af" fontSize="9">avg {short(avg)}</text>
      </>}
      {[1, 8, 15, 22, 29].filter((d) => d <= byDay.length).map((d) => (
        <text key={d} x={(d - 0.5) * bw} y={H - 4} textAnchor="middle" fill="#6b7280" fontSize="9">{d}</text>
      ))}
      <text x="0" y={y(max) + 8} fill="#6b7280" fontSize="9">{short(max)}</text>
      {void today}
    </svg>
  );
}

function TrendBars({ data, selected }) {
  const W = 320, H = 140, padB = 20, padT = 10;
  const max = Math.max(...data.flatMap((d) => [d.income, d.spent]), 1);
  const gw = W / data.length;
  const y = (v) => padT + (H - padB - padT) * (1 - v / max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-36" role="img" aria-label="Income and spending by month">
      {[0.5, 1].map((f) => <line key={f} x1="0" x2={W} y1={y(max * f)} y2={y(max * f)} stroke="rgb(var(--c-line))" />)}
      <text x="0" y={y(max) - 2} fill="#6b7280" fontSize="9">{short(max)}</text>
      {data.map((d, i) => {
        const x = i * gw + gw * 0.16, bw = gw * 0.3;
        const on = d.key === selected;
        return (
          <g key={d.key} opacity={on ? 1 : 0.55}>
            <rect x={x} y={y(d.income)} width={bw} height={H - padB - y(d.income)} rx="2" style={{ fill: 'rgb(var(--t-500))' }} />
            <rect x={x + bw + 2} y={y(d.spent)} width={bw} height={H - padB - y(d.spent)} rx="2" fill="#f43f5e" />
            <text x={i * gw + gw / 2} y={H - 5} textAnchor="middle" fill={on ? '#fff' : '#6b7280'} fontSize="10" fontWeight={on ? 700 : 400}>{monthLabel(d.key, { month: 'short' })}</text>
          </g>
        );
      })}
    </svg>
  );
}

function Delta({ value, goodWhenDown }) {
  if (value === null || !isFinite(value)) return <span className="text-xs text-gray-500">no data last month</span>;
  const up = value > 0;
  const good = goodWhenDown ? !up : up;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`text-xs inline-flex items-center gap-1 ${Math.abs(value) < 0.005 ? 'text-gray-400' : good ? 'text-teal-400' : 'text-rose-400'}`}>
      <Icon className="w-3.5 h-3.5" /> {Math.abs(Math.round(value * 100))}% vs last month
    </span>
  );
}

export default function Reports() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const [key, setKey] = useState(monthKey(new Date()));
  const tx = useMemo(() => getTransactions(db), [db]);
  const cur = useMemo(() => summarizeMonth(tx, key), [tx, key]);
  const prev = useMemo(() => summarizeMonth(tx, shiftMonth(key, -1)), [tx, key]);
  const series = useMemo(() => trend(tx, key, 6), [tx, key]);
  const isCurrent = key === monthKey(new Date());
  const elapsed = isCurrent ? new Date().getDate() : daysInMonth(key);
  const avgPerDay = elapsed ? Math.round(cur.spent / elapsed) : 0;
  const projected = isCurrent ? avgPerDay * daysInMonth(key) : null;

  const cats = Object.entries(cur.byCat).sort((a, b) => b[1] - a[1]).map(([id, value]) => ({
    id, value, color: CATEGORY_META[id]?.color || '#60a5fa', label: CATEGORY_META[id]?.label || id,
  }));
  const budgets = getCategories(db.settings).filter((c) => c.type === 'flex').map((c) => {
    const monthly = Math.round((c.weeklyBudgetCents * 52) / 12 * (elapsed / daysInMonth(key)));
    return { ...c, monthly, spent: cur.byCat[c.id] || 0 };
  });

  return (
    <div>
      <PageHeader title="Monthly Report" subtitle="Where the month went" />
      <div className="px-4 space-y-4">
        <div className="flex items-center justify-between bg-card border border-line rounded-2xl p-1">
          <button onClick={() => setKey(shiftMonth(key, -1))} className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-line" aria-label="Previous month"><ChevronLeft className="w-5 h-5" /></button>
          <p className="font-semibold">{monthLabel(key)}</p>
          <button onClick={() => setKey(shiftMonth(key, 1))} disabled={isCurrent} className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-line disabled:opacity-30" aria-label="Next month"><ChevronRight className="w-5 h-5" /></button>
        </div>

        {cur.count === 0 ? (
          <Card><Empty icon={BarChart3} title="No activity this month" text="Add income and expenses to see your report." /></Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Card className="p-3.5">
                <p className="text-xs text-gray-400">Income</p>
                <p className="text-lg font-bold text-teal-400">{formatMoney(cur.income, sym)}</p>
                <Delta value={pctChange(cur.income, prev.income)} />
              </Card>
              <Card className="p-3.5">
                <p className="text-xs text-gray-400">Spent</p>
                <p className="text-lg font-bold">{formatMoney(cur.spent, sym)}</p>
                <Delta value={pctChange(cur.spent, prev.spent)} goodWhenDown />
              </Card>
              <Card className="p-3.5">
                <p className="text-xs text-gray-400">Net saved</p>
                <p className={`text-lg font-bold ${cur.net >= 0 ? 'text-teal-400' : 'text-rose-400'}`}>{formatMoney(cur.net, sym)}</p>
                <p className="text-xs text-gray-500">{cur.savingsRate !== null ? `${Math.round(cur.savingsRate * 100)}% of income` : 'No income logged'}</p>
              </Card>
              <Card className="p-3.5">
                <p className="text-xs text-gray-400">Per day</p>
                <p className="text-lg font-bold">{formatMoney(avgPerDay, sym)}</p>
                <p className="text-xs text-gray-500">{projected !== null ? `On pace for ${formatMoney(projected, sym)}` : `${cur.count} transactions`}</p>
              </Card>
            </div>

            <Card>
              <SectionTitle>Spending by category</SectionTitle>
              <div className="flex items-center gap-4">
                <Donut parts={cats} total={cur.spent} label="spent" />
                <div className="flex-1 min-w-0 space-y-2">
                  {cats.map((c) => (
                    <div key={c.id} className="flex items-center gap-2 text-sm">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: c.color }} />
                      <span className="flex-1 truncate">{c.label}</span>
                      <span className="text-gray-300 tabular-nums">{Math.round((c.value / cur.spent) * 100)}%</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-4 divide-y divide-line">
                {cats.map((c) => {
                  const before = prev.byCat[c.id] || 0;
                  return (
                    <div key={c.id} className="flex justify-between py-2 text-sm">
                      <span className="inline-flex items-center gap-1.5"><CategoryGlyph id={c.id} />{c.label}</span>
                      <span className="tabular-nums">{formatMoney(c.value, sym)} <span className="text-xs text-gray-500">{before ? `(${c.value >= before ? '+' : '-'}${formatMoney(Math.abs(c.value - before), sym)})` : '(new)'}</span></span>
                    </div>
                  );
                })}
              </div>
            </Card>

            <Card>
              <SectionTitle>Spending per day</SectionTitle>
              <DailyBars byDay={cur.byDay} avg={avgPerDay} />
              <p className="text-xs text-gray-500 mt-1">Orange days are well above your daily average.</p>
            </Card>

            <Card>
              <SectionTitle>Budget check</SectionTitle>
              <p className="text-xs text-gray-400 -mt-2 mb-3">{isCurrent ? `Weekly limits scaled to the ${elapsed} days so far.` : 'Weekly limits scaled to the full month.'}</p>
              <div className="space-y-3">
                {budgets.map((b) => (
                  <div key={b.id}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="inline-flex items-center gap-1.5"><CategoryGlyph id={b.id} />{b.label}</span>
                      <span className={`tabular-nums ${b.monthly && b.spent > b.monthly ? 'text-rose-400' : 'text-gray-300'}`}>{formatMoney(b.spent, sym)} / {formatMoney(b.monthly, sym)}</span>
                    </div>
                    <Progress value={b.monthly ? b.spent / b.monthly : 0} />
                  </div>
                ))}
              </div>
            </Card>

            {cur.merchants.length > 0 && (
              <Card>
                <SectionTitle>Top places</SectionTitle>
                <div className="divide-y divide-line">
                  {cur.merchants.slice(0, 5).map((m, i) => (
                    <div key={m.name} className="flex items-center gap-3 py-2 text-sm">
                      <span className="w-5 text-gray-500 text-xs">{i + 1}</span>
                      <span className="flex-1 truncate">{m.name}</span>
                      <span className="text-xs text-gray-500">{m.count}×</span>
                      <span className="tabular-nums font-medium">{formatMoney(m.cents, sym)}</span>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </>
        )}

        <Card>
          <SectionTitle>Last 6 months</SectionTitle>
          <TrendBars data={series} selected={key} />
          <div className="flex gap-4 text-xs text-gray-400 mt-1">
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-teal-500" /> Income</span>
            <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Spent</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
