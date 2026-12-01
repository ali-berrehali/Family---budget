// Family Market — Categories: the 10 product categories as a browse surface.
// Each tile links into filtered search. These are a product taxonomy, separate from the nine
// market sections (deal sources) in config.js.
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Tv, CookingPot, Laptop, Armchair, Baby, Sparkles, Shirt, Dumbbell, Plane, Building2,
} from 'lucide-react';
import { IconTile } from '@/components/icons';
import { PRODUCT_CATEGORIES } from '@/market/config';
import { useMarketScreen, MarketHeader, LocationSheet } from '@/market/ui';

const PC_ICONS = {
  electronics: Tv, 'home-kitchen': CookingPot, computers: Laptop, furniture: Armchair,
  'baby-kids': Baby, beauty: Sparkles, fashion: Shirt, sports: Dumbbell, travel: Plane,
  'real-estate': Building2,
};

export default function MarketCategories() {
  const { lang, t, setLang, location, setLocation } = useMarketScreen();
  const [locOpen, setLocOpen] = useState(false);
  void lang;
  return (
    <div className="mk-root">
      <MarketHeader title={t('categories.title')} subtitle={t('categories.subtitle')} t={t} lang={lang} setLang={setLang} location={location} onLocation={() => setLocOpen(true)} />
      <div className="px-4 space-y-4">
        <p className="text-sm text-gray-400">{t('categories.note')}</p>
        <div className="grid grid-cols-2 gap-2" data-testid="market-product-categories">
          {PRODUCT_CATEGORIES.map((c) => (
            <Link key={c.id} to={`/market/search?pc=${c.id}`} className="flex items-center gap-3 rounded-2xl bg-card border border-line p-3 active:scale-[.98] transition">
              <IconTile icon={PC_ICONS[c.id]} tint="amber" size={40} />
              <span className="text-sm font-medium leading-tight">{t(`pc.${c.id}`)}</span>
            </Link>
          ))}
        </div>
      </div>
      <LocationSheet open={locOpen} onClose={() => setLocOpen(false)} t={t} location={location} setLocation={setLocation} />
    </div>
  );
}
