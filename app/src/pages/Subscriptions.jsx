import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Repeat, ExternalLink, Check, X, AlertTriangle, CalendarPlus, EyeOff } from 'lucide-react';
import { Expense, Settings, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { cancelHelpUrl, findSubscriptions } from '@/components/domain/subscriptions';
import { Card, Empty, PageHeader, SectionTitle, Toast, useToast } from '@/components/ui';
import { toCents } from '@/utils';

const FREQ = { weekly: 'week', biweekly: '2 weeks', monthly: 'month', yearly: 'year' };

export default function Subscriptions() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const review = db.settings.subscriptionReview || {};
  const subs = useMemo(() => findSubscriptions(db, review), [db, review]);
  const [openKey, setOpenKey] = useState(null);
  const [toast, showToast] = useToast();

  const active = subs.filter((s) => s.status !== 'cancel');
  const monthly = active.reduce((a, s) => a + s.monthly, 0);
  const flagged = active.filter((s) => s.flags.length);

  function mark(s, status) {
    Settings.update({ subscriptionReview: { ...review, [s.key]: { status, at: new Date().toISOString() } } });
    if (status === 'cancel' && s.source === 'bill') Expense.update(s.expenseId, { is_active: false });
    showToast(status === 'keep' ? 'Marked as used' : status === 'cancel' ? 'Marked as cancelled' : 'Hidden');
    setOpenKey(null);
  }

  function trackAsBill(s) {
    Expense.create({ amount: s.amount, category: 'bills', merchant: s.name, date: s.lastDate, is_recurring: true, recurring_frequency: s.frequency, note: 'Added from Subscriptions' });
    showToast('Added to your bills');
  }

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Subscriptions" subtitle="Find the ones you forgot about" />
      <div className="px-4 space-y-4">
        <div className="rounded-3xl p-5 bg-gradient-to-br from-teal-500 to-teal-700">
          <p className="text-sm text-teal-50/90">You pay for subscriptions</p>
          <p className="text-4xl font-bold mt-1">{formatMoney(toCents(monthly), sym)}<span className="text-base font-normal"> / month</span></p>
          <p className="text-sm text-teal-50 mt-1">That's {formatMoney(toCents(monthly * 12), sym)} a year across {active.length} {active.length === 1 ? 'service' : 'services'}.</p>
        </div>

        {flagged.length > 0 && (
          <div className="rounded-2xl p-4 bg-amber-500/10 border border-amber-500/30 flex gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <p className="text-sm text-gray-200">{flagged.length} to check. Cancelling ones you don't use could save up to <b>{formatMoney(toCents(flagged.reduce((a, s) => a + s.yearly, 0)), sym)}</b> a year.</p>
          </div>
        )}

        {subs.length === 0 ? (
          <Card><Empty icon={Repeat} title="No subscriptions found" text="As you add expenses, we look for charges that repeat every week, month or year." /></Card>
        ) : (
          <Card>
            <SectionTitle>Your subscriptions</SectionTitle>
            <div className="space-y-2 -mt-1">
              {subs.map((s) => {
                const open = openKey === s.key;
                const cancelled = s.status === 'cancel';
                return (
                  <div key={s.key} className={`rounded-xl border border-line bg-primary ${cancelled ? 'opacity-50' : ''}`} data-testid="sub">
                    <button onClick={() => setOpenKey(open ? null : s.key)} className="w-full flex items-center gap-3 p-3 text-left">
                      <span className="w-10 h-10 rounded-xl bg-teal-500/15 flex items-center justify-center text-teal-300 font-bold">{s.name[0]?.toUpperCase()}</span>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium truncate">{s.name} {cancelled && <span className="text-xs text-gray-400">(cancelled)</span>}</p>
                        <p className="text-xs text-gray-400 capitalize">{s.kind}{s.source === 'detected' ? ` · found ${s.count} charges` : ' · bill'}</p>
                        {!cancelled && s.flags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">{s.flags.map((f) => <span key={f} className="text-[10px] rounded-full px-2 py-0.5 bg-amber-500/15 text-amber-300">{f}</span>)}</div>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="font-semibold">{formatMoney(toCents(s.amount), sym)}</p>
                        <p className="text-[11px] text-gray-500">per {FREQ[s.frequency] || 'month'}</p>
                      </div>
                    </button>
                    {open && (
                      <div className="px-3 pb-3 space-y-2">
                        {s.previousAmount && s.amount > s.previousAmount * 1.05 && (
                          <p className="text-xs text-amber-300">Went from {formatMoney(toCents(s.previousAmount), sym)} to {formatMoney(toCents(s.amount), sym)}.</p>
                        )}
                        <p className="text-xs text-gray-400">Last charge {s.lastDate}. Costs {formatMoney(toCents(s.yearly), sym)} a year.</p>
                        <div className="grid grid-cols-2 gap-2">
                          <button onClick={() => mark(s, 'keep')} className="flex items-center justify-center gap-1.5 rounded-lg bg-line py-2 text-sm"><Check className="w-4 h-4 text-teal-400" /> I use it</button>
                          <button onClick={() => mark(s, 'cancel')} className="flex items-center justify-center gap-1.5 rounded-lg bg-rose-500/15 text-rose-300 py-2 text-sm"><X className="w-4 h-4" /> I cancelled it</button>
                        </div>
                        <a href={cancelHelpUrl(s.name)} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-1.5 rounded-lg bg-line py-2 text-sm"><ExternalLink className="w-4 h-4" /> How to cancel {s.name}</a>
                        <div className="flex gap-2">
                          {s.source === 'detected' && <button onClick={() => trackAsBill(s)} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-line py-2 text-xs"><CalendarPlus className="w-3.5 h-3.5" /> Track as a bill</button>}
                          <button onClick={() => mark(s, 'dismiss')} className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-line py-2 text-xs text-gray-400"><EyeOff className="w-3.5 h-3.5" /> Not a subscription</button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}
        <p className="text-[11px] text-gray-500 text-center pb-4">Found from your bills and from charges that repeat at the same store for about the same amount. Everything stays on your phone.</p>
      </div>
    </div>
  );
}
