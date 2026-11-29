import React, { useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Trash2, Smartphone, Share, Landmark, CreditCard } from 'lucide-react';
import { useInstallPrompt, isIOS } from '@/pwa';
import DeviceSettings from '@/components/DeviceSettings';
import { Link } from 'react-router-dom';
import { Users, ChevronRight } from 'lucide-react';
import { useSyncStatus } from '@/sync/sync';
import { SyncBadge } from './FamilySync';
import { Settings, User, useDB, exportData, importData, resetToDemo, clearAllData } from '@/api/store';
import { Button, Card, Field, Input, PageHeader, Select, Toast, useToast, confirmDialog } from '@/components/ui';

export default function AccountSettings() {
  const db = useDB();
  const me = User.me() || {};
  const s = db.settings;
  const [toast, showToast] = useToast();
  const fileRef = useRef(null);
  const install = useInstallPrompt();
  const sync = useSyncStatus();
  const [form, setForm] = useState({
    full_name: me.full_name || '',
    familyName: s.familyName || '',
    current_balance: String(me.current_balance ?? 0),
    weekStartsOn: String(s.weekStartsOn),
    buffer: String(s.bufferCents / 100),
    savings: String(s.weeklySavingsGoalCents / 100),
  });
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const num = (v) => v.replace(/[^0-9.]/g, '');

  function save(e) {
    e.preventDefault();
    User.updateMyUserData({ full_name: form.full_name.trim() || 'Parent', current_balance: parseFloat(form.current_balance) || 0 });
    Settings.update({
      familyName: form.familyName.trim(),
      weekStartsOn: Number(form.weekStartsOn),
      bufferCents: Math.round((parseFloat(form.buffer) || 0) * 100),
      weeklySavingsGoalCents: Math.round((parseFloat(form.savings) || 0) * 100),
    });
    showToast('Settings saved');
  }

  function download() {
    const blob = new Blob([exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `family-budget-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((t) => {
      try { importData(t); showToast('Backup restored'); setTimeout(() => window.location.reload(), 600); }
      catch (err) { showToast(err.message || 'Could not read that file'); }
    });
    e.target.value = '';
  }

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Settings" subtitle="Account, budget rules and data" />
      <div className="px-4 mb-4">
        <Link to="/familysync" className="flex items-center gap-3 bg-card border border-line rounded-2xl p-4">
          <div className="w-11 h-11 rounded-xl bg-teal-500/15 flex items-center justify-center"><Users className="w-5 h-5 text-teal-400" /></div>
          <div className="flex-1 min-w-0">
            <p className="font-semibold">Family sharing</p>
            {sync.connected ? <SyncBadge sync={sync} /> : <p className="text-sm text-gray-400">Use the same budget on every phone</p>}
          </div>
          <ChevronRight className="w-5 h-5 text-gray-500" />
        </Link>
      </div>
      <div className="px-4 mb-4 grid grid-cols-2 gap-3">
        <Link to="/bankaccounts" className="flex items-center gap-2 bg-card border border-line rounded-2xl p-3"><Landmark className="w-5 h-5 text-teal-400" /><span className="text-sm font-medium">Bank accounts</span></Link>
        <Link to="/managecards" className="flex items-center gap-2 bg-card border border-line rounded-2xl p-3"><CreditCard className="w-5 h-5 text-teal-400" /><span className="text-sm font-medium">Cards</span></Link>
      </div>
      <form onSubmit={save} className="px-4 space-y-4">
        <Card className="space-y-4">
          <h2 className="font-semibold">Profile</h2>
          <Field label="Your name"><Input value={form.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
          <Field label="Family name"><Input value={form.familyName} onChange={(e) => set('familyName', e.target.value)} /></Field>
          <Field label="Role"><Input value={me.role === 'admin' ? 'Admin (parent)' : 'User'} disabled /></Field>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-semibold">Money rules</h2>
          <Field label="Starting balance" hint="Your balance before any expenses or income logged in the app.">
            <Input inputMode="decimal" value={form.current_balance} onChange={(e) => set('current_balance', e.target.value.replace(/[^0-9.-]/g, ''))} />
          </Field>
          <Field label="Weekly savings goal" hint="Held back from Safe to Spend every week.">
            <Input inputMode="decimal" value={form.savings} onChange={(e) => set('savings', num(e.target.value))} />
          </Field>
          <Field label="Safety buffer" hint="A cushion that is never counted as spendable.">
            <Input inputMode="decimal" value={form.buffer} onChange={(e) => set('buffer', num(e.target.value))} />
          </Field>
          <Field label="Week starts on">
            <Select value={form.weekStartsOn} onChange={(e) => set('weekStartsOn', e.target.value)}>
              {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => <option key={d} value={i}>{d}</option>)}
            </Select>
          </Field>
        </Card>
        <Button type="submit" className="w-full">Save settings</Button>
      </form>

      <div className="px-4 mt-6 space-y-3">
        <DeviceSettings />
        {!install.installed && (
          <Card className="space-y-3">
            <h2 className="font-semibold flex items-center gap-2"><Smartphone className="w-4 h-4 text-teal-400" /> Install the app</h2>
            {install.canPrompt ? (
              <>
                <p className="text-xs text-gray-400">Add Family Budget to your home screen. It opens full screen and works offline.</p>
                <Button className="w-full" onClick={() => install.prompt()}>Install Family Budget</Button>
              </>
            ) : isIOS() ? (
              <p className="text-sm text-gray-300">In Safari, tap <Share className="w-4 h-4 inline -mt-1" /> <b>Share</b>, then <b>Add to Home Screen</b>.</p>
            ) : (
              <p className="text-sm text-gray-300">Open your browser menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>
            )}
          </Card>
        )}
        <Card className="space-y-3">
          <h2 className="font-semibold">Your data</h2>
          <p className="text-xs text-gray-400">Everything is stored on this device. Export a backup to move it to another phone.</p>
          <Button variant="ghost" className="w-full flex items-center justify-center gap-2" onClick={download}><Download className="w-4 h-4" /> Export backup</Button>
          <Button variant="ghost" className="w-full flex items-center justify-center gap-2" onClick={() => fileRef.current?.click()}><Upload className="w-4 h-4" /> Import backup</Button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
          <Button variant="ghost" className="w-full flex items-center justify-center gap-2"
            onClick={async () => { if (await confirmDialog('Replace everything with the demo data?', { okText: 'Load demo', danger: false })) { resetToDemo(); showToast('Demo data loaded'); } }}>
            <RotateCcw className="w-4 h-4" /> Load demo data
          </Button>
          <Button variant="danger" className="w-full flex items-center justify-center gap-2"
            onClick={async () => { if (await confirmDialog('Delete ALL data and start fresh? This cannot be undone.', { okText: 'Delete all' })) { clearAllData(); showToast('All data cleared'); } }}>
            <Trash2 className="w-4 h-4" /> Start fresh (delete everything)
          </Button>
        </Card>
        <p className="text-center text-xs text-gray-600 pb-4">Family Budget v1.0</p>
      </div>
    </div>
  );
}
