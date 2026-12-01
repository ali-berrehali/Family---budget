// Family Market Admin Dashboard (Phase 11): the LOCAL owner tool for Family Market.
// Linked from the Market home, gated by MARKET_ENABLED — no new public route outside
// Market. There is no user or role management here (none exists in the app); the
// dashboard never sees budget or family data. A source toggle affects THIS PHONE
// ONLY (stored in the existing per-phone prefs key). The curated / reports panels
// only run when the curated adapter is enabled (migration applied + VITE_MK_CURATED=1);
// otherwise they show an honest "not configured" state and make no network request.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Shield, Eye, EyeOff, Check, Plus,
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
  insertCuratedOffer, listAdminOffers, listReportedOffers, setOfferHidden, OwnerKeyError,
} from '@/market/curated';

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

// Shared list loader for the curated / reports panels: honest "not configured" when the
// adapter is off, loading / error / empty states otherwise. No fake data anywhere.
// Every admin call needs the owner key; without one nothing is requested.
function useAdminList(loader, adminKey, onKeyRejected) {
  const [state, setState] = useState({ loading: true, error: false, items: [] });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((x) => x + 1), []);
  useEffect(() => {
    let alive = true;
    if (!curatedAdminEnabled() || !adminKey) {
      setState({ loading: false, error: false, items: [] });
      return undefined;
    }
    setState((s) => ({ ...s, loading: true, error: false }));
    loader({ adminKey })
      .then((items) => { if (alive) setState({ loading: false, error: false, items }); })
      .catch((e) => {
        if (e instanceof OwnerKeyError) onKeyRejected();
        if (alive) setState({ loading: false, error: true, items: [] });
      });
    return () => { alive = false; };
  }, [loader, tick, adminKey, onKeyRejected]);
  return { ...state, reload };
}

// Owner key (blocker fix, 30 Nov 2026): the admin RPCs refuse the public app key. The
// owner types the key the database was given with mk_set_admin_key(). It is kept in
// memory for this visit only — never saved on the phone — and sent only to the admin
// RPCs over HTTPS. It is not a login (no accounts); see docs/MARKET_QA_SECURITY.md.
function OwnerKeyPanel({ t, adminKey, setAdminKey, rejected }) {
  const [value, setValue] = useState('');
  if (!curatedAdminEnabled()) return null;
  if (adminKey) {
    return (
      <Card className="flex items-center justify-between gap-2 text-sm" data-testid="admin-owner-key-set">
        <span>{t('admin.ownerKeySet')}</span>
        <Button variant="soft" onClick={() => setAdminKey('')}>{t('admin.ownerKeyLock')}</Button>
      </Card>
    );
  }
  return (
    <Card data-testid="admin-owner-key">
      <form
        className="space-y-2"
        onSubmit={(e) => { e.preventDefault(); const k = value.trim(); if (k) { setAdminKey(k); setValue(''); } }}
      >
        <label htmlFor="mk-owner-key" className="block text-sm font-medium">{t('admin.ownerKey')}</label>
        <input
          id="mk-owner-key"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="w-full rounded-xl border border-line bg-card px-3 py-2 text-sm"
        />
        <p className="text-xs text-gray-400">{t('admin.ownerKeyHint')}</p>
        {rejected ? <p role="status" aria-live="polite" className="text-sm text-rose-400">{t('admin.ownerKeyRejected')}</p> : null}
        <Button type="submit">{t('admin.ownerKeyUnlock')}</Button>
      </form>
    </Card>
  );
}

function NeedsOwnerKey({ t, testid }) {
  return (
    <Card data-testid={testid}>
      <Empty icon={Shield} title={t('admin.ownerKeyNeeded')} text="" />
    </Card>
  );
}

// Panel 2 — curated offers (approve / hide) + owner insert form.
function CuratedPanel({ t, adminKey, onKeyRejected }) {
  const { loading, error, items, reload } = useAdminList(listAdminOffers, adminKey, onKeyRejected);
  const [list, setList] = useState(items);
  const [actionError, setActionError] = useState('');
  useEffect(() => { setList(items); }, [items]);
  const act = async (id, action) => {
    setActionError('');
    const prev = list;
    setList(applyAdminAction(list, id, action));
    try {
      await setOfferHidden(id, action === 'hide', { adminKey });
    } catch (e) {
      setList(prev);
      if (e instanceof OwnerKeyError) onKeyRejected();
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
  if (!adminKey) {
    return (
      <section aria-label={t('admin.curated')} data-testid="admin-curated">
        <SectionTitle>{t('admin.curated')}</SectionTitle>
        <NeedsOwnerKey t={t} testid="admin-curated-needs-key" />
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
      <InsertForm t={t} onAdded={reload} adminKey={adminKey} onKeyRejected={onKeyRejected} />
    </section>
  );
}

// Panel 4 — reported offers for review (hide / show again).
function ReportsPanel({ t, adminKey, onKeyRejected }) {
  const { loading, error, items, reload } = useAdminList(listReportedOffers, adminKey, onKeyRejected);
  const [list, setList] = useState(items);
  const [actionError, setActionError] = useState('');
  useEffect(() => { setList(items); }, [items]);
  const act = async (id, action) => {
    setActionError('');
    const prev = list;
    setList(applyAdminAction(list, id, action));
    try {
      await setOfferHidden(id, action === 'hide', { adminKey });
    } catch (e) {
      setList(prev);
      if (e instanceof OwnerKeyError) onKeyRejected();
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
  if (!adminKey) {
    return (
      <section aria-label={t('admin.reports')} data-testid="admin-reports">
        <SectionTitle>{t('admin.reports')}</SectionTitle>
        <NeedsOwnerKey t={t} testid="admin-reports-needs-key" />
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

function InsertForm({ t, onAdded, adminKey, onKeyRejected }) {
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
      await insertCuratedOffer(offer, { adminKey });
      setForm(EMPTY_FORM);
      setNotice(t('admin.insertAdded'));
      onAdded();
    } catch (err) {
      if (err instanceof OwnerKeyError) onKeyRejected();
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
  const [adminKey, setAdminKeyState] = useState('');
  const [keyRejected, setKeyRejected] = useState(false);
  const setAdminKey = useCallback((k) => { setKeyRejected(false); setAdminKeyState(k); }, []);
  const onKeyRejected = useCallback(() => { setAdminKeyState(''); setKeyRejected(true); }, []);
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
        <OwnerKeyPanel t={t} adminKey={adminKey} setAdminKey={setAdminKey} rejected={keyRejected} />
        <CuratedPanel t={t} adminKey={adminKey} onKeyRejected={onKeyRejected} />
        <ReportsPanel t={t} adminKey={adminKey} onKeyRejected={onKeyRejected} />
        <SettingsPanel t={t} />
      </div>
    </div>
  );
}
