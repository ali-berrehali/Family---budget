// Finds subscriptions and repeating charges, and flags the ones worth a second look.
import { CATEGORY_META } from '@/api/selectors';
import { monthlyEquivalent } from './time';

const KNOWN = [
  ['streaming', /netflix|hulu|disney|hbo|\bmax\b|paramount|peacock|apple tv|youtube|crunchyroll|espn|sling|fubo|discovery|starz|showtime|amc\+/i],
  ['music', /spotify|apple music|pandora|tidal|sirius|audible|deezer|amazon music/i],
  ['apps & cloud', /icloud|google one|dropbox|adobe|microsoft 365|office 365|canva|chatgpt|openai|notion|duolingo|grammarly|nordvpn|expressvpn|1password|lastpass/i],
  ['gaming', /xbox|playstation|psn|nintendo|game pass|steam|ea play/i],
  ['fitness', /gym|planet fitness|la fitness|peloton|equinox|crunch|orangetheory|anytime fitness|ymca|strava|fitbit/i],
  ['shopping', /amazon prime|prime membership|walmart\+|costco membership|instacart\+|doordash|dashpass|uber one|grubhub\+|chewy/i],
  ['news', /new york times|nytimes|wsj|washington post|news|magazine|medium/i],
];

export function subscriptionKind(name = '') {
  for (const [kind, re] of KNOWN) if (re.test(name)) return kind;
  return null;
}

const norm = (s = '') => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const DAY = 86400000;

function frequencyFromGap(days) {
  if (days >= 5 && days <= 9) return 'weekly';
  if (days >= 12 && days <= 17) return 'biweekly';
  if (days >= 25 && days <= 35) return 'monthly';
  if (days >= 340 && days <= 390) return 'yearly';
  return null;
}

// review: settings.subscriptionReview = { [key]: { status: 'keep' | 'cancel' | 'dismiss', at: ISO } }
export function findSubscriptions(db, review = {}, now = new Date()) {
  const out = [];
  const billKeys = new Set();

  // 1) Bills already tracked as recurring that look like subscriptions.
  for (const e of db.Expense || []) {
    if (!e.is_recurring) continue;
    const name = e.merchant || CATEGORY_META[e.category]?.label || 'Bill';
    billKeys.add(norm(name)); // payments for tracked bills are not "new" subscriptions
    if (e.is_active === false) continue;
    const kind = subscriptionKind(name);
    if (!kind) continue;
    const key = 'bill:' + e.id;
    out.push({ key, source: 'bill', expenseId: e.id, name, kind, amount: e.amount, frequency: e.recurring_frequency || 'monthly', lastDate: e.last_paid_date || e.date, count: null });
  }

  // 2) Repeating charges in everyday spending (same store, similar amount, regular gaps).
  const groups = new Map();
  for (const e of db.Expense || []) {
    if (e.is_recurring || !e.merchant || !(e.amount > 0)) continue;
    const k = norm(e.merchant);
    if (!k || billKeys.has(k)) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    const kind = subscriptionKind(list[0].merchant);
    const flexible = ['groceries', 'gas'].includes(list[0].category);
    if (flexible && !kind) continue;
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const amounts = sorted.map((e) => e.amount);
    const mid = median(amounts);
    if (!amounts.every((a) => Math.abs(a - mid) <= Math.max(1, mid * 0.15))) continue;
    const gaps = sorted.slice(1).map((e, i) => (new Date(e.date) - new Date(sorted[i].date)) / DAY);
    const freq = frequencyFromGap(median(gaps));
    if (!freq) continue;
    if (!kind && list.length < 3) continue; // unknown stores need 3 matching charges
    const last = sorted[sorted.length - 1];
    const gap = median(gaps);
    if ((now - new Date(last.date)) / DAY > gap * 1.8) continue; // stopped already
    out.push({
      key: 'auto:' + k, source: 'detected', name: last.merchant, kind: kind || 'repeating charge', amount: last.amount,
      previousAmount: [...sorted].reverse().find((e) => Math.abs(e.amount - last.amount) > 0.009)?.amount ?? null,
      frequency: freq, lastDate: last.date, count: sorted.length, category: last.category,
    });
  }

  // Flags.
  const byKind = {};
  out.forEach((s) => { byKind[s.kind] = (byKind[s.kind] || 0) + 1; });
  for (const s of out) {
    s.monthly = monthlyEquivalent(s.amount, s.frequency);
    s.yearly = s.monthly * 12;
    const r = review[s.key];
    s.status = r?.status || 'new';
    s.flags = [];
    if (!r || (r.status === 'keep' && now - new Date(r.at) > 90 * DAY)) s.flags.push('Still using it?');
    if (s.previousAmount && s.amount > s.previousAmount * 1.05) s.flags.push('Price went up');
    if (byKind[s.kind] >= 2 && s.kind !== 'repeating charge') s.flags.push(`${byKind[s.kind]} ${s.kind} services`);
  }
  return out.filter((s) => s.status !== 'dismiss').sort((a, b) => b.flags.length - a.flags.length || b.monthly - a.monthly);
}

export const cancelHelpUrl = (name) => `https://www.google.com/search?q=${encodeURIComponent(`how to cancel ${name} subscription`)}`;
