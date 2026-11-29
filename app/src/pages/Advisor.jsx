import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Lightbulb } from 'lucide-react';
import { useDB } from '@/api/store';
import { getInsights } from '@/components/domain/advisor';
import { Card, PageHeader } from '@/components/ui';

const TONE = {
  warn: 'border-amber-500/30 bg-amber-500/10',
  good: 'border-teal-500/30 bg-teal-500/10',
  tip: 'border-line bg-card',
};

export function InsightCard({ i, compact }) {
  return (
    <div className={`rounded-2xl border p-4 ${TONE[i.tone]}`} data-testid="insight">
      <div className="flex gap-3">
        <span className="text-2xl leading-none">{i.icon}</span>
        <div className="flex-1 min-w-0">
          <p className="font-semibold">{i.title}</p>
          <p className={`text-sm text-gray-300 mt-0.5 ${compact ? 'line-clamp-2' : ''}`}>{i.detail}</p>
          {i.action && !compact && (
            <Link to={i.action.to} className="inline-flex items-center gap-1 text-sm text-accent mt-2">{i.action.label} <ChevronRight className="w-4 h-4" /></Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Advisor() {
  const db = useDB();
  const insights = useMemo(() => getInsights(db), [db]);
  const warn = insights.filter((i) => i.tone === 'warn').length;
  const good = insights.filter((i) => i.tone === 'good').length;

  return (
    <div>
      <PageHeader title="Money advisor" subtitle="Tips from your own spending, updated every day" />
      <div className="px-4 space-y-3">
        <Card className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-teal-500/15 flex items-center justify-center"><Lightbulb className="w-5 h-5 text-teal-400" /></span>
          <p className="text-sm text-gray-300 flex-1">
            {insights.length} {insights.length === 1 ? 'tip' : 'tips'} this week{warn ? ` · ${warn} to watch` : ''}{good ? ` · ${good} going well` : ''}
          </p>
        </Card>
        {insights.map((i) => <InsightCard key={i.id} i={i} />)}
        <p className="text-[11px] text-gray-500 text-center pb-4">Worked out on your phone from your own expenses. Nothing is sent anywhere, and it's free.</p>
      </div>
    </div>
  );
}
