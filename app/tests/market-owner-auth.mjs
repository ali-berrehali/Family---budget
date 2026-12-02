// Family Market owner sign-in (O-3): email code flow against a fake Supabase Auth.
// No network. Run: node app/tests/market-owner-auth.mjs
import {
  requestCode, verifyCode, refreshSession, signOut, toSession, msUntilRefresh, isExpired,
  validEmail, validCode, normalizeEmail, normalizeCode, AuthRequestError, REFRESH_MARGIN_MS,
} from '../src/market/ownerAuth.js';

let failures = 0;
const check = (name, ok) => { if (!ok) { failures++; console.log('FAIL:', name); } else console.log('ok:', name); };

const calls = [];
const fakeFetch = (status, body) => async (url, init) => {
  calls.push({ url, init, body: JSON.parse(init.body || '{}') });
  return { ok: status < 400, status, json: async () => body };
};
const NOW = Date.parse('2026-12-02T10:00:00Z');
const SESSION_BODY = {
  access_token: 'aaa.bbb.ccc', refresh_token: 'r1', expires_in: 3600, expires_at: Math.floor(NOW / 1000) + 3600,
  user: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.com' },
};

// ---------- input checks ----------
check('valid email accepted', validEmail(' Owner@Example.com '));
check('bad email refused', !validEmail('owner@') && !validEmail('') && !validEmail('a b@c.d'));
check('email is trimmed and lowercased', normalizeEmail(' Owner@Example.COM ') === 'owner@example.com');
check('6-digit code accepted (spaces ignored)', validCode('123 456') && normalizeCode(' 123 456 ') === '123456');
check('short or non-numeric code refused', !validCode('12345') && !validCode('abcdef') && !validCode(''));

// ---------- step 1: request a code ----------
await requestCode(' Owner@Example.com ', { fetchFn: fakeFetch(200, {}) });
const otp = calls.at(-1);
check('requestCode posts to /auth/v1/otp', otp.url.endsWith('/auth/v1/otp') && otp.init.method === 'POST');
check('requestCode never creates an account (create_user:false)', otp.body.create_user === false && otp.body.email === 'owner@example.com');
check('requestCode sends the public key only (no Authorization)', typeof otp.init.headers.apikey === 'string' && !('Authorization' in otp.init.headers));
const unknown = await requestCode('stranger@example.com', { fetchFn: fakeFetch(422, { msg: 'Signups not allowed for otp' }) });
check('an email without an account gets the same answer (does not reveal owners)', unknown.sent === true);
let err = null;
try { await requestCode('owner@example.com', { fetchFn: fakeFetch(429, { msg: 'rate limit' }) }); } catch (e) { err = e; }
check('rate limit is reported', err instanceof AuthRequestError && err.kind === 'rate_limited');
err = null;
try { await requestCode('owner@example.com', { fetchFn: async () => { throw new Error('net'); } }); } catch (e) { err = e; }
check('no connection is reported as offline', err instanceof AuthRequestError && err.kind === 'offline');
err = null; const before = calls.length;
try { await requestCode('not-an-email', { fetchFn: fakeFetch(200, {}) }); } catch (e) { err = e; }
check('a bad email is refused before any request', err?.kind === 'bad_email' && calls.length === before);

// ---------- step 2: verify the code ----------
const s = await verifyCode('owner@example.com', '123 456', { fetchFn: fakeFetch(200, SESSION_BODY), now: NOW });
const ver = calls.at(-1);
check('verifyCode posts type=email with the code', ver.url.endsWith('/auth/v1/verify') && ver.body.type === 'email' && ver.body.token === '123456' && ver.body.email === 'owner@example.com');
check('verifyCode returns a session with token, refresh token, expiry and email',
  s.accessToken === 'aaa.bbb.ccc' && s.refreshToken === 'r1' && s.expiresAt === NOW + 3600e3 && s.email === 'owner@example.com');
err = null;
try { await verifyCode('owner@example.com', '000000', { fetchFn: fakeFetch(403, { msg: 'Token has expired or is invalid' }) }); } catch (e) { err = e; }
check('a wrong or expired code is reported as bad_code', err instanceof AuthRequestError && err.kind === 'bad_code');
err = null;
try { await verifyCode('owner@example.com', '123456', { fetchFn: fakeFetch(200, { nope: true }) }); } catch (e) { err = e; }
check('an answer without a token is never treated as signed in', err instanceof AuthRequestError);

// ---------- session timing ----------
check('refresh is scheduled a minute before expiry', msUntilRefresh(s, NOW) === 3600e3 - REFRESH_MARGIN_MS);
check('an expired session refreshes at once', msUntilRefresh({ ...s, expiresAt: NOW - 1 }, NOW) === 0);
check('isExpired', isExpired({ ...s, expiresAt: NOW }, NOW) && !isExpired(s, NOW) && isExpired(null, NOW));
check('toSession falls back to expires_in', toSession({ access_token: 'x', expires_in: 60 }, NOW).expiresAt === NOW + 60e3);

// ---------- step 3: refresh ----------
const s2 = await refreshSession(s, { fetchFn: fakeFetch(200, { ...SESSION_BODY, access_token: 'new.tok.en', refresh_token: 'r2', user: undefined }), now: NOW });
const ref = calls.at(-1);
check('refresh posts the refresh token', ref.url.endsWith('/auth/v1/token?grant_type=refresh_token') && ref.body.refresh_token === 'r1');
check('refresh returns the new tokens and keeps the email', s2.accessToken === 'new.tok.en' && s2.refreshToken === 'r2' && s2.email === 'owner@example.com');
err = null;
try { await refreshSession(s, { fetchFn: fakeFetch(400, { msg: 'Invalid Refresh Token' }) }); } catch (e) { err = e; }
check('a refused refresh means signed out', err instanceof AuthRequestError && err.kind === 'signed_out');

// ---------- step 4: sign out ----------
await signOut(s, { fetchFn: fakeFetch(204, null) });
const out = calls.at(-1);
check('signOut calls /auth/v1/logout with the session token', out.url.includes('/auth/v1/logout') && out.init.headers.Authorization === 'Bearer aaa.bbb.ccc');
let threw = false;
try { await signOut(s, { fetchFn: async () => { throw new Error('net'); } }); } catch { threw = true; }
check('signOut never throws (the local session is dropped anyway)', !threw);

// ---------- nothing is stored ----------
check('ownerAuth uses no storage (session is memory only)', !/localStorage|sessionStorage|indexedDB/.test(
  (await import('fs')).readFileSync(new URL('../src/market/ownerAuth.js', import.meta.url), 'utf8')));

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll market-owner-auth checks passed');
process.exitCode = failures ? 1 : 0;
