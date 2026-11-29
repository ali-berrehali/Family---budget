import React, { useEffect, useRef, useState } from 'react';
import { Fingerprint, Lock } from 'lucide-react';
import { unlockWithDevice, usePrefs } from '@/device/prefs';

const RELOCK_AFTER_MS = 60 * 1000;

// Covers the app until the phone's Face ID / fingerprint / passcode check passes.
export default function LockScreen() {
  const prefs = usePrefs();
  const [locked, setLocked] = useState(!!prefs.lock);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hiddenAt = useRef(0);

  useEffect(() => { if (!prefs.lock) setLocked(false); }, [prefs.lock]);

  useEffect(() => {
    const onVis = () => {
      if (!prefs.lock) return;
      if (document.visibilityState === 'hidden') hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > RELOCK_AFTER_MS) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [prefs.lock]);

  async function unlock() {
    setBusy(true);
    setError('');
    try {
      if (await unlockWithDevice()) setLocked(false);
    } catch (e) {
      setError(e?.name === 'NotAllowedError' ? 'Not unlocked. Try again.' : 'Could not check your face or fingerprint. Try again.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { if (locked) unlock(); }, [locked]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!locked) return null;
  return (
    <div className="fixed inset-0 z-[100] bg-primary flex flex-col items-center justify-center px-8 text-center" role="dialog" aria-modal="true" aria-label="App locked">
      <div className="w-16 h-16 rounded-2xl bg-teal-500/15 flex items-center justify-center mb-4"><Lock className="w-8 h-8 text-teal-400" /></div>
      <h1 className="text-xl font-bold">Family Budget is locked</h1>
      <p className="text-sm text-gray-400 mt-1">Use Face ID, your fingerprint or your phone's passcode.</p>
      <button onClick={unlock} disabled={busy} className="mt-6 flex items-center gap-2 rounded-xl bg-accent text-white px-5 py-3 font-semibold disabled:opacity-50">
        <Fingerprint className="w-5 h-5" /> {busy ? 'Checking…' : 'Unlock'}
      </button>
      {error && <p className="text-sm text-rose-400 mt-3">{error}</p>}
    </div>
  );
}
