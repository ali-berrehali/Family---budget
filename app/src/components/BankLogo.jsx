import React, { useState } from 'react';
import { Landmark } from 'lucide-react';

// Brand mark when we ship one, else the bank's site icon, else a colored monogram.
export default function BankLogo({ bank, name, size = 40 }) {
  const [failed, setFailed] = useState(false);
  const label = bank?.name || name || '';
  const color = bank?.color || '#14b8a6';
  const box = { width: size, height: size };
  const initials = label.replace(/\(.*\)/, '').split(/\s+/).filter((w) => /^[A-Za-z0-9]/.test(w) && !/^(of|the|and|bank|by)$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || label.slice(0, 1).toUpperCase();

  if (bank?.path) {
    return (
      <span className="rounded-xl flex items-center justify-center shrink-0 bg-white" style={box} aria-hidden="true">
        <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill={color}><path d={bank.path} /></svg>
      </span>
    );
  }
  if (bank?.domain && !failed) {
    return (
      <span className="rounded-xl flex items-center justify-center shrink-0 bg-white overflow-hidden" style={box} aria-hidden="true">
        <img src={`https://icons.duckduckgo.com/ip3/${bank.domain}.ico`} alt="" width={size * 0.6} height={size * 0.6} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)}
          onLoad={(e) => { if (e.currentTarget.naturalWidth < 8) setFailed(true); }} />
      </span>
    );
  }
  if (!label) {
    return <span className="rounded-xl flex items-center justify-center shrink-0 bg-teal-500/15" style={box} aria-hidden="true"><Landmark className="w-1/2 h-1/2 text-teal-400" /></span>;
  }
  return (
    <span className="rounded-xl flex items-center justify-center shrink-0 font-bold text-white" style={{ ...box, background: color, fontSize: size * 0.36 }} aria-hidden="true">
      {initials}
    </span>
  );
}
