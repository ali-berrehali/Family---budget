// Family Market owner sign-in (O-3): email + one-time code through Supabase Auth.
//
// Plain fetch to the Supabase Auth REST endpoints, like src/sync/sync.js does for the
// database. No new dependency. Flow:
//   1. requestCode(email)  → POST /auth/v1/otp with create_user:false, so an email
//      without an account can never create one (sign-ups are also off in the project).
//   2. verifyCode(email, code) → POST /auth/v1/verify (type 'email') → a session.
//   3. refreshSession(session) → POST /auth/v1/token?grant_type=refresh_token.
//   4. signOut(session) → POST /auth/v1/logout.
// A code (not a magic link) because the app runs on GitHub Pages with a hash router
// and inside an Android WebView, where redirect links are fragile, and mail scanners
// can use up a link before the owner taps it.
//
// The session is kept in memory by the dashboard for this visit only: never written
// to the phone's storage. Whether the account is an OWNER is decided by the
// database (market_owners allowlist, supabase/market_owner_auth.sql), not here.
import { SUPABASE_URL, SUPABASE_KEY } from '../sync/config.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Supabase sends 6-digit codes by default (the length is configurable up to 10).
export const CODE_RE = /^\d{6,10}$/;
// Refresh this long before the access token expires.
export const REFRESH_MARGIN_MS = 60e3;

export const normalizeEmail = (v) => String(v || '').trim().toLowerCase();
export const normalizeCode = (v) => String(v || '').replace(/\s+/g, '');
export const validEmail = (v) => EMAIL_RE.test(normalizeEmail(v));
export const validCode = (v) => CODE_RE.test(normalizeCode(v));

export class AuthRequestError extends Error {
  constructor(kind, message) { super(message || kind); this.name = 'AuthRequestError'; this.kind = kind; }
}

async function authPost(path, body, { fetchFn = fetch, token = '' } = {}) {
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetchFn(`${SUPABASE_URL}/auth/v1/${path}`, {
      method: 'POST', headers, body: JSON.stringify(body || {}),
    });
  } catch {
    throw new AuthRequestError('offline', 'No connection');
  }
  const data = await res.json().catch(() => null);
  if (res.status === 429) throw new AuthRequestError('rate_limited', 'Too many attempts. Wait a minute and try again.');
  if (!res.ok) {
    const msg = data?.msg || data?.message || data?.error_description || data?.error || `Server error (${res.status})`;
    throw new AuthRequestError(res.status >= 500 ? 'server' : 'rejected', String(msg));
  }
  return data;
}

// Session from a /verify or /token answer. Returns null when the answer has no token.
export function toSession(data, now = Date.now()) {
  if (!data || typeof data.access_token !== 'string' || !data.access_token) return null;
  const expiresAt = typeof data.expires_at === 'number'
    ? data.expires_at * 1000
    : now + (typeof data.expires_in === 'number' ? data.expires_in : 3600) * 1000;
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : '',
    expiresAt,
    email: typeof data.user?.email === 'string' ? data.user.email : '',
    userId: typeof data.user?.id === 'string' ? data.user.id : '',
  };
}

// How long to wait before refreshing (0 = refresh now).
export function msUntilRefresh(session, now = Date.now()) {
  if (!session || typeof session.expiresAt !== 'number') return 0;
  return Math.max(0, session.expiresAt - now - REFRESH_MARGIN_MS);
}

export const isExpired = (session, now = Date.now()) =>
  !session || typeof session.expiresAt !== 'number' || session.expiresAt <= now;

// Step 1. Resolves the same way whether or not the email has an account, so the
// screen never reveals who is an owner. Only rate limits and connection errors throw.
export async function requestCode(email, { fetchFn = fetch } = {}) {
  const e = normalizeEmail(email);
  if (!validEmail(e)) throw new AuthRequestError('bad_email', 'Enter a valid email address.');
  try {
    await authPost('otp', { email: e, create_user: false }, { fetchFn });
  } catch (err) {
    if (err.kind === 'rejected') return { sent: true }; // unknown email: same answer
    throw err;
  }
  return { sent: true };
}

// Step 2. Returns a session, or throws AuthRequestError('bad_code').
export async function verifyCode(email, code, { fetchFn = fetch, now = Date.now() } = {}) {
  const e = normalizeEmail(email);
  const c = normalizeCode(code);
  if (!validEmail(e)) throw new AuthRequestError('bad_email', 'Enter a valid email address.');
  if (!validCode(c)) throw new AuthRequestError('bad_code', 'Enter the code from the email.');
  let data;
  try {
    data = await authPost('verify', { type: 'email', email: e, token: c }, { fetchFn });
  } catch (err) {
    if (err.kind === 'rejected') throw new AuthRequestError('bad_code', 'That code is wrong or has expired.');
    throw err;
  }
  const s = toSession(data, now);
  if (!s) throw new AuthRequestError('server', 'Bad response from sign-in.');
  return s;
}

// Step 3. Returns a fresh session, or throws (the owner then signs in again).
export async function refreshSession(session, { fetchFn = fetch, now = Date.now() } = {}) {
  if (!session?.refreshToken) throw new AuthRequestError('signed_out', 'Signed out.');
  let data;
  try {
    data = await authPost('token?grant_type=refresh_token', { refresh_token: session.refreshToken }, { fetchFn });
  } catch (err) {
    if (err.kind === 'rejected') throw new AuthRequestError('signed_out', 'Signed out.');
    throw err;
  }
  const s = toSession(data, now);
  if (!s) throw new AuthRequestError('signed_out', 'Signed out.');
  return { ...s, email: s.email || session.email, userId: s.userId || session.userId };
}

// Step 4. Best effort: the local session is dropped by the caller either way.
export async function signOut(session, { fetchFn = fetch } = {}) {
  if (!session?.accessToken) return;
  try {
    await authPost('logout?scope=local', {}, { fetchFn, token: session.accessToken });
  } catch { /* the token expires on its own within the hour */ }
}
