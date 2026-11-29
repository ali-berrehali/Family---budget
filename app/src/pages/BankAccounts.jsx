import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Star, Trash2, RefreshCw, ShieldCheck, Lock, Link2, PencilLine, ChevronRight, Download, AlertTriangle, Loader2, ArrowLeft } from 'lucide-react';
import { BankAccount, useDB } from '@/api/store';
import { formatMoney } from '@/components/domain/money';
import { bankById, KIND_LABEL } from '@/components/domain/banks';
import { Button, Card, Field, Input, PageHeader, Select, Sheet, Toast, Toggle, confirmDialog, useToast } from '@/components/ui';
import BankLogo from '@/components/BankLogo';
import BankSearch from '@/components/BankSearch';
import { connectBank, importTransactions, linkingStatus, reconnectBank, refreshBank, removeBank } from '@/sync/plaid';
import { toCents } from '@/utils';

export const STATUS = {
  connected: { label: 'Connected', cls: 'bg-teal-500/15 text-teal-300' },
  pending: { label: 'Pending', cls: 'bg-sky-500/15 text-sky-300' },
  failed: { label: 'Failed', cls: 'bg-rose-500/15 text-rose-300' },
  reconnect: { label: 'Reconnect required', cls: 'bg-amber-500/15 text-amber-300' },
  manual: { label: 'Manual', cls: 'bg-line text-gray-300' },
};
const TYPES = { checking: 'Checking', savings: 'Savings', credit: 'Credit card account', loan: 'Loan', other: 'Other' };
const isDebt = (a) => a.account_type === 'credit' || a.account_type === 'loan';
const statusOf = (a) => (a.source === 'plaid' ? a.status || 'connected' : 'manual');
const blankManual = { bank_name: '', institution_id: null, nickname: '', account_type: 'checking', account_number_last_four: '', balance: '', is_primary: false };

