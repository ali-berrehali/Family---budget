// Family Market Admin Dashboard (Phase 11): the LOCAL owner tool for Family Market.
// Linked from the Market home, gated by MARKET_ENABLED — no new public route outside
// Market. Curated offers, reports and the activity log need an owner sign-in (email
// code, O-3); who is an owner is decided by the database allowlist, not the app. The
// dashboard never sees budget or family data. A source toggle affects THIS PHONE
// ONLY (stored in the existing per-phone prefs key). The curated / reports panels
// only run when the curated adapter is enabled (migration applied + VITE_MK_CURATED=1);
// otherwise they show an honest "not configured" state and make no network request.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Shield, Eye, EyeOff, Check, Plus, LogOut, History,
} from 'lucide-react';
import { Card, SectionTitle, Button, Empty } from '@/components/ui';
import { usePrefs } from '@/device/prefs';
import { MARKET_ENABLED, AFFILIATE } from '@/market/config';
import { SOURCES } from '@/market/sources';
import { AFFILIATE_NETWORKS, validTag, tagForNetwork } from '@/market/affiliate';
import { validAmazonTag } from '@/market/offers';
import { useMarketOffers, useDisabledSources } from '@/market/data';
import { useMarketScreen, MarketHeader, MarketStatus } from '@/market/ui';
import {
  SOURCE_STATUS_FIELD, curatedAdminEnabled, sourceHealth, aggregateStats,
  buildInsertOffer, validateInsertOffer, applyAdminAction, INSERT_CATEGORIES,
} from '@/market/admin';
import {
  insertCuratedOffer, listAdminOffers, listReportedOffers, setOfferHidden, listAuditLog, OwnerAuthError,
} from '@/market/curated';
import {
  requestCode, verifyCode, refreshSession, signOut, msUntilRefresh, validEmail, validCode, normalizeEmail,
} from '@/market/ownerAuth';

const fmtTime = (iso) => (iso
  ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
  : '');

function HealthLabel({ health, t, status }) {
  if (health === 'ok') return <span className="text-emerald-400">{t('admin.sourceEnabled')}</span>;
  if (health === 'disabled') return <span className="text-gray-400">{t('admin.sourceDisabled')}</span>;
  if (health === 'not-configured') return <span className="text-amber-400">{t('admin.sourceNotConfigured')}</span>;
  if (health === 'never') return <span className="text-gray-400">{t('admin.sourceNeverChecked')}</span>;
  if (health === 'stale') return <span className="text-amber-400">{t('admin.sourceStale')}</span>;
  return <span className="text-rose-400">{t('admin.sourceError', { error: status?.error || '' })}</span>;
}

