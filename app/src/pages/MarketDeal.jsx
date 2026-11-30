// Family Market — Deal Details: one offer by id. Real offers only; an unknown or ended
// id shows an honest "not available" state. Demo offers never appear here (see MarketPreview).
import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Tag } from 'lucide-react';
import { Card, Empty } from '@/components/ui';
import { useMarketDeal } from '@/market/data';
import { useMarketScreen, MarketHeader, LocationSheet, DealDetails, OfferSkeleton } from '@/market/ui';

export default function MarketDeal() {
  const { id } = useParams();
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const { loading, offer, failed } = useMarketDeal(id);
  return (
    <div className="mk-root">
      <MarketHeader title={t('market.title')} subtitle={t('market.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      {loading ? (
        <div className="px-4"><OfferSkeleton /></div>
      ) : offer ? (
        <DealDetails o={offer} t={t} lang={lang} />
      ) : (
        <div className="px-4">
          <Card data-testid="market-deal-missing">
            <Empty icon={Tag} title={t('deal.notFound')} text={failed ? t('states.error') : t('deal.notFoundText')} />
          </Card>
        </div>
      )}
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