function ago(iso) {
  if (!iso) return '';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function BankAccounts() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const [toast, showToast] = useToast();
  const [linking, setLinking] = useState(null); // { available, env } once known
  const [sheet, setSheet] = useState(null); // 'add' | 'manual' | 'detail'
  const [picked, setPicked] = useState(null);
  const [form, setForm] = useState(blankManual);
  const [editId, setEditId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { linkingStatus().then(setLinking); }, []);

  const accounts = useMemo(() => [...(db.BankAccount || [])].sort((a, b) => (b.is_primary ? 1 : 0) - (a.is_primary ? 1 : 0) || (a.bank_name || '').localeCompare(b.bank_name || '')), [db.BankAccount]);
  const total = accounts.reduce((s, a) => s + (isDebt(a) ? -1 : 1) * Math.abs(toCents(a.balance)), 0);
  const needsAttention = accounts.filter((a) => ['reconnect', 'failed'].includes(statusOf(a)));
  const linkedCount = accounts.filter((a) => a.source === 'plaid').length;

  const close = () => { setSheet(null); setPicked(null); setError(''); setBusy(''); };
  const openAdd = () => { setPicked(null); setError(''); setSheet('add'); };

  function pick(bank) {
    setError('');
    if (bank.custom) { startManual({ name: bank.name }); return; }
    setPicked(bank);
  }
  function startManual(bank) {
    setForm({ ...blankManual, bank_name: bank?.name || '', institution_id: bank?.id || null, is_primary: !accounts.some((a) => a.is_primary) });
    setEditId(null);
    setSheet('manual');
  }
  function startEdit(a) {
    setForm({ ...blankManual, ...a, balance: String(a.balance ?? ''), nickname: a.nickname || '' });
    setEditId(a.id);
    setError('');
    setSheet('manual');
  }

  async function linkSecurely() {
    setBusy('link'); setError('');
    try {
      const r = await connectBank();
      if (r) { showToast(`${r.name || 'Bank'} connected · ${r.count} account${r.count === 1 ? '' : 's'}`); close(); }
      else setBusy('');
    } catch (e) {
      setBusy(''); setError(e.message);
    }
  }

  function saveManual(e) {
    e.preventDefault();
    if (!form.bank_name.trim()) return setError('Enter the bank name.');
    if (form.account_number_last_four && !/^\d{4}$/.test(form.account_number_last_four)) return setError('Last 4 digits must be exactly 4 numbers.');
    const balance = parseFloat(form.balance);
    if (form.balance !== '' && Number.isNaN(balance)) return setError('Enter the balance as a number, like 1250.50.');
    const data = {
      bank_name: form.bank_name.trim(), institution_id: form.institution_id || null, nickname: form.nickname.trim(),
      account_type: form.account_type, account_number_last_four: form.account_number_last_four,
      balance: Number.isNaN(balance) ? 0 : Math.round(balance * 100) / 100, is_primary: !!form.is_primary,
      source: 'manual', last_synced: new Date().toISOString(),
    };
    if (data.is_primary) accounts.forEach((a) => a.id !== editId && a.is_primary && BankAccount.update(a.id, { is_primary: false }));
    if (editId) BankAccount.update(editId, data); else BankAccount.create(data);
    showToast(editId ? 'Account updated' : 'Account added');
    close();
  }

  async function run(kind, fn, ok) {
    setBusy(kind); setError('');
    try { const r = await fn(); if (ok) showToast(ok(r)); }
    catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }

  async function remove(a) {
    if (a.source === 'plaid') {
      const siblings = accounts.filter((x) => x.item_ref === a.item_ref);
      const msg = siblings.length > 1
        ? `Disconnect ${a.bank_name}? This removes its ${siblings.length} accounts from the app and stops access at the bank. Expenses already imported stay.`
        : `Disconnect ${a.bank_name}? The app stops getting updates from this account. Expenses already imported stay.`;
      if (!(await confirmDialog(msg, { okText: 'Disconnect' }))) return;
      await run('remove', () => removeBank(a.item_ref), () => `${a.bank_name} disconnected`);
      close();
    } else {
      if (!(await confirmDialog(`Remove ${a.nickname || a.bank_name}? Your expenses and income are not affected.`, { okText: 'Remove' }))) return;
      BankAccount.delete(a.id);
      showToast('Account removed');
      close();
    }
  }

  const live = detail ? accounts.find((a) => a.id === detail) : null;

  return (
    <div>
      <PageHeader title="Bank Accounts" subtitle="Balances in one place" right={
        <button onClick={openAdd} className="w-10 h-10 rounded-full bg-teal-500 flex items-center justify-center" aria-label="Add account"><Plus className="w-5 h-5" /></button>
      } />
      <div className="px-4 space-y-4 pb-6">
        <div className="rounded-3xl p-5 bg-gradient-to-br from-slate-800 to-slate-900 border border-line">
          <p className="text-sm text-gray-400">Net balance</p>
          <p className="text-3xl font-bold mt-1" data-testid="net-balance">{formatMoney(total, sym)}</p>
          <p className="text-xs text-gray-400 mt-1">
            {accounts.length} account{accounts.length === 1 ? '' : 's'}
            {linkedCount ? ` · ${linkedCount} linked` : ''}
            {accounts.length - linkedCount ? ` · ${accounts.length - linkedCount} entered by hand` : ''}
          </p>
        </div>

        {needsAttention.length > 0 && (
          <button onClick={() => { setDetail(needsAttention[0].id); setSheet('detail'); }} className="w-full flex items-center gap-3 rounded-2xl p-4 bg-amber-500/10 border border-amber-500/30 text-left">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
            <span className="flex-1 text-sm"><b>{needsAttention[0].bank_name}</b> needs attention. Tap to fix it.</span>
            <ChevronRight className="w-5 h-5 text-gray-500" />
          </button>
        )}

        <button onClick={openAdd} className="w-full text-left" data-testid="link-cta">
          <Card className="flex items-center gap-3 border-accent/40">
            <span className="w-11 h-11 rounded-xl bg-accent/15 flex items-center justify-center"><Link2 className="w-5 h-5 text-accent" /></span>
            <span className="flex-1 min-w-0">
              <span className="block font-semibold">Add a bank account</span>
              <span className="block text-xs text-gray-400">Find your bank, then link it securely or enter the balance yourself.</span>
            </span>
            <ChevronRight className="w-5 h-5 text-gray-500" />
          </Card>
        </button>

        {accounts.length > 0 && (
          <div className="space-y-2" data-testid="account-list">
            {accounts.map((a) => {
              const st = STATUS[statusOf(a)];
              return (
                <button key={a.id} onClick={() => { setDetail(a.id); setError(''); setSheet('detail'); }} className="w-full text-left">
                  <Card className="flex items-center gap-3">
                    <BankLogo bank={bankById(a.institution_id)} name={a.bank_name} size={44} />
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold flex items-center gap-1.5 truncate">
                        {a.nickname || a.bank_name} {a.is_primary && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" aria-label="Primary" />}
                      </p>
                      <p className="text-xs text-gray-400 truncate">{a.nickname ? `${a.bank_name} · ` : ''}{TYPES[a.account_type] || 'Account'}{a.account_number_last_four ? ` •••• ${a.account_number_last_four}` : ''}</p>
                      <p className="mt-1 flex items-center gap-2">
                        <span className={`text-[11px] px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>
                        {a.last_synced && <span className="text-[11px] text-gray-500">{a.source === 'plaid' ? 'Synced' : 'Updated'} {ago(a.last_synced)}</span>}
                      </p>
                    </div>
                    <p className={`font-bold ${isDebt(a) ? 'text-rose-300' : ''}`}>{isDebt(a) ? '−' : ''}{formatMoney(Math.abs(toCents(a.balance)), sym)}</p>
                  </Card>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex gap-3 rounded-2xl p-4 bg-card border border-line">
          <ShieldCheck className="w-5 h-5 text-teal-400 shrink-0 mt-0.5" />
          <p className="text-xs text-gray-400 leading-relaxed">
            Your bank login is entered only in your bank's secure window from Plaid and is never seen or saved by Family Budget.
            We keep account names, the last 4 digits and balances. No card numbers, no full account numbers. Adding expenses
            and income by hand works without linking a bank.
          </p>
        </div>
      </div>

      {/* Add: search, then choose how */}
      <Sheet open={sheet === 'add'} onClose={close} title={picked ? 'Add account' : 'Find your bank'}>
        {!picked ? (
          <BankSearch onPick={pick} />
        ) : (
          <div className="space-y-4">
            <button onClick={() => { setPicked(null); setError(''); }} className="flex items-center gap-1 text-sm text-gray-400"><ArrowLeft className="w-4 h-4" /> Other bank</button>
            <div className="flex items-center gap-3">
              <BankLogo bank={picked} size={52} />
              <div className="min-w-0">
                <p className="font-bold text-lg truncate">{picked.name}</p>
                <p className="text-xs text-gray-500">{KIND_LABEL[picked.kind]} · {picked.domain}</p>
              </div>
            </div>

            <div className={`rounded-2xl border p-4 ${linking?.available ? 'border-accent/40 bg-accent/5' : 'border-line'}`}>
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-teal-400 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold">Link securely {linking?.env === 'sandbox' && linking?.available && <span className="ml-1 text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 align-middle">Test mode</span>}</p>
                  <p className="text-xs text-gray-400 mt-0.5">Sign in with your bank through Plaid. Balances update and purchases come in automatically.</p>
                </div>
              </div>
              {linking === null ? (
                <p className="text-xs text-gray-500 mt-3 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking…</p>
              ) : linking.available ? (
                <Button className="w-full mt-3 flex items-center justify-center gap-2" disabled={busy === 'link'} onClick={linkSecurely}>
                  {busy === 'link' ? <><Loader2 className="w-4 h-4 animate-spin" /> Opening secure window…</> : <>Continue to {picked.name}</>}
                </Button>
              ) : (
                <p className="text-xs text-amber-300/90 mt-3" data-testid="linking-off">{linking.offline ? 'You seem to be offline. Linking needs an internet connection.' : 'Automatic linking is coming soon. For now, add the account by hand below.'}</p>
              )}
            </div>

            <Button variant="ghost" className="w-full flex items-center justify-center gap-2" onClick={() => startManual(picked)}>
              <PencilLine className="w-4 h-4" /> Enter balance by hand
            </Button>
            {error && <p className="text-sm text-rose-400" role="alert">{error}</p>}
          </div>
        )}
      </Sheet>

      {/* Manual add / edit */}
      <Sheet open={sheet === 'manual'} onClose={close} title={editId ? 'Edit account' : 'Add account by hand'}>
        <form onSubmit={saveManual} className="space-y-4">
          <div className="flex items-center gap-3">
            <BankLogo bank={bankById(form.institution_id)} name={form.bank_name} size={44} />
            <div className="flex-1"><Field label="Bank"><Input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value, institution_id: null })} placeholder="Bank name" /></Field></div>
          </div>
          <Field label="Nickname (optional)"><Input value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} placeholder="e.g. Joint checking" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={form.account_type} onChange={(e) => setForm({ ...form, account_type: e.target.value })}>
                {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Last 4 digits (optional)"><Input inputMode="numeric" maxLength={4} value={form.account_number_last_four} onChange={(e) => setForm({ ...form, account_number_last_four: e.target.value.replace(/\D/g, '') })} placeholder="1234" /></Field>
          </div>
          <Field label={isDebt(form) ? `Amount owed (${sym})` : `Current balance (${sym})`}>
            <Input inputMode="decimal" value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value.replace(/[^0-9.-]/g, '') })} placeholder="0.00" />
          </Field>
          {!isDebt(form) && <Toggle checked={!!form.is_primary} onChange={(v) => setForm({ ...form, is_primary: v })} label="Primary account" />}
          {error && <p className="text-sm text-rose-400" role="alert">{error}</p>}
          <Button type="submit" className="w-full">{editId ? 'Save' : 'Add account'}</Button>
        </form>
      </Sheet>

      {/* Account details */}
      <Sheet open={sheet === 'detail' && !!live} onClose={close} title="Account">
        {live && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <BankLogo bank={bankById(live.institution_id)} name={live.bank_name} size={52} />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-lg truncate">{live.nickname || live.bank_name}</p>
                <p className="text-xs text-gray-400">{live.bank_name} · {TYPES[live.account_type] || 'Account'}{live.account_number_last_four ? ` •••• ${live.account_number_last_four}` : ''}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-primary border border-line p-3">
                <p className="text-xs text-gray-500">{isDebt(live) ? 'Owed' : 'Balance'}</p>
                <p className="font-bold text-lg">{formatMoney(Math.abs(toCents(live.balance)), sym)}</p>
              </div>
              <div className="rounded-xl bg-primary border border-line p-3">
                <p className="text-xs text-gray-500">Status</p>
                <p className="mt-1"><span className={`text-xs px-2 py-0.5 rounded-full ${STATUS[statusOf(live)].cls}`}>{STATUS[statusOf(live)].label}</span></p>
                {live.last_synced && <p className="text-[11px] text-gray-500 mt-1">{ago(live.last_synced)}</p>}
              </div>
            </div>
            {live.status_message && statusOf(live) !== 'connected' && <p className="text-sm text-amber-300">{live.status_message}</p>}

            {live.source === 'plaid' ? (
              <div className="space-y-2">
                {['reconnect', 'failed'].includes(statusOf(live)) && (
                  <Button className="w-full flex items-center justify-center gap-2" disabled={!!busy} onClick={() => run('reconnect', () => reconnectBank(live.item_ref), (ok) => (ok ? `${live.bank_name} reconnected` : 'Not reconnected'))}>
                    {busy === 'reconnect' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link2 className="w-4 h-4" />} Reconnect {live.bank_name}
                  </Button>
                )}
                <Button variant="ghost" className="w-full flex items-center justify-center gap-2" disabled={!!busy} onClick={() => run('refresh', () => refreshBank(live.item_ref), () => 'Balances updated')}>
                  <RefreshCw className={`w-4 h-4 ${busy === 'refresh' ? 'animate-spin' : ''}`} /> Refresh balance
                </Button>
                <Button variant="ghost" className="w-full flex items-center justify-center gap-2" disabled={!!busy} onClick={() => run('import', () => importTransactions(live.item_ref), (r) => (r.added ? `${r.added} new transaction${r.added === 1 ? '' : 's'} added` : 'Already up to date'))}>
                  {busy === 'import' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />} Get new transactions
                </Button>
              </div>
            ) : (
              <Button variant="ghost" className="w-full flex items-center justify-center gap-2" onClick={() => startEdit(live)}><PencilLine className="w-4 h-4" /> Edit balance and details</Button>
            )}
            {!isDebt(live) && !live.is_primary && (
              <Button variant="ghost" className="w-full flex items-center justify-center gap-2" onClick={() => { accounts.forEach((a) => a.is_primary && BankAccount.update(a.id, { is_primary: false })); BankAccount.update(live.id, { is_primary: true }); showToast('Set as primary'); }}>
                <Star className="w-4 h-4" /> Make primary
              </Button>
            )}
            {error && error !== live.status_message && <p className="text-sm text-rose-400" role="alert">{error}</p>}
            <Button variant="danger" className="w-full flex items-center justify-center gap-2" disabled={busy === 'remove'} onClick={() => remove(live)}>
              <Trash2 className="w-4 h-4" /> {live.source === 'plaid' ? 'Disconnect bank' : 'Remove account'}
            </Button>
          </div>
        )}
      </Sheet>
      <Toast text={toast} />
    </div>
  );
}
