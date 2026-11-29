import React, { useEffect, useState } from 'react';
import { Fingerprint, Moon, Sun, MonitorSmartphone } from 'lucide-react';
import { disableLock, enableLock, lockSupported, setPrefs, usePrefs } from '@/device/prefs';
import { Card, Chip, Toggle } from './ui';

export default function DeviceSettings() {
  const prefs = usePrefs();
  const [supported, setSupported] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { lockSupported().then(setSupported); }, []);

  async function toggleLock(on) {
    setMsg('');
    if (!on) { disableLock(); return; }
    try {
      await enableLock();
      setMsg('Lock is on. You will unlock with your face or fingerprint.');
    } catch (e) {
      setMsg(e?.name === 'NotAllowedError' ? 'Lock was not turned on.' : 'This phone could not set up the lock.');
    }
  }

  return (
    <Card className="space-y-3" data-testid="device-settings">
      <h2 className="font-semibold">Look &amp; security</h2>
      <div>
        <p className="text-sm text-gray-400 mb-1.5">Theme</p>
        <div className="flex gap-2">
          <Chip active={prefs.theme === 'dark'} onClick={() => setPrefs({ theme: 'dark' })}><span className="flex items-center gap-1.5"><Moon className="w-3.5 h-3.5" /> Dark</span></Chip>
          <Chip active={prefs.theme === 'light'} onClick={() => setPrefs({ theme: 'light' })}><span className="flex items-center gap-1.5"><Sun className="w-3.5 h-3.5" /> Light</span></Chip>
          <Chip active={prefs.theme === 'system'} onClick={() => setPrefs({ theme: 'system' })}><span className="flex items-center gap-1.5"><MonitorSmartphone className="w-3.5 h-3.5" /> Auto</span></Chip>
        </div>
      </div>
      <div className="border-t border-line pt-2">
        {supported === false ? (
          <p className="text-sm text-gray-400 flex gap-2"><Fingerprint className="w-4 h-4 shrink-0 mt-0.5" /> Face ID / fingerprint lock isn't available on this device or browser.</p>
        ) : (
          <>
            <Toggle checked={!!prefs.lock} onChange={toggleLock} label="Lock with Face ID or fingerprint" />
            <p className="text-xs text-gray-500">Asks for your face, fingerprint or passcode when you open the app. Applies to this phone only.</p>
          </>
        )}
        {msg && <p className="text-xs text-teal-300 mt-1">{msg}</p>}
      </div>
    </Card>
  );
}
