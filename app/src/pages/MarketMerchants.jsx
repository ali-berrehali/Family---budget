// Family Market — Merchant directory + merchant page (Phase 8).
//
// The directory is a view over the Phase 3 engine's output: every merchant with live
// offers from a real source, alphabetical, with search + category filter. A merchant
// with no live offers never appears here — there is no merchant data anywhere else.
// The merchant page shows all of one merchant's offers across categories (deals,
// coupons, rewards, ...) from the same engine output — no new data. Affiliate
// disclosure appears next to affiliate links through OfferCard, as in Phases 05–06.
//
// Merchant names in the URL are encodeURIComponent'd; a name containing '/' would not
// route (merchant names with a slash are not expected from real sources).
import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Store, Search, ExternalLink, Tag } from 'lucide-react';
import { Card, Empty } from '@/components/ui';
import { CATEGORIES } from '@/market/config';
import { useMarketOffers } from '@/market/data';
import { merchantsFromOffers, filterMerchants, merchantOffers, groupMerchantOffersByCategory } from '@/market/merchants';
import {
  useMarketScreen, MarketHeader, LocationSheet, Disclosure,
  OfferCard, OfferSkeletonList, MarketEmpty, MarketStatus, MerchantCard, MerchantVerifiedBadge,
} from '@/market/ui';

// The directory (rendered by the 'merchants' section, #/market?c=merchants).
export function MerchantDirectory({ t, lang }) {
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({});
  const merchants = useMemo(() => merchantsFromOffers(offers), [offers]);
  const filtered = useMemo(
    () => filterMerchants(merchants, { q, category: category || undefined }),
    [merchants, q, category],
  );
  return (
    <div className="px-4 space-y-3">
      <Disclosure t={t} compact />
      <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />
      <div className="flex gap-2">
        <div className="flex flex-1 items-center gap-2 rounded-xl bg-card border border-line px-3 py-2.5">
          <Search className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
          <label htmlFor="merchant-search" className="sr-only">{t('merchants.searchPlaceholder')}</label>
          <input
            id="merchant-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('merchants.searchPlaceholder')}
            className="flex-1 min-w-0 bg-transparent text-white placeholder-gray-500 focus:outline-none"
            autoComplete="off"
            data-testid="merchant-search"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl bg-card border border-line px-2 py-2.5 text-sm max-w-[42%]"
          aria-label={t('search.category')}
          data-testid="merchant-category-filter"
        >
          <option value="">{t('merchants.allCategories')}</option>
          {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{t(`section.${c.id}`)}</option>)}
        </select>
      </div>
      {loading ? (
        <OfferSkeletonList count={3} />
      ) : offers.length ? (
        filtered.length ? (
          <div className="space-y-3" data-testid="merchant-list">
            {filtered.map((m) => <MerchantCard key={m.merchant} m={m} t={t} lang={lang} />)}
          </div>
        ) : (
          <MarketEmpty
            icon={Store}
            t={t}
            title={t('states.empty')}
            text={t('merchants.noMatch')}
            failed={false}
            offline={false}
            onRetry={undefined}
          />
        )
      ) : (
        <MarketEmpty
          icon={Store}
          t={t}
          title={t('states.empty')}
          text={failed > 0 ? undefined : t('merchants.empty')}
          failed={failed > 0}
          offline={status === 'offline'}
          onRetry={refresh}
        />
      )}
    </div>
  );
}

export default function MarketMerchant() {
  const { name } = useParams();
  const merchantName = decodeURIComponent(name || '');
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({});
  const entry = useMemo(
    () => merchantsFromOffers(offers).find((m) => m.merchant === merchantName),
    [offers, merchantName],
  );
  const list = useMemo(() => merchantOffers(offers, merchantName), [offers, merchantName]);
  const groups = useMemo(() => groupMerchantOffersByCategory(list), [list]);

  return (
    <div className="mk-root">
      <MarketHeader title={merchantName || t('merchants.title')} subtitle={t('merchants.pageSubtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4">
        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />
      </div>
      {loading ? (
        <div className="px-4"><OfferSkeletonList count={3} /></div>
      ) : entry ? (
        <div className="px-4 space-y-5" data-testid="market-merchant">
          <Card className="mk-card space-y-2">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-bold leading-snug">{entry.merchant}</h2>
              <MerchantVerifiedBadge m={entry} t={t} lang={lang} />
            </div>
            <p className="text-sm text-gray-400">
              {t('merchants.offers', { count: entry.offerCount })}
              {entry.categories.length ? ` · ${entry.categories.map((c) => t(`section.${c}`)).join(' · ')}` : ''}
            </p>
            {entry.website && (
              <a
                href={entry.website}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('deal.visitStoreLabel', { merchant: entry.merchant })}
                className="text-sm text-accent flex items-center gap-1"
                data-testid="merchant-website"
              >
                {entry.website} <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}
          </Card>
          {groups.map((g) => (
            <section key={g.category} aria-label={t(`section.${g.category}`)} data-testid="merchant-category-group">
              <h2 className="text-base font-semibold mb-3">{t(`section.${g.category}`)}</h2>
              <div className="space-y-3">
                {g.offers.map((o) => <OfferCard key={o.id} o={o} t={t} lang={lang} />)}
              </div>
            </section>
          ))}
          <Disclosure t={t} compact />
        </div>
      ) : (
        <div className="px-4">
          <Card data-testid="market-merchant-missing">
            <Empty icon={Tag} title={t('merchant.notFound')} text={failed ? t('states.error') : t('merchant.notFoundText')} />
          </Card>
        </div>
      )}
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
