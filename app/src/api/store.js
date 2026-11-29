// Local data layer that mirrors the Base44 entity API (list / filter / get / create / update / delete).
// Everything is kept in the browser's localStorage so the app works with no backend.
import { useSyncExternalStore } from 'react';
import { addDays, addPeriod, parseISODate, startOfDay } from '@/components/domain/time';
import { toISODate } from '@/utils';

const KEY = 'family_budget_db_v1';
const listeners = new Set();

const DEFAULT_SETTINGS = {
  currencySymbol: '$',
  weekStartsOn: 0,
  bufferCents: 5000,
  weeklySavingsGoalCents: 10000,
  categoryBudgets: { groceries: 200, gas: 60, kids: 50, other: 100 },
  familyName: 'Our Family',
  reminderDays: 2,
  notificationsEnabled: false,
};

function rid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

function seed() {
  const now = new Date();
  const d = (n) => toISODate(addDays(now, n));
  const stamp = new Date().toISOString();
  const mk = (rows) => rows.map((r) => ({ id: rid(), created_date: stamp, ...r }));
  const kids = mk([
    { name: 'Emma', age: 10, card_number: '4821', card_locked: false, current_balance: 32.5, allowance_amount: 10, allowance_frequency: 'weekly', last_allowance_date: d(-3), auto_deposit_chores: true, photo_url: '' },
    { name: 'Noah', age: 7, card_number: '7710', card_locked: false, current_balance: 12, allowance_amount: 5, allowance_frequency: 'weekly', last_allowance_date: d(-3), auto_deposit_chores: true, photo_url: '' },
  ]);
  const [emma, noah] = kids;
  // A few months of history so reports and trends have something to show.
  let r = 7;
  const rnd = (min, max) => { r = (r * 9301 + 49297) % 233280; return Math.round((min + (r / 233280) * (max - min)) * 100) / 100; };
  const histExp = [], histInc = [];
  const cutoffISO = toISODate(addDays(now, -10)); // the last 10 days are seeded by hand below
  for (let back = 0; back <= 5; back++) {
    const y = now.getFullYear(), m = now.getMonth() - back;
    const day = (n) => toISODate(new Date(y, m, n));
    const startExp = histExp.length, startInc = histInc.length;
    histInc.push({ amount: 1850, type: 'paycheck', frequency: 'biweekly', source: 'Work', date: day(6) }, { amount: 1850, type: 'paycheck', frequency: 'biweekly', source: 'Work', date: day(20) });
    if (back % 2) histInc.push({ amount: rnd(80, 300), type: 'other', source: 'Side job', date: day(14) });
    [['Rent', 1400, 10], ['Netflix', 15.49, 2], ['Electric', rnd(95, 160), 4], ['Phone', 85, 16], ['Car payment', 385, 21], ['Car insurance', 162, 26]].forEach(([n, a, d]) =>
      histExp.push({ amount: a, category: 'bills', merchant: n, date: day(d), is_recurring: false, note: 'Bill payment (Monthly)' }));
    [3, 9, 16, 24].forEach((d, i) => histExp.push({ amount: rnd(45, 140), category: 'groceries', merchant: i % 2 ? 'Whole Foods' : 'Costco', date: day(d), is_recurring: false }));
    [5, 15, 25].forEach((d, i) => histExp.push({ amount: rnd(30, 55), category: 'gas', merchant: i % 2 ? 'Chevron' : 'Shell', date: day(d), is_recurring: false }));
    [7, 11, 18, 22, 27].forEach((d, i) => histExp.push({ amount: rnd(20, 120), category: 'other', merchant: ['Starbucks', 'Amazon', 'Chipotle', 'Target', 'Amazon'][i], date: day(d), is_recurring: false }));
    histExp.push({ amount: rnd(15, 70), category: 'kids', merchant: 'Target', date: day(12), is_recurring: false });
    histExp.push({ amount: 11.99, category: 'other', merchant: 'Spotify', date: day(8), is_recurring: false });
    histExp.push({ amount: back >= 2 ? 21.99 : 24.99, category: 'other', merchant: 'Planet Fitness', date: day(1), is_recurring: false });
    histExp.push({ amount: 9.99, category: 'other', merchant: 'Hulu', date: day(13), is_recurring: false });
    if (back === 0) {
      // This month: keep only entries before the hand-seeded recent days.
      histExp.splice(startExp, histExp.length - startExp, ...histExp.slice(startExp).filter((e) => e.date < cutoffISO));
      histInc.splice(startInc, histInc.length - startInc, ...histInc.slice(startInc).filter((e) => e.date < cutoffISO));
    }
  }
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    User: [{ id: 'me', full_name: 'Parent', role: 'admin', current_balance: 0 }],
    Expense: mk([
      ...histExp,
      { amount: 84.32, category: 'groceries', merchant: 'Costco', date: d(-1), card_last_four: '4242', is_recurring: false },
      { amount: 45.1, category: 'gas', merchant: 'Shell', date: d(-2), card_last_four: '4242', is_recurring: false },
      { amount: 23.5, category: 'kids', merchant: 'Target', date: d(-2), is_recurring: false, note: 'School supplies' },
      { amount: 6.75, category: 'other', merchant: 'Starbucks', date: d(0), is_recurring: false },
      { amount: 52.4, category: 'groceries', merchant: 'Whole Foods', date: d(-6), is_recurring: false },
      { amount: 38.0, category: 'gas', merchant: 'Chevron', date: d(-9), is_recurring: false },
      { amount: 1400, category: 'bills', merchant: 'Rent', date: d(12), is_recurring: true, recurring_frequency: 'monthly' },
      { amount: 15.49, category: 'bills', merchant: 'Netflix', date: d(2), is_recurring: true, recurring_frequency: 'monthly' },
      { amount: 120, category: 'bills', merchant: 'Electric', date: d(4), is_recurring: true, recurring_frequency: 'monthly' },
      { amount: 85, category: 'bills', merchant: 'Phone', date: d(18), is_recurring: true, recurring_frequency: 'monthly' },
      { amount: 385, category: 'bills', merchant: 'Car payment', date: d(23), is_recurring: true, recurring_frequency: 'monthly' },
      { amount: 162, category: 'bills', merchant: 'Car insurance', date: d(28), is_recurring: true, recurring_frequency: 'monthly' },
    ]),
    Income: mk([
      ...histInc,
      { amount: 1850, type: 'paycheck', frequency: 'biweekly', source: 'Work', date: d(-1) },
      { amount: 60, type: 'cash', source: 'Garage sale', date: d(-8) },
    ]),
    BankAccount: mk([
      { bank_name: 'Chase', account_type: 'checking', account_number_last_four: '1234', balance: 2500, is_primary: true, last_synced: stamp },
      { bank_name: 'Ally', account_type: 'savings', account_number_last_four: '9921', balance: 5400, is_primary: false, last_synced: stamp },
    ]),
    Kid: kids,
    KidTransaction: mk([
      { kid_id: emma.id, kind: 'spend', amount: 4.5, merchant: 'Candy Shop', category: 'food', date: d(-1), approved: true, viewed: true },
      { kid_id: noah.id, kind: 'spend', amount: 8, merchant: 'GameStop', category: 'games', date: d(0), approved: false, viewed: false },
      { kid_id: emma.id, kind: 'deposit', amount: 10, merchant: 'Weekly allowance', category: 'other', date: d(-3), approved: true, viewed: true },
    ]),
    KidGoal: mk([
      { kid_id: emma.id, name: 'New bike', description: 'Purple mountain bike', target_amount: 150, current_amount: 32, target_date: d(60), completed: false },
      { kid_id: noah.id, name: 'Lego set', description: '', target_amount: 40, current_amount: 15, target_date: d(30), completed: false },
    ]),
    Chore: mk([
      { kid_id: emma.id, chore_name: 'Clean bedroom', amount: 3, status: 'pending', due_date: d(1) },
      { kid_id: noah.id, chore_name: 'Take out trash', amount: 2, status: 'completed', due_date: d(0) },
      { kid_id: emma.id, chore_name: 'Walk the dog', amount: 2.5, status: 'approved', due_date: d(-2), completed_date: d(-2) },
    ]),
    PaymentMethod: mk([
      { card_name: 'Family Visa', card_holder_name: 'Parent', card_number: '4242', expiration_date: '2028-08', card_type: 'visa', is_default: true },
      { card_name: 'Groceries Mastercard', card_holder_name: 'Parent', card_number: '5100', expiration_date: '2027-03', card_type: 'mastercard', is_default: false },
    ]),
    BudgetGoal: mk([
      { type: 'monthly_expense', target_amount: 3000 },
      { type: 'weekly_income', target_amount: 900 },
    ]),
    FamilyGoal: mk([
      { name: 'Summer vacation', description: 'Beach trip for the whole family', target_amount: 3000, current_amount: 850, target_date: d(180) },
      { name: 'Emergency fund', description: '3 months of expenses', target_amount: 10000, current_amount: 5400, target_date: d(365) },
    ]),
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      parsed.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}), currencySymbol: '$' };
      return parsed;
    }
  } catch {}
  return null;
}

