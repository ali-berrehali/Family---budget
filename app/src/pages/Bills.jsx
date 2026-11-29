import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Plus, Check, Wallet, Bell, CalendarPlus } from 'lucide-react';
import { downloadICS, getDueReminders, notificationsSupported, requestNotificationPermission, notifyDueBills } from '@/components/domain/reminders';
import { isIOS, isStandalone } from '@/pwa';
import { Expense, Settings, useDB } from '@/api/store';
import { getBills, CATEGORY_META } from '@/api/selectors';
import { formatMoney } from '@/components/domain/money';
import { addPeriod, getWeekEnd, parseISODate, startOfDay } from '@/components/domain/time';
import { Button, Card, Chip, Empty, PageHeader, Toast, Toggle, useToast } from '@/components/ui';
import { createPageUrl, todayISO, toISODate } from '@/utils';
import { BillIcon } from '@/components/icons';

const FREQ = { weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', yearly: 'Yearly' };

export default function Bills() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const [toast, showToast] = useToast();
  const bills = useMemo(() => getBills(db).sort((a, b) => a.nextDueISO.localeCompare(b.nextDueISO)), [db]);
  const weekEnd = toISODate(getWeekEnd(new Date(), db.settings.weekStartsOn));
  const today = todayISO();
  const monthlyTotal = bills.filter((b) => b.isActive).reduce((s, b) => s + b.monthlyCents, 0);
  const thisWeek = bills.filter((b) => b.isActive && b.nextDueISO <= weekEnd);
  const later = bills.filter((b) => !b.isActive || b.nextDueISO > weekEnd);

  function markPaid(bill) {
    const src = Expense.get(bill.id);
    // One payment record per bill per due date, so paying it on two phones before they sync counts once.
    const payId = `${bill.id}~paid~${bill.nextDueISO}`;
    if (!Expense.get(payId)) Expense.create({ id: payId,
      amount: bill.amount, category: src.category, merchant: bill.name, date: today,
      card_last_four: src.card_last_four || '', is_recurring: false, note: `Bill payment (${FREQ[bill.frequency]})`,
    });
    const next = addPeriod(parseISODate(bill.nextDueISO), bill.frequency);
    Expense.update(bill.id, { date: toISODate(next), last_paid_date: today });
    showToast(`${bill.name} paid · next due ${next.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`);
  }

  const lead = db.settings.reminderDays ?? 2;
  const notifOn = !!db.settings.notificationsEnabled && notificationsSupported() && Notification.permission === 'granted';
  const permission = notificationsSupported() ? Notification.permission : 'unsupported';

  async function toggleNotifications(on) {
    if (!on) { Settings.update({ notificationsEnabled: false }); return; }
    const result = await requestNotificationPermission();
    if (result === 'granted') {
      Settings.update({ notificationsEnabled: true });
      const n = await notifyDueBills(getDueReminders(bills, lead), sym);
      showToast(n ? 'Reminders on · sent one now' : 'Reminders on');
    } else {
      Settings.update({ notificationsEnabled: false });
      showToast(result === 'unsupported' ? 'This browser does not support notifications' : 'Notifications are blocked in browser settings');
    }
  }

  function toggleActive(bill) {
    Expense.update(bill.id, { is_active: !bill.isActive });
  }

  const daysUntil = (iso) => Math.round((startOfDay(parseISODate(iso)) - startOfDay(new Date())) / 86400000);

  const BillRow = ({ b }) => {
    const n = daysUntil(b.nextDueISO);
    const dueLabel = n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`;
    return (
      <div className={`py-3 ${b.isActive ? '' : 'opacity-50'}`}>
        <div className="flex items-center gap-3">
          <BillIcon name={b.name} size={46} />
          <Link to={createPageUrl(`AddExpense?id=${b.id}`)} className="flex-1 min-w-0">
            <p className="font-medium truncate">{b.name}</p>
            <p className="text-xs text-gray-400">
              {FREQ[b.frequency]} · {b.isActive ? dueLabel : 'Paused'} · {parseISODate(b.nextDueISO).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </p>
          </Link>
          <p className="font-semibold">{formatMoney(b.amountCents, sym)}</p>
        </div>
        <div className="flex gap-2 mt-2 pl-[52px]">
          {b.isActive && (
            <button onClick={() => markPaid(b)} className="text-xs px-3 py-1.5 rounded-full bg-teal-500/15 text-teal-400 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Mark paid
            </button>
          )}
          <button onClick={() => toggleActive(b)} className="text-xs px-3 py-1.5 rounded-full bg-line text-gray-300">
            {b.isActive ? 'Pause' : 'Resume'}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div>
      <Toast text={toast} />
      <PageHeader
        title="Bills & Recurring"
        back={false}
        right={
          <Link to={createPageUrl('AddExpense?recurring=1&category=bills')} className="w-10 h-10 rounded-full bg-teal-500 flex items-center justify-center" aria-label="Add bill">
            <Plus className="w-5 h-5" />
          </Link>
        }
      />
      <div className="px-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Card>
            <p className="text-xs text-gray-400">Monthly total</p>
            <p className="text-xl font-bold">{formatMoney(monthlyTotal, sym)}</p>
          </Card>
          <Card>
            <p className="text-xs text-gray-400">Due this week</p>
            <p className="text-xl font-bold">{formatMoney(thisWeek.reduce((s, b) => s + b.amountCents, 0), sym)}</p>
          </Card>
        </div>

        {bills.length > 0 && (
          <Card className="space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><Bell className="w-4 h-4 text-teal-400" /> Reminders</h2>
            <div>
              <p className="text-sm text-gray-400 mb-2">Remind me</p>
              <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-4 px-4">
                {[[0, 'Same day'], [1, '1 day before'], [2, '2 days'], [3, '3 days'], [7, '1 week']].map(([v, l]) => (
                  <Chip key={v} active={lead === v} onClick={() => Settings.update({ reminderDays: v })}>{l}</Chip>
                ))}
              </div>
            </div>
            <Toggle checked={notifOn} onChange={toggleNotifications} label="Phone notifications" />
            <p className="text-xs text-gray-500 -mt-1">
              {permission === 'denied'
                ? 'Notifications are blocked. Allow them for this site in your browser settings.'
                : permission === 'unsupported'
                  ? isIOS() && !isStandalone() ? 'On iPhone, add the app to your Home Screen first, then turn this on.' : 'This browser does not support notifications. Use the calendar option below.'
                  : 'Sent when you open the app. For alerts even when the app is closed, add your bills to your calendar.'}
            </p>
            <Button variant="soft" className="w-full flex items-center justify-center gap-2" onClick={() => { downloadICS(bills, lead, sym); showToast('Calendar file ready · open it to add your bills'); }}>
              <CalendarPlus className="w-4 h-4" /> Add bills to my calendar
            </Button>
          </Card>
        )}

        {bills.length === 0 ? (
          <Card>
            <Empty icon={Wallet} title="No bills yet" text="Add rent, subscriptions and utilities so they're set aside automatically."
              action={<Link to={createPageUrl('AddExpense?recurring=1&category=bills')}><Button>Add a bill</Button></Link>} />
          </Card>
        ) : (
          <>
            {thisWeek.length > 0 && (
              <Card>
                <h2 className="font-semibold flex items-center gap-2"><CalendarClock className="w-4 h-4 text-rose-400" /> This week</h2>
                <div className="divide-y divide-line">{thisWeek.map((b) => <BillRow key={b.id} b={b} />)}</div>
              </Card>
            )}
            {later.length > 0 && (
              <Card>
                <h2 className="font-semibold">Coming up</h2>
                <div className="divide-y divide-line">{later.map((b) => <BillRow key={b.id} b={b} />)}</div>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}
