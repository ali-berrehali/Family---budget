// Security tests for Family Market (Phase 12, QA & Security). No browser needed.
//
// What this pins down:
//  - URLs: only https, no credentials, no javascript:/data:/protocol-relative —
//    so a poisoned feed can never smuggle an executable link or image into the UI.
//  - Injection strings (XSS payloads, SQL metacharacters) in text fields are inert
//    text: the engine validates them as text, React renders them escaped, and the
//    database path is a parameterized RPC (jsonb) — there is no string-built SQL.
//  - Share links encode the id, so a crafted id cannot break out of the route.
//  - Static guards: no market module imports budget data, and demo content is
//    imported by the preview route only.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { validateOffer, outboundUrl, safeUrl, visibleOffers } from '../src/market/offers.js';
import { buildAffiliateUrl, validTag, networkById } from '../src/market/affiliate.js';
import { merchantWebsite } from '../src/market/merchants.js';
import { buildInsertOffer, validateInsertOffer } from '../src/market/admin.js';
import { dealLink } from '../src/market/share.js';
import { parseMarketHash } from '../src/market/integration.js';

let failures = 0;
const check = (name, ok, detail = '') => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };
const NOW = Date.parse('2026-11-30T12:00:00Z');
const iso = (h) => new Date(NOW + h * 3600e3).toISOString();
const base = { id: 'o1', category: 'deals', title: 'Kids rain boots', merchant: 'Shoe Store', url: 'https://shop.example.com/boots', source: { name: 'Shoe Store', kind: 'merchant' }, fetchedAt: iso(-1) };

console.log('Family Market security\\n');

// ---------- URL gate (safeUrl) ----------
check('safeUrl accepts a plain https URL', safeUrl('https://shop.example.com/boots')?.toString() === 'https://shop.example.com/boots');
check('safeUrl rejects javascript:', safeUrl('javascript:alert(1)') === null);
check('safeUrl rejects javascript: with mixed case/whitespace', safeUrl('JaVaScRiPt:alert(1)') === null);
check('safeUrl rejects data:text/html', safeUrl('data:text/html,<script>alert(1)</script>') === null);
check('safeUrl rejects http (not https)', safeUrl('http://shop.example.com') === null);
check('safeUrl rejects protocol-relative URLs', safeUrl('//shop.example.com/boots') === null);
check('safeUrl rejects credentials in the URL', safeUrl('https://user:pass@shop.example.com') === null);
check('safeUrl rejects ftp:', safeUrl('ftp://shop.example.com/file') === null);
check('safeUrl rejects empty / non-string input', safeUrl('') === null && safeUrl(null) === null && safeUrl(42) === null);

// ---------- Outbound links never render an unsafe href ----------
check('outboundUrl returns null for javascript: links', outboundUrl({ ...base, url: 'javascript:alert(1)' }) === null);
check('outboundUrl returns null for http links', outboundUrl({ ...base, url: 'http://shop.example.com' }) === null);
check('outboundUrl returns null for data: links', outboundUrl({ ...base, url: 'data:text/html,x' }) === null);
check('buildAffiliateUrl returns null for unsafe links', buildAffiliateUrl('javascript:alert(1)', 'amazon', 'x-20') === null);
check('a tag with query-string injection is never added', buildAffiliateUrl('https://www.amazon.com/dp/B0', 'amazon', 'evil-20&admin=1') === 'https://www.amazon.com/dp/B0');
check('validTag rejects a tag carrying extra parameters', !validTag('evil-20&admin=1', networkById('amazon')));
check('merchant website ignores unsafe offer URLs', merchantWebsite([{ ...base, url: 'javascript:alert(1)' }]) === null);
check('merchant website is the https origin of a safe offer URL', merchantWebsite([base]) === 'https://shop.example.com');

// ---------- Image validation (Phase 12) ----------
check('offer with an https image passes', validateOffer({ ...base, image: 'https://cdn.example.com/img.jpg' }).ok);
check('offer with an http image is rejected', !validateOffer({ ...base, image: 'http://cdn.example.com/img.jpg' }).ok);
check('offer with a javascript: image is rejected', !validateOffer({ ...base, image: 'javascript:alert(1)' }).ok);
check('offer with a data: image is rejected', !validateOffer({ ...base, image: 'data:image/svg+xml,<svg onload=alert(1)>' }).ok);
check('offer with an empty image passes', validateOffer({ ...base, image: '' }).ok);
check('offer without an image passes', validateOffer(base).ok);

// ---------- Merchant length mirrors the database CHECK (1–80) ----------
check('merchant of 80 chars passes', validateOffer({ ...base, merchant: 'M'.repeat(80) }).ok);
check('merchant of 81 chars is rejected', !validateOffer({ ...base, merchant: 'M'.repeat(81) }).ok);

// ---------- Injection strings are inert text, not code ----------
// React renders every title/merchant/area as text (no dangerouslySetInnerHTML
// anywhere in the module), and the database path is a parameterized RPC — so a
// payload string is data, never code. The engine must treat it as ordinary text.
const xssTitle = '<img src=x onerror=alert(1)>';
check('XSS string in a title validates as inert text', validateOffer({ ...base, title: xssTitle }).ok);
check('XSS string in a title passes through the engine verbatim as data', visibleOffers([{ ...base, title: xssTitle }], { now: NOW })[0]?.title === xssTitle);
const sqlTitle = "'; DROP TABLE market_offers; --";
check('SQL metacharacters in a title validate as inert text', validateOffer({ ...base, title: sqlTitle }).ok);
check('XSS string in a merchant name validates as inert text', validateOffer({ ...base, merchant: '<script>alert(1)</script>' }).ok);
check('XSS string in an area validates as inert text', validateOffer({ ...base, category: 'property', area: '"><svg onload=alert(1)>' }).ok);
check('coupon code with markup is rejected by the code pattern', !validateOffer({ ...base, category: 'coupons', code: '<script>', expiresAt: iso(5) }).ok);

