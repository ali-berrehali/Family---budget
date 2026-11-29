import React from 'react';
import { Check, Moon, Sun, MonitorSmartphone } from 'lucide-react';
import { DESIGNS } from '@/device/designs';
import { setDesign, setPrefs, usePrefs } from '@/device/prefs';
import { Chip } from './ui';

/** Choose the app's design (colors, font, shapes) and light/dark mode. Saved on this phone only. */
export default function DesignPicker() {
  const prefs = usePrefs();
  const current = prefs.design || 'classic';
  return (
    <div className="space-y-3" data-testid="design-picker">
      <div className="grid grid-cols-1 gap-2" role="radiogroup" aria-label="App design">
        {DESIGNS.map((d) => {
          const on = d.id === current;
          return (
            <button
              key={d.id}
              type="button"
              role="radio"
              aria-checked={on}
              data-design-option={d.id}
              onClick={() => setDesign(d.id)}
              className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${on ? 'border-accent bg-accent/10' : 'border-line bg-primary'}`}
            >
              <span className="flex -space-x-1.5 shrink-0" aria-hidden="true">
                {d.swatches.map((c) => (
                  <span key={c} className="w-7 h-7 rounded-full border-2 border-white/70 shadow-sm" style={{ background: c }} />
                ))}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold text-sm">{d.name}</span>
                <span className="block text-xs text-gray-400">{d.desc}</span>
              </span>
              {on && <span className="w-6 h-6 rounded-full bg-accent flex items-center justify-center shrink-0"><Check className="w-4 h-4 text-white" /></span>}
            </button>
          );
        })}
      </div>
      <div>
        <p className="text-sm text-gray-400 mb-1.5">Mode</p>
        <div className="flex gap-2">
          <Chip active={prefs.theme === 'light'} onClick={() => setPrefs({ theme: 'light' })}><span className="flex items-center gap-1.5"><Sun className="w-3.5 h-3.5" /> Light</span></Chip>
          <Chip active={prefs.theme === 'dark'} onClick={() => setPrefs({ theme: 'dark' })}><span className="flex items-center gap-1.5"><Moon className="w-3.5 h-3.5" /> Dark</span></Chip>
          <Chip active={prefs.theme === 'system'} onClick={() => setPrefs({ theme: 'system' })}><span className="flex items-center gap-1.5"><MonitorSmartphone className="w-3.5 h-3.5" /> Auto</span></Chip>
        </div>
      </div>
    </div>
  );
}
