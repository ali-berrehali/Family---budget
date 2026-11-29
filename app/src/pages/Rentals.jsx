import React, { useMemo, useState } from 'react';
import { Search, Home as HomeIcon, BedDouble, X, LocateFixed, Target, ChevronRight, Images } from 'lucide-react';
import { Settings, useDB } from '@/api/store';
import { getBills } from '@/api/selectors';
import { formatMoney } from '@/components/domain/money';
import { affordability, buildRentalLinks, estimateMonthlyIncomeCents, parseLocation } from '@/components/domain/rentals';
import { Button, Card, Chip, Field, Input, SectionTitle } from '@/components/ui';
import { getCurrentPosition, reverseGeocode, weightedCenter } from '@/components/domain/geo';
import { openInApp } from '@/device/openLink';
import { ComparePanel, PlacesPanel } from './RentalCompare';
import RentPrices from './RentPrices';
import { toCents } from '@/utils';

const LEVEL = {
  good: { text: 'Comfortable', note: 'At or under 30% of your income.', cls: 'text-teal-400', bg: 'bg-teal-500/15' },
  stretch: { text: 'A stretch', note: 'Between 30% and 40% of your income.', cls: 'text-amber-400', bg: 'bg-amber-500/15' },
  risky: { text: 'Too high', note: 'Over 40% of your income.', cls: 'text-rose-400', bg: 'bg-rose-500/15' },
};

