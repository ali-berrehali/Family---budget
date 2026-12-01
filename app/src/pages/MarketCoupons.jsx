// Family Market — Coupons: coupon listings with copy, expiration, verified status and
// redemption instructions. Real coupon offers only; honest empty state while none are configured.
import React, { useState } from 'react';
import { Ticket, BadgeCheck } from 'lucide-react';
import { Card } from '@/components/ui';
import { useMarketOffers } from '@/market/data';
import {
  useMarketScreen, MarketHeader, LocationSheet, Disclosure,
  OfferCard, OfferSkeletonList, MarketEmpty, MarketStatus,
} from '@/market/ui';

export default function MarketCoupons() {
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({ category: 'coupons' });
  return (
    <div className="mk-root">
      <MarketHeader title={t('coupons.title')} subtitle={t('coupons.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-3">
        <Disclosure t={t} compact />
        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />
        {loading ? (
          <OfferSkeletonList count={3} />
        ) : offers.length ? (
          <>
            {offers.map((o) => (
              <div key={o.id} className="space-y-2">
                <OfferCard o={o} t={t} lang={lang} />
                <Card className="text-sm text-gray-300 space-y-1">
                  <p className="flex items-center gap-1.5 font-medium text-white">
                    <BadgeCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" /> {t('coupons.verified')} · {o.source.name}
                  </p>
                  <p><span className="text-gray-400">{t('coupons.howTo')}:</span> {t('coupons.instructions', { merchant: o.merchant })}</p>
                </Card>
              </div>
            ))}
          </>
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
