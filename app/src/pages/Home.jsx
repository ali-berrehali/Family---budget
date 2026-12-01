import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, BarChart3, Cloud, CloudOff, Settings as SettingsIcon, ArrowUpRight, ArrowDownRight, CalendarClock, ShieldCheck, AlertTriangle, PiggyBank, Landmark, Receipt, ChevronRight, Building2, Camera, MapPin, ScanLine, Repeat, Trophy, Split, Palette, Sun, Moon, Lightbulb, HelpCircle, MinusCircle, PlusCircle, History, Users, ShoppingBag, Ticket, Gift } from 'lucide-react';
import { useDB } from '@/api/store';
import { getAvailableBalanceCents, getBills, getCategories, getTransactions, CATEGORY_META } from '@/api/selectors';
import { buildHomeViewModel } from '@/components/domain/homeViewModel';
import { getDueReminders, dueLabel } from '@/components/domain/reminders';
import { formatMoney } from '@/components/domain/money';
import { Card, Progress, SectionTitle, Sheet } from '@/components/ui';
import DesignPicker from '@/components/DesignPicker';
import { findSubscriptions } from '@/components/domain/subscriptions';
import { usePrefs } from '@/device/prefs';
import { getInsights } from '@/components/domain/advisor';
import { InsightCard } from './Advisor';
import { createPageUrl, todayISO } from '@/utils';
import { useSyncStatus } from '@/sync/sync';
import { BillIcon, CategoryIcon, IconTile } from '@/components/icons';
import { MARKET_ENABLED } from '@/market/config';
import { HomeMarketSection } from '@/market/ui';

