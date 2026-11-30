// Family Market — Favorites: saved deals and products, with expiration notices for saved
// offers that end soon. Favorites are kept in memory only for this visit (Phase 2 decision:
// no new saved keys, no budget-data writes — see docs/FAMILY_MARKET.md).
import React, { useState } from 'react';
import { Heart, Clock } from 'lucide-react';
import { Card, Empty } from '@/components/ui';
import { useMarketOffers } from '@/market/data';
import { favoriteOffers, useFavorites } from '@/market/favorites';
import { expiringSoonCoupons } from '@/market/coupons';
import {
  useMarketScreen, MarketHeader, LocationSheet, OfferCard, OfferSkeletonList, MarketStatus,
} from '@/market/ui';

export default function MarketFavorites() {
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  const favIds = useFavorites();
  // Real offers only. Demo content never enters here: even a deal saved from the
  // preview stays on the preview — a real route must never show sample content.
  const { loading, offers, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({});
  const saved = favoriteOffers(offers);
  // "Expiring soon" means ending within 48h (Phase 4 rule) — not every saved offer
  // that merely has an end date.
  const expiring = expiringSoonCoupons(saved);
  return (
    <div className="mk-root">
      <MarketHeader title={t('favorites.title')} subtitle={t('favorites.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-5">
        <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} />
        <p className="text-xs text-gray-500">{t('favorites.sessionNote')}</p>
        {loading ? (
          <OfferSkeletonList count={2} />
        ) : saved.length ? (
          <>
            <section aria-label={t('favorites.savedDeals')}>
              <div className="space-y-3" data-testid="favorites-list">
                {saved.map((o) => <OfferCard key={o.id} o={o} t={t} lang={lang} />)}
              </div>
            </section>
            {expiring.length > 0 && (
              <section aria-label={t('favorites.expiring')}>
                <h2 className="text-base font-semibold mb-3 flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-400" aria-hidden="true" /> {t('favorites.expiring')}
                </h2>
                <div className="space-y-2">
                  {expiring.map((o) => (
                    <Card key={o.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate">{o.title}</span>
                      <span className="text-amber-400 whitespace-nowrap text-xs">
                        {t('deal.expires')} {new Date(o.expiresAt).toLocaleDateString(lang === 'ar' ? 'ar' : 'en-US', { month: 'short', day: 'numeric' })}
                      </span>
                    </Card>
                  ))}
                </div>
              </section>
            )}
          </>
        ) : (
          <Card data-testid="favorites-empty">
            <Empty icon={Heart} title={t('favorites.title')} text={t('favorites.empty')} />
          </Card>
        )}
        <span className="hidden" data-testid="favorites-count">{favIds.length}</span>
      </div>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
