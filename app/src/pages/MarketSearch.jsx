// Family Market — Search: by product, with category, discount, price-range and merchant
// filters, plus country/currency as the location preference. Filters only use real offer
// fields; a chosen product category honestly matches nothing yet (offers carry no
// product-category tag — see src/market/data.js). No sources configured means an honest
// empty state, never invented results.
import React, { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, SlidersHorizontal } from 'lucide-react';
import { Card, Empty, Chip, Field, Input, Select } from '@/components/ui';
import { CATEGORIES, PRODUCT_CATEGORIES, LOCATIONS, locationByCountry } from '@/market/config';
import { useMarketOffers, filterOffers, merchantsOf } from '@/market/data';
import {
  useMarketScreen, MarketHeader, MarketSearchBar, LocationSheet, Disclosure,
  OfferCard, OfferSkeletonList, MarketStatus,
} from '@/market/ui';

export default function MarketSearch() {
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [params, setParams] = useSearchParams();
  const [locOpen, setLocOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [section, setSection] = useState('');
  const [productCategory, setProductCategory] = useState(params.get('pc') || '');
  const [minPct, setMinPct] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [merchant, setMerchant] = useState('');
  const q = params.get('q') || '';
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({});

  const results = useMemo(() => filterOffers(offers, {
    q,
    section: section || undefined,
    productCategory: productCategory || undefined,
    minPct: minPct === '' ? undefined : Number(minPct),
    minPriceCents: minPrice === '' ? undefined : Math.round(Number(minPrice) * 100),
    maxPriceCents: maxPrice === '' ? undefined : Math.round(Number(maxPrice) * 100),
    merchant: merchant || undefined,
  }), [offers, q, section, productCategory, minPct, minPrice, maxPrice, merchant]);

  const merchants = useMemo(() => merchantsOf(offers), [offers]);
  const activeFilters = [section, productCategory, minPct, minPrice, maxPrice, merchant, q].filter(Boolean).length;
  const clearAll = () => {
    setSection(''); setProductCategory(''); setMinPct(''); setMinPrice(''); setMaxPrice(''); setMerchant('');
    setParams({});
  };

  return (
    <div className="mk-root">
      <MarketHeader title={t('search.title')} subtitle={t('search.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-3">
        <MarketSearchBar t={t} initial={q} onSubmit={(v) => setParams(v.trim() ? { q: v.trim() } : {})} />
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className="flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-2 text-sm"
            aria-expanded={filtersOpen}
            data-testid="search-filters-toggle"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" /> {t('search.filters')}
            {activeFilters > 0 ? <span className="rounded-full bg-accent text-white text-xs px-1.5 py-0.5">{activeFilters}</span> : null}
          </button>
          {activeFilters > 0 && (
            <button type="button" onClick={clearAll} className="text-sm text-accent">{t('search.clear')}</button>
          )}
        </div>

        {filtersOpen && (
          <Card className="space-y-3" data-testid="search-filters">
            <Field label={t('search.category')}>
              <div className="mk-scroll-x" role="group" aria-label={t('search.category')}>
                <Chip active={!section} onClick={() => setSection('')}>{t('search.allCategories')}</Chip>
                {CATEGORIES.map((c) => (
                  <Chip key={c.id} active={section === c.id} onClick={() => setSection(section === c.id ? '' : c.id)}>
                    {t(`section.${c.id}`)}
                  </Chip>
                ))}
              </div>
            </Field>
            <Field label={t('search.productCategory')}>
              <Select value={productCategory} onChange={(e) => setProductCategory(e.target.value)} aria-label={t('search.productCategory')}>
                <option value="">{t('search.allCategories')}</option>
                {PRODUCT_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{t(`pc.${c.id}`)}</option>)}
              </Select>
            </Field>
            <Field label={t('search.discount')}>
              <Select value={minPct} onChange={(e) => setMinPct(e.target.value)} aria-label={t('search.discount')}>
                <option value="">{t('search.anyDiscount')}</option>
                {[10, 20, 30, 50].map((p) => <option key={p} value={p}>{p}%+</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={`${t('search.minPrice')} (USD)`}>
                <Input type="number" min="0" inputMode="decimal" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} placeholder="0" aria-label={t('search.minPrice')} />
              </Field>
              <Field label={`${t('search.maxPrice')} (USD)`}>
                <Input type="number" min="0" inputMode="decimal" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="—" aria-label={t('search.maxPrice')} />
              </Field>
            </div>
            <Field label={t('search.merchant')}>
              <Select value={merchant} onChange={(e) => setMerchant(e.target.value)} aria-label={t('search.merchant')}>
                <option value="">{t('search.allMerchants')}</option>
                {merchants.map((m) => <option key={m} value={m}>{m}</option>)}
              </Select>
            </Field>
            <Field label={`${t('market.country')} / ${t('market.currency')}`}>
              <Select
                value={location.country}
                onChange={(e) => {
                  const found = locationByCountry(e.target.value);
                  setLocation({ country: found.country, currency: found.currency });
                }}
                aria-label={t('market.country')}
              >
                {LOCATIONS.map((l) => <option key={l.country} value={l.country}>{l.country} — {l.currency}</option>)}
              </Select>
            </Field>
            <p className="text-xs text-gray-500">{t('search.locationNote')}</p>
          </Card>
        )}

        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />

        {loading ? (
          <OfferSkeletonList count={3} />
        ) : failed > 0 && offers.length === 0 ? (
          <Card data-testid="market-error">
            <Empty icon={SearchIcon} title={status === 'offline' ? t('engine.offline') : t('states.error')} text={status === 'offline' ? t('engine.offlineEmpty') : ''} action={<button type="button" onClick={refresh} className="rounded-xl px-4 py-3 font-semibold bg-accent/15 text-accent">{t('states.retry')}</button>} />
          </Card>
        ) : results.length ? (
          <div className="space-y-3">
            <p className="text-sm text-gray-400 px-1" data-testid="search-count">{results.length} {t('search.results')}</p>
            {results.map((o) => <OfferCard key={o.id} o={o} t={t} lang={lang} />)}
          </div>
        ) : (
          <Card data-testid="search-empty">
            <Empty icon={SearchIcon} title={t('search.title')} text={offers.length === 0 ? t('states.emptySection') : t('search.noResults')} />
          </Card>
        )}
        <Disclosure t={t} compact />
      </div>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
