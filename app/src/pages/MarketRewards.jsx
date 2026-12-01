// Family Market — Rewards: real reward offers from configured sources only, with claim
// state per phone. No points balance is ever shown: there is no balance number anywhere
// on this page — only a note that no points program is connected yet. Progress bars
// appear only when the source provided a real { current, target } pair (see
// app/src/market/rewards.js); a reward without progress data is shown as-is.
//
// Page order (Phase 7): ending soonest first, then biggest value. Filters (expiring
// soon / claimed / unclaimed / by merchant / by type) and search run through the Phase 3
// engine's output via app/src/market/rewards.js — no duplicated logic. An "Expiring
// soon" section leads the page; the rest is grouped by merchant. Expired rewards never
// appear here: the engine hides them.
import React, { useMemo, useState } from 'react';
import { Gift, Clock, Search, History } from 'lucide-react';
import { Card, Empty, SectionTitle } from '@/components/ui';
import { useMarketOffers, merchantsOf, useClaimedRewards } from '@/market/data';
import { sortRewards, filterRewards, groupRewardsByMerchant, expiringSoonRewards, REWARD_TYPES } from '@/market/rewards';
import {
  useMarketScreen, MarketHeader, LocationSheet, Disclosure,
  OfferCard, OfferSkeletonList, MarketEmpty, MarketStatus,
} from '@/market/ui';

function FilterChips({ filter, setFilter, t }) {
  const chips = [
    { id: 'all', label: t('rewards.allRewards') },
    { id: 'soon', label: t('rewards.expiringSoon') },
    { id: 'claimed', label: t('rewards.claimedOnly') },
    { id: 'unclaimed', label: t('rewards.unclaimedOnly') },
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
          data-testid={`reward-filter-${c.id}`}
        >
          {c.label}
        </button>
      ))}
    </div>
  );
}

