// Shared helpers for the end-to-end tests: a mock of the Supabase family-sync API (same rules as the real
// SQL functions), phones (Pixel 7 browser contexts) and reading/writing the app's encrypted storage.
// LIVE=1 sends requests to the real Supabase project instead of the mock.
const path = require('path');
const crypto = require('crypto');
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const LIVE = process.env.LIVE === '1';
const SUPABASE_URL = 'https://tltyotphmunrcwtpugcc.supabase.co';
const SUPABASE_KEY = 'sb_publishable_AJwsitIg7blLnKnJLimuVQ_6yEAUquJ';

let failures = 0;
const log = (...a) => console.log(...a);
function check(name, ok, detail = '') {
  if (!ok) failures++;
  log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  return ok;
}
const done = () => { log(failures ? `\n${failures} check(s) FAILED` : '\nAll checks passed'); process.exitCode = failures ? 1 : 0; };

// ---------- Mock server ----------
const H = (c) => crypto.createHash('sha256').update(String(c || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()).digest('hex');
const fams = new Map(); // code hash -> family
let tick = 0;
const stamp = () => new Date(Date.now() + tick++).toISOString();
const mock = {
  fams,
  calls: [],
  handle(fn, a) {
    mock.calls.push(fn);
    if (fn === 'fb_create_family') {
      const f = { id: crypto.randomUUID(), name: a.p_name || 'Our Family', owner: a.p_owner_key ? H(a.p_owner_key) : null, recs: new Map() };
      fams.set(H(a.p_code), f);
      return { id: f.id, name: f.name };
    }
    const f = fams.get(H(a.p_code));
    if (!f) return { __err: 'No family found for that code' };
    if (fn === 'fb_family_info') return { id: f.id, name: f.name, records: [...f.recs.values()].filter((r) => !r.deleted).length, has_owner: !!f.owner, server_time: stamp() };
    if (fn === 'fb_pull') return { server_time: stamp(), rows: [...f.recs.values()].filter((r) => !a.p_since || r.updated_at > a.p_since).sort((x, y) => (x.updated_at < y.updated_at ? -1 : 1)) };
    if (fn === 'fb_push') {
      for (const r of a.p_rows) f.recs.set(`${r.entity}|${r.id}`, { entity: r.entity, id: r.id, data: r.deleted ? null : r.data, deleted: !!r.deleted, updated_at: stamp() });
      return { saved: a.p_rows.length, server_time: stamp() };
    }
    if (fn === 'fb_change_code') {
      if (!a.p_owner_key || (f.owner && f.owner !== H(a.p_owner_key))) return { __err: 'Only the family owner can make a new code.' };
      f.owner = f.owner || H(a.p_owner_key);
      fams.delete(H(a.p_code)); fams.set(H(a.p_new_code), f);
      return { ok: true, owner: true };
    }
    if (fn === 'fb_rename_family') { f.name = a.p_name; return { ok: true }; }
    return { __err: `unknown ${fn}` };
  },
};

// ---------- Real server ----------
async function liveRpc(fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}
async function serverRows(code) {
  if (!LIVE) {
    const f = fams.get(H(code));
    return f ? [...f.recs.values()] : null;
  }
  const r = await liveRpc('fb_pull', { p_code: code, p_since: null });
  return r.status === 200 ? r.body.rows : null;
}

// ---------- Phones ----------
let browser;
async function launch() { browser = await chromium.launch(); return browser; }
async function phone(name, { time } = {}) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
  if (time) await ctx.clock.setFixedTime(new Date(time));
  await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, async (route) => {
    const u = new URL(route.request().url());
    const m = u.pathname.match(/\/rest\/v1\/rpc\/(\w+)/);
    // "Offline" = the server cannot be reached (the app itself is still served from this computer).
    if (ctx.offline) return route.abort('internetdisconnected');
    if (LIVE && u.hostname.endsWith('supabase.co')) return route.continue();
    if (!m) return route.abort();
    const out = mock.handle(m[1], JSON.parse(route.request().postData() || '{}'));
    if (out && out.__err) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ message: out.__err }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { if (!/reading 'update'/.test(e.message)) log(`[${name}] PAGE ERROR`, e.message); });
  page.ctx = ctx;
  page.setNet = async (online) => { ctx.offline = !online; await page.evaluate((on) => window.dispatchEvent(new Event(on ? 'online' : 'offline')), online).catch(() => {}); };
  page.label = name;
  return page;
}

// Reads a saved value the way the app does: decrypts with this browser's non-extractable key.
async function readStore(page, key) {
  return page.evaluate(async (key) => {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    if (!raw.startsWith('enc:v1:')) return JSON.parse(raw);
    const db = await new Promise((res, rej) => { const r = indexedDB.open('family-budget-secure', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const k = await new Promise((res) => { const r = db.transaction('keys').objectStore('keys').get('data-key'); r.onsuccess = () => res(r.result); });
    const u = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    const [iv, ct] = raw.slice(7).split('.');
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u(iv) }, k, u(ct))));
  }, key);
}
async function writeStore(page, key, value) {
  return page.evaluate(async ({ key, value }) => {
    const text = JSON.stringify(value);
    const raw = localStorage.getItem(key);
    if (raw && !raw.startsWith('enc:v1:')) { localStorage.setItem(key, text); return; }
    const db = await new Promise((res, rej) => { const r = indexedDB.open('family-budget-secure', 1); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const k = await new Promise((res) => { const r = db.transaction('keys').objectStore('keys').get('data-key'); r.onsuccess = () => res(r.result); });
    if (!k) { localStorage.setItem(key, text); return; }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(text)));
    const b = (a) => btoa(String.fromCharCode(...a));
    localStorage.setItem(key, `enc:v1:${b(iv)}.${b(ct)}`);
  }, { key, value });
}

async function onboard(page, name = 'Sam') {
  await page.goto(BASE);
  await page.getByPlaceholder('Your name').fill(name);
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: /Skip for now|Next/ }).click();
  await page.getByRole('button', { name: /Skip for now|Next/ }).click();
  await page.getByRole('button', { name: 'Go to my budget' }).click();
  await page.waitForTimeout(400);
}

async function syncRound(pages, wait = 1500) {
  for (const p of pages) {
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForTimeout(wait);
  }
}

const shot = (page, file) => page.screenshot({ path: path.join(process.env.OUT_DIR || '.', file) });
const codeOn = async (page) => ((await page.locator('body').innerText()).match(/[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}/) || [])[0];

module.exports = { BASE, LIVE, check, done, log, mock, liveRpc, serverRows, launch, phone, readStore, writeStore, onboard, syncRound, shot, codeOn, get browser() { return browser; } };
