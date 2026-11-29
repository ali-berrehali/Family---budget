// Bank linking on the phone. Talks only to our "plaid" edge function; Plaid secrets and access tokens never
// reach the app. What the phone keeps per connection: an opaque item reference, account names, last 4 digits,
// balances and the transaction cursor. Never a bank login, a full account number or a card number.
import { BankAccount, Expense, Income, getDB } from '@/api/store';
import { guessCategory } from '@/components/domain/receipt';
import { isNativeApp } from '@/pwa';
import { BANKS } from '@/components/domain/banks';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

const FN_URL = `${SUPABASE_URL}/functions/v1/plaid`;
const LINK_JS = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'; // Plaid's official Link SDK
const DEVICE_KEY = 'family_budget_device_id';

export class BankError extends Error {
  constructor(message, { code = 'ERROR', status = 'failed' } = {}) { super(message); this.code = code; this.status = status; }
}

function deviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}

async function call(action, payload = {}) {
  let res;
  try {
    res = await fetch(FN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new BankError('No internet connection. Check your connection and try again.', { code: 'OFFLINE', status: 'failed' });
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.error) {
    const e = body?.error || {};
    throw new BankError(e.message || 'Something went wrong. Please try again.', { code: e.code || `HTTP_${res.status}`, status: e.status || 'failed' });
  }
  return body;
}

// ---------- Is automatic linking switched on? ----------
let statusCache = null;
export async function linkingStatus({ fresh = false } = {}) {
  if (statusCache && !fresh && Date.now() - statusCache.at < 5 * 60 * 1000) return statusCache.value;
  try {
    const r = await call('status');
    statusCache = { at: Date.now(), value: { available: !!r.configured, env: r.env } };
  } catch (e) {
    statusCache = { at: Date.now(), value: { available: false, env: null, offline: e.code === 'OFFLINE' } };
  }
  return statusCache.value;
}

// ---------- Plaid Link (official SDK, loaded only when needed) ----------
let scriptPromise = null;
function loadLink() {
  if (window.Plaid) return Promise.resolve(window.Plaid);
  scriptPromise ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = LINK_JS;
    s.async = true;
    s.onload = () => (window.Plaid ? resolve(window.Plaid) : reject(new Error('no Plaid')));
    s.onerror = () => { scriptPromise = null; reject(new BankError('Could not open the secure bank window. Check your connection.', { code: 'LINK_LOAD' })); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

function openLink(token) {
  return loadLink().then((Plaid) => new Promise((resolve, reject) => {
    const handler = Plaid.create({
      token,
      onSuccess: (publicToken, metadata) => { handler.destroy?.(); resolve({ publicToken, metadata }); },
      onExit: (err) => {
        handler.destroy?.();
        if (err) reject(new BankError(err.display_message || 'The bank connection was not finished.', { code: err.error_code || 'LINK_EXIT' }));
        else resolve(null); // closed by the person
      },
    });
    handler.open();
  }));
}

// ---------- Helpers ----------
const directoryId = (name = '') => {
  const n = name.toLowerCase();
  return (BANKS.find((b) => b.name.toLowerCase() === n || (b.aka || []).includes(n)) || BANKS.find((b) => n.includes(b.name.toLowerCase())))?.id || null;
};
const typeOf = (a) => (a.type === 'credit' ? 'credit' : a.type === 'loan' ? 'loan' : a.subtype === 'savings' ? 'savings' : a.subtype === 'checking' ? 'checking' : 'other');
const accountsFor = (itemRef) => (getDB().BankAccount || []).filter((a) => a.item_ref === itemRef);

function saveAccounts(itemRef, accounts, institution) {
  const now = new Date().toISOString();
  const existing = accountsFor(itemRef);
  const hadPrimary = (getDB().BankAccount || []).some((a) => a.is_primary);
  accounts.forEach((a, i) => {
    const data = {
      bank_name: institution?.name || existing[0]?.bank_name || 'Bank',
      institution_id: directoryId(institution?.name || existing[0]?.bank_name),
      nickname: a.name,
      account_type: typeOf(a),
      account_number_last_four: a.mask || '',
      balance: a.current ?? 0,
      available_balance: a.available,
      source: 'plaid',
      item_ref: itemRef,
      plaid_account_id: a.account_id,
      status: 'connected',
      status_message: '',
      last_synced: now,
    };
    const match = existing.find((x) => x.plaid_account_id === a.account_id);
    if (match) BankAccount.update(match.id, data);
    else BankAccount.create({ ...data, is_primary: !hadPrimary && i === 0 && data.account_type === 'checking' });
  });
}

function markItem(itemRef, status, message = '') {
  accountsFor(itemRef).forEach((a) => BankAccount.update(a.id, { status, status_message: message }));
}

// ---------- Public actions ----------
export async function connectBank() {
  const { link_token } = await call('link_token', { device_id: deviceId(), platform: isNativeApp() ? 'android' : 'web' });
  const result = await openLink(link_token);
  if (!result) return null;
  const inst = result.metadata?.institution || {};
  const r = await call('exchange', { public_token: result.publicToken, institution: { institution_id: inst.institution_id, name: inst.name } });
  saveAccounts(r.item_ref, r.accounts, inst);
  importTransactions(r.item_ref).catch(() => {}); // first import in the background; may be "not ready" for a minute
  return { itemRef: r.item_ref, count: r.accounts.length, name: inst.name };
}

export async function refreshBank(itemRef) {
  try {
    const r = await call('accounts', { item_ref: itemRef });
    saveAccounts(itemRef, r.accounts);
    return r.accounts.length;
  } catch (e) {
    if (e.code !== 'OFFLINE') markItem(itemRef, e.status || 'failed', e.message);
    throw e;
  }
}

export async function reconnectBank(itemRef) {
  const { link_token } = await call('link_token', { device_id: deviceId(), item_ref: itemRef, platform: isNativeApp() ? 'android' : 'web' });
  const result = await openLink(link_token);
  if (!result) return false;
  await refreshBank(itemRef);
  return true;
}

export async function removeBank(itemRef) {
  try { await call('remove', { item_ref: itemRef }); }
  catch (e) { if (e.code !== 'NOT_FOUND') throw e; }
  accountsFor(itemRef).forEach((a) => BankAccount.delete(a.id));
}

// Plaid categories → the app's categories. Transfers between your own accounts are skipped.
function categoryFor(t) {
  const c = t.category || '';
  if (c === 'RENT_AND_UTILITIES' || c === 'LOAN_PAYMENTS') return 'bills';
  const guess = guessCategory(t.name || '');
  if (c === 'TRANSPORTATION') return guess === 'gas' ? 'gas' : 'other';
  if (c === 'FOOD_AND_DRINK') return guess === 'groceries' ? 'groceries' : 'other';
  return guess;
}
const SKIP = new Set(['TRANSFER_IN', 'TRANSFER_OUT']);

export async function importTransactions(itemRef) {
  const accounts = accountsFor(itemRef);
  if (!accounts.length) return { added: 0 };
  const cursor = accounts.find((a) => a.plaid_cursor)?.plaid_cursor || undefined;
  let r;
  try { r = await call('transactions', { item_ref: itemRef, cursor }); }
  catch (e) { if (e.status && e.code !== 'OFFLINE' && e.status !== 'pending') markItem(itemRef, e.status, e.message); throw e; }
  const db = getDB();
  const byTxn = new Map();
  for (const e of db.Expense || []) if (e.plaid_txn_id) byTxn.set(e.plaid_txn_id, ['Expense', e]);
  for (const i of db.Income || []) if (i.plaid_txn_id) byTxn.set(i.plaid_txn_id, ['Income', i]);
  const bank = accounts[0].bank_name;
  let added = 0;
  const upsert = (t) => {
    if (t.pending || SKIP.has(t.category)) return;
    const found = byTxn.get(t.transaction_id);
    if (t.amount > 0) {
      const data = { amount: Math.round(t.amount * 100) / 100, category: categoryFor(t), merchant: t.name || bank, date: t.date, is_recurring: false, note: `From ${bank}`, plaid_txn_id: t.transaction_id };
      if (found?.[0] === 'Expense') Expense.update(found[1].id, data); else { Expense.create(data); added++; }
    } else if (t.amount < 0) {
      const data = { amount: Math.round(-t.amount * 100) / 100, type: t.category === 'INCOME' ? 'paycheck' : 'other', source: t.name || bank, date: t.date, note: `From ${bank}`, plaid_txn_id: t.transaction_id };
      if (found?.[0] === 'Income') Income.update(found[1].id, data); else { Income.create(data); added++; }
    }
  };
  r.added.forEach(upsert);
  r.modified.forEach(upsert);
  for (const id of r.removed) {
    const found = byTxn.get(id);
    if (found) (found[0] === 'Expense' ? Expense : Income).delete(found[1].id);
  }
  accounts.forEach((a) => BankAccount.update(a.id, { plaid_cursor: r.cursor, status: 'connected', status_message: '', last_synced: new Date().toISOString() }));
  return { added };
}
