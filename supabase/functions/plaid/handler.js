// Family Budget bank linking (Plaid). Runs as a Supabase Edge Function.
//
// Secrets (set in Supabase > Edge Functions > Secrets, never in the app):
//   PLAID_CLIENT_ID, PLAID_SECRET   from dashboard.plaid.com > Developers > Keys
//   PLAID_ENV                       "sandbox" (free, test banks) or "production" (real banks, needs Plaid approval)
//   TOKEN_ENC_KEY                   32 random bytes, base64. Encrypts Plaid access tokens at rest.
//   PLAID_REDIRECT_URI              optional, needed for OAuth banks in production (must be registered with Plaid)
//   PLAID_ANDROID_PACKAGE           optional, "com.familybudget.app" when using Plaid's native Android SDK
//   ALLOWED_ORIGINS                 optional, comma separated. Defaults to the web app and the Android app.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase automatically.
//
// The phone never sees a Plaid access token. After linking it gets an opaque "item reference" (random 32 bytes);
// the database stores only its SHA-256 hash next to the encrypted access token.

const DEFAULT_ORIGINS = ['https://ali-berrehali.github.io', 'https://localhost', 'http://localhost', 'capacitor://localhost'];
const LIMITS = {
  status: [120, 3600],
  link_token: [20, 3600],
  exchange: [10, 3600],
  accounts: [120, 3600],
  transactions: [120, 3600],
  remove: [30, 3600],
};

const enc = new TextEncoder();
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function sha256Hex(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

class HttpError extends Error {
  constructor(status, code, message, extra = {}) { super(message); this.status = status; this.code = code; this.extra = extra; }
}

function corsHeaders(origin, env) {
  const allowed = (env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : DEFAULT_ORIGINS);
  const ok = origin && allowed.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : allowed[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, apikey, authorization, x-client-info',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const json = (status, body, headers) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const str = (v, max = 200) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

export function plaidConfigured(env) {
  return !!(env.PLAID_CLIENT_ID && env.PLAID_SECRET && env.TOKEN_ENC_KEY && ['sandbox', 'production'].includes(env.PLAID_ENV || 'sandbox'));
}

export async function handle(req, { env, fetch: fetchImpl = fetch }) {
  const origin = req.headers.get('origin') || '';
  const cors = corsHeaders(origin, env);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { error: { code: 'METHOD', message: 'Use POST.' } }, cors);

  // The app (web and Android WebView) always sends Origin. Requests from other pages, or with no Origin at all
  // (scripts, curl), are refused before anything else, so they learn nothing about the setup.
  const allowed = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : DEFAULT_ORIGINS;
  if (!origin || !allowed.includes(origin)) return json(403, { error: { code: 'ORIGIN', message: 'Not allowed.' } }, cors);

  let body;
  try {
    const text = await req.text();
    if (text.length > 20000) throw new Error('too big');
    body = JSON.parse(text || '{}');
  } catch {
    return json(400, { error: { code: 'BAD_JSON', message: 'Bad request.' } }, cors);
  }
  const action = str(body.action, 30);
  if (!action || !LIMITS[action]) return json(400, { error: { code: 'BAD_ACTION', message: 'Unknown action.' } }, cors);

  const ctx = makeContext(env, fetchImpl);
  try {
    // cf-connecting-ip is set by Cloudflare and cannot be faked by the caller; the first x-forwarded-for entry can.
    const ip = (req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0]).trim() || 'unknown';
    const [limit, windowSecs] = LIMITS[action];
    if (ctx.dbReady && !(await ctx.rpc('plaid_hit', { p_key: `${await sha256Hex(ip)}:${action}`, p_limit: limit, p_window_secs: windowSecs }))) {
      throw new HttpError(429, 'RATE_LIMITED', 'Too many tries. Please wait a few minutes and try again.');
    }
    if (action === 'status') return json(200, { configured: plaidConfigured(env), env: env.PLAID_ENV || 'sandbox' }, cors);
    if (!plaidConfigured(env)) throw new HttpError(503, 'NOT_CONFIGURED', 'Bank linking is not switched on yet. You can add accounts by hand.');
    const out = await ACTIONS[action](body, ctx);
    return json(200, out, cors);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: { code: e.code, message: e.message, ...e.extra } }, cors);
    console.error('plaid function error', e && e.message);
    return json(500, { error: { code: 'SERVER', message: 'Something went wrong. Please try again.' } }, cors);
  }
}