export default function Home() {
  const db = useDB();
  const hasIncome = (db.Income || []).length > 0;
  const started = useMemo(() => {
    const steps = [
      { n: 1, label: 'Add your paycheck', to: '/addincome', done: hasIncome },
      { n: 2, label: 'Add your monthly bills', to: '/addexpense?recurring=1', done: (db.Expense || []).some((e) => e.is_recurring) },
      { n: 3, label: 'Log something you bought', to: '/quickadd', done: (db.Expense || []).some((e) => !e.is_recurring) },
    ];
    return { steps, done: steps.every((x) => x.done) };
  }, [db, hasIncome]);
  const sync = useSyncStatus();
  const [lookOpen, setLookOpen] = useState(false);
  const vm = useMemo(() => {
    const settings = db.settings;
    return buildHomeViewModel({
      currencySymbol: settings.currencySymbol,
      nowISO: todayISO(),
      bills: getBills(db),
      transactions: getTransactions(db),
      categories: getCategories(settings),
      account: { availableBalanceCents: getAvailableBalanceCents(db) },
      settings,
    });
  }, [db]);

  const reminders = useMemo(() => getDueReminders(getBills(db), db.settings.reminderDays ?? 2), [db]);

  const prefs = usePrefs();
  const topTip = useMemo(() => getInsights(db).find((i) => i.id !== 'quiet' && !i.id.startsWith('bills-soon')), [db]);
  const subsToCheck = useMemo(() => findSubscriptions(db, db.settings.subscriptionReview || {}).filter((x) => x.status !== 'cancel' && x.flags.length).length, [db]);
  const quick = [
    { label: 'Scan receipt', icon: ScanLine, to: '/scanreceipt', tint: 'teal' },
    { label: 'Add expense', icon: MinusCircle, to: '/quickadd', tint: 'rose' },
    { label: 'Add income', icon: PlusCircle, to: '/addincome', tint: 'emerald' },
    { label: 'Bills', icon: CalendarClock, to: createPageUrl('Bills'), tint: 'sky' },
  ];
  const sections = [
    { title: 'Plan & save', items: [
      { label: 'Budget', icon: PiggyBank, to: createPageUrl('Budget'), tint: 'emerald' },
      { label: 'Goals', icon: Trophy, to: '/goals', tint: 'amber' },
      { label: 'Subscriptions', icon: Repeat, to: '/subscriptions', tint: 'violet', badge: subsToCheck },
      { label: 'Advisor', icon: Lightbulb, to: '/advisor', tint: 'lime' },
      { label: 'Reports', icon: BarChart3, to: createPageUrl('Reports'), tint: 'blue' },
      { label: 'History', icon: History, to: createPageUrl('Transactions'), tint: 'slate' },
    ] },
    { title: 'Family & home', items: [
      { label: 'Find a home', icon: Building2, to: '/locationinsights?tab=rentals', tint: 'indigo' },
      { label: 'Where I spend', icon: MapPin, to: '/locationinsights', tint: 'pink' },
      { label: 'Split costs', icon: Split, to: '/split', tint: 'orange' },
      { label: 'Share budget', icon: Users, to: '/familysync', tint: 'sky' },
      { label: 'Accounts', icon: Landmark, to: createPageUrl('BankAccounts'), tint: 'teal' },
      { label: 'Reminders', icon: BellRing, to: createPageUrl('Bills'), tint: 'rose' },
    ] },
    ...(MARKET_ENABLED ? [{ title: 'Shop & save', items: [
      { label: 'Family Market', icon: ShoppingBag, to: '/market', tint: 'amber' },
      { label: 'Coupons', icon: Ticket, to: '/market?c=coupons', tint: 'orange' },
      { label: 'Rewards', icon: Gift, to: '/market?c=rewards', tint: 'lime' },
    ] }] : []),
  ];

  return (
    <div className="px-4 pt-6 space-y-5">
      <header className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">{vm.headerTitle}</h1>
          <p className="text-sm text-gray-400">{vm.headerDate}</p>
        </div>
        <div className="flex gap-2">
        {sync.connected && (
          <Link to="/familysync" className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center" aria-label={`Family sharing: ${sync.phase}`}>
            {sync.phase === 'offline' || sync.phase === 'error' ? <CloudOff className="w-5 h-5 text-amber-400" /> : <Cloud className={`w-5 h-5 text-teal-400 ${sync.phase === 'syncing' ? 'animate-pulse' : ''}`} />}
          </Link>
        )}
        <Link to="/guide" className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center" aria-label="Visual guide">
          <HelpCircle className="w-5 h-5 text-gray-300" />
        </Link>
        <button onClick={() => setLookOpen(true)} className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center" aria-label="Change design" data-testid="design-button">
          <Palette className="w-5 h-5 text-gray-300" />
        </button>
        <Link to={createPageUrl('AccountSettings')} className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center" aria-label="Settings">
          <SettingsIcon className="w-5 h-5 text-gray-300" />
        </Link>
        </div>
      </header>

      {/* Weekly balance */}
      <div className="hero-card rounded-3xl p-5 bg-gradient-to-br from-teal-500 to-teal-700 shadow-lg shadow-teal-900/40">
        <p className="text-sm text-teal-50/90">{vm.weeklyBalance.label}</p>
        <p data-testid="balance" className="text-4xl font-bold mt-1 tracking-tight">{vm.weeklyBalance.balanceText}</p>
        <div className="grid grid-cols-2 gap-3 mt-4">
          <div className="min-w-0 bg-white/15 rounded-xl px-3 py-2">
            <p className="text-[11px] text-teal-50/80 flex items-center gap-1"><ArrowUpRight className="w-3.5 h-3.5" /> Weekly Income</p>
            <p className="font-semibold truncate">{vm.weeklyBalance.incomeText.replace('Weekly Income: ', '')}</p>
          </div>
          <div className="min-w-0 bg-white/15 rounded-xl px-3 py-2">
            <p className="text-[11px] text-teal-50/80 flex items-center gap-1"><ArrowDownRight className="w-3.5 h-3.5" /> Spent</p>
            <p className="font-semibold truncate">{vm.weeklyBalance.spentText.replace('Spent: ', '')}</p>
          </div>
        </div>
        <p className="text-sm mt-3 text-teal-50">{vm.weeklyBalance.message}</p>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-4 gap-2" data-testid="shortcuts">
        {quick.map((q) => (
          <Link key={q.label} to={q.to} className="flex flex-col items-center gap-2 group">
            <IconTile icon={q.icon} tint={q.tint} size={64} className="transition group-active:scale-95" />
            <span className="text-xs font-medium text-gray-200 text-center leading-tight">{q.label}</span>
          </Link>
        ))}
      </div>

      {sections.map((sec) => (
        <section key={sec.title} aria-label={sec.title}>
          <p className="text-xs uppercase tracking-wide text-gray-400 mb-2 px-1">{sec.title}</p>
          <div className="grid grid-cols-3 gap-2">
            {sec.items.map((it) => (
              <Link key={it.label} to={it.to} className="relative flex flex-col items-start gap-2 rounded-2xl bg-card border border-line p-3 active:scale-[.98] transition">
                <IconTile icon={it.icon} tint={it.tint} size={46} />
                <span className="text-[13px] font-medium leading-tight text-gray-100">{it.label}</span>
                {it.badge > 0 && <span className="absolute -top-1.5 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-[10px] font-bold text-black flex items-center justify-center">{it.badge}</span>}
              </Link>
            ))}
          </div>
        </section>
      ))}

      {/* Market deals on Home (Phase 10): the engine's top live deals, surfaced here
          only, with a "See all" link to #/market. Honest empty state when there are
          no offers — never fake ones. */}
      {MARKET_ENABLED && <HomeMarketSection />}

      {!started.done && (
        <Card data-testid="get-started">
          <p className="font-semibold">Get your budget going</p>
          <p className="text-sm text-gray-400 mt-0.5">Add these and your weekly numbers fill in.</p>
          <div className="mt-3 space-y-2">
            {started.steps.map((st) => (
              <Link key={st.label} to={st.to} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 border ${st.done ? 'border-line opacity-60' : 'border-accent/40 bg-accent/10'}`}>
                <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${st.done ? 'bg-teal-500 text-white' : 'border border-accent text-accent'}`}>{st.done ? '✓' : st.n}</span>
                <span className={`flex-1 text-sm ${st.done ? 'line-through' : 'font-medium'}`}>{st.label}</span>
                {!st.done && <ChevronRight className="w-4 h-4 text-accent" />}
              </Link>
            ))}
          </div>
        </Card>
      )}

      {topTip && started.done && (
        <Link to="/advisor" className="block" data-testid="tip-card">
          <div className="flex items-center justify-between mb-1.5 px-1">
            <p className="text-xs uppercase tracking-wide text-gray-400">Tip of the week</p>
            <span className="text-xs text-accent flex items-center">All tips <ChevronRight className="w-3.5 h-3.5" /></span>
          </div>
          <InsightCard i={topTip} compact />
        </Link>
      )}

      {reminders.length > 0 && (
        <Link to={createPageUrl('Bills')} className="flex items-start gap-3 rounded-2xl p-4 bg-amber-500/10 border border-amber-500/30">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0"><BellRing className="w-5 h-5 text-amber-400" /></div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">
              {reminders.length === 1 ? `${reminders[0].name} ${dueLabel(reminders[0].days).toLowerCase()}` : `${reminders.length} bills due soon`}
            </p>
            <p className="text-sm text-gray-300 truncate">
              {reminders.slice(0, 3).map((b) => `${b.name} ${formatMoney(b.amountCents, db.settings.currencySymbol)}${reminders.length > 1 ? ` (${b.days === 0 ? 'today' : b.days === 1 ? 'tomorrow' : `${b.days}d`})` : ''}`).join(' · ')}
            </p>
          </div>
          <ChevronRight className="w-5 h-5 text-gray-500 self-center" />
        </Link>
      )}

      {/* Safe to spend */}
      {hasIncome && <Card>
        <div className="flex items-start gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${vm.safeToSpend.ok ? 'bg-teal-500/15' : 'bg-amber-500/15'}`}>
            {vm.safeToSpend.ok ? <ShieldCheck className="w-5 h-5 text-teal-400" /> : <AlertTriangle className="w-5 h-5 text-amber-400" />}
          </div>
          <div className="flex-1">
            <p className="text-sm text-gray-400">{vm.safeToSpend.title}</p>
            <p className="text-2xl font-bold">{vm.safeToSpend.amountText}</p>
            <p className={`text-sm ${vm.safeToSpend.ok ? 'text-teal-400' : 'text-amber-400'}`}>{vm.safeToSpend.statusText}</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-gray-400">Per day</p>
            <p className="font-semibold">{vm.safeToSpend.perDayText}</p>
            <p className="text-xs text-gray-500">{vm.safeToSpend.daysRemaining} day{vm.safeToSpend.daysRemaining === 1 ? '' : 's'} left</p>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-3">After this week's bills, your savings goal and safety buffer.</p>
      </Card>}

      {/* Bills */}
      <Card>
        <SectionTitle action={<Link to={createPageUrl('Bills')} className="text-sm text-teal-400 flex items-center">All <ChevronRight className="w-4 h-4" /></Link>}>
          {vm.billsRecurring.title}
        </SectionTitle>
        {vm.billsRecurring.items.length === 0 ? (
          <p className="text-sm text-gray-400">No bills due the rest of this week.</p>
        ) : (
          <div className="space-y-3">
            {vm.billsRecurring.items.map((b) => (
              <div key={b.id} className="flex items-center gap-3">
                <BillIcon name={b.name} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{b.name}</p>
                  <p className="text-xs text-gray-400">{b.dueText}</p>
                </div>
                <p className="font-semibold">{b.amountText}</p>
              </div>
            ))}
            <div className="flex justify-between text-sm pt-2 border-t border-line">
              <span className="text-gray-400">Due this week</span>
              <span className="font-semibold">{vm.billsRecurring.totalUpcomingText}</span>
            </div>
          </div>
        )}
      </Card>

      {/* Expense tracker */}
      <Card>
        <SectionTitle action={<Link to={createPageUrl('Budget')} className="text-sm text-teal-400 flex items-center">Budgets <ChevronRight className="w-4 h-4" /></Link>}>
          {vm.expenseTracker.title}
        </SectionTitle>
        <div className="space-y-4">
          {vm.expenseTracker.rows.map((r) => (
            <div key={r.id} className="flex items-center gap-3">
              <CategoryIcon id={r.id} />
              <div className="flex-1 min-w-0">
                <div className="flex justify-between text-sm mb-1.5">
                  <span className="font-medium">{r.label}</span>
                  <span className="text-gray-300">{r.leftText ?? r.spentText}</span>
                </div>
                {r.usagePct !== undefined && <Progress value={r.usagePct} />}
                {r.subText && <p className="text-xs text-gray-500 mt-1">{r.subText}</p>}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Recent activity */}
      <Card>
        <SectionTitle action={<Link to={createPageUrl('Transactions')} className="text-sm text-teal-400 flex items-center">See all <ChevronRight className="w-4 h-4" /></Link>}>
          {vm.recentActivity.title}
        </SectionTitle>
        {vm.recentActivity.items.length === 0 ? (
          <p className="text-sm text-gray-400">No activity yet. Tap + to add your first expense.</p>
        ) : (
          <div className="divide-y divide-line">
            {vm.recentActivity.items.map((t) => (
              <TxRow key={t.id} t={t} />
            ))}
          </div>
        )}
      </Card>
      <Sheet open={lookOpen} onClose={() => setLookOpen(false)} title="App design">
        <DesignPicker />
        <p className="text-xs text-gray-500 mt-3">Saved on this phone only. Every design has the same features.</p>
      </Sheet>
    </div>
  );
}

export function TxRow({ t }) {
  const to = t.kind === 'income' ? createPageUrl(`AddIncome?id=${t.id}`) : createPageUrl(`AddExpense?id=${t.id}`);
  const meta = CATEGORY_META[t.categoryId];
  return (
    <Link to={to} className="flex items-center gap-3 py-3">
      {t.categoryId === 'bills' ? <BillIcon name={t.merchant} /> : <CategoryIcon id={t.positive ? 'income' : t.categoryId} />}
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate">{t.merchant}</p>
        <p className="text-xs text-gray-400">{t.dateText}{meta ? ` · ${meta.label}` : t.positive ? ' · Income' : ''}</p>
      </div>
      <p className={`font-semibold ${t.positive ? 'text-teal-400' : ''}`}>{t.positive ? '+' : ''}{t.amountText}</p>
    </Link>
  );
}
