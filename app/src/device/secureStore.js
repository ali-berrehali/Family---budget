// Encrypts the sensitive things this app keeps on the phone: the budget itself, the family code and the
// edit codes of posted rentals.
//
//  * Android app: AES-256-GCM with a key that lives in the Android Keystore (the SecureKey native plugin).
//    The key never leaves the Keystore, so a copy of the app's files is useless without the phone.
//  * iPhone / browser: AES-256-GCM with a WebCrypto key that is marked non-extractable and kept in IndexedDB.
//    Page scripts can use it but cannot read it out, and the stored data is unreadable on its own.
//
// The app reads these values synchronously, so everything is decrypted once at startup (initSecureStore)
// into memory. Writes update memory at once and are encrypted and saved in the background, in order.
import { Capacitor, registerPlugin } from '@capacitor/core';

export const PROTECTED_KEYS = ['family_budget_db_v1', 'family_budget_sync_v1', 'family_budget_my_listings_v1'];
const PREFIX = 'enc:v1:';
const IDB_NAME = 'family-budget-secure';

const SecureKey = registerPlugin('SecureKey');
const cache = new Map();
let engine = null; // { name, encrypt(text) -> string, decrypt(string) -> text }
let status = { mode: 'off', detail: 'Not started' };
let chain = Promise.resolve();
const pending = new Map();

export const isProtected = (key) => PROTECTED_KEYS.includes(key);
export const secureStatus = () => status;

const b64 = (bytes) => { let s = ''; const a = new Uint8Array(bytes); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('keys');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function idbGet(db, k) {
  return new Promise((resolve, reject) => {
    const r = db.transaction('keys').objectStore('keys').get(k);
    r.onsuccess = () => resolve(r.result || null);
    r.onerror = () => reject(r.error);
  });
}
function idbPut(db, k, v) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('keys', 'readwrite');
    tx.objectStore('keys').put(v, k);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function webEngine() {
  if (!globalThis.crypto?.subtle || !globalThis.indexedDB) throw new Error('No WebCrypto or IndexedDB');
  const db = await idb();
  let key = await idbGet(db, 'data-key');
  if (!key) {
    key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await idbPut(db, 'data-key', key);
    key = await idbGet(db, 'data-key'); // read back: proves it was stored
    if (!key) throw new Error('Key not stored');
  }
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  return {
    name: 'browser',
    async encrypt(text) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
      return `${b64(iv)}.${b64(ct)}`;
    },
    async decrypt(blob) {
      const [iv, ct] = blob.split('.');
      return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct)));
    },
  };
}

async function androidEngine() {
  const info = await SecureKey.info();
  return {
    name: 'android',
    hardware: !!info.hardware,
    level: info.level || 'unknown',
    async encrypt(text) { return (await SecureKey.encrypt({ data: text })).data; },
    async decrypt(blob) { return (await SecureKey.decrypt({ data: blob })).data; },
  };
}

function readRaw(key) { try { return localStorage.getItem(key); } catch { return null; } }
function writeRaw(key, value) { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch {} }

export async function initSecureStore() {
  const native = Capacitor.isNativePlatform?.() && Capacitor.getPlatform() === 'android';
  try {
    if (native) {
      try { engine = await androidEngine(); } catch { engine = null; }
    }
    if (!engine) engine = await webEngine();
    status = engine.name === 'android'
      ? { mode: 'android', level: engine.level, detail: engine.hardware ? 'Encrypted with a key in the Android Keystore (secure hardware)' : 'Encrypted with a key in the Android Keystore' }
      : { mode: 'browser', detail: 'Encrypted with a key that this browser keeps and will not hand out' };
  } catch (e) {
    engine = null;
    status = { mode: 'off', detail: `Not encrypted on this device (${e?.message || 'unsupported'})` };
  }
  for (const key of PROTECTED_KEYS) {
    const raw = readRaw(key);
    if (raw == null) continue;
    if (!raw.startsWith(PREFIX)) {
      // Saved by an older version in plain text: keep it and save it again encrypted.
      cache.set(key, raw);
      if (engine) queueWrite(key, raw);
      continue;
    }
    if (!engine) { status = { ...status, detail: 'Encrypted data found but the key is not available on this device' }; continue; }
    try {
      cache.set(key, await engine.decrypt(raw.slice(PREFIX.length)));
    } catch {
      // The key that encrypted this is gone (e.g. data restored to a different phone). Keep the blob aside.
      writeRaw(`${key}__unreadable`, raw);
      writeRaw(key, null);
      status = { ...status, warning: 'Some saved data could not be decrypted on this phone and was set aside.' };
    }
  }
  return status;
}

export function secureGet(key) {
  if (cache.has(key)) return cache.get(key);
  return engine ? null : readRaw(key);
}

function queueWrite(key, value) {
  pending.set(key, value);
  chain = chain.then(async () => {
    if (!pending.has(key)) return;
    const v = pending.get(key);
    pending.delete(key);
    if (v === null) return writeRaw(key, null);
    try { writeRaw(key, PREFIX + (await engine.encrypt(v))); }
    catch { /* keep the previous saved copy; the next change retries */ }
  });
  return chain;
}

export function secureSet(key, value) {
  cache.set(key, value);
  if (!engine) return writeRaw(key, value);
  queueWrite(key, value);
}

export function secureRemove(key) {
  cache.delete(key);
  if (!engine) return writeRaw(key, null);
  queueWrite(key, null);
}

// Resolves when every queued write has been saved (used before the app is hidden, and by tests).
export function secureFlush() { return chain; }