export default function MarketRewards() {
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const [filter, setFilter] = useState('all');
  const [merchant, setMerchant] = useState('');
  const [type, setType] = useState('');
  const [q, setQ] = useState('');
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({ category: 'rewards' });
  const { claimed } = useClaimedRewards();

  // Engine output, in page order. Filtering never re-implements engine rules.
  const sorted = useMemo(() => sortRewards(offers), [offers]);
  const soon = useMemo(() => expiringSoonRewards(offers), [offers]);
  const filtered = useMemo(
    () => filterRewards(sorted, {
      expiringSoon: filter === 'soon',
      claimed: filter === 'claimed' ? true : filter === 'unclaimed' ? false : undefined,
      claimedIds: claimed,
      merchant: merchant || undefined,
      type: type || undefined,
      q,
    }),
    [sorted, filter, claimed, merchant, type, q],
  );
  const groups = useMemo(() => groupRewardsByMerchant(filtered), [filtered]);
  const merchants = useMemo(() => merchantsOf(offers), [offers]);
  const showSoonSection = filter === 'all' && !merchant && !type && !q.trim() && soon.length > 0;
  // When the "Expiring soon" section leads the page, its rewards are not repeated in the
  // merchant groups below — one reward appears once.
  const shownGroups = useMemo(() => {
    if (!showSoonSection) return groups;
    const soonIds = new Set(soon.map((o) => o.id));
    return groups
      .map((g) => ({ merchant: g.merchant, rewards: g.rewards.filter((o) => !soonIds.has(o.id)) }))
      .filter((g) => g.rewards.length > 0);
  }, [groups, showSoonSection, soon]);

  const emptyText = filter === 'soon' ? t('rewards.noExpiring')
    : filter === 'claimed' ? t('rewards.noClaimed')
    : filter === 'unclaimed' ? t('rewards.noUnclaimed')
    : t('rewards.noMatch');

  return (
    <div className="mk-root">
      <MarketHeader title={t('rewards.title')} subtitle={t('rewards.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-5">
        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />
        {/* No balance is ever shown here: no points program is connected, so there is no
            balance to display — only this note. A numeric balance would be invented. */}
        <Card className="mk-card text-center py-6" data-testid="rewards-no-balance">
          <Gift className="w-8 h-8 mx-auto text-gray-500" aria-hidden="true" />
          <p className="font-semibold mt-2">{t('rewards.noProgram')}</p>
          <p className="text-sm text-gray-400 mt-1 px-4">{t('rewards.noBalance')}</p>
        </Card>

        <section aria-label={t('rewards.available')}>
          <SectionTitle>{t('rewards.available')}</SectionTitle>
          <div className="space-y-3">
            <FilterChips filter={filter} setFilter={setFilter} t={t} />
            <div className="flex gap-2">
              <div className="flex flex-1 items-center gap-2 rounded-xl bg-card border border-line px-3 py-2.5">
                <Search className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
                <label htmlFor="reward-search" className="sr-only">{t('rewards.searchPlaceholder')}</label>
                <input
                  id="reward-search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t('rewards.searchPlaceholder')}
                  className="flex-1 min-w-0 bg-transparent text-white placeholder-gray-500 focus:outline-none"
                  autoComplete="off"
                  data-testid="reward-search"
                />
              </div>
              <select
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="rounded-xl bg-card border border-line px-2 py-2.5 text-sm max-w-[42%]"
                aria-label={t('search.merchant')}
                data-testid="reward-merchant-filter"
              >
                <option value="">{t('search.allMerchants')}</option>
                {merchants.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="rounded-xl bg-card border border-line px-2 py-2.5 text-sm w-full"
              aria-label={t('rewards.typeFilter')}
              data-testid="reward-type-filter"
            >
              <option value="">{t('rewards.allTypes')}</option>
              {REWARD_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {rt === 'points' ? t('rewards.typePoints') : rt === 'cashback' ? t('rewards.typeCashback') : t('rewards.typeBonus')}
                </option>
              ))}
            </select>
            {loading ? (
              <OfferSkeletonList count={3} />
            ) : offers.length ? (
              filtered.length ? (
                <div className="space-y-5">
                  {showSoonSection && (
                    <section aria-label={t('rewards.expiringSoon')} data-testid="rewards-expiring-soon">
                      <h2 className="text-base font-semibold mb-3 flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" /> {t('rewards.expiringSoon')}
                      </h2>
                      <div className="space-y-3">
                        {soon.map((o) => (
                          <div key={o.id} className="space-y-2">
                            <OfferCard o={o} t={t} lang={lang} />
                            <Card className="text-sm text-gray-300 space-y-1">
                              <p className="flex items-center gap-1.5 font-medium text-white">
                                {o.merchant} · {o.source.name}
                              </p>
                              <p><span className="text-gray-400">{t('rewards.howTo')}:</span> {t('rewards.instructions', { merchant: o.merchant })}</p>
                            </Card>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                  {shownGroups.map((g) => (
                    <section key={g.merchant} aria-label={g.merchant} data-testid="reward-merchant-group">
                      <h2 className="text-base font-semibold mb-3">{g.merchant}</h2>
                      <div className="space-y-3">
                        {g.rewards.map((o) => (
                          <div key={o.id} className="space-y-2">
                            <OfferCard o={o} t={t} lang={lang} />
                            <Card className="text-sm text-gray-300 space-y-1">
                              <p className="flex items-center gap-1.5 font-medium text-white">
                                {o.merchant} · {o.source.name}
                              </p>
                              <p><span className="text-gray-400">{t('rewards.howTo')}:</span> {t('rewards.instructions', { merchant: o.merchant })}</p>
                            </Card>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <MarketEmpty
                  icon={Gift}
                  t={t}
                  title={t('states.empty')}
                  text={emptyText}
                  failed={false}
                  offline={false}
                  onRetry={undefined}
                />
              )
            ) : (
              <MarketEmpty
                icon={Gift}
                t={t}
                title={t('states.empty')}
                text={failed > 0 ? undefined : t('rewards.empty')}
                failed={failed > 0}
                offline={status === 'offline'}
                onRetry={refresh}
              />
            )}
          </div>
        </section>

        <section aria-label={t('rewards.history')}>
          <SectionTitle>{t('rewards.history')}</SectionTitle>
          <Card data-testid="rewards-history">
            <Empty icon={History} title={t('rewards.history')} text={t('rewards.historyEmpty')} />
          </Card>
        </section>

        <section aria-label={t('rewards.conditions')}>
          <SectionTitle>{t('rewards.conditions')}</SectionTitle>
          <Card className="text-sm text-gray-300">
            <p>{t('rewards.conditionsText')}</p>
          </Card>
        </section>

        <Disclosure t={t} compact />
      </div>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
