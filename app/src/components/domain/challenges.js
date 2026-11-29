import { kidBalance } from '@/api/store';
// Savings challenges (checked automatically from your expenses) and badges for kids.

const DAY = 86400000;
const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (isoDate) => new Date(isoDate + 'T12:00:00');
const addDays = (isoDate, n) => iso(new Date(at(isoDate).getTime() + n * DAY));
const daysBetween = (a, b) => Math.floor((at(b) - at(a)) / DAY);

const COFFEE = /starbucks|dunkin|coffee|caf[eé]|peet|dutch bros|tim hortons|espresso/i;
const TAKEOUT = /chipotle|mcdonald|doordash|uber ?eats|grubhub|pizza|taco bell|wendy|burger|subway|chick-?fil-?a|panera|kfc|popeyes|domino|sonic|five guys|panda express|postmates/i;

function spendIn(db, from, to, test) {
  return (db.Expense || []).filter((e) => !e.is_recurring && e.date >= from && e.date <= to && test(e));
}
const sum = (list) => list.reduce((a, e) => a + (e.amount || 0), 0);

function nextWeekend(todayISO) {
  const dow = at(todayISO).getDay(); // 0 Sun .. 6 Sat
  if (dow === 6) return todayISO;
  if (dow === 0) return addDays(todayISO, -1);
  return addDays(todayISO, 6 - dow);
}
const isWeekend = (e) => { const d = at(e.date).getDay(); return d === 0 || d === 6; };

export const CHALLENGES = [
  {
    type: 'coffee', name: 'Skip the coffee shop', days: 14, icon: '☕',
    desc: 'Two weeks with no coffee-shop purchases. Make it at home.',
    match: (e) => COFFEE.test(e.merchant || ''),
    estimate: (db, start) => sum(spendIn(db, addDays(start, -28), addDays(start, -1), (e) => COFFEE.test(e.merchant || ''))) / 2,
  },
  {
    type: 'takeout', name: 'Takeout-free week', days: 7, icon: '🥡',
    desc: 'Seven days of cooking at home. No fast food or delivery.',
    match: (e) => TAKEOUT.test(e.merchant || ''),
    estimate: (db, start) => sum(spendIn(db, addDays(start, -28), addDays(start, -1), (e) => TAKEOUT.test(e.merchant || ''))) / 4,
  },
  {
    type: 'weekend', name: 'No-spend weekend', days: 2, icon: '🏡',
    desc: 'Nothing in the "Other" category all Saturday and Sunday.',
    start: (today) => nextWeekend(today),
    match: (e) => e.category === 'other',
    estimate: (db, start) => sum(spendIn(db, addDays(start, -28), addDays(start, -1), (e) => e.category === 'other' && isWeekend(e))) / 4,
  },
  {
    type: 'grocery', name: 'Grocery budget week', days: 7, icon: '🛒',
    desc: 'Keep groceries under your weekly grocery budget for 7 days.',
    limit: (db) => db.settings.categoryBudgets?.groceries || 200,
    match: (e) => e.category === 'groceries',
  },
  {
    type: 'week52', name: '52-week savings', days: 364, icon: '🐷', manual: true,
    desc: 'Save $1 the first week, $2 the second, and so on. $1,378 by the end.',
  },
];

export const challengeMeta = (type) => CHALLENGES.find((c) => c.type === type);

