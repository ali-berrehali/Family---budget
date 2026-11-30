// Family Market — Rewards: points balance, available rewards, reward history and redemption
// conditions. No points are invented: the balance is 0 until a partner program is connected,
// and rewards appear only as real reward offers from configured sources.
import React, { useState } from 'react';
import { Gift, History } from 'lucide-react';
import { Card, Empty, SectionTitle } from '@/components/ui';
import { useMarketOffers } from '@/market/data';
import {
  useMarketScreen, MarketHeader, LocationSheet, Disclosure,
  OfferCard, OfferSkeletonList, MarketEmpty, MarketStatus,
} from '@/market/ui';

export default function MarketRewards() {
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({ category: 'rewards' });
  return (
    <div className="mk-root">
      <MarketHeader title={t('rewards.title')} subtitle={t('rewards.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-5">
        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />
        <Card className="mk-card mk-card-gold text-center py-6" data-testid="rewards-balance">
          <p className="text-sm text-gray-400">{t('rewards.balance')}</p>
          <p className="text-4xl font-bold mk-price mt-1">0</p>
          <p className="text-sm text-gray-400 mt-1">{t('rewards.points')}</p>
          <p className="text-xs text-gray-500 mt-3 px-4">{t('rewards.noPoints')}</p>
        </Card>

        <section aria-label={t('rewards.available')}>
          <SectionTitle>{t('rewards.available')}</SectionTitle>
          {loading ? (
            <OfferSkeletonList count={2} />
          ) : offers.length ? (
            <div className="space-y-3">
              {offers.map((o) => <OfferCard key={o.id} o={o} t={t} lang={lang} />)}
            </div>
          ) : (
            <MarketEmpty icon={Gift} t={t} failed={failed > 0} offline={status === 'offline'} onRetry={refresh} />
          )}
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
