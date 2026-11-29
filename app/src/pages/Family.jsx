import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Lock, Unlock, CheckCircle2, Circle, BadgeCheck, Trash2, Users, ListChecks, Target, ChevronRight } from 'lucide-react';
import { Chore, FamilyGoal, Kid, creditKid, kidBalance, round2, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { Button, Card, Empty, Field, Input, PageHeader, Progress, Select, Sheet, Textarea, Toast, Toggle, useToast, confirmDialog } from '@/components/ui';
import { createPageUrl, todayISO, toCents } from '@/utils';

const TABS = [
  { id: 'kids', label: 'Kids', icon: Users },
  { id: 'chores', label: 'Chores', icon: ListChecks },
  { id: 'goals', label: 'Goals', icon: Target },
];

export function KidAvatar({ kid, size = 'w-12 h-12' }) {
  const colors = ['bg-violet-500', 'bg-sky-500', 'bg-amber-500', 'bg-pink-500', 'bg-emerald-500'];
  const c = colors[(kid.name || 'K').charCodeAt(0) % colors.length];
  return kid.photo_url ? (
    <img src={kid.photo_url} alt="" className={`${size} rounded-full object-cover`} />
  ) : (
    <div className={`${size} rounded-full ${c} flex items-center justify-center font-bold text-lg`}>{(kid.name || '?')[0].toUpperCase()}</div>
  );
}

export default function Family() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const [tab, setTab] = useState(() => { try { return sessionStorage.getItem('family_tab') || 'kids'; } catch { return 'kids'; } });
  const [toast, showToast] = useToast();
  const kids = db.Kid || [];
  const pickTab = (t) => { setTab(t); try { sessionStorage.setItem('family_tab', t); } catch {} };

  // ---- Kid sheet
  const [kidOpen, setKidOpen] = useState(false);
  const [kidForm, setKidForm] = useState({ name: '', age: '', allowance_amount: '', allowance_frequency: 'weekly', card_number: '', auto_deposit_chores: true });
  function addKid(e) {
    e.preventDefault();
    if (!kidForm.name.trim() || !(parseInt(kidForm.age) > 0)) return;
    Kid.create({
      name: kidForm.name.trim(), age: parseInt(kidForm.age), card_number: kidForm.card_number || String(Math.floor(1000 + Math.random() * 9000)),
      card_locked: false, current_balance: 0, opening_balance: 0, balance_v2: true, allowance_amount: parseFloat(kidForm.allowance_amount) || 0,
      allowance_frequency: kidForm.allowance_frequency, last_allowance_date: todayISO(), auto_deposit_chores: kidForm.auto_deposit_chores, photo_url: '',
    });
    setKidForm({ name: '', age: '', allowance_amount: '', allowance_frequency: 'weekly', card_number: '', auto_deposit_chores: true });
    setKidOpen(false);
  }

  // ---- Chore sheet
  const [choreOpen, setChoreOpen] = useState(false);
  const [choreForm, setChoreForm] = useState({ kid_id: '', chore_name: '', amount: '', due_date: todayISO() });
  function addChore(e) {
    e.preventDefault();
    const kid_id = choreForm.kid_id || kids[0]?.id;
    if (!kid_id || !choreForm.chore_name.trim()) return;
    Chore.create({ kid_id, chore_name: choreForm.chore_name.trim(), amount: parseFloat(choreForm.amount) || 0, status: 'pending', due_date: choreForm.due_date });
    setChoreForm({ kid_id, chore_name: '', amount: '', due_date: todayISO() });
    setChoreOpen(false);
  }
  function advanceChore(ch) {
    const kid = Kid.get(ch.kid_id);
    if (ch.status === 'pending') return Chore.update(ch.id, { status: 'completed', completed_date: todayISO() });
    if (ch.status === 'completed') {
      Chore.update(ch.id, { status: 'approved' });
      if (kid?.auto_deposit_chores && ch.amount > 0) {
        creditKid(kid.id, ch.amount, `Chore: ${ch.chore_name}`, { key: `chore~${ch.id}` });
        showToast(`${formatMoney(toCents(ch.amount), sym)} sent to ${kid.name}`);
      } else showToast('Chore approved');
    }
  }

  // ---- Family goal sheet
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalForm, setGoalForm] = useState({ name: '', description: '', target_amount: '', target_date: '' });
  const [contrib, setContrib] = useState(null);
  const [contribAmt, setContribAmt] = useState('');
  function addGoal(e) {
    e.preventDefault();
    if (!goalForm.name.trim() || !(parseFloat(goalForm.target_amount) > 0)) return;
    FamilyGoal.create({ ...goalForm, name: goalForm.name.trim(), target_amount: parseFloat(goalForm.target_amount), current_amount: 0 });
    setGoalForm({ name: '', description: '', target_amount: '', target_date: '' });
    setGoalOpen(false);
  }
  function addContribution(e) {
    e.preventDefault();
    const amt = parseFloat(contribAmt);
    if (!contrib || !amt) return;
    FamilyGoal.update(contrib.id, { current_amount: Math.max(0, round2((contrib.current_amount || 0) + amt)) });
    setContrib(null);
    setContribAmt('');
  }

  const kidName = (id) => kids.find((k) => k.id === id)?.name || 'Unknown';
  const chores = [...(db.Chore || [])].sort((a, b) => ({ completed: 0, pending: 1, approved: 2 }[a.status] - { completed: 0, pending: 1, approved: 2 }[b.status]) || (a.due_date || '').localeCompare(b.due_date || ''));
  const toReview = chores.filter((c) => c.status === 'completed').length;
  const familyTotal = kids.reduce((s, k) => s + toCents(kidBalance(k, db.KidTransaction || [])), 0);

  const addAction = { kids: () => setKidOpen(true), chores: () => setChoreOpen(true), goals: () => setGoalOpen(true) }[tab];

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Family" subtitle={db.settings.familyName} back={false} right={
        <button onClick={addAction} disabled={tab === 'chores' && kids.length === 0} className="w-10 h-10 rounded-full bg-teal-500 flex items-center justify-center disabled:opacity-40" aria-label="Add"><Plus className="w-5 h-5" /></button>
      } />
      <div className="px-4 space-y-4">
        <div className="grid grid-cols-3 bg-card border border-line rounded-2xl p-1">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => pickTab(t.id)} className={`py-2 rounded-xl text-sm font-medium flex items-center justify-center gap-1.5 relative ${tab === t.id ? 'bg-teal-500 text-white' : 'text-gray-400'}`}>
              <t.icon className="w-4 h-4" /> {t.label}
              {t.id === 'chores' && toReview > 0 && <span className="absolute top-1 right-2 w-4 h-4 text-[10px] rounded-full bg-rose-500 text-white flex items-center justify-center">{toReview}</span>}
            </button>
          ))}
        </div>

        {tab === 'kids' && (
          kids.length === 0 ? (
            <Card><Empty icon={Users} title="No kids added" text="Add your kids to manage their cards, allowance and chores." action={<Button onClick={() => setKidOpen(true)}>Add a kid</Button>} /></Card>
          ) : (
            <>
              <Card className="flex justify-between items-center">
                <div><p className="text-sm text-gray-400">Kids' total balance</p><p className="text-2xl font-bold">{formatMoney(familyTotal, sym)}</p></div>
                <p className="text-sm text-gray-400">{kids.length} kid{kids.length > 1 ? 's' : ''}</p>
              </Card>
              {kids.map((k) => (
                <Card key={k.id}>
                  <Link to={createPageUrl(`KidDetail?id=${k.id}`)} className="flex items-center gap-3">
                    <KidAvatar kid={k} />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold">{k.name} <span className="text-gray-400 font-normal text-sm">· {k.age}</span></p>
                      <p className="text-xs text-gray-400">
                        Card •••• {k.card_number || '----'} · {k.allowance_amount > 0 ? `${formatMoney(toCents(k.allowance_amount), sym)} ${k.allowance_frequency}` : 'No allowance'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold">{formatMoney(toCents(kidBalance(k, db.KidTransaction || [])), sym)}</p>
                      <ChevronRight className="w-4 h-4 text-gray-500 inline" />
                    </div>
                  </Link>
                  <div className="flex gap-2 mt-3">
                    <button onClick={() => Kid.update(k.id, { card_locked: !k.card_locked })}
                      className={`flex-1 text-sm py-2 rounded-xl flex items-center justify-center gap-1.5 ${k.card_locked ? 'bg-rose-500/15 text-rose-400' : 'bg-line text-gray-200'}`}>
                      {k.card_locked ? <><Lock className="w-4 h-4" /> Card locked</> : <><Unlock className="w-4 h-4" /> Card active</>}
                    </button>
                    <Link to={createPageUrl(`KidDetail?id=${k.id}&send=1`)} className="flex-1 text-sm py-2 rounded-xl bg-teal-500/15 text-teal-400 text-center">Send money</Link>
                  </div>
                </Card>
              ))}
            </>
          )
        )}

        {tab === 'chores' && (
          kids.length === 0 ? (
            <Card><Empty icon={ListChecks} title="Add a kid first" text="Chores are assigned to kids." action={<Button onClick={() => pickTab('kids')}>Go to Kids</Button>} /></Card>
          ) : chores.length === 0 ? (
            <Card><Empty icon={ListChecks} title="No chores yet" text="Create chores and reward your kids when they're done." action={<Button onClick={() => setChoreOpen(true)}>Add chore</Button>} /></Card>
          ) : (
            <Card>
              <p className="text-xs text-gray-400 mb-2">Tap the circle to mark done, then approve to pay out.</p>
              <div className="divide-y divide-line">
                {chores.map((ch) => (
                  <div key={ch.id} className="flex items-center gap-3 py-3">
                    <button onClick={() => advanceChore(ch)} disabled={ch.status === 'approved'} aria-label="Advance chore">
                      {ch.status === 'pending' && <Circle className="w-6 h-6 text-gray-500" />}
                      {ch.status === 'completed' && <CheckCircle2 className="w-6 h-6 text-amber-400" />}
                      {ch.status === 'approved' && <BadgeCheck className="w-6 h-6 text-teal-400" />}
                    </button>
                    <div className="flex-1 min-w-0">
                      <p className={`font-medium truncate ${ch.status === 'approved' ? 'line-through text-gray-500' : ''}`}>{ch.chore_name}</p>
                      <p className="text-xs text-gray-400">
                        {kidName(ch.kid_id)}{ch.due_date ? ` · due ${new Date(ch.due_date + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-sm">{formatMoney(toCents(ch.amount), sym)}</p>
                      {ch.status === 'completed' ? (
                        <button onClick={() => advanceChore(ch)} className="text-xs text-amber-400 font-semibold">Approve</button>
                      ) : (
                        <p className={`text-[11px] ${ch.status === 'approved' ? 'text-teal-400' : 'text-gray-500'}`}>{ch.status === 'approved' ? 'Paid' : 'To do'}</p>
                      )}
                    </div>
                    <button onClick={() => confirmDialog('Delete this chore?').then((ok) => ok && Chore.delete(ch.id))} aria-label="Delete chore"><Trash2 className="w-4 h-4 text-gray-600" /></button>
                  </div>
                ))}
              </div>
            </Card>
          )
        )}

        {tab === 'goals' && (
          (db.FamilyGoal || []).length === 0 ? (
            <Card><Empty icon={Target} title="No family goals" text="Save together for a vacation, a car or an emergency fund." action={<Button onClick={() => setGoalOpen(true)}>Add goal</Button>} /></Card>
          ) : (
            (db.FamilyGoal || []).map((g) => {
              const pct = g.target_amount ? (g.current_amount || 0) / g.target_amount : 0;
              const daysLeft = g.target_date ? Math.ceil((new Date(g.target_date + 'T00:00:00') - new Date()) / 86400000) : null;
              const remaining = Math.max(0, g.target_amount - (g.current_amount || 0));
              const perWeek = daysLeft && daysLeft > 0 ? remaining / Math.max(1, daysLeft / 7) : null;
              return (
                <Card key={g.id}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{g.name}</p>
                      {g.description && <p className="text-xs text-gray-400">{g.description}</p>}
                    </div>
                    <button onClick={() => confirmDialog('Delete this goal?').then((ok) => ok && FamilyGoal.delete(g.id))} aria-label="Delete goal"><Trash2 className="w-4 h-4 text-gray-600" /></button>
                  </div>
                  <div className="flex justify-between text-sm mt-3 mb-1.5">
                    <span className="font-semibold">{formatMoney(toCents(g.current_amount), sym)}</span>
                    <span className="text-gray-400">of {formatMoney(toCents(g.target_amount), sym)}</span>
                  </div>
                  <Progress value={pct} color="rgb(var(--t-500))" />
                  <div className="flex justify-between items-center mt-3">
                    <p className="text-xs text-gray-400">
                      {pct >= 1 ? 'Goal reached 🎉' : daysLeft !== null ? (daysLeft >= 0 ? `${daysLeft} days left${perWeek ? ` · save ${formatMoney(toCents(perWeek), sym)}/week` : ''}` : 'Target date passed') : `${Math.round(pct * 100)}% saved`}
                    </p>
                    <button onClick={() => { setContrib(g); setContribAmt(''); }} className="text-sm px-3 py-1.5 rounded-full bg-teal-500/15 text-teal-400">Add money</button>
                  </div>
                </Card>
              );
            })
          )
        )}
      </div>

      <Sheet open={kidOpen} onClose={() => setKidOpen(false)} title="Add a kid">
        <form onSubmit={addKid} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2"><Field label="Name"><Input value={kidForm.name} onChange={(e) => setKidForm({ ...kidForm, name: e.target.value })} /></Field></div>
            <Field label="Age"><Input inputMode="numeric" value={kidForm.age} onChange={(e) => setKidForm({ ...kidForm, age: e.target.value.replace(/\D/g, '') })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Allowance (${sym})`}><Input inputMode="decimal" value={kidForm.allowance_amount} onChange={(e) => setKidForm({ ...kidForm, allowance_amount: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="0" /></Field>
            <Field label="Every">
              <Select value={kidForm.allowance_frequency} onChange={(e) => setKidForm({ ...kidForm, allowance_frequency: e.target.value })}>
                <option value="weekly">Week</option><option value="biweekly">2 weeks</option><option value="monthly">Month</option>
              </Select>
            </Field>
          </div>
          <Field label="Card last 4 (optional)"><Input inputMode="numeric" maxLength={4} value={kidForm.card_number} onChange={(e) => setKidForm({ ...kidForm, card_number: e.target.value.replace(/\D/g, '') })} /></Field>
          <Toggle checked={kidForm.auto_deposit_chores} onChange={(v) => setKidForm({ ...kidForm, auto_deposit_chores: v })} label="Pay chores automatically when approved" />
          <Button type="submit" className="w-full">Add kid</Button>
        </form>
      </Sheet>

      <Sheet open={choreOpen} onClose={() => setChoreOpen(false)} title="New chore">
        <form onSubmit={addChore} className="space-y-4">
          <Field label="For">
            <Select value={choreForm.kid_id || kids[0]?.id || ''} onChange={(e) => setChoreForm({ ...choreForm, kid_id: e.target.value })}>
              {kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </Select>
          </Field>
          <Field label="Chore"><Input value={choreForm.chore_name} onChange={(e) => setChoreForm({ ...choreForm, chore_name: e.target.value })} placeholder="Wash the dishes" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Reward (${sym})`}><Input inputMode="decimal" value={choreForm.amount} onChange={(e) => setChoreForm({ ...choreForm, amount: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="0" /></Field>
            <Field label="Due"><Input type="date" value={choreForm.due_date} onChange={(e) => setChoreForm({ ...choreForm, due_date: e.target.value })} /></Field>
          </div>
          <Button type="submit" className="w-full">Add chore</Button>
        </form>
      </Sheet>

      <Sheet open={goalOpen} onClose={() => setGoalOpen(false)} title="New family goal">
        <form onSubmit={addGoal} className="space-y-4">
          <Field label="Goal"><Input value={goalForm.name} onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })} placeholder="Summer vacation" /></Field>
          <Field label="Description (optional)"><Textarea value={goalForm.description} onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Target (${sym})`}><Input inputMode="decimal" value={goalForm.target_amount} onChange={(e) => setGoalForm({ ...goalForm, target_amount: e.target.value.replace(/[^0-9.]/g, '') })} /></Field>
            <Field label="By (optional)"><Input type="date" value={goalForm.target_date} onChange={(e) => setGoalForm({ ...goalForm, target_date: e.target.value })} /></Field>
          </div>
          <Button type="submit" className="w-full">Add goal</Button>
        </form>
      </Sheet>

      <Sheet open={!!contrib} onClose={() => setContrib(null)} title={contrib ? `Add to ${contrib.name}` : ''}>
        <form onSubmit={addContribution} className="space-y-4">
          <Field label={`Amount (${sym})`} hint="Use a negative number to take money out.">
            <Input inputMode="decimal" autoFocus value={contribAmt} onChange={(e) => setContribAmt(e.target.value.replace(/[^0-9.-]/g, ''))} placeholder="50" />
          </Field>
          <div className="flex gap-2">
            {[10, 25, 50, 100].map((v) => <button type="button" key={v} onClick={() => setContribAmt(String(v))} className="flex-1 py-2 rounded-xl bg-line text-sm">{sym}{v}</button>)}
          </div>
          <Button type="submit" className="w-full">Save</Button>
        </form>
      </Sheet>
    </div>
  );
}
