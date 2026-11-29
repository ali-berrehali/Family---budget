// Local data layer that mirrors the Base44 entity API (list / filter / get / create / update / delete).
// Everything is kept in the browser's localStorage so the app works with no backend.
import { useSyncExternalStore } from 'react';
import { addPeriod, parseISODate, startOfDay } from '@/components/domain/time';
import { toISODate } from '@/utils';
import { secureGet, secureSet } from '@/device/secureStore';

const KEY = 'family_budget_db_v1';
const listeners = new Set();

const DEFAULT_SETTINGS = {
  currencySymbol: '$',
  weekStartsOn: 0,
  bufferCents: 5000,
  weeklySavingsGoalCents: 0,
  categoryBudgets: {},
  familyName: '',
  reminderDays: 2,
  notificationsEnabled: false,
};

function rid() {
  return Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
}

const ENTITIES = ['Expense', 'Income', 'BankAccount', 'Kid', 'KidTransaction', 'KidGoal', 'Chore', 'PaymentMethod', 'BudgetGoal', 'FamilyGoal'];
const newUser = () => ({ id: 'me', full_name: '', role: 'admin', current_balance: 0 });

// A brand-new, empty budget. The first-run setup fills in income and bills.
function emptyDB() {
  const out = { version: 1, settings: { ...DEFAULT_SETTINGS }, User: [newUser()] };
  ENTITIES.forEach((e) => { out[e] = []; });
  return out;
}

// Older versions filled new installs with sample data (kids Emma and Noah, "Family Visa" 4242, and so on).
// Every sample record was created in one go with the same created_date, so we find that exact batch and remove
// only it. Anything the family entered themselves has its own timestamp and is never touched.
const OLD_DEMO_BUDGETS = JSON.stringify({ groceries: 200, gas: 60, kids: 50, other: 100 });
function demoStamp(data) {
  const kid = (data.Kid || []).find((k) => (k.name === 'Emma' && k.card_number === '4821') || (k.name === 'Noah' && k.card_number === '7710'));
  const card = (data.PaymentMethod || []).find((p) => p.card_name === 'Family Visa' && p.card_number === '4242');
  const stamp = kid?.created_date || card?.created_date;
  if (!stamp) return null;
  let n = 0;
  for (const e of ENTITIES) for (const r of data[e] || []) if (r.created_date === stamp) n++;
  return n >= 20 ? stamp : null;
}
function stripDemo(data) {
  const stamp = demoStamp(data);
  if (!stamp) return null;
  const next = { ...data };
  const changes = [];
  for (const e of ENTITIES) {
    next[e] = (data[e] || []).filter((r) => {
      if (r.created_date !== stamp) return true;
      changes.push({ entity: e, id: r.id });
      return false;
    });
  }
  const s = { ...data.settings };
  if (JSON.stringify(s.categoryBudgets || {}) === OLD_DEMO_BUDGETS) s.categoryBudgets = {};
  if (s.weeklySavingsGoalCents === 10000) s.weeklySavingsGoalCents = 0;
  if (s.familyName === 'Our Family') s.familyName = '';
  next.settings = s;
  changes.push({ entity: 'settings', id: 'main' });
  const me = (data.User || [])[0];
  if (me && me.full_name === 'Parent') {
    next.User = [{ ...me, full_name: '' }, ...(data.User || []).slice(1)];
    changes.push({ entity: 'User', id: me.id });
  }
  return { next, changes };
}

function load() {
  try {
    const raw = secureGet(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      parsed.settings = { ...DEFAULT_SETTINGS, ...(parsed.settings || {}), currencySymbol: '$' };
      return parsed;
    }
  } catch {}
  return null;
}

let db = load() || emptyDB();
// Saved cards are no longer part of the app (a budget doesn't need them): drop any that older versions stored.
function stripCards(data) {
  const rows = data.PaymentMethod || [];
  if (!rows.length) return null;
  return { next: { ...data, PaymentMethod: [] }, changes: rows.map((r) => ({ entity: 'PaymentMethod', id: r.id })) };
}
function cleanup(data) {
  const a = stripDemo(data);
  const b = stripCards(a ? a.next : data);
  const c = migrateKidBalances((b || a)?.next || data);
  if (!a && !b && !c) return null;
  return { next: (c || b || a).next, changes: [...(a?.changes || []), ...(b?.changes || []), ...(c?.changes || [])] };
}

// Older versions stored a kid's balance as one number. Keep whatever part of it isn't explained by
// transactions as an opening balance, then the balance is always computed.
function migrateKidBalances(data) {
  const kids = data.Kid || [];
  if (!kids.some((k) => !k.balance_v2)) return null;
  const changes = [];
  const next = { ...data, Kid: kids.map((k) => {
    if (k.balance_v2) return k;
    let sum = 0;
    for (const t of data.KidTransaction || []) if (t.kid_id === k.id) sum += (t.kind === 'deposit' ? 1 : -1) * Math.round((t.amount || 0) * 100);
    changes.push({ entity: 'Kid', id: k.id });
    return { ...k, opening_balance: Math.round((k.current_balance || 0) * 100 - sum) / 100, balance_v2: true };
  }) };
  return { next, changes };
}

