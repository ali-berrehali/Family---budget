// Family Market: deals, coupons, affiliate offers, rewards and property deals in one place.
// Offers only appear from configured, real sources (see src/market/sources.js). Until then every section shows an
// honest empty state. Property deals reuse the existing Find a home board instead of keeping a second copy.
// Phase 2: full home (search, location, section previews), per-section pages, translated UI (EN/AR + RTL).
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Flame, Percent, Ticket, Zap, ShoppingCart, Handshake, Gift, Building2, Store, ExternalLink, ChevronRight, Camera, Scale, LayoutGrid,
} from 'lucide-react';
import { Card } from '@/components/ui';
import { IconTile } from '@/components/icons';
import { CATEGORIES, categoryById } from '@/market/config';
import { useMarketOffers } from '@/market/data';
import {
  useMarketScreen, MarketHeader, MarketSearchBar, LocationSheet, Disclosure,
  OfferCard, OfferSkeletonList, MarketEmpty, SectionPreview,
} from '@/market/ui';

export const SECTION_ICONS = { deals: Flame, discounts: Percent, coupons: Ticket, flash: Zap, amazon: ShoppingCart, affiliate: Handshake, rewards: Gift, property: Building2, merchants: Store };

function PropertyDeals({ t }) {
  const links = [
    { label: t('home.property'), text: 'Browse homes for rent posted by owners, with photos.', icon: Building2, to: '/locationinsights?tab=rentals', tint: 'indigo' },
    { label: 'Post a rental', text: 'List your place for free.', icon: Camera, to: '/locationinsights?tab=rentals&post=1', tint: 'pink' },
    { label: 'What can we afford?', text: 'See which rent fits your budget.', icon: Scale, to: '/locationinsights?tab=rentals', tint: 'emerald' },
  ];
  return (
    <div className="space-y-2" data-testid="property-links">
      <p className="text-sm text-gray-400 px-1">Property deals come from the Find a home board, so every listing lives in one place.</p>
      {links.map((l) => (
        <Link key={l.label} to={l.to} className="flex items-center gap-3 rounded-2xl bg-card border border-line p-3">
          <IconTile icon={l.icon} tint={l.tint} size={38} />
          <div className="flex-1 min-w-0">
            <p className="font-medium">{l.label}</p>
            <p className="text-xs text-gray-400">{l.text}</p>
          </div>
          <ChevronRight className="w-5 h-5 text-gray-500" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}

function About({ t }) {
  return (
    <div className="px-4 space-y-3" data-testid="market-about">
      <Card className="space-y-2 text-sm text-gray-300">
        <p className="font-semibold text-white">{t('about.title')}</p>
        <p>{t('about.p1')}</p>
        <p>{t('about.p2')}</p>
        <p>{t('about.p3')}</p>
        <p>{t('about.p4')}</p>
        <p>{t('about.p5')}</p>
      </Card>
    </div>
  );
}

function CategoryView({ cat, t, lang }) {
  const [tick, setTick] = useState(0);
  const { loading, offers, failed } = useMarketOffers({ category: cat.id, reload: tick });

  if (cat.id === 'property') return <div className="px-4"><PropertyDeals t={t} /></div>;
  return (
    <div className="px-4 space-y-3">
      <Disclosure t={t} compact />
      {loading ? (
        <OfferSkeletonList count={3} />
      ) : offers.length ? (
        offers.map((o) => <OfferCard key={o.id} o={o} t={t} lang={lang} />)
      ) : (
        <MarketEmpty icon={SECTION_ICONS[cat.id]} t={t} text={cat.blurb + ' ' + t('states.emptySection')} failed={failed > 0} onRetry={() => setTick((x) => x + 1)} />
      )}
    </div>
  );
}

function MarketHome({ t, lang, setLang, location, onLocation }) {
  return (
    <div className="mk-root">
      <MarketHeader title={t('market.title')} subtitle={t('market.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={onLocation} />
      <div className="px-4 space-y-5">
        <MarketSearchBar t={t} />
        <Disclosure t={t} compact />
        <div className="grid grid-cols-3 gap-2" data-testid="market-categories">
          {CATEGORIES.map((k) => (
            <Link key={k.id} to={`/market?c=${k.id}`} className="flex flex-col items-start gap-2 rounded-2xl bg-card border border-line p-3 active:scale-[.98] transition">
              <IconTile icon={SECTION_ICONS[k.id]} tint={k.tint} size={34} radius="rounded-lg" />
              <span className="text-[13px] font-medium leading-tight text-gray-100">{t(`section.${k.id}`)}</span>
            </Link>
          ))}
        </div>

        <SectionPreview categoryId="deals" title={t('home.best')} icon={Flame} t={t} lang={lang} to="/market?c=deals" />
        <SectionPreview categoryId="deals" title={t('home.hot')} icon={Flame} t={t} lang={lang} to="/market?c=deals" sort="hot" />
        <SectionPreview categoryId="flash" title={t('home.flash')} icon={Zap} t={t} lang={lang} to="/market?c=flash" />
        <SectionPreview categoryId="coupons" title={t('home.coupons')} icon={Ticket} t={t} lang={lang} to="/market/coupons" />
        <SectionPreview categoryId="amazon" title={t('home.amazon')} icon={ShoppingCart} t={t} lang={lang} to="/market?c=amazon" />
        <SectionPreview categoryId="rewards" title={t('home.rewards')} icon={Gift} t={t} lang={lang} to="/market/rewards" />
        <section aria-label={t('home.property')}>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold">{t('home.property')}</h2>
            <Link to="/locationinsights?tab=rentals" className="text-sm text-accent flex items-center gap-0.5">{t('market.seeAll')} <ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>
          </div>
          <PropertyDeals t={t} />
        </section>
        <SectionPreview categoryId="merchants" title={t('home.merchants')} icon={Store} t={t} lang={lang} to="/market?c=merchants" />

        <div className="grid grid-cols-2 gap-2 pb-2">
          <Link to="/market/categories" className="flex items-center gap-3 rounded-2xl bg-card border border-line p-3">
            <IconTile icon={LayoutGrid} tint="sky" size={38} />
            <span className="text-sm font-medium">{t('home.browseCategories')}</span>
          </Link>
          <Link to="/market?c=about" className="flex items-center gap-3 rounded-2xl bg-card border border-line p-3">
            <IconTile icon={ExternalLink} tint="teal" size={38} />
            <span className="text-sm font-medium">{t('home.howDealsWork')}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function Market() {
  const [params] = useSearchParams();
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const openLocation = () => setLocOpen(true);
  const sheet = <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />;
  if (params.get('c') === 'about') {
    return (
      <div className="mk-root">
        <MarketHeader title={t('about.title')} subtitle={t('market.title')} t={t} lang={lang} setLang={setLang} location={location} onLocation={openLocation} />
        <About t={t} />
        {sheet}
      </div>
    );
  }
  const cat = categoryById(params.get('c'));
  if (cat) {
    return (
      <div className="mk-root">
        <MarketHeader title={t(`section.${cat.id}`)} subtitle={t('market.title')} t={t} lang={lang} setLang={setLang} location={location} onLocation={openLocation} />
        <CategoryView cat={cat} t={t} lang={lang} />
        {sheet}
      </div>
    );
  }
  return (
    <>
      <MarketHome t={t} lang={lang} setLang={setLang} location={location} onLocation={openLocation} />
      {sheet}
    </>
  );
}
