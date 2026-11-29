// Family sync: keeps this device's data in step with everyone who has the family code.
// Local data stays the source for the UI (works offline); changes are pushed and pulled in the background.
import { useEffect, useState } from 'react';
import { applyRemote, getLocalRecord, onLocalChange, snapshotKeys } from '@/api/store';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { secureGet, secureSet } from '@/device/secureStore';

const KEY = 'family_budget_sync_v1';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const keyOf = (c) => `${c.entity}|${c.id}`;

let state = load();
let status = { phase: state.code ? 'idle' : 'off', lastSync: state.lastSync || null, error: '' };
const listeners = new Set();
let running = null;
let rerun = false;
let debounce = null;
let started = false;

function load() {
  try { return { dirty: {}, ...(JSON.parse(secureGet(KEY)) || {}) }; } catch { return { dirty: {} }; }
}
function save() {
  try { secureSet(KEY, JSON.stringify(state)); } catch {}
}
function setStatus(patch) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}

export function getSyncState() {
  return { connected: !!state.code, code: state.code || '', familyName: state.familyName || '', isOwner: !!state.ownerKey, ...status };
}

export function useSyncStatus() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => listeners.delete(l);
  }, []);
  return getSyncState();
}

// ---------- Server calls ----------
async function rpc(fn, args) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
  } catch {
    const e = new Error('No connection');
    e.offline = true;
    throw e;
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message || `Server error (${res.status})`);
  return body;
}

export function generateFamilyCode() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join('');
  return chars.match(/.{4}/g).join('-');
}

export function normalizeCode(input) {
  const raw = (input || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return raw.length ? raw.match(/.{1,4}/g).join('-') : '';
}

// ---------- Sync loop ----------
function markDirty(changes) {
  if (!state.code) return;
  if (changes === 'all') {
    state.fullReplace = true;
  } else {
    for (const c of changes) state.dirty[keyOf(c)] = (state.dirty[keyOf(c)] || 0) + 1;
  }
  save();
  clearTimeout(debounce);
  debounce = setTimeout(() => syncNow(), 1200);
}

async function pushDirty(code) {
  if (state.fullReplace) {
    // Local data was replaced wholesale (demo, import, reset): mirror it exactly on the server.
    const remote = await rpc('fb_pull', { p_code: code, p_since: null });
    const local = new Set(snapshotKeys().map(keyOf));
    for (const r of remote.rows) {
      const k = `${r.entity}|${r.id}`;
      if (!r.deleted && !local.has(k)) state.dirty[k] = (state.dirty[k] || 0) + 1;
    }
    for (const k of local) state.dirty[k] = (state.dirty[k] || 0) + 1;
    state.fullReplace = false;
    save();
  }
  const pending = { ...state.dirty };
  const keys = Object.keys(pending);
  for (let i = 0; i < keys.length; i += 400) {
    const chunk = keys.slice(i, i + 400);
    const rows = chunk.map((k) => {
      const [entity, ...rest] = k.split('|');
      const id = rest.join('|');
      const data = getLocalRecord(entity, id);
      return data ? { entity, id, data } : { entity, id, deleted: true };
    });
    await rpc('fb_push', { p_code: code, p_rows: rows });
    // Clear only keys that did not change again while we were sending.
    for (const k of chunk) if (state.dirty[k] === pending[k]) delete state.dirty[k];
    save();
  }
}

async function pull(code) {
  // Small overlap so writes that committed out of order are never skipped.
  const since = state.since ? new Date(new Date(state.since).getTime() - 15000).toISOString() : null;
  const res = await rpc('fb_pull', { p_code: code, p_since: since });
  const rows = res.rows.filter((r) => !state.dirty[`${r.entity}|${r.id}`]);
  applyRemote(rows);
  state.since = res.server_time;
  save();
}

export async function syncNow() {
  if (!state.code) return;
  if (running) { rerun = true; return running; }
  running = (async () => {
    setStatus({ phase: 'syncing', error: '' });
    try {
      await pushDirty(state.code);
      await pull(state.code);
      state.lastSync = new Date().toISOString();
      save();
      setStatus({ phase: 'idle', lastSync: state.lastSync, error: '' });
    } catch (e) {
      const msg = /No family found/.test(e.message)
        ? 'This family code no longer works (it may have been changed on another phone). Stop sharing, then join with the new code.'
        : e.message;
      setStatus({ phase: e.offline ? 'offline' : 'error', error: e.offline ? '' : msg });
    } finally {
      running = null;
      if (rerun) { rerun = false; syncNow(); }
    }
  })();
  return running;
}

export function startSync() {
  if (started) return;
  started = true;
  onLocalChange(markDirty);
  const tick = () => document.visibilityState === 'visible' && state.code && syncNow();
  setInterval(tick, 15000);
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('online', tick);
}

function generateOwnerKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => ALPHABET[b % 32]).join('');
}

// ---------- Family membership ----------
export async function createFamily(name) {
  const code = generateFamilyCode();
  // The owner key proves this phone made the family; only it can replace the family code later.
  const ownerKey = generateOwnerKey();
  const fam = await rpc('fb_create_family', { p_code: code, p_name: name, p_owner_key: ownerKey });
  state = { code, ownerKey, familyName: fam.name, dirty: {}, fullReplace: true, since: null };
  save();
  setStatus({ phase: 'idle', error: '' });
  await syncNow();
  return code;
}

// Joining replaces this device's data with the family's (unless the family has no data yet).
export async function joinFamily(input) {
  const code = normalizeCode(input);
  if (code.replace(/-/g, '').length < 16) throw new Error('A family code has 16 letters and numbers.');
  const info = await rpc('fb_family_info', { p_code: code });
  if (info.records === 0) {
    state = { code, familyName: info.name, dirty: {}, fullReplace: true, since: null };
  } else {
    const res = await rpc('fb_pull', { p_code: code, p_since: null });
    applyRemote(res.rows, { replace: true });
    state = { code, familyName: info.name, dirty: {}, fullReplace: false, since: res.server_time };
  }
  save();
  setStatus({ phase: 'idle', error: '' });
  await syncNow();
  return info;
}

export async function peekFamily(input) {
  return rpc('fb_family_info', { p_code: normalizeCode(input) });
}

export function leaveFamily() {
  state = { dirty: {} };
  save();
  setStatus({ phase: 'off', lastSync: null, error: '' });
}

// Gives the family a new code (when the old one was shared too widely). Other phones must join again with it.
export async function changeFamilyCode() {
  if (!state.code) return '';
  const next = generateFamilyCode();
  // Families made by older versions have no owner yet: the first phone to change the code becomes the owner.
  const ownerKey = state.ownerKey || generateOwnerKey();
  await rpc('fb_change_code', { p_code: state.code, p_new_code: next, p_owner_key: ownerKey });
  state.code = next;
  state.ownerKey = ownerKey;
  save();
  setStatus({ phase: 'idle', error: '' });
  return next;
}

export async function renameFamily(name) {
  await rpc('fb_rename_family', { p_code: state.code, p_name: name });
  state.familyName = name;
  save();
  setStatus({});
}
