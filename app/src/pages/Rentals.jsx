import React, { useMemo, useState } from 'react';
import { Search, ExternalLink, Home as HomeIcon, BedDouble, X, LocateFixed, Target, Camera, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Settings, useDB } from '@/api/store';
import { getBills } from '@/api/selectors';
import { formatMoney } from '@/components/domain/money';
import { affordability, buildRentalLinks, estimateMonthlyIncomeCents, parseLocation } from '@/components/domain/rentals';
import { Button, Card, Chip, Field, Input, SectionTitle } from '@/components/ui';
import { geocode, getCurrentPosition, reverseGeocode, weightedCenter } from '@/components/domain/geo';
import CommunityListings from './CommunityListings';
import { ComparePanel, PlacesPanel } from './RentalCompare';
import { toCents } from '@/utils';

const LEVEL = {
  good: { text: 'Comfortable', note: 'At or under 30% of your income.', cls: 'text-teal-400', bg: 'bg-teal-500/15' },
  stretch: { text: 'A stretch', note: 'Between 30% and 40% of your income.', cls: 'text-amber-400', bg: 'bg-amber-500/15' },
  risky: { text: 'Too high', note: 'Over 40% of your income.', cls: 'text-rose-400', bg: 'bg-rose-500/15' },
};

export default function Rentals({ autoPost = false, onPostOpened }) {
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
  const [communityQuery, setCommunityQuery] = useState(null);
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
    // Find the spot's coordinates for rentals posted in the app.
    const q = { label: loc.label, maxRentCents: entry.maxRent > 0 ? Math.round(entry.maxRent * 100) : null, beds };
    if (spot) setCommunityQuery({ ...q, lat: spot.lat, lon: spot.lon });
    else geocode(loc.zip ? `${loc.zip}, USA` : loc.label).then((g) => g && setCommunityQuery({ ...q, lat: g.lat, lon: g.lon })).catch(() => {});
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

      <Link to="/locationinsights?tab=rentals&post=1" className="flex items-center gap-3 rounded-2xl p-4 bg-teal-500/15 border border-teal-500/40" data-testid="post-cta">
        <span className="w-10 h-10 rounded-xl bg-teal-500 flex items-center justify-center shrink-0"><Camera className="w-5 h-5 text-white" /></span>
        <span className="flex-1"><span className="block font-semibold">Have a place for rent?</span><span className="block text-xs text-gray-300">Post it free with photos. Renters near you will see it.</span></span>
        <ChevronRight className="w-5 h-5 text-gray-400" />
      </Link>

      <PlacesPanel />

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

      <CommunityListings query={communityQuery} incomeCents={incomeCents} autoPost={autoPost} onPostOpened={onPostOpened} />

      {submitted && (
        <Card>
          <SectionTitle>More on the big rental sites</SectionTitle>
          <p className="text-xs text-gray-400 -mt-2 mb-3">
            {beds > 0 ? `${beds}+ bedrooms` : 'Any size'}{rentCents > 0 ? ` · up to ${formatMoney(rentCents, sym)}` : ''}. Each site opens with these filters and shows listings with photos and prices.
          </p>
          <div className="space-y-2">
            {submitted.links.map((l) => (
              <a key={l.id} href={l.url} target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-3 rounded-xl bg-primary border border-line px-3 py-3 hover:border-accent">
                <span className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: l.color }}><HomeIcon className="w-4 h-4 text-white" /></span>
                <span className="flex-1 font-medium">{l.id === 'gmaps' ? 'Apartments on Google Maps' : `Search ${l.name}`}</span>
                <ExternalLink className="w-4 h-4 text-gray-400" />
              </a>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 mt-3">Listings and prices come from each site. Found one you like? Add it under Compare apartments to see its price and distance to your places.</p>
        </Card>
      )}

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