function makeContext(env, fetchImpl) {
  const base = env.PLAID_ENV === 'production' ? 'https://production.plaid.com' : 'https://sandbox.plaid.com';
  const dbReady = !!(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
  const dbHeaders = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };

  async function plaid(path, payload) {
    const res = await fetchImpl(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Plaid-Version': '2020-09-14' },
      body: JSON.stringify({ client_id: env.PLAID_CLIENT_ID, secret: env.PLAID_SECRET, ...payload }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = data.error_code || 'PLAID_ERROR';
      const reconnect = ['ITEM_LOGIN_REQUIRED', 'PENDING_EXPIRATION', 'PENDING_DISCONNECT', 'INVALID_UPDATED_USERNAME', 'ITEM_LOCKED', 'USER_PERMISSION_REVOKED'].includes(code);
      const status = reconnect ? 'reconnect' : code === 'PRODUCT_NOT_READY' ? 'pending' : 'failed';
      const message = reconnect ? 'Your bank needs you to sign in again.'
        : status === 'pending' ? 'Your bank is still getting your data ready. Try again in a minute.'
        : data.display_message || 'Your bank could not be reached. Try again later.';
      throw new HttpError(res.status === 429 ? 429 : 502, code, message, { status });
    }
    return data;
  }

  async function db(path, init = {}) {
    if (!dbReady) throw new Error('database not configured');
    const res = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...dbHeaders, ...(init.headers || {}) } });
    if (!res.ok) throw new Error(`db ${res.status}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  const rpc = (fn, args) => db(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });

  async function key() {
    const raw = unb64(env.TOKEN_ENC_KEY);
    if (raw.length !== 32) throw new Error('TOKEN_ENC_KEY must be 32 bytes (base64)');
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
  async function encrypt(text) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(), enc.encode(text));
    return `${b64(iv)}.${b64(ct)}`;
  }
  async function decrypt(blob) {
    const [iv, ct] = blob.split('.');
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(), unb64(ct));
    return new TextDecoder().decode(pt);
  }

  async function item(ref) {
    const r = str(ref, 100);
    if (!r) throw new HttpError(400, 'BAD_REF', 'Missing account reference.');
    const rows = await db(`plaid_items?ref_hash=eq.${await sha256Hex(r)}&select=*`);
    if (!rows || !rows.length) throw new HttpError(404, 'NOT_FOUND', 'This bank connection no longer exists. Connect it again.', { status: 'failed' });
    return { row: rows[0], accessToken: await decrypt(rows[0].access_token_enc), hash: rows[0].ref_hash };
  }
  async function setStatus(hash, status) {
    await db(`plaid_items?ref_hash=eq.${hash}`, { method: 'PATCH', body: JSON.stringify({ status, updated_at: new Date().toISOString() }) });
  }

  return { env, plaid, db, rpc, dbReady, encrypt, decrypt, item, setStatus };
}

const cleanAccount = (a) => ({
  account_id: a.account_id,
  name: a.name,
  official_name: a.official_name || null,
  mask: a.mask || null,
  type: a.type,
  subtype: a.subtype || null,
  current: a.balances?.current ?? null,
  available: a.balances?.available ?? null,
  currency: a.balances?.iso_currency_code || 'USD',
});

const cleanTxn = (t) => ({
  transaction_id: t.transaction_id,
  account_id: t.account_id,
  amount: t.amount, // Plaid: positive = money out, negative = money in
  date: t.date,
  name: t.merchant_name || t.name,
  category: t.personal_finance_category?.primary || null,
  pending: !!t.pending,
});

const ACTIONS = {
  // A short-lived token that opens Plaid Link on the phone. With item_ref it opens "update mode" to sign in again.
  async link_token(body, ctx) {
    const device = str(body.device_id, 100);
    if (!device) throw new HttpError(400, 'BAD_DEVICE', 'Missing device id.');
    const payload = {
      client_name: 'Family Budget',
      language: 'en',
      country_codes: ['US'],
      user: { client_user_id: await sha256Hex(`fb:${device}`) },
    };
    if (ctx.env.PLAID_REDIRECT_URI) payload.redirect_uri = ctx.env.PLAID_REDIRECT_URI;
    if (ctx.env.PLAID_ANDROID_PACKAGE && body.platform === 'android') payload.android_package_name = ctx.env.PLAID_ANDROID_PACKAGE;
    if (body.item_ref) {
      payload.access_token = (await ctx.item(body.item_ref)).accessToken;
    } else {
      payload.products = ['transactions'];
      payload.transactions = { days_requested: 90 };
    }
    const r = await ctx.plaid('/link/token/create', payload);
    return { link_token: r.link_token, expiration: r.expiration };
  },

  // Swap the one-time public token from Plaid Link for an access token, which stays on the server.
  async exchange(body, ctx) {
    const publicToken = str(body.public_token, 300);
    if (!publicToken) throw new HttpError(400, 'BAD_TOKEN', 'Missing token.');
    const ex = await ctx.plaid('/item/public_token/exchange', { public_token: publicToken });
    const ref = b64url(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await sha256Hex(ref);
    const inst = body.institution && typeof body.institution === 'object' ? body.institution : {};
    await ctx.db('plaid_items', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        ref_hash: hash, item_id: ex.item_id, access_token_enc: await ctx.encrypt(ex.access_token),
        institution_id: str(inst.institution_id, 50), institution_name: str(inst.name, 120), status: 'connected',
      }),
    });
    const acc = await ctx.plaid('/accounts/get', { access_token: ex.access_token });
    return { item_ref: ref, accounts: acc.accounts.map(cleanAccount) };
  },

  // Latest balances (Plaid's cached balances; no extra per-call fee).
  async accounts(body, ctx) {
    const it = await ctx.item(body.item_ref);
    try {
      const acc = await ctx.plaid('/accounts/get', { access_token: it.accessToken });
      if (it.row.status !== 'connected') await ctx.setStatus(it.hash, 'connected');
      return { status: 'connected', accounts: acc.accounts.map(cleanAccount) };
    } catch (e) {
      if (e instanceof HttpError && e.extra.status) await ctx.setStatus(it.hash, e.extra.status).catch(() => {});
      throw e;
    }
  },

  // New, changed and removed transactions since the cursor the phone sends.
  async transactions(body, ctx) {
    const it = await ctx.item(body.item_ref);
    let cursor = str(body.cursor, 2000) || undefined;
    const added = [], modified = [], removed = [];
    for (let page = 0; page < 10; page++) {
      const r = await ctx.plaid('/transactions/sync', { access_token: it.accessToken, cursor, count: 250 });
      added.push(...r.added.map(cleanTxn));
      modified.push(...r.modified.map(cleanTxn));
      removed.push(...r.removed.map((x) => x.transaction_id));
      cursor = r.next_cursor;
      if (!r.has_more) break;
    }
    return { added, modified, removed, cursor };
  },

  // Disconnect at Plaid and forget the access token.
  async remove(body, ctx) {
    let it;
    try { it = await ctx.item(body.item_ref); } catch (e) { if (e.code === 'NOT_FOUND') return { removed: true }; throw e; }
    try { await ctx.plaid('/item/remove', { access_token: it.accessToken }); } catch (e) { if (!(e instanceof HttpError)) throw e; }
    await ctx.db(`plaid_items?ref_hash=eq.${it.hash}`, { method: 'DELETE' });
    return { removed: true };
  },
};