let db = load() || seed();

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {}
  listeners.forEach((l) => l());
}

// ---------- Change tracking for family sync ----------
const changeListeners = new Set();
export function onLocalChange(fn) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}
function touched(changes) {
  changeListeners.forEach((l) => { try { l(changes); } catch {} });
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useDB() {
  return useSyncExternalStore(subscribe, () => db);
}

export function getDB() {
  return db;
}

function sortRows(rows, sort) {
  if (!sort) return rows;
  const desc = sort.startsWith('-');
  const key = desc ? sort.slice(1) : sort;
  return [...rows].sort((a, b) => {
    const av = a[key] ?? '', bv = b[key] ?? '';
    if (av < bv) return desc ? 1 : -1;
    if (av > bv) return desc ? -1 : 1;
    return 0;
  });
}

function entity(name) {
  return {
    list: (sort) => sortRows(db[name] || [], sort),
    filter: (query = {}, sort) =>
      sortRows((db[name] || []).filter((r) => Object.entries(query).every(([k, v]) => r[k] === v)), sort),
    get: (id) => (db[name] || []).find((r) => r.id === id) || null,
    create(data) {
      const row = { id: rid(), created_date: new Date().toISOString(), ...data };
      db = { ...db, [name]: [...(db[name] || []), row] };
      persist();
      touched([{ entity: name, id: row.id }]);
      return row;
    },
    update(id, patch) {
      db = { ...db, [name]: (db[name] || []).map((r) => (r.id === id ? { ...r, ...patch, updated_date: new Date().toISOString() } : r)) };
      persist();
      touched([{ entity: name, id }]);
      return entity(name).get(id);
    },
    delete(id) {
      db = { ...db, [name]: (db[name] || []).filter((r) => r.id !== id) };
      persist();
      touched([{ entity: name, id }]);
    },
  };
}

export const Expense = entity('Expense');
export const Income = entity('Income');
export const BankAccount = entity('BankAccount');
export const Kid = entity('Kid');
export const KidTransaction = entity('KidTransaction');
export const KidGoal = entity('KidGoal');
export const Chore = entity('Chore');
export const PaymentMethod = entity('PaymentMethod');
export const BudgetGoal = entity('BudgetGoal');
export const FamilyGoal = entity('FamilyGoal');
export const User = {
  me: () => (db.User || [])[0],
  updateMyUserData(patch) {
    db = { ...db, User: [{ id: 'me', ...(db.User || [])[0], ...patch }] };
    persist();
    touched([{ entity: 'User', id: (db.User[0] || {}).id || 'me' }]);
  },
};

export const Settings = {
  get: () => db.settings,
  update(patch) {
    db = { ...db, settings: { ...db.settings, ...patch } };
    persist();
    if (Object.keys(patch).some((k) => !LOCAL_ONLY_SETTINGS.includes(k))) touched([{ entity: 'settings', id: 'main' }]);
  },
};

// ---------- Snapshot / remote apply (used by family sync) ----------
export const SYNCED_ENTITIES = ['Expense', 'Income', 'BankAccount', 'Kid', 'KidTransaction', 'KidGoal', 'Chore', 'PaymentMethod', 'BudgetGoal', 'FamilyGoal', 'User'];
const LOCAL_ONLY_SETTINGS = ['notificationsEnabled'];

function sharedSettings(settings) {
  const out = { ...settings };
  LOCAL_ONLY_SETTINGS.forEach((k) => delete out[k]);
  return out;
}

export function getLocalRecord(entityName, id) {
  if (entityName === 'settings') return sharedSettings(db.settings);
  return (db[entityName] || []).find((r) => r.id === id) || null;
}

export function snapshotKeys() {
  const keys = [{ entity: 'settings', id: 'main' }];
  for (const e of SYNCED_ENTITIES) for (const r of db[e] || []) keys.push({ entity: e, id: r.id });
  return keys;
}

// Apply rows from the server without marking them as local changes.
export function applyRemote(rows, { replace = false } = {}) {
  if (!rows.length && !replace) return;
  const next = { ...db };
  if (replace) SYNCED_ENTITIES.forEach((e) => { next[e] = []; });
  const maps = {};
  const mapFor = (e) => (maps[e] ||= new Map((next[e] || []).map((r) => [r.id, r])));
  for (const row of rows) {
    if (row.entity === 'settings') {
      if (!row.deleted && row.data) next.settings = { ...DEFAULT_SETTINGS, ...row.data, currencySymbol: '$', notificationsEnabled: db.settings.notificationsEnabled };
      continue;
    }
    if (!SYNCED_ENTITIES.includes(row.entity)) continue;
    const m = mapFor(row.entity);
    if (row.deleted || !row.data) m.delete(row.id);
    else m.set(row.id, { ...row.data, id: row.id });
  }
  for (const [e, m] of Object.entries(maps)) next[e] = [...m.values()];
  if (replace && !(next.User || []).length) next.User = [{ id: 'me', full_name: 'Parent', role: 'admin', current_balance: 0 }];
  db = next;
  persist();
}

export function resetToDemo() {
  db = seed();
  persist();
  touched('all');
}

export function clearAllData() {
  const fresh = seed();
  db = {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    User: [{ id: 'me', full_name: 'Parent', role: 'admin', current_balance: 0 }],
    Expense: [], Income: [], BankAccount: [], Kid: [], KidTransaction: [], KidGoal: [], Chore: [], PaymentMethod: [], BudgetGoal: [], FamilyGoal: [],
  };
  void fresh;
  persist();
  touched('all');
}

export function exportData() {
  return JSON.stringify(db, null, 2);
}

export function importData(json) {
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.Expense)) throw new Error('Not a Family Budget backup file');
  parsed.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}) };
  db = parsed;
  persist();
  touched('all');
}