// Evaluate one started challenge: { status: 'upcoming'|'active'|'won'|'lost', progress 0..1, note, saved }
export function evaluateChallenge(db, ch, today) {
  const meta = challengeMeta(ch.type);
  if (!meta) return null;
  const end = addDays(ch.start, meta.days - 1);
  const elapsed = Math.max(0, Math.min(meta.days, daysBetween(ch.start, today) + 1));
  const base = { meta, end, progress: elapsed / meta.days, daysLeft: Math.max(0, meta.days - elapsed) };

  if (meta.manual) {
    const weeks = (ch.checkins || []).length;
    const saved = (weeks * (weeks + 1)) / 2;
    const dueWeek = Math.min(52, Math.floor(Math.max(0, daysBetween(ch.start, today)) / 7) + 1);
    return {
      ...base, status: weeks >= 52 ? 'won' : 'active', progress: weeks / 52, saved, weeks, dueWeek, nextAmount: weeks + 1,
      note: weeks >= 52 ? 'You did it!' : weeks < dueWeek ? `Week ${weeks + 1}: put away $${weeks + 1}` : `Up to date. $${weeks + 1} next week`,
    };
  }
  if (today < ch.start) return { ...base, status: 'upcoming', progress: 0, note: ch.start === addDays(today, 1) ? 'Starts tomorrow' : `Starts ${at(ch.start).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}` };

  const to = today < end ? today : end;
  const hits = spendIn(db, ch.start, to, meta.match);
  if (meta.limit) {
    const limit = meta.limit(db);
    const spent = sum(hits);
    if (spent > limit) return { ...base, status: 'lost', note: `Spent $${spent.toFixed(2)} of $${limit}` };
    if (today > end) return { ...base, status: 'won', progress: 1, saved: Math.max(0, limit - spent), note: `Only $${spent.toFixed(2)} spent` };
    return { ...base, status: 'active', note: `$${(limit - spent).toFixed(2)} left of $${limit}` };
  }
  if (hits.length) return { ...base, status: 'lost', note: `Spent at ${hits[0].merchant || 'a store'} on ${hits[0].date}` };
  const est = meta.estimate ? meta.estimate(db, ch.start) : 0;
  if (today > end) return { ...base, status: 'won', progress: 1, saved: est, note: 'Challenge complete!' };
  return { ...base, status: 'active', saved: est * (elapsed / meta.days), note: `${base.daysLeft} ${base.daysLeft === 1 ? 'day' : 'days'} to go` };
}

export function newChallenge(type, today) {
  const meta = challengeMeta(type);
  // Spending challenges start tomorrow, so purchases made earlier today don't count against you.
  const start = meta.start ? meta.start(addDays(today, 1)) : meta.manual ? today : addDays(today, 1);
  return { id: `${type}-${Date.now()}`, type, start, checkins: [] };
}

/* ---------------- Kid badges ---------------- */

export const KID_BADGES = [
  { id: 'first-save', icon: '🌱', name: 'First Saver', how: 'Put money toward a goal', test: (s) => s.goalSaves >= 1 },
  { id: 'goal', icon: '🎯', name: 'Goal Getter', how: 'Reach a savings goal', test: (s) => s.goalsDone >= 1 },
  { id: 'chores5', icon: '🧹', name: 'Helper', how: 'Finish 5 chores', test: (s) => s.chores >= 5 },
  { id: 'chores20', icon: '🏆', name: 'Chore Champion', how: 'Finish 20 chores', test: (s) => s.chores >= 20 },
  { id: 'bank25', icon: '🐷', name: 'Piggy Bank', how: 'Have $25 saved', test: (s) => s.balance >= 25 },
  { id: 'bank100', icon: '💎', name: 'Money Master', how: 'Have $100 saved', test: (s) => s.balance >= 100 },
  { id: 'nospend', icon: '🧘', name: 'Patient Spender', how: 'A week without spending', test: (s) => s.daysSinceSpend >= 7 && s.hasHistory },
];

export function kidStats(db, kid, today) {
  const tx = (db.KidTransaction || []).filter((t) => t.kid_id === kid.id);
  const spends = tx.filter((t) => t.kind === 'spend').map((t) => t.date).sort();
  const lastSpend = spends[spends.length - 1];
  return {
    goalSaves: tx.filter((t) => t.kind === 'goal').length,
    goalsDone: (db.KidGoal || []).filter((g) => g.kid_id === kid.id && g.completed).length,
    chores: (db.Chore || []).filter((c) => c.kid_id === kid.id && c.status === 'approved').length,
    balance: kidBalance(kid, db.KidTransaction || []),
    daysSinceSpend: lastSpend ? daysBetween(lastSpend, today) : 999,
    hasHistory: tx.length > 0,
  };
}

export function kidBadges(db, kid, today) {
  const s = kidStats(db, kid, today);
  return KID_BADGES.map((b) => ({ ...b, earned: b.test(s) }));
}
