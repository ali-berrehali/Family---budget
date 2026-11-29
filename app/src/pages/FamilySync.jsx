import React, { useState } from 'react';
import { Users, Copy, Share2, RefreshCw, LogOut, CloudOff, Cloud, AlertTriangle, KeyRound, Plus } from 'lucide-react';
import { useDB } from '@/api/store';
import { changeFamilyCode, createFamily, joinFamily, leaveFamily, normalizeCode, peekFamily, renameFamily, syncNow, useSyncStatus } from '@/sync/sync';
import { Button, Card, Field, Input, PageHeader, Toast, confirmDialog, useToast } from '@/components/ui';

function timeAgo(iso) {
  if (!iso) return 'never';
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 10) return 'just now';
  if (s < 60) return `${s} seconds ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function SyncBadge({ sync }) {
  const map = {
    idle: { icon: Cloud, text: `Synced ${timeAgo(sync.lastSync)}`, cls: 'text-teal-400' },
    syncing: { icon: RefreshCw, text: 'Syncing…', cls: 'text-teal-400', spin: true },
    offline: { icon: CloudOff, text: 'Offline · changes saved on this phone', cls: 'text-amber-400' },
    error: { icon: AlertTriangle, text: sync.error || 'Sync problem', cls: 'text-rose-400' },
  }[sync.phase] || { icon: CloudOff, text: 'Not shared', cls: 'text-gray-400' };
  const Icon = map.icon;
  return <span className={`inline-flex items-center gap-1.5 text-sm ${map.cls}`}><Icon className={`w-4 h-4 ${map.spin ? 'animate-spin' : ''}`} /> {map.text}</span>;
}

export default function FamilySync() {
  const db = useDB();
  const sync = useSyncStatus();
  const [toast, showToast] = useToast();
  const [name, setName] = useState(db.settings.familyName || 'Our Family');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [editName, setEditName] = useState(null);

  async function onCreate() {
    setError(''); setBusy('create');
    try { await createFamily(name.trim() || 'Our Family'); showToast('Family created'); }
    catch (e) { setError(e.offline ? 'You are offline. Connect to the internet and try again.' : e.message); }
    finally { setBusy(''); }
  }

  async function onJoin(e) {
    e.preventDefault();
    setError('');
    const clean = normalizeCode(code);
    if (clean.replace(/-/g, '').length !== 16) return setError('A family code has 16 letters and numbers, like ABCD-EFGH-JKLM-NPQR.');
    setBusy('join');
    try {
      const info = await peekFamily(clean);
      if (info.records > 0) {
        const ok = await confirmDialog(`Join "${info.name}"? The data on this phone will be replaced by the family's data.`, { okText: 'Join family', danger: false });
        if (!ok) { setBusy(''); return; }
      }
      await joinFamily(clean);
      setCode('');
      showToast(`Joined ${info.name}`);
    } catch (e2) {
      setError(e2.offline ? 'You are offline. Connect to the internet and try again.' : /No family/.test(e2.message) ? 'No family found for that code. Check it and try again.' : e2.message);
    } finally { setBusy(''); }
  }

  async function copyCode() {
    try { await navigator.clipboard.writeText(sync.code); showToast('Code copied'); }
    catch { showToast('Select the code and copy it'); }
  }

  async function shareCode() {
    const text = `Join our family budget. Open ${location.origin}${location.pathname} then go to Settings > Family sharing and enter this code: ${sync.code}`;
    if (navigator.share) { try { await navigator.share({ title: 'Family Budget', text }); } catch {} }
    else copyCode();
  }

  async function onLeave() {
    const ok = await confirmDialog(sync.isOwner
      ? 'Stop sharing on this phone? Your data stays here, but changes will no longer sync. This phone is the family owner: after this, nobody can make a new family code.'
      : 'Stop sharing on this phone? Your data stays here, but changes will no longer sync.', { okText: 'Stop sharing' });
    if (ok) { leaveFamily(); showToast('Sharing stopped on this phone'); }
  }

  async function onChangeCode() {
    const ok = await confirmDialog('Make a new family code? The old code stops working right away. Everyone else will need to stop sharing and join again with the new code.', { okText: 'Make new code' });
    if (!ok) return;
    setBusy('code');
    try { await changeFamilyCode(); showToast('New code ready. Share it with your family.'); }
    catch (err) { showToast(err.offline ? 'You are offline' : err.message); }
    finally { setBusy(''); }
  }

  async function saveName(e) {
    e.preventDefault();
    try { await renameFamily(editName.trim()); setEditName(null); showToast('Name saved'); }
    catch (err) { showToast(err.offline ? 'You are offline' : err.message); }
  }

  if (sync.connected) {
    return (
      <div>
        <Toast text={toast} />
        <PageHeader title="Family sharing" subtitle="Everyone with the code sees the same budget" />
        <div className="px-4 space-y-4">
          <Card className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-teal-500/15 flex items-center justify-center"><Users className="w-5 h-5 text-teal-400" /></div>
              <div className="flex-1 min-w-0">
                {editName === null ? (
                  <button onClick={() => setEditName(sync.familyName)} className="text-left">
                    <p className="font-semibold truncate">{sync.familyName}</p>
                    <p className="text-xs text-gray-500">Tap to rename</p>
                  </button>
                ) : (
                  <form onSubmit={saveName} className="flex gap-2">
                    <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="py-2" autoFocus aria-label="Family name" />
                    <Button type="submit" className="py-2">Save</Button>
                  </form>
                )}
              </div>
            </div>
            <SyncBadge sync={sync} />
            <Button variant="ghost" className="w-full flex items-center justify-center gap-2" disabled={sync.phase === 'syncing'} onClick={() => syncNow()}>
              <RefreshCw className="w-4 h-4" /> Sync now
            </Button>
          </Card>

          <Card className="space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-teal-400" /> Family code</h2>
            <p className="text-xs text-gray-400">Give this code to your partner or older kids. On their phone: Settings, Family sharing, Join with a code.</p>
            <p className="font-mono text-xl tracking-wider text-center bg-primary border border-line rounded-xl py-3 select-all">{sync.code}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="soft" className="flex items-center justify-center gap-2" onClick={copyCode}><Copy className="w-4 h-4" /> Copy</Button>
              <Button variant="soft" className="flex items-center justify-center gap-2" onClick={shareCode}><Share2 className="w-4 h-4" /> Share</Button>
            </div>
            <p className="text-xs text-gray-500">Anyone with this code can see and change your family budget. Share it only with family.</p>
            <button onClick={onChangeCode} disabled={!!busy} className="w-full flex items-center justify-center gap-2 text-sm text-accent py-1 disabled:opacity-50">
              <RefreshCw className="w-4 h-4" /> {busy === 'code' ? 'Making a new code…' : 'Shared it with the wrong person? Make a new code'}
            </button>
            <p className="text-[11px] text-gray-500 text-center" data-testid="owner-note">{sync.isOwner ? 'This phone is the family owner. Only it can make a new code.' : 'Only the family owner (the phone that made this family) can make a new code.'}</p>
          </Card>

          <Button variant="danger" className="w-full flex items-center justify-center gap-2" onClick={onLeave}><LogOut className="w-4 h-4" /> Stop sharing on this phone</Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Family sharing" subtitle="Use the same budget on every phone" />
      <div className="px-4 space-y-4">
        <Card>
          <p className="text-sm text-gray-300">Share your budget, bills, kids and goals with your family. Changes show up on every phone within seconds, and the app keeps working offline.</p>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold flex items-center gap-2"><Plus className="w-4 h-4 text-teal-400" /> Start a family</h2>
          <p className="text-xs text-gray-400">Uploads the data on this phone and gives you a code to share.</p>
          <Field label="Family name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Button className="w-full" disabled={!!busy} onClick={onCreate}>{busy === 'create' ? 'Creating…' : 'Create family'}</Button>
        </Card>

        <form onSubmit={onJoin}>
          <Card className="space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><KeyRound className="w-4 h-4 text-teal-400" /> Join with a code</h2>
            <Field label="Family code">
              <Input value={code} onChange={(e) => setCode(normalizeCode(e.target.value).slice(0, 19))} placeholder="ABCD-EFGH-JKLM-NPQR" autoCapitalize="characters" autoComplete="off" spellCheck={false} className="font-mono tracking-wider" />
            </Field>
            <Button type="submit" variant="ghost" className="w-full" disabled={!!busy}>{busy === 'join' ? 'Joining…' : 'Join family'}</Button>
          </Card>
        </form>
        {error && <p className="text-sm text-rose-400 px-1">{error}</p>}
      </div>
    </div>
  );
}
