// Family Market — Design preview (demo only). Shows sample content from src/market/demo.js
// so the Phase 2 design can be reviewed. Gated by MARKET_DEMO (default off): with the flag
// off this route shows an honest "preview is off" state and no sample content at all.
// Every demo card carries a visible "Demo preview" badge and the disclosure states the content
// is illustrative. Demo data never appears on real routes. Also handles /market/preview/:id
// (demo deal details, same badge).
import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FlaskConical } from 'lucide-react';
import { Card, Empty } from '@/components/ui';
import { MARKET_DEMO, CATEGORIES } from '@/market/config';
import { demoOffers, demoDeal } from '@/market/demo';
import { useMarketScreen, MarketHeader, LocationSheet, Disclosure, OfferCard, DealDetails } from '@/market/ui';

export default function MarketPreview() {
  const { id } = useParams();
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);

  if (!MARKET_DEMO) {
    return (
      <div className="mk-root">
        <MarketHeader title={t('preview.title')} subtitle={t('preview.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
        <div className="px-4">
          <Card data-testid="market-preview-off">
            <Empty icon={FlaskConical} title={t('preview.off')} text={t('preview.offText')} />
          </Card>
        </div>
        <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
      </div>
    );
  }

  if (id) {
    const deal = demoDeal(id);
    return (
      <div className="mk-root">
        <MarketHeader title={t('preview.title')} subtitle={t('preview.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
        <div className="px-4 space-y-3">
          <Card data-testid="preview-note" className="text-sm text-gray-300">{t('preview.note')}</Card>
          {deal ? (
            <DealDetails o={deal} t={t} lang={lang} />
          ) : (
            <Card data-testid="market-deal-missing">
              <Empty icon={FlaskConical} title={t('deal.notFound')} text={t('deal.notFoundText')} />
            </Card>
          )}
          <Link to="/market/preview" className="block text-center text-sm text-accent py-2">{t('market.back')}</Link>
        </div>
        <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
      </div>
    );
  }

  const offers = demoOffers({});
  return (
    <div className="mk-root">
      <MarketHeader title={t('preview.title')} subtitle={t('preview.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-5" data-testid="market-preview">
        <Card data-testid="preview-note" className="text-sm text-gray-300">{t('preview.note')}</Card>
        {CATEGORIES.map((c) => {
          const list = offers.filter((o) => o.category === c.id);
          if (!list.length) return null;
          return (
            <section key={c.id} aria-label={t(`section.${c.id}`)}>
              <h2 className="text-base font-semibold mb-3">{t(`section.${c.id}`)}</h2>
              <div className="space-y-3">
                {list.map((o) => (
                  <div key={o.id}>
                    <OfferCard o={o} t={t} lang={lang} />
                    <Link to={`/market/preview/${o.id}`} className="block text-center text-sm text-accent py-2" data-testid="demo-offer-link">
                      {t('deal.details')} — {o.title}
                    </Link>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        <Disclosure t={t} />
      </div>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