// ---------- Kid money helpers ----------
export function creditKid(kidId, amount, label, { fromFamily = true } = {}) {
  const kid = Kid.get(kidId);
  if (!kid || !(amount > 0)) return;
  const today = toISODate(new Date());
  Kid.update(kidId, { current_balance: round2((kid.current_balance || 0) + amount) });
  KidTransaction.create({ kid_id: kidId, kind: 'deposit', amount, merchant: label, category: 'other', date: today, approved: true, viewed: true });
  if (fromFamily) {
    Expense.create({ amount, category: 'kids', merchant: `${label} – ${kid.name}`, date: today, is_recurring: false, note: 'Sent to kid card' });
  }
}

export const round2 = (n) => Math.round(n * 100) / 100;

// Pays any allowance periods that have come due since the last payout.
export function runAllowanceCatchUp() {
  const today = startOfDay(new Date()).getTime();
  for (const kid of Kid.list()) {
    if (!(kid.allowance_amount > 0) || !kid.last_allowance_date) continue;
    let next = addPeriod(parseISODate(kid.last_allowance_date), kid.allowance_frequency || 'weekly');
    let paidTo = null;
    let guard = 0;
    while (startOfDay(next).getTime() <= today && guard++ < 52) {
      creditKid(kid.id, kid.allowance_amount, 'Allowance');
      paidTo = next;
      next = addPeriod(next, kid.allowance_frequency || 'weekly');
    }
    if (paidTo) Kid.update(kid.id, { last_allowance_date: toISODate(paidTo) });
  }
}
