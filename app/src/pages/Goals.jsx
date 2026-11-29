import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Target, Trophy, ChevronRight, Check, X } from 'lucide-react';
import { FamilyGoal, Settings, round2, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { CHALLENGES, evaluateChallenge, kidBadges, newChallenge } from '@/components/domain/challenges';
import { Button, Card, Field, Input, PageHeader, Progress, SectionTitle, Sheet, Toast, useToast, confirmDialog } from '@/components/ui';
import { todayISO, toCents } from '@/utils';

const STATUS = {
  active: ['In progress', 'text-teal-300 bg-teal-500/15'],
  upcoming: ['Starts soon', 'text-sky-300 bg-sky-500/15'],
  won: ['Won', 'text-amber-300 bg-amber-500/20'],
  lost: ['Missed', 'text-rose-300 bg-rose-500/15'],
};

export default function Goals() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const today = todayISO();
  const [toast, showToast] = useToast();
  const [picking, setPicking] = useState(false);
  const [contrib, setContrib] = useState(null);
  const [amt, setAmt] = useState('');
  const [goalOpen, setGoalOpen] = useState(false);
  const [goalForm, setGoalForm] = useState({ name: '', target_amount: '', target_date: '' });

  const challenges = db.settings.challenges || [];
  const evaluated = useMemo(() => challenges.map((c) => ({ c, r: evaluateChallenge(db, c, today) })).filter((x) => x.r), [db, challenges, today]);
  const running = new Set(evaluated.filter((x) => ['active', 'upcoming'].includes(x.r.status)).map((x) => x.c.type));
  const wins = evaluated.filter((x) => x.r.status === 'won').length;
  const goals = db.FamilyGoal || [];
  const kids = db.Kid || [];

  function start(type) {
    Settings.update({ challenges: [newChallenge(type, today), ...challenges] });
    setPicking(false);
    showToast('Challenge started');
  }
  function checkIn(c) {
    Settings.update({ challenges: challenges.map((x) => (x.id === c.id ? { ...x, checkins: [...(x.checkins || []), today] } : x)) });
    showToast('Nice! Saved this week');
  }
  async function removeChallenge(c) {
    if (!(await confirmDialog('Remove this challenge?', { okText: 'Remove' }))) return;
    Settings.update({ challenges: challenges.filter((x) => x.id !== c.id) });
  }
  function addMoney(e) {
    e.preventDefault();
    const a = parseFloat(amt);
    if (!contrib || !(a > 0)) return;
    const next = round2((contrib.current_amount || 0) + a);
    FamilyGoal.update(contrib.id, { current_amount: next });
    showToast(next >= contrib.target_amount ? 'Goal reached! 🎉' : 'Added');
    setContrib(null);
    setAmt('');
  }
  function addGoal(e) {
    e.preventDefault();
    if (!goalForm.name.trim() || !(parseFloat(goalForm.target_amount) > 0)) return;
    FamilyGoal.create({ name: goalForm.name.trim(), description: '', target_amount: parseFloat(goalForm.target_amount), current_amount: 0, target_date: goalForm.target_date });
    setGoalForm({ name: '', target_amount: '', target_date: '' });
    setGoalOpen(false);
  }

  return (
    <div>
      <Toast text={toast} />
      <PageHeader title="Goals & Challenges" subtitle="Save together and earn badges" />
      <div className="px-4 space-y-4">
        {/* Family goals */}
        <Card>
          <SectionTitle action={<button onClick={() => setGoalOpen(true)} className="text-xs text-accent flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> New goal</button>}>Savings goals</SectionTitle>
          {goals.length === 0 ? <p className="text-sm text-gray-400 -mt-1">Save for a vacation, a car or an emergency fund.</p> : (
            <div className="space-y-4 -mt-1">
              {goals.map((g) => {
                const pct = g.target_amount ? (g.current_amount || 0) / g.target_amount : 0;
                const daysLeft = g.target_date ? Math.ceil((new Date(g.target_date + 'T00:00:00') - new Date()) / 86400000) : null;
                const remaining = Math.max(0, g.target_amount - (g.current_amount || 0));
                const perWeek = daysLeft > 0 ? remaining / Math.max(1, daysLeft / 7) : null;
                return (
                  <div key={g.id} data-testid="goal">
                    <div className="flex justify-between text-sm mb-1.5">
                      <span className="font-medium flex items-center gap-1.5"><Target className="w-4 h-4 text-teal-400" /> {g.name} {pct >= 1 && '🎉'}</span>
                      <span className="text-gray-300">{formatMoney(toCents(g.current_amount), sym)} / {formatMoney(toCents(g.target_amount), sym)}</span>
                    </div>
                    <Progress value={pct} color="rgb(var(--t-500))" />
                    <div className="flex justify-between items-center mt-2">
                      <span className="text-xs text-gray-400">{pct >= 1 ? 'Reached!' : perWeek ? `Save ${formatMoney(toCents(perWeek), sym)} a week to make it` : `${Math.round(pct * 100)}% saved`}</span>
                      {pct < 1 && <button onClick={() => { setContrib(g); setAmt(''); }} className="text-xs px-3 py-1 rounded-full bg-teal-500/15 text-teal-300">Add money</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Challenges */}
        <Card>
          <SectionTitle action={<button onClick={() => setPicking(true)} className="text-xs text-accent flex items-center gap-1"><Plus className="w-3.5 h-3.5" /> Start one</button>}>
            Challenges {wins > 0 && <span className="text-xs text-amber-300 font-normal">· {wins} won 🏅</span>}
          </SectionTitle>
          {evaluated.length === 0 ? (
            <div className="-mt-1">
              <p className="text-sm text-gray-400 mb-3">Small challenges make saving fun. We check them automatically from your expenses.</p>
              <Button className="w-full" onClick={() => setPicking(true)}>Pick a challenge</Button>
            </div>
          ) : (
            <div className="space-y-3 -mt-1">
              {evaluated.map(({ c, r }) => (
                <div key={c.id} className="rounded-xl bg-primary border border-line p-3" data-testid="challenge">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl">{r.meta.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium truncate">{r.meta.name}</p>
                        <span className={`text-[10px] rounded-full px-2 py-0.5 ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">{r.note}{r.saved > 0 ? ` · saved about ${formatMoney(toCents(r.saved), sym)}` : ''}</p>
                    </div>
                    <button onClick={() => removeChallenge(c)} aria-label="Remove challenge" className="text-gray-600"><X className="w-4 h-4" /></button>
                  </div>
                  {['active', 'upcoming'].includes(r.status) && <div className="mt-2"><Progress value={r.progress} color="rgb(var(--t-500))" /></div>}
                  {r.meta.manual && r.status === 'active' && r.weeks < r.dueWeek && (
                    <Button variant="soft" className="w-full mt-2 py-2 text-sm flex items-center justify-center gap-1.5" onClick={() => checkIn(c)}><Check className="w-4 h-4" /> I saved ${r.nextAmount} this week</Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Kid badges */}
        {kids.length > 0 && (
          <Card>
            <SectionTitle>Kids' badges</SectionTitle>
            <div className="space-y-4 -mt-1">
              {kids.map((k) => {
                const badges = kidBadges(db, k, today);
                const earned = badges.filter((b) => b.earned).length;
                return (
                  <Link key={k.id} to={`/kiddetail?id=${k.id}`} className="block" data-testid="kid-badges">
                    <div className="flex items-center justify-between mb-2">
                      <p className="font-medium flex items-center gap-1.5"><Trophy className="w-4 h-4 text-amber-400" /> {k.name} <span className="text-xs text-gray-400 font-normal">{earned} of {badges.length}</span></p>
                      <ChevronRight className="w-4 h-4 text-gray-500" />
                    </div>
                    <div className="flex gap-2 flex-wrap">
                      {badges.map((b) => (
                        <span key={b.id} title={`${b.name}: ${b.how}`} className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${b.earned ? 'bg-amber-500/20' : 'bg-line grayscale opacity-40'}`}>{b.icon}</span>
                      ))}
                    </div>
                  </Link>
                );
              })}
            </div>
          </Card>
        )}
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Pick a challenge">
        <div className="space-y-2">
          {CHALLENGES.map((m) => (
            <button key={m.type} disabled={running.has(m.type)} onClick={() => start(m.type)} className="w-full flex items-start gap-3 rounded-xl bg-primary border border-line p-3 text-left disabled:opacity-40">
              <span className="text-2xl">{m.icon}</span>
              <span className="flex-1">
                <span className="block font-medium">{m.name} <span className="text-xs text-gray-500 font-normal">· {m.days >= 364 ? '1 year' : `${m.days} days`}</span></span>
                <span className="block text-xs text-gray-400">{running.has(m.type) ? 'Already running' : m.desc}</span>
              </span>
            </button>
          ))}
        </div>
      </Sheet>

      <Sheet open={!!contrib} onClose={() => setContrib(null)} title={contrib ? `Add to ${contrib.name}` : ''}>
        <form onSubmit={addMoney} className="space-y-4">
          <Field label="Amount ($)"><Input inputMode="decimal" autoFocus value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ''))} placeholder="50" /></Field>
          <Button type="submit" className="w-full">Add money</Button>
        </form>
      </Sheet>

      <Sheet open={goalOpen} onClose={() => setGoalOpen(false)} title="New savings goal">
        <form onSubmit={addGoal} className="space-y-4">
          <Field label="What are you saving for?"><Input value={goalForm.name} onChange={(e) => setGoalForm({ ...goalForm, name: e.target.value })} placeholder="Family vacation" /></Field>
          <Field label="Target ($)"><Input inputMode="decimal" value={goalForm.target_amount} onChange={(e) => setGoalForm({ ...goalForm, target_amount: e.target.value.replace(/[^0-9.]/g, '') })} placeholder="3000" /></Field>
          <Field label="By when? (optional)"><Input type="date" value={goalForm.target_date} onChange={(e) => setGoalForm({ ...goalForm, target_date: e.target.value })} /></Field>
          <Button type="submit" className="w-full">Create goal</Button>
        </form>
      </Sheet>
    </div>
  );
}
