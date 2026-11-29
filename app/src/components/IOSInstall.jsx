import React, { useState } from 'react';
import { X, Plus } from 'lucide-react';
import { isIOS, isNativeApp, isStandalone } from '@/pwa';

const KEY = 'family_budget_ios_hint';
const SNOOZE_DAYS = 7;

// Safari's own share icon (square with an arrow up), drawn so the steps match what people see.
export function ShareIcon({ className = 'w-5 h-5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3v12" /><path d="M8 7l4-4 4 4" /><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  );
}

// Only real Safari can add to the Home Screen reliably; apps like Instagram or WhatsApp open their own browser.
export function iosBrowser() {
  const ua = navigator.userAgent;
  if (/FBAN|FBAV|Instagram|Line\/|WhatsApp|Snapchat|TikTok|GSA\//i.test(ua)) return 'inapp';
  if (/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)) return 'other';
  return 'safari';
}

export function IOSSteps() {
  const browser = iosBrowser();
  return (
    <ol className="space-y-3">
      {browser !== 'safari' && (
        <li className="flex gap-3 rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-sm">
          <span className="w-7 h-7 shrink-0 rounded-full bg-amber-500 text-white flex items-center justify-center font-bold">!</span>
          <span>{browser === 'inapp' ? 'Open this page in Safari first: tap ••• or the compass icon, then "Open in Safari".' : 'For the best result, open this page in Safari.'}</span>
        </li>
      )}
      <li className="flex gap-3 items-center">
        <span className="w-7 h-7 shrink-0 rounded-full bg-accent text-white flex items-center justify-center font-bold">1</span>
        <span className="flex-1 text-sm">Tap the <b>Share</b> button at the bottom of Safari</span>
        <span className="w-10 h-10 rounded-xl bg-white text-[#0a84ff] flex items-center justify-center shrink-0"><ShareIcon className="w-6 h-6" /></span>
      </li>
      <li className="flex gap-3 items-center">
        <span className="w-7 h-7 shrink-0 rounded-full bg-accent text-white flex items-center justify-center font-bold">2</span>
        <span className="flex-1 text-sm">Scroll down and tap <b>Add to Home Screen</b></span>
        <span className="h-10 px-2.5 rounded-xl bg-white text-black flex items-center gap-1.5 shrink-0 text-xs font-medium"><span className="w-5 h-5 rounded-md border-2 border-black flex items-center justify-center"><Plus className="w-3.5 h-3.5" strokeWidth={3} /></span>Add</span>
      </li>
      <li className="flex gap-3 items-center">
        <span className="w-7 h-7 shrink-0 rounded-full bg-accent text-white flex items-center justify-center font-bold">3</span>
        <span className="flex-1 text-sm">Tap <b>Add</b>. Family Budget opens from your Home Screen like any app, full screen and offline.</span>
        <img src="./icons/icon-192.png" alt="" className="w-10 h-10 rounded-xl shrink-0" />
      </li>
    </ol>
  );
}

// A small card on iPhone Safari (not yet installed) that explains Add to Home Screen. Dismiss hides it for a week.
export default function IOSInstallBanner() {
  const [hidden, setHidden] = useState(() => {
    if (typeof window === 'undefined' || isNativeApp() || isStandalone() || !isIOS()) return true;
    try { const t = Number(localStorage.getItem(KEY) || 0); return Date.now() - t < SNOOZE_DAYS * 86400000; } catch { return false; }
  });
  const [open, setOpen] = useState(false);
  if (hidden) return null;
  const dismiss = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} setHidden(true); };

  return (
    <div className="fixed left-0 right-0 z-[45] px-3" style={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))' }} data-testid="ios-install">
      <div className="max-w-md mx-auto rounded-2xl bg-card border border-accent/40 shadow-2xl shadow-black/50 p-4">
        <div className="flex items-start gap-3">
          <img src="./icons/icon-192.png" alt="" className="w-11 h-11 rounded-xl" />
          <div className="flex-1 min-w-0">
            <p className="font-semibold">Install Family Budget on your iPhone</p>
            <p className="text-sm text-gray-400">Free. Opens full screen from your Home Screen and works offline.</p>
          </div>
          <button onClick={dismiss} className="w-8 h-8 -mr-1 -mt-1 rounded-full flex items-center justify-center text-gray-400" aria-label="Not now"><X className="w-4 h-4" /></button>
        </div>
        {open ? (
          <div className="mt-4"><IOSSteps /></div>
        ) : (
          <button onClick={() => setOpen(true)} className="mt-3 w-full rounded-xl bg-accent text-white py-2.5 font-semibold flex items-center justify-center gap-2">
            <ShareIcon className="w-4 h-4" /> Show me how
          </button>
        )}
      </div>
    </div>
  );
}