let startupChanges = null;
{
  const cleaned = cleanup(db);
  if (cleaned) {
    db = cleaned.next;
    startupChanges = cleaned.changes;
    secureSet(KEY, JSON.stringify(db));
  }
}

function persist() {
  try { secureSet(KEY, JSON.stringify(db)); } catch {}
  listeners.forEach((l) => l());
}

// ---------- Change tracking for family sync ----------
const changeListeners = new Set();
export function onLocalChange(fn) {
  changeListeners.add(fn);
  // Sample data removed at startup: tell family sync so it is removed on the server too.
  if (startupChanges) {
    const c = startupChanges;
    startupChanges = null;
    setTimeout(() => { try { fn(c); } catch {} }, 0);
  }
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
  if (replace && !(next.User || []).length) next.User = [newUser()];
  const cleaned = cleanup(next);
  db = cleaned ? cleaned.next : next;
  persist();
  if (cleaned) setTimeout(() => touched(cleaned.changes), 0);
}

export function clearAllData() {
  db = emptyDB();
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
// A kid's balance is worked out from their transactions (deposits add, purchases and goal savings subtract),
// never stored as one number, so two phones changing it at the same time can't overwrite each other.
export function kidBalance(kid, txs = db.KidTransaction || []) {
  if (!kid) return 0;
  let cents = Math.round((kid.opening_balance || 0) * 100);
  for (const t of txs) {
    if (t.kid_id !== kid.id) continue;
    const c = Math.round((t.amount || 0) * 100);
    cents += t.kind === 'deposit' ? c : -c;
  }
  return cents / 100;
}

// key: a stable id for money that must only be paid once (an allowance period, an approved chore), so two
// phones paying it before they sync produce one record, not two.
export function creditKid(kidId, amount, label, { fromFamily = true, key = null, date = null } = {}) {
  const kid = Kid.get(kidId);
  if (!kid || !(amount > 0)) return false;
  if (key && KidTransaction.get(key)) return false;
  const day = date || toISODate(new Date());
  KidTransaction.create({ ...(key ? { id: key } : {}), kid_id: kidId, kind: 'deposit', amount, merchant: label, category: 'other', date: day, approved: true, viewed: true });
  if (fromFamily) {
    Expense.create({ ...(key ? { id: `${key}~exp` } : {}), amount, category: 'kids', merchant: `${label} – ${kid.name}`, date: day, is_recurring: false, note: 'Sent to kid card' });
  }
  return true;
}

export const round2 = (n) => Math.round(n * 100) / 100;

// Repeating income (weekly / every 2 weeks / monthly): adds each payday that has arrived since the last one,
// so the balance keeps up without logging every paycheck by hand. Added paychecks get an id built from the
// original and the date, so two synced phones that both add the same payday end up with one record.
// Deleting an added paycheck (it didn't come) is respected: progress is kept on the original as last_auto_date.
export function runIncomeCatchUp() {
  const now = new Date();
  const today = startOfDay(now).getTime();
  const oldest = today - 62 * 86400000;
  for (const inc of Income.list()) {
    if (inc.series_id || !['weekly', 'biweekly', 'monthly'].includes(inc.frequency) || !inc.date) continue;
    let last = parseISODate(inc.last_auto_date || inc.date);
    let next = addPeriod(last, inc.frequency);
    let guard = 0;
    let moved = false;
    while (startOfDay(next).getTime() <= today && guard++ < 400) {
      const iso = toISODate(next);
      const id = `${inc.id}~${iso}`;
      if (startOfDay(next).getTime() >= oldest && !Income.get(id)) {
        Income.create({ id, amount: inc.amount, type: inc.type, source: inc.source || '', date: iso, note: 'Added automatically (repeats)', series_id: inc.id });
      }
      last = next;
      moved = true;
      next = addPeriod(next, inc.frequency);
    }
    if (moved) Income.update(inc.id, { last_auto_date: toISODate(last) });
  }
}

// Pays any allowance periods that have come due since the last payout.
export function runAllowanceCatchUp() {
  const today = startOfDay(new Date()).getTime();
  for (const kid of Kid.list()) {
    if (!(kid.allowance_amount > 0) || !kid.last_allowance_date) continue;
    let next = addPeriod(parseISODate(kid.last_allowance_date), kid.allowance_frequency || 'weekly');
    let paidTo = null;
    let guard = 0;
    while (startOfDay(next).getTime() <= today && guard++ < 52) {
      const day = toISODate(next);
      creditKid(kid.id, kid.allowance_amount, 'Allowance', { key: `allow~${kid.id}~${day}`, date: day });
      paidTo = next;
      next = addPeriod(next, kid.allowance_frequency || 'weekly');
    }
    if (paidTo) Kid.update(kid.id, { last_allowance_date: toISODate(paidTo) });
  }
}
