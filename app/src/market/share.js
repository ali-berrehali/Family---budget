// Family Market share (Phase 10): share an offer through the Web Share API with a
// copy-link fallback. The shared link is always the internal Market link — no
// tracking, no shortener, no new external previews.
import { copyCouponCode } from './coupons.js';

// Internal deep link for a real deal: the current page's origin + path, hash replaced
// with the deal route. `href` is injected so the function stays pure and testable;
// it defaults to the current page URL in the browser.
export function dealLink(id, href = (typeof window !== 'undefined' ? window.location.href : '')) {
  const base = String(href || '').split('#')[0];
  return `${base}#/market/deal/${encodeURIComponent(String(id))}`;
}

// Internal deep link for a demo deal (preview route only): a demo offer has no real
// route — sharing its real deal link would open a "not available" page, so demo
// deals share their preview link instead. Still an internal Market link, still no
// tracking. Preview-only; the real deal route never shows demo offers.
export function previewDealLink(id, href = (typeof window !== 'undefined' ? window.location.href : '')) {
  const base = String(href || '').split('#')[0];
  return `${base}#/market/preview/${encodeURIComponent(String(id))}`;
}

// Share { title, text, url }.
//   - Web Share API present: the native share sheet opens; returns 'shared'.
//   - Web Share absent: the link is copied (Clipboard API, then the hidden-textarea
//     fallback from coupons.js); returns 'copied' or 'failed'.
//   - Web Share present but the share fails or the user cancels: returns 'failed'
//     WITHOUT silently copying — a cancelled share is not consent to copy.
// `env` is injected for tests ({ share, copy }); in the app it defaults to the real
// navigator / clipboard. Never throws.
export async function shareOffer({ title, text, url }, env = {}) {
  const shareFn = env.share ?? (typeof navigator !== 'undefined' ? navigator.share?.bind(navigator) : undefined);
  if (typeof shareFn === 'function') {
    try {
      await shareFn({ title, text, url });
      return 'shared';
    } catch {
      return 'failed';
    }
  }
  const copyFn = env.copy ?? copyCouponCode;
  try {
    return (await copyFn(url)) ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}
