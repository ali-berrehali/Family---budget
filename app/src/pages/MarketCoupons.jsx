// Family Market — Coupons: coupon listings with copy, expiration, verified status and
// redemption instructions. Real coupon offers only; honest empty state while none are configured.
//
// Page order (Phase 4): ending soonest first, then biggest verified discount. Filters
// (verified only / expiring soon / by merchant) and search run through the Phase 3 engine's
// output via app/src/market/coupons.js — no duplicated logic. An "Expiring soon" section
// leads the page; the rest is grouped by merchant. Expired coupons never appear here:
// the engine hides them.
import React, { useMemo, useState } from 'react';
import { Ticket, Clock, Search } from 'lucide-react';
import { Card } from '@/components/ui';
import { useMarketOffers, merchantsOf } from '@/market/data';
import { sortCoupons, filterCoupons, groupCouponsByMerchant, expiringSoonCoupons, couponStatus } from '@/market/coupons';
import {
  useMarketScreen, MarketHeader, LocationSheet, Disclosure,
  OfferCard, OfferSkeletonList, MarketEmpty, MarketStatus,
} from '@/market/ui';

function FilterChips({ filter, setFilter, t }) {
  const chips = [
    { id: 'all', label: t('coupons.allCoupons') },
    { id: 'verified', label: t('coupons.verifiedOnly') },
    { id: 'soon', label: t('coupons.expiringSoon') },
  ];
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('search.filters')}>
      {chips.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => setFilter(c.id)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${filter === c.id ? 'border-accent bg-accent/10 text-accent' : 'border-line bg-card text-gray-300'}`}
          aria-pressed={filter === c.id}
          data-testid={`coupon-filter-${c.id}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

export default function MarketCoupons() {
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [merchant, setMerchant] = useState('');
  const [q, setQ] = useState('');
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({ category: 'coupons' });

  // Engine output, in page order. Filtering never re-implements engine rules.
  const sorted = useMemo(() => sortCoupons(offers), [offers]);
  const soon = useMemo(() => expiringSoonCoupons(offers), [offers]);
  const filtered = useMemo(
    () => filterCoupons(sorted, {
      verifiedOnly: filter === 'verified',
      expiringSoon: filter === 'soon',
      merchant: merchant || undefined,
      q,
    }),
    [sorted, filter, merchant, q],
  );
  const groups = useMemo(() => groupCouponsByMerchant(filtered), [filtered]);
  const merchants = useMemo(() => merchantsOf(offers), [offers]);
  const showSoonSection = filter === 'all' && !merchant && !q.trim() && soon.length > 0;
  // When the "Expiring soon" section leads the page, its coupons are not repeated in the
  // merchant groups below — one coupon appears once.
  const shownGroups = useMemo(() => {
    if (!showSoonSection) return groups;
    const soonIds = new Set(soon.map((o) => o.id));
    return groups
      .map((g) => ({ merchant: g.merchant, coupons: g.coupons.filter((o) => !soonIds.has(o.id)) }))
      .filter((g) => g.coupons.length > 0);
  }, [groups, showSoonSection, soon]);

  return (
    <div className="mk-root">
      <MarketHeader title={t('coupons.title')} subtitle={t('coupons.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-3">
        <Disclosure t={t} compact />
        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />
        <FilterChips filter={filter} setFilter={setFilter} t={t} />
        <div className="flex gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-xl bg-card border border-line px-3 py-2.5">
            <Search className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
            <label htmlFor="coupon-search" className="sr-only">{t('coupons.searchPlaceholder')}</label>
            <input
              id="coupon-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('coupons.searchPlaceholder')}
              className="flex-1 min-w-0 bg-transparent text-white placeholder-gray-500 focus:outline-none"
              autoComplete="off"
              data-testid="coupon-search"
            />
          </div>
          <select
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            className="rounded-xl bg-card border border-line px-2 py-2.5 text-sm max-w-[42%]"
            aria-label={t('search.merchant')}
            data-testid="coupon-merchant-filter"
          >
            <option value="">{t('search.allMerchants')}</option>
            {merchants.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
        {loading ? (
          <OfferSkeletonList count={3} />
        ) : offers.length ? (
          filtered.length ? (
            <div className="space-y-5">
              {showSoonSection && (
                <section aria-label={t('coupons.expiringSoon')} data-testid="coupons-expiring-soon">
                  <h2 className="text-base font-semibold mb-3 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" /> {t('coupons.expiringSoon')}
                  </h2>
                  <div className="space-y-3">
                    {soon.map((o) => (
                      <div key={o.id} className="space-y-2">
                        <OfferCard o={o} t={t} lang={lang} />
                        <Card className="text-sm text-gray-300 space-y-1">
                          <p className="flex items-center gap-1.5 font-medium text-white">
                            {couponStatus(o) === 'verified' ? t('coupons.verified') : t('coupons.notVerified')} · {o.source.name}
                          </p>
                          <p><span className="text-gray-400">{t('coupons.howTo')}:</span> {t('coupons.instructions', { merchant: o.merchant })}</p>
                        </Card>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {shownGroups.map((g) => (
                <section key={g.merchant} aria-label={g.merchant} data-testid="coupon-merchant-group">
                  <h2 className="text-base font-semibold mb-3">{g.merchant}</h2>
                  <div className="space-y-3">
                    {g.coupons.map((o) => (
                      <div key={o.id} className="space-y-2">
                        <OfferCard o={o} t={t} lang={lang} />
                        <Card className="text-sm text-gray-300 space-y-1">
                          <p className="flex items-center gap-1.5 font-medium text-white">
                            {couponStatus(o) === 'verified' ? t('coupons.verified') : t('coupons.notVerified')} · {o.source.name}
                          </p>
                          <p><span className="text-gray-400">{t('coupons.howTo')}:</span> {t('coupons.instructions', { merchant: o.merchant })}</p>
                        </Card>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <MarketEmpty
              icon={Ticket}
              t={t}
              title={t('states.empty')}
              text={filter === 'verified' ? t('coupons.noVerified') : filter === 'soon' ? t('coupons.noExpiring') : t('coupons.noMatch')}
              failed={false}
              offline={false}
              onRetry={undefined}
            />
          )
        ) : (
          <MarketEmpty
            icon={Ticket}
            t={t}
            title={t('states.empty')}
            text={failed > 0 ? undefined : t('coupons.empty')}
            failed={failed > 0}
            offline={status === 'offline'}
            onRetry={refresh}
          />
        )}
      </div>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