// ---------- Owner insert (admin.js): same rules, same gate ----------
const form = { category: 'deals', title: 'Test deal', merchant: 'Shop', url: 'https://shop.example.com/x', price: '10', listPrice: '20' };
check('insert with a javascript: URL is rejected', !validateInsertOffer(buildInsertOffer({ ...form, url: 'javascript:alert(1)' }, NOW)).ok);
check('insert with an http URL is rejected', !validateInsertOffer(buildInsertOffer({ ...form, url: 'http://shop.example.com/x' }, NOW)).ok);
check('insert with an http image is rejected', !validateInsertOffer(buildInsertOffer({ ...form, image: 'http://cdn.example.com/i.jpg' }, NOW)).ok);
check('insert with an XSS title validates as inert text', validateInsertOffer(buildInsertOffer({ ...form, title: xssTitle }, NOW)).ok);
check('insert with SQL metacharacters in the title validates as inert text', validateInsertOffer(buildInsertOffer({ ...form, title: sqlTitle }, NOW)).ok);
check('insert with a 141-char title is rejected', !validateInsertOffer(buildInsertOffer({ ...form, title: 'T'.repeat(141) }, NOW)).ok);
check('insert with an 81-char merchant is rejected', !validateInsertOffer(buildInsertOffer({ ...form, merchant: 'M'.repeat(81) }, NOW)).ok);

// ---------- Share links: the id is encoded, it cannot break out of the route ----------
check('share link encodes a slash in the id', dealLink('../../admin', 'https://app.example.com/#/market') === 'https://app.example.com/#/market/deal/..%2F..%2Fadmin');
check('share link encodes a hash in the id', dealLink('x#y', 'https://app.example.com/#/market') === 'https://app.example.com/#/market/deal/x%23y');
check('share link keeps a plain id readable', dealLink('demo-1', 'https://app.example.com/#/market') === 'https://app.example.com/#/market/deal/demo-1');

// ---------- Deep-link parsing never executes hash content ----------
// A crafted id is classified as data: the deal page looks it up and shows
// "not available" — the string is never evaluated, never used as a URL.
const parsed = parseMarketHash('#/market/deal/javascript:alert(1)');
check('a hash carrying javascript: parses as an inert deal id', parsed.kind === 'deal' && parsed.id === 'javascript:alert(1)');
check('a hash with markup resolves to home, not a route', parseMarketHash('#/market/<script>').kind === 'home');
check('an unknown market section resolves to home', parseMarketHash('#/market/admin\');DROP').kind === 'home');

// ---------- Static guards: no budget data in the module, demo stays in preview ----------
const srcDir = path.dirname(fileURLToPath(import.meta.url));
const marketFiles = readdirSync(path.join(srcDir, '../src/market')).filter((f) => f.endsWith('.js') || f.endsWith('.jsx'));
const pageFiles = readdirSync(path.join(srcDir, '../src/pages')).filter((f) => f.startsWith('Market'));
const read = (dir, f) => readFileSync(path.join(srcDir, dir, f), 'utf8');
let budgetLeak = null;
for (const f of marketFiles) {
  const src = read('../src/market', f);
  if (/from ['"]@\/api\/store['"]/.test(src) || /from ['"]\.\.\/sync\/sync['"]/.test(src) || /from ['"]@\/sync\//.test(src)) budgetLeak = `market/${f}`;
  // Only the two network modules may read the public project URL + publishable key:
  // curated.js (offer RPCs) and ownerAuth.js (owner sign-in, O-3). Neither touches budget data.
  if (/sync\/config/.test(src) && f !== 'curated.js' && f !== 'ownerAuth.js') budgetLeak = `market/${f} (sync/config outside curated.js / ownerAuth.js)`;
}
for (const f of pageFiles) {
  const src = read('../src/pages', f);
  if (/from ['"]@\/api\/store['"]/.test(src) || /sync\/sync/.test(src)) budgetLeak = `pages/${f}`;
}
check('no market module imports budget data (store/sync)', budgetLeak === null, budgetLeak || '');
let demoLeak = null;
for (const f of marketFiles) {
  if (/from ['"]\.\/demo['"]/.test(read('../src/market', f)) || /from ['"]@\/market\/demo['"]/.test(read('../src/market', f))) demoLeak = `market/${f}`;
}
for (const f of pageFiles) {
  if (f !== 'MarketPreview.jsx' && /market\/demo/.test(read('../src/pages', f))) demoLeak = `pages/${f}`;
}
check('demo content is imported by the preview route only', demoLeak === null, demoLeak || '');
check('no dangerouslySetInnerHTML anywhere in the market module', ![...marketFiles].some((f) => /dangerouslySetInnerHTML/.test(read('../src/market', f))) && !pageFiles.some((f) => /dangerouslySetInnerHTML/.test(read('../src/pages', f))));
check('no eval / new Function anywhere in the market module', ![...marketFiles].some((f) => /\beval\s*\(|new Function/.test(read('../src/market', f))));

console.log(`\n${failures ? `${failures} check(s) failed` : 'All market-security checks passed'}`);
process.exitCode = failures ? 1 : 0;