export default function Rentals() {
  const db = useDB();
  const sym = db.settings.currencySymbol;
  const recent = db.settings.rentalSearches || [];
  const incomeCents = useMemo(() => estimateMonthlyIncomeCents(db.Income || []), [db.Income]);
  const currentRent = useMemo(() => getBills(db).find((b) => b.isActive && /rent|mortgage/i.test(b.name)), [db]);
  const suggested = Math.floor((incomeCents * 0.3) / 100 / 50) * 50;

  const [place, setPlace] = useState(recent[0]?.place || '');
  const [maxRent, setMaxRent] = useState(recent[0]?.maxRent ? String(recent[0].maxRent) : suggested > 0 ? String(suggested) : '');
  const [beds, setBeds] = useState(recent[0]?.beds ?? 2);
  const [submitted, setSubmitted] = useState(null);
  const [error, setError] = useState('');

  const rentCents = toCents(maxRent);
  const afford = affordability(rentCents, incomeCents);
  const weeklyDelta = currentRent ? Math.round(((rentCents - currentRent.monthlyCents) * 12) / 52) : null;

  const places = db.settings.rentalPlaces || [];
  const center = weightedCenter(places);
  const [locating, setLocating] = useState('');
  const [near, setNear] = useState(null); // { place, lat, lon } from "my location" or "closest to my places"


  async function fillFromCoords(kind, getCoords) {
    setError('');
    setLocating(kind);
    try {
      const c = await getCoords();
      const r = await reverseGeocode(c.lat, c.lon);
      if (!r || (!r.zip && !r.city)) throw new Error('Could not find a ZIP code there. Type a city or ZIP instead.');
      const label = r.zip || (r.state ? `${r.city}, ${r.state}` : r.city);
      setPlace(label);
      setNear({ place: label, lat: c.lat, lon: c.lon });
    } catch (err) {
      setError(err.message || 'Could not get a location. Type a city or ZIP instead.');
    } finally {
      setLocating('');
    }
  }

  function search(e) {
    e?.preventDefault();
    const loc = parseLocation(place);
    if (!loc) return setError('Enter a city and state (Austin, TX) or a 5-digit ZIP code.');
    setError('');
    const entry = { place: loc.label, maxRent: parseFloat(maxRent) || 0, beds };
    const spot = near && near.place === place.trim() ? near : null;
    setSubmitted({ loc, links: buildRentalLinks(loc, { maxRent: entry.maxRent, beds, near: spot }) });
    const next = [entry, ...recent.filter((r) => r.place.toLowerCase() !== loc.label.toLowerCase())].slice(0, 5);
    Settings.update({ rentalSearches: next });
    setTimeout(() => document.getElementById('rental-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }

  function useRecent(r) {
    setPlace(r.place);
    setMaxRent(r.maxRent ? String(r.maxRent) : '');
    setBeds(r.beds ?? 0);
    setSubmitted(null);
  }

  return (
    <div className="space-y-4">
      <Card>
        <p className="text-sm text-gray-400">Rent you can afford</p>
        {incomeCents > 0 ? (
          <>
            <p className="text-2xl font-bold">{formatMoney(Math.round(incomeCents * 0.3), sym)}<span className="text-sm font-normal text-gray-400"> / month</span></p>
            <p className="text-xs text-gray-500 mt-1">30% of your estimated income of {formatMoney(incomeCents, sym)} a month{currentRent ? `. You pay ${formatMoney(currentRent.monthlyCents, sym)} now (${currentRent.name}).` : '.'}</p>
          </>
        ) : (
          <p className="text-sm text-gray-300 mt-1">Add your income to see how much rent fits your budget.</p>
        )}
      </Card>

      <form onSubmit={search}>
        <Card className="space-y-4">
          <Field label="City and state, or ZIP code">
            <Input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Austin, TX or 78701" autoComplete="address-level2" />
          </Field>
          <div className="flex gap-2 -mt-2 flex-wrap">
            <button type="button" onClick={() => fillFromCoords('me', getCurrentPosition)} disabled={!!locating}
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-line bg-primary text-gray-200 disabled:opacity-50">
              <LocateFixed className="w-3.5 h-3.5" /> {locating === 'me' ? 'Finding you…' : 'Use my location'}
            </button>
            {center && (
              <button type="button" onClick={() => fillFromCoords('center', async () => center)} disabled={!!locating}
                className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border border-line bg-primary text-gray-200 disabled:opacity-50">
                <Target className="w-3.5 h-3.5" /> {locating === 'center' ? 'Finding…' : 'Closest to my places'}
              </button>
            )}
          </div>
          <Field label={`Max rent per month (${sym.trim()})`}>
            <Input inputMode="numeric" value={maxRent} onChange={(e) => setMaxRent(e.target.value.replace(/[^0-9]/g, ''))} placeholder="2000" />
          </Field>
          <div>
            <p className="text-sm text-gray-400 mb-1.5">Bedrooms (at least)</p>
            <div className="flex gap-2">
              {[[0, 'Any'], [1, '1+'], [2, '2+'], [3, '3+'], [4, '4+']].map(([v, l]) => (
                <Chip key={v} active={beds === v} onClick={() => setBeds(v)}>{l}</Chip>
              ))}
            </div>
          </div>

          {afford && (
            <div className={`rounded-xl px-3 py-2.5 ${LEVEL[afford.level].bg}`}>
              <p className={`text-sm font-semibold ${LEVEL[afford.level].cls}`}>
                {LEVEL[afford.level].text}: {Math.round(afford.pct * 100)}% of income
              </p>
              <p className="text-xs text-gray-300 mt-0.5">
                {LEVEL[afford.level].note}
                {weeklyDelta !== null && weeklyDelta !== 0 &&
                  ` Compared with your current rent, Safe to Spend would go ${weeklyDelta > 0 ? 'down' : 'up'} by about ${formatMoney(Math.abs(weeklyDelta), sym)} a week.`}
              </p>
            </div>
          )}

          {error && <p className="text-sm text-rose-400">{error}</p>}
          <Button type="submit" className="w-full flex items-center justify-center gap-2"><Search className="w-4 h-4" /> Find rentals</Button>
        </Card>
      </form>

      {submitted && (
        <section id="rental-results" className="space-y-2 scroll-mt-4" data-testid="rental-results">
          <div className="px-1">
            <h2 className="text-lg font-bold">Homes for rent in {submitted.loc.label}</h2>
            <p className="text-xs text-gray-400">
              {beds > 0 ? `${beds}+ bedrooms` : 'Any size'}{rentCents > 0 ? ` · up to ${formatMoney(rentCents, sym)} a month` : ''}. Tap a site to see its listings with photos and prices, already filtered for you.
            </p>
          </div>
          <RentPrices key={submitted.loc.label} loc={submitted.loc} maxRentCents={rentCents} sym={sym} />
          {submitted.links.map((l) => (
            <button key={l.id} type="button" onClick={() => openInApp(l.url)} data-site={l.id}
              className="w-full flex items-center gap-3 rounded-2xl bg-card border border-line p-3 text-left active:scale-[.99] transition hover:border-accent">
              <span className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: l.color }}>
                {l.id === 'gmaps' ? <HomeIcon className="w-5 h-5 text-white" /> : <Images className="w-5 h-5 text-white" />}
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-semibold">{l.name}</span>
                <span className="block text-xs text-gray-400">{l.note}</span>
              </span>
              <ChevronRight className="w-5 h-5 text-gray-400 shrink-0" />
            </button>
          ))}
          <p className="text-[11px] text-gray-500 px-1">Listings, photos and prices come from each site and open inside the app. Found one you like? Add it under Compare apartments to see its cost and distance to your places.</p>
        </section>
      )}

      <PlacesPanel />

      <ComparePanel incomeCents={incomeCents} />

      {recent.length > 0 && (
        <Card>
          <SectionTitle action={<button onClick={() => Settings.update({ rentalSearches: [] })} className="text-xs text-gray-500 flex items-center gap-1"><X className="w-3 h-3" /> Clear</button>}>
            Recent searches
          </SectionTitle>
          <div className="divide-y divide-line">
            {recent.map((r) => (
              <button key={r.place} onClick={() => useRecent(r)} className="w-full flex items-center gap-3 py-2.5 text-left">
                <BedDouble className="w-4 h-4 text-gray-400" />
                <span className="flex-1 truncate">{r.place}</span>
                <span className="text-xs text-gray-400">{r.beds > 0 ? `${r.beds}+ bd` : 'Any'}{r.maxRent ? ` · ≤ ${formatMoney(toCents(r.maxRent), sym)}` : ''}</span>
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
