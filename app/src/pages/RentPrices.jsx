import React, { useEffect, useState } from 'react';
import { TrendingUp, TrendingDown, BadgeDollarSign } from 'lucide-react';
import { Card, Input } from '@/components/ui';
import { formatMoney } from '@/components/domain/money';
import { compareToTypical, loadRentData, lookupRent, monthLabel } from '@/components/domain/rentPrices';
import { toCents } from '@/utils';

const DEAL = {
  below: { title: 'Good deal', cls: 'text-teal-400', bg: 'bg-teal-500/15', text: (p) => `${p}% below the typical rent here.` },
  typical: { title: 'Fair price', cls: 'text-sky-400', bg: 'bg-sky-500/15', text: (p) => (p ? `Within ${p}% of the typical rent here.` : 'Right at the typical rent here.') },
  above: { title: 'Above normal', cls: 'text-amber-400', bg: 'bg-amber-500/15', text: (p) => `${p}% above the typical rent here. Worth asking why or negotiating.` },
};

// "Typical rent in <area>" card shown with the search results, plus a quick price check for any listing.
export default function RentPrices({ loc, maxRentCents, sym }) {
  const [data, setData] = useState(undefined);
  const [price, setPrice] = useState('');
  useEffect(() => { let on = true; loadRentData().then((d) => on && setData(d)); return () => { on = false; }; }, []);

  if (data === undefined) return null;
  const info = lookupRent(data, loc);
  if (!info) {
    return (
      <Card data-testid="rent-prices-none">
        <p className="text-sm text-gray-300">No typical rent data for {loc.label} yet. Try a nearby ZIP code or a bigger city.</p>
      </Card>
    );
  }

  const vsMax = compareToTypical(maxRentCents, info.typicalCents);
  const deal = compareToTypical(toCents(price), info.typicalCents);
  const Trend = info.yoy > 0 ? TrendingUp : TrendingDown;

  return (
    <Card className="space-y-3" data-testid="rent-prices">
      <div>
        <p className="text-sm text-gray-400">Typical rent in {info.area}</p>
        <p className="text-2xl font-bold" data-testid="typical-rent">{formatMoney(info.typicalCents, sym)}<span className="text-sm font-normal text-gray-400"> / month</span></p>
        {info.yoy !== null && info.yoy !== 0 && (
          <p className={`text-xs mt-1 flex items-center gap-1 ${info.yoy > 0 ? 'text-amber-400' : 'text-teal-400'}`} data-testid="rent-trend">
            <Trend className="w-3.5 h-3.5" /> Rents {info.yoy > 0 ? 'up' : 'down'} {Math.abs(info.yoy)}% over the past year
          </p>
        )}
        {vsMax && (
          <p className="text-xs text-gray-300 mt-1" data-testid="rent-vs-max">
            {vsMax.level === 'below' && `Your max rent is ${vsMax.pct}% under typical, so choices may be limited. Try fewer bedrooms or a nearby area.`}
            {vsMax.level === 'typical' && 'Your max rent is close to typical, so you should find a good range of homes.'}
            {vsMax.level === 'above' && `Your max rent is ${vsMax.pct}% over typical, so you should have plenty to choose from.`}
          </p>
        )}
      </div>

      <div className="border-t border-line pt-3">
        <p className="text-sm font-semibold flex items-center gap-1.5"><BadgeDollarSign className="w-4 h-4 text-gray-400" /> Is this listing a good price?</p>
        <p className="text-xs text-gray-400 mb-2">Type the monthly rent of a place you found.</p>
        <Input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^0-9]/g, ''))} placeholder="Listing rent, e.g. 1500" aria-label="Listing rent" />
        {deal && (
          <div className={`rounded-xl px-3 py-2.5 mt-2 ${DEAL[deal.level].bg}`} data-testid="deal-check" data-level={deal.level}>
            <p className={`text-sm font-semibold ${DEAL[deal.level].cls}`}>{DEAL[deal.level].title}</p>
            <p className="text-xs text-gray-300 mt-0.5">{DEAL[deal.level].text(deal.pct)}</p>
          </div>
        )}
      </div>

      <p className="text-[11px] text-gray-500">Typical rent for all home sizes, from the Zillow Observed Rent Index{info.month ? `, ${monthLabel(info.month)}` : ''}. Updated monthly. Bigger homes usually cost more.</p>
    </Card>
  );
}
