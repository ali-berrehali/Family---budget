// Security tests against the LIVE backend (Supabase project + website). Run from GitHub Actions, which can
// reach the servers. Every check prints PASS/FAIL with the server's actual answer as evidence.
// Creates a few throw-away test families named "CI security test" (they hold no data).
const URL_ = 'https://tltyotphmunrcwtpugcc.supabase.co';
const KEY = 'sb_publishable_AJwsitIg7blLnKnJLimuVQ_6yEAUquJ';
const SITE = process.env.SITE_URL || 'https://ali-berrehali.github.io/Family---budget/';
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  [${detail}]` : ''}`); };
const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHA[b % 32]).join('');
const short = (b) => (typeof b === 'string' ? b : JSON.stringify(b)).slice(0, 140);

async function call(path, opts = {}) {
  // The edge runtime can answer 503 with an empty body while a worker restarts: try again (max 3 times).
  for (let i = 0; ; i++) {
    const r = await call1(path, opts);
    if (!(r.status >= 500 && r.body === '') || i === 2) return r;
    await new Promise((res) => setTimeout(res, 1500));
  }
}
async function call1(path, { method = 'POST', body, headers = {}, raw = false } = {}) {
  const r = await fetch(URL_ + path, { method, headers: { apikey: KEY, ...(raw ? {} : { 'Content-Type': 'application/json' }), ...headers }, body: raw ? body : body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json };
}
const rpc = (fn, args, headers) => call(`/rest/v1/rpc/${fn}`, { body: args, headers });
const msg = (r) => `${r.status} ${short(r.body?.message || r.body)}`;

console.log(`Live security tests at ${new Date().toISOString()}\n`);

console.log('-- 1. Direct database access with the public key --');
for (const t of ['families', 'family_records', 'rental_listings', 'plaid_items', 'plaid_rate', 'app_rate']) {
  const r = await call(`/rest/v1/${t}?select=*&limit=5`, { method: 'GET' });
  const rows = Array.isArray(r.body) ? r.body.length : 0;
  check(`Read table ${t} directly: refused / no rows`, r.status >= 400 || rows === 0, msg(r));
}
{
  const r = await call('/rest/v1/family_records', { body: { family_id: '00000000-0000-0000-0000-000000000000', entity: 'Expense', id: 'x', data: {} } });
  check('Insert into family_records directly: refused', r.status >= 400, msg(r));
  const r2 = await call('/rest/v1/families?id=neq.00000000-0000-0000-0000-000000000000', { method: 'DELETE' });
  check('Delete families directly: refused / nothing deleted', r2.status >= 400 || (Array.isArray(r2.body) && r2.body.length === 0) || r2.body === '', msg(r2));
}
for (const fn of ['fb_hash', 'fb_family_id', 'app_hit', 'rl_maintenance', 'rl_caller']) {
  const r = await rpc(fn, fn === 'app_hit' ? { p_key: 'x', p_limit: 1, p_window_secs: 1 } : fn === 'rl_maintenance' ? { p_limit: 1 } : fn === 'rl_caller' ? {} : { p_code: 'x' });
  check(`Internal function ${fn} cannot be called`, r.status >= 400, msg(r));
}

console.log('\n-- 2. Family code authentication --');
{
  const r = await rpc('fb_pull', { p_code: rnd(16), p_since: null });
  check('Random family code is rejected', r.status >= 400 && /No family found/.test(r.body?.message), msg(r));
  const r2 = await rpc('fb_create_family', { p_code: 'SHORT', p_name: 'x', p_owner_key: rnd(32) });
  check('Too-short family code cannot be used to create a family', r2.status >= 400, msg(r2));
  console.log('   Code space: 32^16 = 2^80 possible codes; server stores only SHA-256 of the code.');
}
const code = rnd(16), owner = rnd(32);
{
  const r = await rpc('fb_create_family', { p_code: code, p_name: 'CI security test', p_owner_key: owner });
  check('Create test family (with owner key)', r.status === 200 && r.body?.id, msg(r));
  const info = await rpc('fb_family_info', { p_code: code });
  check('Family has an owner', info.body?.has_owner === true, msg(info));
}

console.log('\n-- 3. Sync API input limits --');
{
  const now = new Date().toISOString();
  let r = await rpc('fb_push', { p_code: code, p_rows: [{ entity: 'Evil', id: 'x', data: { a: 1 }, deleted: false, updated_at: now }] });
  const evil = await rpc('fb_pull', { p_code: code, p_since: null });
  check('Unknown record type is not stored (rejected or silently dropped)', (r.status >= 400 || r.body?.saved === 0) && !(evil.body?.rows || []).some((x) => x.entity === 'Evil'), msg(r));
  r = await rpc('fb_push', { p_code: code, p_rows: [{ entity: 'Expense', id: 'big', data: { note: 'x'.repeat(250000) }, deleted: false, updated_at: now }] });
  check('Record over 200 KB is rejected', r.status >= 400, msg(r));
  r = await rpc('fb_push', { p_code: code, p_rows: Array.from({ length: 1001 }, (_, i) => ({ entity: 'Expense', id: `e${i}`, data: { amount: 1 }, deleted: false, updated_at: now })) });
  check('More than 1000 rows in one push is rejected', r.status >= 400, msg(r));
  r = await rpc('fb_push', { p_code: code, p_rows: [{ entity: 'Expense', id: 'ok1', data: { amount: 5, merchant: '<img src=x onerror=alert(1)>' }, deleted: false, updated_at: now }] });
  check('Normal record is accepted', r.status === 200, msg(r));
  const pull = await rpc('fb_pull', { p_code: code, p_since: null });
  check('Data comes back exactly as text (no server-side HTML handling)', pull.body?.rows?.[0]?.data?.merchant === '<img src=x onerror=alert(1)>', msg(pull));
  const other = await rpc('fb_pull', { p_code: rnd(16), p_since: null });
  check('Another code cannot see this family\'s records', other.status >= 400, msg(other));
}

console.log('\n-- 4. Changing the family code (owner only) --');
{
  const code2 = rnd(16);
  let r = await rpc('fb_change_code', { p_code: code, p_new_code: code2, p_owner_key: rnd(32) });
  check('Member without the owner key cannot change the code', r.status >= 400 && /owner/.test(r.body?.message), msg(r));
  r = await rpc('fb_change_code', { p_code: code, p_new_code: code2 });
  check('Old app call without owner key is refused', r.status >= 400, msg(r));
  r = await rpc('fb_change_code', { p_code: code, p_new_code: code2, p_owner_key: owner });
  check('Owner can change the code', r.status === 200, msg(r));
  r = await rpc('fb_pull', { p_code: code, p_since: null });
  check('Old code is revoked immediately (pull)', r.status >= 400, msg(r));
  r = await rpc('fb_push', { p_code: code, p_rows: [] });
  check('Old code is revoked immediately (push)', r.status >= 400, msg(r));
  r = await rpc('fb_pull', { p_code: code2, p_since: null });
  check('New code reaches the same data', r.status === 200 && r.body.rows.length === 1, msg(r));
}

console.log('\n-- 5. Community rentals --');
{
  const fake = '00000000-0000-0000-0000-000000000000';
  let r = await rpc('rl_update', { p_id: fake, p_code: rnd(16), p_data: { title: 'x' } });
  check('Editing a listing without its edit code fails', r.status >= 400, msg(r));
  r = await rpc('rl_delete', { p_id: fake, p_code: rnd(16) });
  check('Deleting a listing without its edit code fails', r.status >= 400 || r.body === false || r.body?.deleted === false, msg(r));
  r = await rpc('rl_report', { p_id: fake, p_reason: 'spam' });
  check('Reporting a listing that does not exist fails', r.status >= 400, msg(r));
  const base = { title: 'CI test listing', price_cents: 100000, beds: 1, baths: 1, address: '1 Main St', city: 'Austin', state: 'TX', lat: 30.27, lon: -97.74, contact_phone: '512-555-0100', contact_email: 'ci@example.com' };
  r = await rpc('rl_create', { p_code: rnd(16), p_data: { ...base, contact_email: 'not-an-email', photos: ['u/does-not-exist-123.jpg'] } });
  check('Listing with a bad email is rejected', r.status >= 400 && /email/.test(r.body?.message), msg(r));
  r = await rpc('rl_create', { p_code: rnd(16), p_data: { ...base, photos: ['u/never-uploaded-1234.jpg'] } });
  check('Listing with a photo that was never uploaded is rejected', r.status >= 400 && /photo/.test(r.body?.message), msg(r));
  r = await rpc('rl_create', { p_code: rnd(16), p_data: { ...base, photos: ['https://evil.example/x.jpg'] } });
  check('Listing pointing to an outside photo URL is rejected', r.status >= 400 && /photo/.test(r.body?.message), msg(r));
  r = await rpc('rl_search', { p_lat: 30.27, p_lon: -97.74, p_radius: 50, p_max_price: null, p_min_beds: 0, p_limit: 5 });
  const leaks = Array.isArray(r.body) && r.body.some((l) => 'code_hash' in l || 'edit_code' in l || 'reporter' in l);
  check('Search results never include edit codes or hashes', r.status === 200 && !leaks, `${r.status}, ${Array.isArray(r.body) ? r.body.length : 0} results`);
}

console.log('\n-- 6. Photo storage --');
{
  const up = (name, type, bytes) => call(`/storage/v1/object/listing-photos/${name}`, { raw: true, body: bytes, headers: { 'Content-Type': type, 'x-upsert': 'false', Authorization: `Bearer ${KEY}` } });
  let r = await up(`u/${crypto.randomUUID()}.jpg`, 'text/html', new TextEncoder().encode('<script>alert(1)</script>'));
  check('HTML upload is rejected', r.status >= 400, msg(r));
  r = await up(`u/${crypto.randomUUID()}.svg`, 'image/svg+xml', new TextEncoder().encode('<svg onload="alert(1)"/>'));
  check('SVG upload is rejected', r.status >= 400, msg(r));
  const big = new Uint8Array(800 * 1024); big[0] = 0xff; big[1] = 0xd8;
  r = await up(`u/${crypto.randomUUID()}.jpg`, 'image/jpeg', big);
  check('Photo over 700 KB is rejected', r.status >= 400, msg(r));
  r = await up(`other/${crypto.randomUUID()}.jpg`, 'image/jpeg', new Uint8Array([0xff, 0xd8, 0xff]));
  check('Upload outside the u/ folder is rejected', r.status >= 400, msg(r));
  r = await call('/storage/v1/object/list/listing-photos', { body: { prefix: 'u/', limit: 5 } });
  check('Listing all photos is refused or empty', r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0), msg(r));
  r = await call('/storage/v1/object/listing-photos', { method: 'DELETE', body: { prefixes: ['u/x.jpg'] } });
  check('Deleting photos is refused or does nothing', r.status >= 400 || (Array.isArray(r.body) && r.body.length === 0), msg(r));
}

