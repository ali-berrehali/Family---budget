import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, Unlock, Send, ShoppingBag, Target, Plus, Check, Trash2, Settings2 } from 'lucide-react';
import { Kid, KidGoal, KidTransaction, Chore, creditKid, round2, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { Button, Card, Empty, Field, Input, PageHeader, Progress, Select, Sheet, Toast, Toggle, useToast, confirmDialog } from '@/components/ui';
import { todayISO, toCents } from '@/utils';
import { KidAvatar } from './Family';
import { kidBadges } from '@/components/domain/challenges';

const SPEND_CATS = ['food', 'games', 'toys', 'clothes', 'entertainment', 'other'];

export default function KidDetail() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const kid = (db.Kid || []).find((k) => k.id === params.get('id'));
  const [toast, showToast] = useToast();
  const [sheet, setSheet] = useState(params.get('send') === '1' ? 'send' : null);
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [category, setCategory] = useState('food');
  const [goalForm, setGoalForm] = useState({ name: '', target_amount: '', target_date: '' });
  const [goalTarget, setGoalTarget] = useState(null);
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');

  if (!kid) {
    return (
      <div>
        <PageHeader title="Kid not found" />
        <Empty title="This profile doesn't exist" text="It may have been removed." action={<Button onClick={() => navigate('/family')}>Back to Family</Button>} />
      </div>
    );
  }

  const balance = toCents(kid.current_balance);
  const txs = (db.KidTransaction || []).filter((t) => t.kid_id === kid.id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_date || '').localeCompare(a.created_date || ''));
  const goals = (db.KidGoal || []).filter((g) => g.kid_id === kid.id);
  const pendingChores = (db.Chore || []).filter((c) => c.kid_id === kid.id && c.status !== 'approved');
  const toApprove = txs.filter((t) => t.kind !== 'deposit' && !t.approved);
  const close = () => { setSheet(null); setAmount(''); setMerchant(''); setError(''); };

  function send(e) {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (!(amt > 0)) return setError('Enter an amount.');
    creditKid(kid.id, round2(amt), merchant.trim() || 'Gift from parent');
    showToast(`${formatMoney(toCents(amt), sym)} sent to ${kid.name}`);
    close();
  }

  function purchase(e) {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (kid.card_locked) return setError(`${kid.name}'s card is locked. Unlock it first.`);
    if (!(amt > 0)) return setError('Enter an amount.');
    if (toCents(amt) > balance) return setError(`Not enough money. Balance is ${formatMoney(balance, sym)}.`);
    Kid.update(kid.id, { current_balance: round2(kid.current_balance - amt) });
    KidTransaction.create({ kid_id: kid.id, kind: 'spend', amount: round2(amt), merchant: merchant.trim() || 'Purchase', category, date: todayISO(), approved: false, viewed: false });
    showToast('Purchase recorded');
    close();
  }

  function addGoal(e) {
    e.preventDefault();
    if (!goalForm.name.trim() || !(parseFloat(goalForm.target_amount) > 0)) return;
    KidGoal.create({ kid_id: kid.id, name: goalForm.name.trim(), description: '', target_amount: parseFloat(goalForm.target_amount), current_amount: 0, target_date: goalForm.target_date, completed: false });
    setGoalForm({ name: '', target_amount: '', target_date: '' });
    close();
  }

  function moveToGoal(e) {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (!(amt > 0)) return setError('Enter an amount.');
    if (toCents(amt) > balance) return setError(`Only ${formatMoney(balance, sym)} available.`);
    const newAmt = round2((goalTarget.current_amount || 0) + amt);
    KidGoal.update(goalTarget.id, { current_amount: newAmt, completed: newAmt >= goalTarget.target_amount });
    Kid.update(kid.id, { current_balance: round2(kid.current_balance - amt) });
    KidTransaction.create({ kid_id: kid.id, kind: 'goal', amount: round2(amt), merchant: `Saved for ${goalTarget.name}`, category: 'other', date: todayISO(), approved: true, viewed: true });
    showToast(newAmt >= goalTarget.target_amount ? 'Goal reached! 🎉' : 'Saved to goal');
    setGoalTarget(null);
    close();
  }

  function saveSettings(e) {
    e.preventDefault();
    if (!settings.name.trim()) return setError('Name is required.');
    Kid.update(kid.id, {
      name: settings.name.trim(), age: parseInt(settings.age) || kid.age,
      allowance_amount: parseFloat(settings.allowance_amount) || 0, allowance_frequency: settings.allowance_frequency,
      auto_deposit_chores: settings.auto_deposit_chores, card_number: settings.card_number,
    });
    setSettings(null);
    close();
  }

  async function removeKid() {
    if (!await confirmDialog(`Remove ${kid.name} and all their history?`)) return;
    (db.KidTransaction || []).filter((t) => t.kid_id === kid.id).forEach((t) => KidTransaction.delete(t.id));
    (db.KidGoal || []).filter((t) => t.kid_id === kid.id).forEach((t) => KidGoal.delete(t.id));
    (db.Chore || []).filter((t) => t.kid_id === kid.id).forEach((t) => Chore.delete(t.id));
    Kid.delete(kid.id);
    navigate('/family', { replace: true });
  }

  const amountInput = (
    <Field label={`Amount (${sym})`}>
      <Input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="0.00" />
    </Field>
  );

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title={kid.name} subtitle={`Age ${kid.age}`} right={
        <button onClick={() => { setSettings({ ...kid, age: String(kid.age), allowance_amount: String(kid.allowance_amount || '') }); setSheet('settings'); }} className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center" aria-label="Kid settings">
          <Settings2 className="w-5 h-5" />
        </button>
      } />
      <div className="px-4 space-y-4">
        <div className={`rounded-3xl p-5 bg-gradient-to-br ${kid.card_locked ? 'from-gray-600 to-gray-800' : 'from-violet-500 to-indigo-700'} shadow-lg`}>
          <div className="flex items-center gap-3">
            <KidAvatar kid={kid} size="w-11 h-11" />
            <div className="flex-1">
              <p className="text-sm text-white/80">Card balance</p>
              <p className="text-3xl font-bold">{formatMoney(balance, sym)}</p>
            </div>
            {kid.card_locked && <Lock className="w-6 h-6" />}
          </div>
          <p className="font-mono tracking-[0.2em] mt-5 text-white/90">•••• •••• •••• {kid.card_number || '----'}</p>
          <p className="text-xs text-white/70 mt-2">
            {kid.allowance_amount > 0 ? `Allowance ${formatMoney(toCents(kid.allowance_amount), sym)} ${kid.allowance_frequency}${kid.last_allowance_date ? ` · last paid ${new Date(kid.last_allowance_date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}` : 'No allowance set'}
          </p>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button onClick={() => setSheet('send')} className="bg-card border border-line rounded-2xl py-3 flex flex-col items-center gap-1.5"><Send className="w-5 h-5 text-teal-400" /><span className="text-xs">Send money</span></button>
          <button onClick={() => setSheet('spend')} className="bg-card border border-line rounded-2xl py-3 flex flex-col items-center gap-1.5"><ShoppingBag className="w-5 h-5 text-teal-400" /><span className="text-xs">Log purchase</span></button>
          <button onClick={() => Kid.update(kid.id, { card_locked: !kid.card_locked })} className="bg-card border border-line rounded-2xl py-3 flex flex-col items-center gap-1.5">
            {kid.card_locked ? <Unlock className="w-5 h-5 text-rose-400" /> : <Lock className="w-5 h-5 text-teal-400" />}
            <span className="text-xs">{kid.card_locked ? 'Unlock card' : 'Lock card'}</span>
          </button>
        </div>

        {toApprove.length > 0 && (
          <Card className="border-amber-500/40">
            <h2 className="font-semibold mb-2">Purchases to review</h2>
            {toApprove.map((t) => (
              <div key={t.id} className="flex items-center gap-3 py-2">
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{t.merchant}</p>
                  <p className="text-xs text-gray-400 capitalize">{t.category} · {new Date(t.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</p>
                </div>
                <p className="font-semibold">{formatMoney(-toCents(t.amount), sym)}</p>
                <button onClick={() => KidTransaction.update(t.id, { approved: true, viewed: true })} className="text-xs px-3 py-1.5 rounded-full bg-teal-500/15 text-teal-400 flex items-center gap-1"><Check className="w-3.5 h-3.5" /> OK</button>
              </div>
            ))}
          </Card>
        )}

        <Card>
          <div className="flex justify-between items-center mb-3">
            <h2 className="font-semibold">Badges</h2>
            <span className="text-xs text-gray-400">{kidBadges(db, kid, todayISO()).filter((b) => b.earned).length} earned</span>
          </div>
          <div className="grid grid-cols-4 gap-2" data-testid="badges">
            {kidBadges(db, kid, todayISO()).map((b) => (
              <div key={b.id} className={`rounded-xl p-2 text-center ${b.earned ? 'bg-amber-500/15' : 'bg-line/60'}`}>
                <div className={`text-2xl ${b.earned ? '' : 'grayscale opacity-40'}`}>{b.icon}</div>
                <p className="text-[10px] leading-tight mt-1 text-gray-200">{b.name}</p>
                {!b.earned && <p className="text-[9px] leading-tight text-gray-500 mt-0.5">{b.how}</p>}
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <div className="flex justify-between items-center mb-3">
            <h2 className="font-semibold">Savings goals</h2>
            <button onClick={() => setSheet('goal')} className="text-sm text-teal-400 flex items-center gap-1"><Plus className="w-4 h-4" /> Add</button>
          </div>
          {goals.length === 0 ? (
            <p className="text-sm text-gray-400">No goals yet. Help {kid.name} save for something special.</p>
          ) : (
            <div className="space-y-4">
              {goals.map((g) => {
                const pct = g.target_amount ? (g.current_amount || 0) / g.target_amount : 0;
                return (
                  <div key={g.id}>
                    <div className="flex justify-between items-center text-sm mb-1.5">
                      <span className="font-medium flex items-center gap-1.5"><Target className="w-4 h-4 text-violet-400" /> {g.name} {g.completed && '🎉'}</span>
                      <span className="text-gray-300">{formatMoney(toCents(g.current_amount), sym)} / {formatMoney(toCents(g.target_amount), sym)}</span>
                    </div>
                    <Progress value={pct} color="#a78bfa" />
                    <div className="flex justify-between mt-2">
                      <button onClick={() => confirmDialog('Delete this goal?').then((ok) => ok && KidGoal.delete(g.id))} className="text-xs text-gray-500">Delete</button>
                      {!g.completed && <button onClick={() => { setGoalTarget(g); setSheet('save'); }} className="text-xs px-3 py-1 rounded-full bg-violet-500/15 text-violet-300">Save toward it</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {pendingChores.length > 0 && (
          <Card>
            <h2 className="font-semibold mb-2">Open chores</h2>
            {pendingChores.map((c) => (
              <div key={c.id} className="flex justify-between text-sm py-1.5">
                <span>{c.chore_name} <span className="text-gray-500">· {c.status === 'completed' ? 'waiting for approval' : 'to do'}</span></span>
                <span>{formatMoney(toCents(c.amount), sym)}</span>
              </div>
            ))}
          </Card>
        )}

        <Card>
          <h2 className="font-semibold mb-1">Activity</h2>
          {txs.length === 0 ? (
            <p className="text-sm text-gray-400 py-2">No activity yet.</p>
          ) : (
            <div className="divide-y divide-line">
              {txs.map((t) => {
                const plus = t.kind === 'deposit';
                return (
                  <div key={t.id} className="flex items-center gap-3 py-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium truncate">{t.merchant}</p>
                      <p className="text-xs text-gray-400 capitalize">{t.kind === 'goal' ? 'Savings' : plus ? 'Deposit' : t.category} · {new Date(t.date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</p>
                    </div>
                    <p className={`font-semibold ${plus ? 'text-teal-400' : ''}`}>{plus ? '+' : '-'}{formatMoney(toCents(t.amount), sym)}</p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <Sheet open={sheet === 'send'} onClose={close} title={`Send money to ${kid.name}`}>
        <form onSubmit={send} className="space-y-4">
          {amountInput}
          <div className="flex gap-2">{[5, 10, 20, 50].map((v) => <button type="button" key={v} onClick={() => setAmount(String(v))} className="flex-1 py-2 rounded-xl bg-line text-sm">{sym}{v}</button>)}</div>
          <Field label="Note (optional)"><Input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="Birthday, good grades…" /></Field>
          <p className="text-xs text-gray-500">This is logged as a Kids expense in the family budget.</p>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full">Send</Button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'spend'} onClose={close} title={`Log ${kid.name}'s purchase`}>
        <form onSubmit={purchase} className="space-y-4">
          {amountInput}
          <Field label="Where"><Input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="Store name" /></Field>
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {SPEND_CATS.map((c) => <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
            </Select>
          </Field>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full">Record purchase</Button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'goal'} onClose={close} title="New savings goal">
        <form onSubmit={addGoal} className="space-y-4">
          <Field label="Saving for"><Input autoFocus value={goalForm.name} onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })} placeholder="New bike" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Target (${sym})`}><Input inputMode="decimal" value={goalForm.target_amount} onChange={(e) => setGoalForm({ ...goalForm, target_amount: e.target.value.replace(/[^0-9.]/g, '') })} /></Field>
            <Field label="By (optional)"><Input type="date" value={goalForm.target_date} onChange={(e) => setGoalForm({ ...goalForm, target_date: e.target.value })} /></Field>
          </div>
          <Button type="submit" className="w-full">Add goal</Button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'save'} onClose={() => { setGoalTarget(null); close(); }} title={goalTarget ? `Save for ${goalTarget.name}` : ''}>
        <form onSubmit={moveToGoal} className="space-y-4">
          {amountInput}
          <p className="text-xs text-gray-500">Moves money from {kid.name}'s card balance ({formatMoney(balance, sym)}) into this goal.</p>
          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full">Save</Button>
        </form>
      </Sheet>

      <Sheet open={sheet === 'settings' && !!settings} onClose={() => { setSettings(null); close(); }} title={`${kid.name}'s settings`}>
        {settings && (
          <form onSubmit={saveSettings} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2"><Field label="Name"><Input value={settings.name} onChange={(e) => setSettings({ ...settings, name: e.target.value })} /></Field></div>
              <Field label="Age"><Input inputMode="numeric" value={settings.age} onChange={(e) => setSettings({ ...settings, age: e.target.value.replace(/\D/g, '') })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label={`Allowance (${sym})`}><Input inputMode="decimal" value={settings.allowance_amount} onChange={(e) => setSettings({ ...settings, allowance_amount: e.target.value.replace(/[^0-9.]/g, '') })} /></Field>
              <Field label="Every">
                <Select value={settings.allowance_frequency} onChange={(e) => setSettings({ ...settings, allowance_frequency: e.target.value })}>
                  <option value="weekly">Week</option><option value="biweekly">2 weeks</option><option value="monthly">Month</option>
                </Select>
              </Field>
            </div>
            <Field label="Card last 4"><Input inputMode="numeric" maxLength={4} value={settings.card_number || ''} onChange={(e) => setSettings({ ...settings, card_number: e.target.value.replace(/\D/g, '') })} /></Field>
            <Toggle checked={!!settings.auto_deposit_chores} onChange={(v) => setSettings({ ...settings, auto_deposit_chores: v })} label="Pay chores automatically when approved" />
            {error && <p className="text-sm text-rose-400">{error}</p>}
            <Button type="submit" className="w-full">Save</Button>
            <Button type="button" variant="danger" className="w-full flex items-center justify-center gap-2" onClick={removeKid}><Trash2 className="w-4 h-4" /> Remove {kid.name}</Button>
          </form>
        )}
      </Sheet>
    </div>
  );
}