// Panel 1 — configured sources with status + per-phone enable/disable + manual refresh.
function SourcesPanel({ t, onRefresh, refreshing }) {
  const { disabled, isDisabled, toggle } = useDisabledSources();
  const prefs = usePrefs();
  const statuses = (prefs[SOURCE_STATUS_FIELD] && typeof prefs[SOURCE_STATUS_FIELD] === 'object')
    ? prefs[SOURCE_STATUS_FIELD] : {};
  return (
    <section aria-label={t('admin.sources')} data-testid="admin-sources">
      <SectionTitle>{t('admin.sources')}</SectionTitle>
      <p className="text-xs text-gray-400 px-1 mb-2">{t('admin.sourcesNote')}</p>
      <div className="space-y-2">
        {SOURCES.map((s) => {
          const configured = s.configured();
          const off = isDisabled(s.id);
          const status = statuses[s.id] || null;
          const health = sourceHealth({ configured, disabled: off, status });
          return (
            <Card key={s.id} className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium capitalize">{s.id}</p>
                <HealthLabel health={health} t={t} status={status} />
              </div>
              {configured ? (
                <>
                  <p className="text-xs text-gray-400">
                    {status?.at ? t('admin.sourceLastChecked', { time: fmtTime(status.at) }) : t('admin.sourceNeverChecked')}
                    {status?.ok ? ` · ${t('admin.sourceOffers', { count: status.offers || 0 })}` : ''}
                  </p>
                  {!status?.ok && status?.error ? (
                    <p className="text-xs text-rose-400">{t('admin.sourceError', { error: status.error })}</p>
                  ) : null}
                </>
              ) : (
                <p className="text-xs text-gray-400">{t('admin.sourceNotConfiguredText')}</p>
              )}
              <div className="flex items-center gap-2 pt-1">
                <Button
                  variant="soft"
                  onClick={() => toggle(s.id)}
                  disabled={!configured}
                  title={!configured ? t('admin.sourceToggleDisabled') : undefined}
                  data-testid={`admin-source-toggle-${s.id}`}
                >
                  {off ? t('admin.sourceEnable') : t('admin.sourceDisable')}
                </Button>
                <Button variant="soft" onClick={onRefresh} disabled={refreshing} data-testid="admin-refresh">
                  {t('engine.refresh')}
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}

// Panel 5 — live stats from the engine diagnostics + source statuses + cache.
function StatsPanel({ t, offers, hidden, lastCheckedAt }) {
  const prefs = usePrefs();
  const statuses = (prefs[SOURCE_STATUS_FIELD] && typeof prefs[SOURCE_STATUS_FIELD] === 'object')
    ? prefs[SOURCE_STATUS_FIELD] : {};
  const cache = prefs.marketCache || {};
  const stats = aggregateStats({ offers, hidden, sourceStatuses: statuses, cache });
  const ageText = stats.cacheAgeMs == null
    ? t('admin.cacheNever')
    : stats.cacheAgeMs < 3600e3
      ? t('admin.cacheAgeMinutes', { count: Math.max(0, Math.round(stats.cacheAgeMs / 60e3)) })
      : t('admin.cacheAgeHours', { count: Math.max(0, Math.round(stats.cacheAgeMs / 3600e3)) });
  return (
    <section aria-label={t('admin.stats')} data-testid="admin-stats">
      <SectionTitle>{t('admin.stats')}</SectionTitle>
      <Card className="space-y-2 text-sm">
        <div className="flex justify-between"><span className="text-gray-400">{t('admin.liveOffers')}</span><strong data-testid="admin-live-count">{stats.live}</strong></div>
        <div className="flex justify-between"><span className="text-gray-400">{t('admin.lastRefresh')}</span><span>{lastCheckedAt ? fmtTime(lastCheckedAt) : t('admin.never')}</span></div>
        <div className="flex justify-between"><span className="text-gray-400">{t('admin.cacheAge')}</span><span>{ageText}</span></div>
        <p className="font-medium pt-1">{t('admin.hiddenReasons')}</p>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <span className="text-gray-400">{t('admin.hiddenInvalid')}</span><span className="text-end">{stats.hidden.invalid}</span>
          <span className="text-gray-400">{t('admin.hiddenExpired')}</span><span className="text-end">{stats.hidden.expired}</span>
          <span className="text-gray-400">{t('admin.hiddenStalePrice')}</span><span className="text-end">{stats.hidden.stalePrice}</span>
          <span className="text-gray-400">{t('admin.hiddenDuplicate')}</span><span className="text-end">{stats.hidden.duplicate}</span>
          <span className="text-gray-400">{t('admin.hiddenTotal')}</span><strong className="text-end">{stats.hidden.total}</strong>
        </div>
        <p className="font-medium pt-1">{t('admin.sourceHealth')}</p>
        {stats.perSource.length ? (
          stats.perSource.map((s) => (
            <div key={s.id} className="flex justify-between text-sm">
              <span className="capitalize">{s.id}</span>
              <span className={s.ok ? 'text-emerald-400' : 'text-rose-400'}>
                {s.ok ? t('admin.sourceEnabled') : t('states.error')}
                {` · ${t('admin.sourceOffers', { count: s.offers })}`}
              </span>
            </div>
          ))
        ) : (
          <p className="text-xs text-gray-400">{t('admin.sourceNeverChecked')}</p>
        )}
      </Card>
    </section>
  );
}

// Panel 6 — settings, display only. The Amazon tag is an env var and is NOT editable here.
function SettingsPanel({ t }) {
  return (
    <section aria-label={t('admin.settings')} data-testid="admin-settings">
      <SectionTitle>{t('admin.settings')}</SectionTitle>
      <Card className="space-y-2 text-sm">
        <div className="flex justify-between gap-2">
          <span className="text-gray-400">{t('admin.marketEnabled')}</span>
          <span>{MARKET_ENABLED ? t('admin.marketEnabledYes') : t('admin.sourceDisabled')}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span className="text-gray-400">{t('admin.amazonTag')}</span>
          <span className="text-end">{validAmazonTag(AFFILIATE.amazonTag) ? t('admin.amazonTagSet') : t('admin.amazonTagMissing')}</span>
        </div>
        <p className="font-medium pt-1">{t('admin.networks')}</p>
        {AFFILIATE_NETWORKS.map((n) => {
          const tag = tagForNetwork(n, AFFILIATE);
          return (
            <div key={n.id} className="flex justify-between gap-2">
              <span>{n.name}</span>
              <span className={validTag(tag, n) ? 'text-emerald-400' : 'text-gray-400'}>
                {validTag(tag, n) ? t('admin.networkTagSet') : t('admin.networkTagMissing')}
              </span>
            </div>
          );
        })}
      </Card>
    </section>
  );
}

// Shared list loader for the curated / reports / activity panels: honest "not
// configured" when the adapter is off, loading / error / empty states otherwise. No
// fake data anywhere. Every admin call needs the signed-in owner's token; without one
// nothing is requested.
function useAdminList(loader, token, onAuthError) {
  const [state, setState] = useState({ loading: true, error: false, items: [] });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((x) => x + 1), []);
  useEffect(() => {
    let alive = true;
    if (!curatedAdminEnabled() || !token) {
      setState({ loading: false, error: false, items: [] });
      return undefined;
    }
    setState((s) => ({ ...s, loading: true, error: false }));
    loader({ token })
      .then((items) => { if (alive) setState({ loading: false, error: false, items }); })
      .catch((e) => {
        if (e instanceof OwnerAuthError) onAuthError(e);
        if (alive) setState({ loading: false, error: true, items: [] });
      });
    return () => { alive = false; };
  }, [loader, tick, token, onAuthError]);
  return { ...state, reload };
}

// Owner sign-in (O-3): email → 6-digit code → signed in. Replaces the shared owner
// key. The session is kept in memory for this visit only (never saved on the phone);
// the database decides who is an owner (market_owners allowlist).
function OwnerSignInPanel({ t, session, onSignedIn, onSignOut, notice }) {
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (!curatedAdminEnabled()) return null;
  if (session) {
    return (
      <Card className="flex items-center justify-between gap-2 text-sm" data-testid="admin-signed-in">
        <span>{t('admin.signedInAs', { email: session.email || '' })}</span>
        <Button variant="soft" onClick={onSignOut} data-testid="admin-sign-out"><LogOut className="w-4 h-4" aria-hidden="true" /> {t('admin.signOut')}</Button>
      </Card>
    );
  }
  const errText = (e) => {
    if (e?.kind === 'offline') return t('admin.signInOffline');
    if (e?.kind === 'rate_limited') return t('admin.signInRateLimited');
    if (e?.kind === 'bad_email') return t('admin.signInBadEmail');
    if (e?.kind === 'bad_code') return t('admin.signInBadCode');
    return t('admin.signInFailed');
  };
  const send = async (e) => {
    e.preventDefault();
    setMsg('');
    if (!validEmail(email)) { setMsg(t('admin.signInBadEmail')); return; }
    setBusy(true);
    try {
      await requestCode(email);
      setStep('code');
    } catch (err) {
      setMsg(errText(err));
    } finally { setBusy(false); }
  };
  const verify = async (e) => {
    e.preventDefault();
    setMsg('');
    if (!validCode(code)) { setMsg(t('admin.signInBadCode')); return; }
    setBusy(true);
    try {
      const s = await verifyCode(email, code);
      setCode('');
      setStep('email');
      onSignedIn(s);
    } catch (err) {
      setMsg(errText(err));
    } finally { setBusy(false); }
  };
  const inputCls = 'w-full rounded-xl border border-line bg-card px-3 py-2 text-sm';
  return (
    <Card data-testid="admin-sign-in">
      {notice ? <p role="status" aria-live="polite" className="text-sm text-rose-400 mb-2" data-testid="admin-sign-in-notice">{notice}</p> : null}
      {step === 'email' ? (
        <form className="space-y-2" onSubmit={send}>
          <label htmlFor="mk-owner-email" className="block text-sm font-medium">{t('admin.signInEmail')}</label>
          <input
            id="mk-owner-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={inputCls}
          />
          <p className="text-xs text-gray-400">{t('admin.signInHint')}</p>
          {msg ? <p role="status" aria-live="polite" className="text-sm text-rose-400">{msg}</p> : null}
          <Button type="submit" disabled={busy} data-testid="admin-send-code">{t('admin.signInSendCode')}</Button>
        </form>
      ) : (
        <form className="space-y-2" onSubmit={verify}>
          <p className="text-sm" data-testid="admin-code-sent">{t('admin.signInCodeSent', { email: normalizeEmail(email) })}</p>
          <label htmlFor="mk-owner-code" className="block text-sm font-medium">{t('admin.signInCode')}</label>
          <input
            id="mk-owner-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={inputCls}
          />
          {msg ? <p role="status" aria-live="polite" className="text-sm text-rose-400">{msg}</p> : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy} data-testid="admin-verify-code">{t('admin.signInVerify')}</Button>
            <Button variant="soft" type="button" onClick={() => { setStep('email'); setCode(''); setMsg(''); }}>{t('admin.signInChangeEmail')}</Button>
          </div>
        </form>
      )}
    </Card>
  );
}

function NeedsSignIn({ t, testid }) {
  return (
    <Card data-testid={testid}>
      <Empty icon={Shield} title={t('admin.signInNeeded')} text="" />
    </Card>
  );
}

// Activity log (O-3): the newest changes from the audit log — who did what, when.
const auditLine = (t, e) => {
  if (e.action === 'insert') return t('admin.auditInsert', { title: e.title || '—' });
  if (e.action === 'approve') return t('admin.auditApprove');
  if (e.action === 'hide') return t('admin.auditHide');
  if (e.action === 'owner_added') return t('admin.auditOwnerAdded', { email: e.target || '—' });
  if (e.action === 'owner_removed') return t('admin.auditOwnerRemoved', { email: e.target || '—' });
  return t('admin.auditDenied');
};
function AuditPanel({ t, token, onAuthError, changes }) {
  const { loading, error, items, reload } = useAdminList(listAuditLog, token, onAuthError);
  // Reload after each change made on this screen, so the log shows it.
  useEffect(() => { if (changes) reload(); }, [changes, reload]);
  if (!curatedAdminEnabled() || !token) return null;
  return (
    <section aria-label={t('admin.audit')} data-testid="admin-audit">
      <SectionTitle>{t('admin.audit')}</SectionTitle>
      {loading ? (
        <Card><p className="text-sm text-gray-400">{t('admin.loading')}</p></Card>
      ) : error ? (
        <Card data-testid="admin-audit-error">
          <Empty icon={History} title={t('states.error')} text="" action={<Button variant="soft" onClick={reload}>{t('states.retry')}</Button>} />
        </Card>
      ) : items.length ? (
        <Card className="space-y-2">
          {items.map((e) => (
            <div key={e.id} className="text-sm" data-testid="admin-audit-entry">
              <p>{auditLine(t, e)}</p>
              <p className="text-xs text-gray-400">{e.email || t('admin.auditSqlEditor')} · {fmtTime(e.at)}</p>
            </div>
          ))}
        </Card>
      ) : (
        <Card data-testid="admin-audit-empty">
          <Empty icon={History} title={t('admin.auditEmpty')} text="" />
        </Card>
      )}
    </section>
  );
}

// Panel 2 — curated offers (approve / hide) + owner insert form.
function CuratedPanel({ t, token, onAuthError, onChanged }) {
  const { loading, error, items, reload } = useAdminList(listAdminOffers, token, onAuthError);
  const [list, setList] = useState(items);
  const [actionError, setActionError] = useState('');
  useEffect(() => { setList(items); }, [items]);
  const act = async (id, action) => {
    setActionError('');
    const prev = list;
    setList(applyAdminAction(list, id, action));
    try {
      await setOfferHidden(id, action === 'hide', { token });
      onChanged();
    } catch (e) {
      setList(prev);
      if (e instanceof OwnerAuthError) onAuthError(e);
      setActionError(t('admin.actionFailed'));
    }
  };
  if (!curatedAdminEnabled()) {
    return (
      <section aria-label={t('admin.curated')} data-testid="admin-curated">
        <SectionTitle>{t('admin.curated')}</SectionTitle>
        <Card data-testid="admin-curated-not-configured">
          <Empty icon={Shield} title={t('admin.curatedNotConfigured')} text={t('admin.curatedNotConfiguredText')} />
        </Card>
      </section>
    );
  }
  if (!token) {
    return (
      <section aria-label={t('admin.curated')} data-testid="admin-curated">
        <SectionTitle>{t('admin.curated')}</SectionTitle>
        <NeedsSignIn t={t} testid="admin-curated-needs-sign-in" />
      </section>
    );
  }
  return (
    <section aria-label={t('admin.curated')} data-testid="admin-curated">
      <SectionTitle>{t('admin.curated')}</SectionTitle>
      {actionError ? <p role="status" aria-live="polite" className="text-sm text-rose-400 px-1 mb-2">{actionError}</p> : null}
      {loading ? (
        <Card><p className="text-sm text-gray-400">{t('admin.loading')}</p></Card>
      ) : error ? (
        <Card data-testid="admin-curated-error">
          <Empty icon={Shield} title={t('states.error')} text="" action={<Button variant="soft" onClick={reload}>{t('states.retry')}</Button>} />
        </Card>
      ) : list.length ? (
        <div className="space-y-2">
          {list.map((o) => (
            <Card key={o.id} className="space-y-1" data-testid="admin-curated-offer">
              <p className="font-medium">{o.title}</p>
              <p className="text-xs text-gray-400">{o.merchant} · {t(`section.${o.category}`)} · {t('admin.reportsCount', { count: o.reports })}</p>
              <p className="text-xs">{o.hidden ? <span className="text-amber-400">{t('admin.hidden')}</span> : <span className="text-emerald-400">{t('admin.visible')}</span>}</p>
              <div className="flex gap-2 pt-1">
                {o.hidden ? (
                  <Button variant="soft" onClick={() => act(o.id, 'approve')} data-testid={`admin-approve-${o.id}`}><Check className="w-4 h-4" aria-hidden="true" /> {t('admin.approve')}</Button>
                ) : (
                  <Button variant="soft" onClick={() => act(o.id, 'hide')} data-testid={`admin-hide-${o.id}`}><EyeOff className="w-4 h-4" aria-hidden="true" /> {t('admin.hide')}</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card data-testid="admin-curated-empty">
          <Empty icon={Shield} title={t('admin.curatedEmpty')} text="" />
        </Card>
      )}
      <InsertForm t={t} onAdded={() => { reload(); onChanged(); }} token={token} onAuthError={onAuthError} />
    </section>
  );
}

// Panel 4 — reported offers for review (hide / show again).
function ReportsPanel({ t, token, onAuthError, onChanged }) {
  const { loading, error, items, reload } = useAdminList(listReportedOffers, token, onAuthError);
  const [list, setList] = useState(items);
  const [actionError, setActionError] = useState('');
  useEffect(() => { setList(items); }, [items]);
  const act = async (id, action) => {
    setActionError('');
    const prev = list;
    setList(applyAdminAction(list, id, action));
    try {
      await setOfferHidden(id, action === 'hide', { token });
      onChanged();
    } catch (e) {
      setList(prev);
      if (e instanceof OwnerAuthError) onAuthError(e);
      setActionError(t('admin.actionFailed'));
    }
  };
  if (!curatedAdminEnabled()) {
    return (
      <section aria-label={t('admin.reports')} data-testid="admin-reports">
        <SectionTitle>{t('admin.reports')}</SectionTitle>
        <Card data-testid="admin-reports-not-configured">
          <Empty icon={Shield} title={t('admin.reportsNotConfigured')} text={t('admin.reportsNotConfiguredText')} />
        </Card>
      </section>
    );
  }
  if (!token) {
    return (
      <section aria-label={t('admin.reports')} data-testid="admin-reports">
        <SectionTitle>{t('admin.reports')}</SectionTitle>
        <NeedsSignIn t={t} testid="admin-reports-needs-sign-in" />
      </section>
    );
  }
  return (
    <section aria-label={t('admin.reports')} data-testid="admin-reports">
      <SectionTitle>{t('admin.reports')}</SectionTitle>
      {actionError ? <p role="status" aria-live="polite" className="text-sm text-rose-400 px-1 mb-2">{actionError}</p> : null}
      {loading ? (
        <Card><p className="text-sm text-gray-400">{t('admin.loading')}</p></Card>
      ) : error ? (
        <Card data-testid="admin-reports-error">
          <Empty icon={Shield} title={t('states.error')} text="" action={<Button variant="soft" onClick={reload}>{t('states.retry')}</Button>} />
        </Card>
      ) : list.length ? (
        <div className="space-y-2">
          {list.map((o) => (
            <Card key={o.id} className="space-y-1" data-testid="admin-report-offer">
              <p className="font-medium">{o.title}</p>
              <p className="text-xs text-gray-400">{o.merchant} · {t('admin.reportsCount', { count: o.reports })}</p>
              {o.reasons.length ? (
                <p className="text-xs text-gray-400">{t('admin.reportsReasons')}: {o.reasons.filter(Boolean).join(' · ') || '—'}</p>
              ) : null}
              <p className="text-xs">{o.hidden ? <span className="text-amber-400">{t('admin.hidden')}</span> : <span className="text-emerald-400">{t('admin.visible')}</span>}</p>
              <div className="flex gap-2 pt-1">
                {o.hidden ? (
                  <Button variant="soft" onClick={() => act(o.id, 'approve')} data-testid={`admin-unhide-${o.id}`}><Eye className="w-4 h-4" aria-hidden="true" /> {t('admin.unhide')}</Button>
                ) : (
                  <Button variant="soft" onClick={() => act(o.id, 'hide')} data-testid={`admin-hide-report-${o.id}`}><EyeOff className="w-4 h-4" aria-hidden="true" /> {t('admin.hide')}</Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card data-testid="admin-reports-empty">
          <Empty icon={Shield} title={t('admin.reportsEmpty')} text="" />
        </Card>
      )}
    </section>
  );
}

// Owner insert form (Phase 3: "the owner inserts directly until Phase 11" — this is
// the managed insert path). Validated with the same engine rules as every offer;
// the database CHECK constraints are the second gate. The server stores the offer
// hidden, with its own time and the curated source; the owner approves it above.
const EMPTY_FORM = {
  title: '', merchant: '', category: 'deals', url: '', price: '', listPrice: '',
  expiresAt: '', code: '', rewardType: 'points', rewardValue: '', area: '', image: '',
};

function InsertForm({ t, onAdded, token, onAuthError }) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState([]);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setErrors([]);
    setNotice('');
    const offer = buildInsertOffer(form);
    const v = validateInsertOffer(offer);
    if (!v.ok) { setErrors(v.errors); return; }
    setBusy(true);
    try {
      await insertCuratedOffer(offer, { token });
      setForm(EMPTY_FORM);
      setNotice(t('admin.insertAdded'));
      onAdded();
    } catch (err) {
      if (err instanceof OwnerAuthError) onAuthError(err);
      setErrors([t('admin.insertFailed')]);
    } finally {
      setBusy(false);
    }
  };
  const inputCls = 'w-full rounded-xl border border-line bg-card px-3 py-2 text-sm';
  const labelCls = 'block text-xs text-gray-400 mb-1';
  return (
    <form onSubmit={submit} className="mt-3" data-testid="admin-insert-form" aria-label={t('admin.insert')}>
      <SectionTitle>{t('admin.insert')}</SectionTitle>
      <Card className="space-y-3">
        <div>
          <label className={labelCls} htmlFor="admin-f-title">{t('admin.insertTitle')}</label>
          <input id="admin-f-title" className={inputCls} value={form.title} onChange={set('title')} maxLength={140} required />
        </div>
        <div>
          <label className={labelCls} htmlFor="admin-f-merchant">{t('admin.insertMerchant')}</label>
          <input id="admin-f-merchant" className={inputCls} value={form.merchant} onChange={set('merchant')} maxLength={80} required />
        </div>
        <div>
          <label className={labelCls} htmlFor="admin-f-category">{t('admin.insertCategory')}</label>
          <select id="admin-f-category" className={inputCls} value={form.category} onChange={set('category')}>
            {INSERT_CATEGORIES.map((c) => <option key={c} value={c}>{t(`section.${c}`)}</option>)}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="admin-f-url">{t('admin.insertUrl')}</label>
          <input id="admin-f-url" className={inputCls} type="url" value={form.url} onChange={set('url')} placeholder="https://" required />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className={labelCls} htmlFor="admin-f-price">{t('admin.insertPrice')}</label>
            <input id="admin-f-price" className={inputCls} type="number" min="0" step="0.01" value={form.price} onChange={set('price')} />
          </div>
          <div>
            <label className={labelCls} htmlFor="admin-f-list">{t('admin.insertListPrice')}</label>
            <input id="admin-f-list" className={inputCls} type="number" min="0" step="0.01" value={form.listPrice} onChange={set('listPrice')} />
          </div>
        </div>
        <div>
          <label className={labelCls} htmlFor="admin-f-expires">{t('admin.insertExpires')}</label>
          <input id="admin-f-expires" className={inputCls} type="datetime-local" value={form.expiresAt} onChange={set('expiresAt')} />
          <p className="text-xs text-gray-400 mt-1">{t('admin.insertExpiresHint')}</p>
        </div>
        {form.category === 'coupons' ? (
          <div>
            <label className={labelCls} htmlFor="admin-f-code">{t('admin.insertCode')}</label>
            <input id="admin-f-code" className={inputCls} value={form.code} onChange={set('code')} maxLength={32} required />
          </div>
        ) : null}
        {form.category === 'rewards' ? (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls} htmlFor="admin-f-rtype">{t('admin.insertRewardType')}</label>
              <select id="admin-f-rtype" className={inputCls} value={form.rewardType} onChange={set('rewardType')}>
                <option value="points">{t('rewards.typePoints')}</option>
                <option value="cashback">{t('rewards.typeCashback')}</option>
                <option value="bonus">{t('rewards.typeBonus')}</option>
              </select>
            </div>
            <div>
              <label className={labelCls} htmlFor="admin-f-rvalue">{t('admin.insertRewardValue')}</label>
              <input id="admin-f-rvalue" className={inputCls} type="number" min="0" step="any" value={form.rewardValue} onChange={set('rewardValue')} required />
            </div>
          </div>
        ) : null}
        {form.category === 'property' ? (
          <div>
            <label className={labelCls} htmlFor="admin-f-area">{t('admin.insertArea')}</label>
            <input id="admin-f-area" className={inputCls} value={form.area} onChange={set('area')} maxLength={120} />
          </div>
        ) : null}
        <div>
          <label className={labelCls} htmlFor="admin-f-image">{t('admin.insertImage')}</label>
          <input id="admin-f-image" className={inputCls} type="url" value={form.image} onChange={set('image')} placeholder="https://" />
        </div>
        {errors.length ? (
          <p role="status" aria-live="polite" className="text-sm text-rose-400" data-testid="admin-insert-errors">{errors.join(' · ')}</p>
        ) : null}
        {notice ? (
          <p role="status" aria-live="polite" className="text-sm text-emerald-400" data-testid="admin-insert-notice">{notice}</p>
        ) : null}
        <Button type="submit" disabled={busy} data-testid="admin-insert-submit">
          <Plus className="w-4 h-4" aria-hidden="true" /> {t('admin.insertSubmit')}
        </Button>
      </Card>
    </form>
  );
}

export default function MarketAdmin() {
  const { t } = useMarketScreen();
  const { loading, offers, hidden, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({});
  // The owner's sign-in session, in memory for this visit only.
  const [session, setSession] = useState(null);
  const [authNotice, setAuthNotice] = useState('');
  const sessionRef = useRef(null);
  useEffect(() => { sessionRef.current = session; }, [session]);
  const onSignedIn = useCallback((s) => { setAuthNotice(''); setSession(s); }, []);
  const onSignOut = useCallback(() => {
    const s = sessionRef.current;
    setSession(null);
    setAuthNotice('');
    signOut(s);
  }, []);
  // A refused call: the account is not on the owner list, or the session expired.
  const onAuthError = useCallback((e) => {
    const s = sessionRef.current;
    setSession(null);
    setAuthNotice(e?.reason === 'not_owner' ? t('admin.notOwner') : t('admin.signInExpired'));
    if (e?.reason === 'not_owner') signOut(s);
  }, [t]);
  // Keep the access token fresh while the dashboard is open.
  useEffect(() => {
    if (!session) return undefined;
    const id = setTimeout(() => {
      refreshSession(session)
        .then((next) => setSession(next))
        .catch(() => { setSession(null); setAuthNotice(t('admin.signInExpired')); });
    }, msUntilRefresh(session));
    return () => clearTimeout(id);
  }, [session, t]);
  const token = session?.accessToken || '';
  const [changes, setChanges] = useState(0);
  const onChanged = useCallback(() => setChanges((x) => x + 1), []);
  return (
    <div className="mk-root">
      <MarketHeader title={t('admin.title')} subtitle={t('admin.subtitle')} t={t} />
      <div className="px-4 space-y-5 pb-6" data-testid="market-admin">
        <Card className="text-sm text-gray-300">
          <p>{t('admin.localNote')}</p>
        </Card>
        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing || loading} onRefresh={refresh} t={t} />
        <SourcesPanel t={t} onRefresh={refresh} refreshing={refreshing} />
        <StatsPanel t={t} offers={offers} hidden={hidden} lastCheckedAt={lastCheckedAt} />
        <OwnerSignInPanel t={t} session={session} onSignedIn={onSignedIn} onSignOut={onSignOut} notice={authNotice} />
        <CuratedPanel t={t} token={token} onAuthError={onAuthError} onChanged={onChanged} />
        <ReportsPanel t={t} token={token} onAuthError={onAuthError} onChanged={onChanged} />
        <AuditPanel t={t} token={token} onAuthError={onAuthError} changes={changes} />
        <SettingsPanel t={t} />
      </div>
    </div>
  );
}