console.log('\n-- 7. Edge functions --');
{
  let r = await call('/functions/v1/plaid', { body: { action: 'link_token' }, headers: { Origin: 'https://evil.example' } });
  check('Bank function refuses requests from other websites', r.status === 403 || r.status === 401, msg(r));
  r = await call('/functions/v1/plaid', { body: { action: 'link_token' } });
  check('Bank function refuses requests with no website origin', r.status === 403 || r.status === 401, msg(r));
  r = await call('/functions/v1/maintenance', { body: {} });
  check('Maintenance function reveals no data', r.status < 500 && !/code_hash|service_role|eyJ/.test(JSON.stringify(r.body)), msg(r));
}

console.log('\n-- 8. Website --');
{
  const html = await (await fetch(SITE)).text();
  const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  check('Content Security Policy is on the live page', /default-src 'self'/.test(csp) && /object-src 'none'/.test(csp), csp.slice(0, 120));
  check('No inline scripts that the CSP would need to allow', !/script-src[^;]*'unsafe-inline'/.test(csp));
  const scripts = [...html.matchAll(/src="([^"]+\.js)"/g)].map((m) => new URL(m[1], SITE).href);
  let bundle = '';
  for (const s of scripts) bundle += await (await fetch(s)).text();
  const assets = [...bundle.matchAll(/"(\.?\/?assets\/[\w.-]+\.js)"/g)].map((m) => new URL(m[1].replace(/^\.?\//, ''), SITE).href);
  for (const s of [...new Set(assets)].slice(0, 30)) bundle += await (await fetch(s)).text().catch(() => '');
  check('No secret keys in the shipped JavaScript', !/service_role|sb_secret_|PLAID_SECRET|-----BEGIN/.test(bundle), `${Math.round(bundle.length / 1024)} KB scanned`);
  const jwts = [...bundle.matchAll(/eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/g)].map((m) => JSON.parse(Buffer.from(m[0].split('.')[1], 'base64url').toString()).role);
  check('No service-role JWT in the shipped JavaScript', !jwts.includes('service_role'), `jwts=${JSON.stringify(jwts)}`);
}

console.log('\n-- 9. Network limits cannot be bypassed by faking X-Forwarded-For --');
{
  // Cloudflare itself refuses a request that tries to set CF-Connecting-IP.
  const cf = await rpc('fb_pull', { p_code: rnd(16), p_since: null }, { 'CF-Connecting-IP': '1.2.3.4' });
  check('A forged CF-Connecting-IP header is refused by Cloudflare', cf.status === 403 || cf.status === 400, `${cf.status} ${short(cf.body?.message || cf.body).slice(0, 80)}`);
  // The per-network limit is 10 new families a day. Send 12 with a different fake X-Forwarded-For / X-Real-IP each.
  let ok = 0, blocked = 0, lastMsg = '';
  for (let i = 0; i < 12; i++) {
    const fake = `${10 + i}.${i}.${i}.${i}`;
    const r = await rpc('fb_create_family', { p_code: rnd(16), p_name: 'CI security test', p_owner_key: rnd(32) }, { 'X-Forwarded-For': fake, 'X-Real-IP': fake });
    if (r.status === 200) ok++;
    else if (/Too many new families/.test(r.body?.message || '')) { blocked++; lastMsg = r.body.message; }
    else lastMsg = `${r.status} ${short(r.body)}`;
  }
  check('Faked X-Forwarded-For / X-Real-IP do not reset the per-network limit', blocked >= 2 && ok + blocked === 12 && ok <= 10, `${ok} created, ${blocked} blocked: ${lastMsg}`);
}

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
process.exitCode = failed ? 1 : 0;
