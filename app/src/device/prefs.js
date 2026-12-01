// Per-phone preferences (not shared with the family): theme and app lock.
import { useSyncExternalStore } from 'react';
import { designById } from './designs';

const KEY = 'family_budget_device_v1';
const listeners = new Set();
let prefs = load();

function load() {
  try { return { theme: 'dark', design: 'classic', lock: null, marketLang: 'en', marketLocation: { country: 'US', currency: 'USD' }, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { theme: 'dark', design: 'classic', lock: null, marketLang: 'en', marketLocation: { country: 'US', currency: 'USD' } }; }
}
export function getPrefs() { return prefs; }
export function setPrefs(patch) {
  prefs = { ...prefs, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {}
  listeners.forEach((l) => l());
}
export function usePrefs() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => prefs);
}

/* ---------------- Theme ---------------- */

export function resolvedTheme(theme = prefs.theme) {
  if (theme === 'system') return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  return theme === 'light' ? 'light' : 'dark';
}
export function applyTheme() {
  const t = resolvedTheme();
  const d = designById(prefs.design);
  document.documentElement.classList.toggle('light', t === 'light');
  document.documentElement.setAttribute('data-design', d.id);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', d.meta[t]);
}
/** Pick a design; it opens in its natural light or dark mode (the user can still switch). */
export function setDesign(id) {
  const d = designById(id);
  setPrefs({ design: d.id, theme: d.theme });
}

/* ---------------- App lock (Face ID / Touch ID / fingerprint via WebAuthn) ---------------- */
// A privacy screen: the phone's own biometric check must pass before the app shows your numbers.

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function lockSupported() {
  try {
    return !!(window.PublicKeyCredential && window.isSecureContext && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()));
  } catch {
    return false;
  }
}

export async function enableLock() {
  const cred = await navigator.credentials.create({
    publicKey: {
      rp: { name: 'Family Budget' },
      user: { id: random(16), name: 'family-budget', displayName: 'Family Budget' },
      challenge: random(32),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
      attestation: 'none',
    },
  });
  if (!cred) throw new Error('Could not set up the lock.');
  setPrefs({ lock: { id: b64(cred.rawId), since: new Date().toISOString() } });
}

export async function unlockWithDevice() {
  const lock = prefs.lock;
  if (!lock) return true;
  const res = await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: unb64(lock.id), transports: ['internal', 'hybrid'] }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  return !!res;
}

export function disableLock() {
  setPrefs({ lock: null });
}
