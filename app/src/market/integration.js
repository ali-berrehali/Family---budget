// Family Market app integration (Phase 10): pure helpers for the Home section and
// deep links. No UI here — the components live in market/ui.jsx and the pages.
// The router itself lives in App.jsx; these helpers pin the integration contract so
// it is unit-tested without a browser.
import { bestDeals } from './engine.js';
import { categoryById } from './config.js';

// Top live deals for the Home "Market" section: the engine's best deals, capped.
// The same content as the Market home's "Today's Best Deals" preview — surfaced on
// Home only, never a second copy of the data. With no live deals this returns [] and
// the Home section shows its honest empty state.
export function topHomeDeals(offers, limit = 3) {
  return bestDeals(offers, limit);
}

// Classify a location hash into the Market route it opens. Mirrors App.jsx and
// Market.jsx: every known Market route resolves; an unknown section (?c=nope), a
// deal/merchant route with an empty id, or any other malformed Market link resolves
// to 'home' — the Phase 2 rule that an invalid link goes Home. Non-Market hashes
// resolve to 'outside' (the app's own routes, handled by the router, not by Market).
// The id/name values are URL-decoded; a name that fails to decode resolves to 'home'.
export function parseMarketHash(hash) {
  const raw = String(hash || '').replace(/^#/, '');
  const [pathname, query = ''] = raw.split('?');
  const seg = pathname.split('/').filter(Boolean);
  if (seg[0] !== 'market') return { kind: 'outside' };
  if (seg.length === 1) {
    const c = new URLSearchParams(query).get('c');
    if (!c) return { kind: 'home' };
    if (c === 'about') return { kind: 'about' };
    const cat = categoryById(c);
    return cat ? { kind: 'category', category: cat.id } : { kind: 'home' };
  }
  if (seg[1] === 'categories' && seg.length === 2) return { kind: 'categories' };
  if (seg[1] === 'admin' && seg.length === 2) return { kind: 'admin' };
  if (seg[1] === 'coupons' && seg.length === 2) return { kind: 'coupons' };
  if (seg[1] === 'rewards' && seg.length === 2) return { kind: 'rewards' };
  if (seg[1] === 'favorites' && seg.length === 2) return { kind: 'favorites' };
  if (seg[1] === 'search' && seg.length === 2) return { kind: 'search', query: new URLSearchParams(query) };
  if (seg[1] === 'deal' && seg.length === 3 && seg[2]) {
    try { return { kind: 'deal', id: decodeURIComponent(seg[2]) }; } catch { return { kind: 'home' }; }
  }
  if (seg[1] === 'merchant' && seg.length === 3 && seg[2]) {
    try { return { kind: 'merchant', name: decodeURIComponent(seg[2]) }; } catch { return { kind: 'home' }; }
  }
  if (seg[1] === 'preview' && seg.length === 2) return { kind: 'preview' };
  if (seg[1] === 'preview' && seg.length === 3 && seg[2]) {
    try { return { kind: 'preview-deal', id: decodeURIComponent(seg[2]) }; } catch { return { kind: 'home' }; }
  }
  if (seg[1] === 'preview' && seg[2] === 'merchant' && seg.length === 4 && seg[3]) {
    try { return { kind: 'preview-merchant', name: decodeURIComponent(seg[3]) }; } catch { return { kind: 'home' }; }
  }
  return { kind: 'home' };
}
