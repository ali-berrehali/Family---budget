// Bill reminders: which bills need attention, browser notifications, and calendar (.ics) export.
import { parseISODate, startOfDay } from './time';
import { formatMoney } from './money';

export function daysUntil(iso, now = new Date()) {
  return Math.round((startOfDay(parseISODate(iso)) - startOfDay(now)) / 86400000);
}

// Active bills due within `leadDays` (including today).
export function getDueReminders(bills, leadDays, now = new Date()) {
  return bills
    .filter((b) => b.isActive)
    .map((b) => ({ ...b, days: daysUntil(b.nextDueISO, now) }))
    .filter((b) => b.days >= 0 && b.days <= leadDays)
    .sort((a, b) => a.days - b.days || b.amountCents - a.amountCents);
}

export function dueLabel(days) {
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

const SENT_KEY = 'family_budget_notified_v1';
function readSent() {
  try { return JSON.parse(localStorage.getItem(SENT_KEY)) || {}; } catch { return {}; }
}
function writeSent(map) {
  try { localStorage.setItem(SENT_KEY, JSON.stringify(map)); } catch {}
}

export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function requestNotificationPermission() {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted' || Notification.permission === 'denied') return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return 'denied'; }
}

async function show(title, options) {
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    if (reg) { await reg.showNotification(title, options); return true; }
  } catch {}
  try { new Notification(title, options); return true; } catch { return false; }
}

// Shows one notification per bill per due date, at most once.
export async function notifyDueBills(reminders, symbol = '$') {
  if (!notificationsSupported() || Notification.permission !== 'granted' || reminders.length === 0) return 0;
  const sent = readSent();
  const fresh = reminders.filter((b) => !sent[`${b.id}|${b.nextDueISO}`]);
  if (fresh.length === 0) return 0;
  const body = fresh.slice(0, 4).map((b) => `${b.name} ${formatMoney(b.amountCents, symbol)} · ${dueLabel(b.days).toLowerCase()}`).join('\n');
  const total = fresh.reduce((s, b) => s + b.amountCents, 0);
  const title = fresh.length === 1 ? `${fresh[0].name} is ${dueLabel(fresh[0].days).toLowerCase()}` : `${fresh.length} bills coming up · ${formatMoney(total, symbol)}`;
  const ok = await show(title, { body, icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: 'bill-reminders', data: { url: './#/bills' } });
  if (!ok) return 0;
  // Keep the map small: drop entries for due dates in the past.
  const today = new Date().toISOString().slice(0, 10);
  const next = Object.fromEntries(Object.entries(sent).filter(([k]) => k.split('|')[1] >= today));
  fresh.forEach((b) => { next[`${b.id}|${b.nextDueISO}`] = Date.now(); });
  writeSent(next);
  return fresh.length;
}

// ---------- Calendar export ----------
const RRULE = { weekly: 'FREQ=WEEKLY', biweekly: 'FREQ=WEEKLY;INTERVAL=2', monthly: 'FREQ=MONTHLY', yearly: 'FREQ=YEARLY' };
const esc = (s) => String(s).replace(/[\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
const ymd = (iso) => iso.replace(/-/g, '');

function addOneDay(iso) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function triggerFor(leadDays) {
  const h = leadDays * 24 - 9; // hours before midnight of the due date; 9 AM on the reminder day
  return h >= 0 ? `TRIGGER:-PT${h}H` : `TRIGGER:PT${-h}H`;
}

export function buildICS(bills, leadDays = 1, symbol = '$') {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Family Budget//Bill Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Family Budget bills'];
  for (const b of bills.filter((x) => x.isActive)) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${b.id}@family-budget`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(b.nextDueISO)}`,
      `DTEND;VALUE=DATE:${addOneDay(b.nextDueISO)}`,
      `RRULE:${RRULE[b.frequency] || RRULE.monthly}`,
      `SUMMARY:${esc(`Pay ${b.name} (${formatMoney(b.amountCents, symbol)})`)}`,
      `DESCRIPTION:${esc(`${b.name} bill of ${formatMoney(b.amountCents, symbol)} is due. Tracked in Family Budget.`)}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${esc(`${b.name} is due ${leadDays === 0 ? 'today' : leadDays === 1 ? 'tomorrow' : `in ${leadDays} days`}`)}`,
      // All-day event starts at midnight; fire at 9 AM on the reminder day.
      triggerFor(leadDays),
      'END:VALARM',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadICS(bills, leadDays, symbol, filename = 'family-budget-bills.ics') {
  const blob = new Blob([buildICS(bills, leadDays, symbol)], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
