// Rental search helpers: build listing-site links and judge affordability.
import { monthlyEquivalent } from './time';

const ZIP = /^\d{5}$/;

export function parseLocation(input) {
  const raw = (input || '').trim().replace(/\s+/g, ' ');
  if (!raw) return null;
  if (ZIP.test(raw)) return { zip: raw, label: raw };
  const [cityPart, statePart = ''] = raw.split(',').map((s) => s.trim());
  const state = statePart.slice(0, 2).toUpperCase();
  const city = cityPart.replace(/\b\w/g, (c) => c.toUpperCase());
  return { city, state, label: state ? `${city}, ${state}` : city };
}

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function buildRentalLinks(loc, { maxRent, beds, near }) {
  if (!loc) return [];
  const rent = maxRent > 0 ? Math.round(maxRent) : null;
  const b = beds > 0 ? beds : null;

  // Zillow: location in the path, price/bed filters in searchQueryState.
  const zTerm = loc.zip || `${loc.city}${loc.state ? ', ' + loc.state : ''}`;
  const filterState = { fr: { value: true }, fsba: { value: false }, fsbo: { value: false }, nc: { value: false }, cmsn: { value: false }, auc: { value: false }, fore: { value: false } };
  if (rent) filterState.mp = { max: rent };
  if (b) filterState.beds = { min: b };
  const zState = { usersSearchTerm: zTerm, filterState, isListVisible: true };
  if (near) {
    // About 4 miles each way around the chosen spot, so the map opens right there.
    const dLat = 0.058, dLon = 0.058 / Math.cos((near.lat * Math.PI) / 180);
    zState.mapBounds = { north: near.lat + dLat, south: near.lat - dLat, east: near.lon + dLon, west: near.lon - dLon };
    zState.isMapVisible = true;
  }
  const zillow = `https://www.zillow.com/homes/for_rent/${zTerm.replace(/ /g, '-').replace(/[^A-Za-z0-9,-]/g, '')}_rb/?searchQueryState=${encodeURIComponent(JSON.stringify(zState))}`;

  // Apartments.com: /austin-tx/2-bedrooms-under-2000/
  const aLoc = loc.zip || slug(`${loc.city} ${loc.state || ''}`);
  const aFilters = [b ? `${b}-bedrooms` : '', rent ? `under-${rent}` : ''].filter(Boolean).join('-');
  const apartments = `https://www.apartments.com/${aLoc}/${aFilters ? aFilters + '/' : ''}`;

  // Realtor.com: /apartments/Austin_TX/beds-2/price-na-2000
  const rLoc = loc.zip || `${loc.city.replace(/ /g, '-')}${loc.state ? '_' + loc.state : ''}`;
  const rParts = [b ? `beds-${b}` : '', rent ? `price-na-${rent}` : ''].filter(Boolean).join('/');
  const realtor = `https://www.realtor.com/apartments/${encodeURIComponent(rLoc)}${rParts ? '/' + rParts : ''}`;

  // Google Maps: apartment buildings near the spot, with photos and reviews.
  const gq = `apartments for rent${near ? '' : ' in ' + (loc.zip || loc.label)}`;
  const gmaps = near
    ? `https://www.google.com/maps/search/${encodeURIComponent(gq)}/@${near.lat.toFixed(5)},${near.lon.toFixed(5)},14z`
    : `https://www.google.com/maps/search/${encodeURIComponent(gq)}`;

  // Trulia: /for_rent/Austin,TX/2p_beds/0-2000_price/ (ZIP: /for_rent/78701_zip/...)
  const tLoc = loc.zip ? `${loc.zip}_zip` : `${loc.city.replace(/ /g, '_')}${loc.state ? ',' + loc.state : ''}`;
  const tParts = [b ? `${b}p_beds` : '', rent ? `0-${rent}_price` : ''].filter(Boolean).join('/');
  const trulia = `https://www.trulia.com/for_rent/${tLoc}/${tParts ? tParts + '/' : ''}`;

  // Craigslist: each metro area has its own site; known areas open with filters, others pick a city first.
  const cl = craigslistSite(loc);
  const clQuery = new URLSearchParams();
  if (rent) clQuery.set('max_price', String(rent));
  if (b) clQuery.set('min_bedrooms', String(b));
  if (loc.zip) { clQuery.set('postal', loc.zip); clQuery.set('search_distance', '10'); }
  const craigslist = cl ? `https://${cl}.craigslist.org/search/apa?${clQuery}` : 'https://geo.craigslist.org/iso/us';

  // Facebook Marketplace rentals near the person's Marketplace location.
  const fbQuery = new URLSearchParams({ exact: 'false' });
  if (rent) fbQuery.set('maxPrice', String(rent));
  if (b) fbQuery.set('minBedrooms', String(b));
  const facebook = `https://www.facebook.com/marketplace/category/propertyrentals?${fbQuery}`;

  return [
    { id: 'zillow', name: 'Zillow', url: zillow, color: '#006AFF', note: 'The most rentals, with photos, prices and a map' },
    { id: 'apartments', name: 'Apartments.com', url: apartments, color: '#5FB320', note: 'Apartment buildings with photos, floor plans and tours' },
    { id: 'realtor', name: 'Realtor.com', url: realtor, color: '#D92228', note: 'Homes and apartments, updated often' },
    { id: 'trulia', name: 'Trulia', url: trulia, color: '#3B6FE0', note: 'Rentals with neighborhood info and commute times' },
    { id: 'craigslist', name: 'Craigslist', url: craigslist, color: '#5A2E8C', note: cl ? 'Rooms and rentals from local owners' : 'Pick your city, then Apartments / housing' },
    { id: 'facebook', name: 'Facebook Marketplace', url: facebook, color: '#1877F2', note: 'Rentals posted near you (needs a Facebook login)' },
    { id: 'gmaps', name: 'Google Maps', url: gmaps, color: '#34A853', note: 'Apartment buildings nearby, with photos and reviews' },
  ];
}

// Craigslist metro sites for common cities (lowercase city -> subdomain).
const CL = {
  austin: 'austin', houston: 'houston', dallas: 'dallas', 'fort worth': 'dallas', 'san antonio': 'sanantonio', 'el paso': 'elpaso',
  'new york': 'newyork', brooklyn: 'newyork', bronx: 'newyork', queens: 'newyork', manhattan: 'newyork',
  'los angeles': 'losangeles', 'long beach': 'losangeles', 'san diego': 'sandiego', 'san francisco': 'sfbay', oakland: 'sfbay', 'san jose': 'sfbay',
  sacramento: 'sacramento', fresno: 'fresno', chicago: 'chicago', seattle: 'seattle', tacoma: 'seattle', portland: 'portland',
  phoenix: 'phoenix', tucson: 'tucson', 'las vegas': 'lasvegas', denver: 'denver', 'salt lake city': 'saltlakecity', albuquerque: 'albuquerque',
  atlanta: 'atlanta', miami: 'miami', orlando: 'orlando', tampa: 'tampa', jacksonville: 'jacksonville', boston: 'boston',
  philadelphia: 'philadelphia', pittsburgh: 'pittsburgh', washington: 'washingtondc', baltimore: 'baltimore', charlotte: 'charlotte',
  raleigh: 'raleigh', nashville: 'nashville', memphis: 'memphis', louisville: 'louisville', detroit: 'detroit', cleveland: 'cleveland',
  columbus: 'columbus', cincinnati: 'cincinnati', indianapolis: 'indianapolis', milwaukee: 'milwaukee', minneapolis: 'minneapolis',
  'st paul': 'minneapolis', 'kansas city': 'kansascity', 'st louis': 'stlouis', omaha: 'omaha', 'oklahoma city': 'oklahomacity',
  'new orleans': 'neworleans', richmond: 'richmond', honolulu: 'honolulu', anchorage: 'anchorage', boise: 'boise', spokane: 'spokane',
};
export function craigslistSite(loc) {
  if (!loc?.city) return null;
  return CL[loc.city.toLowerCase().replace(/\./g, '').trim()] || null;
}

// Average monthly income: recurring incomes use their frequency, one-offs are averaged over 90 days.
export function estimateMonthlyIncomeCents(incomes, now = new Date()) {
  const cutoff = new Date(now.getTime() - 90 * 86400000).toISOString().slice(0, 10);
  const today = now.toISOString().slice(0, 10);
  const recurringKeys = new Set();
  let recurring = 0;
  let oneOff = 0;
  const sorted = [...incomes].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  for (const i of sorted) {
    if (i.frequency) {
      const key = `${(i.source || i.type || '').toLowerCase()}|${i.frequency}`;
      if (recurringKeys.has(key)) continue; // count each paycheck stream once (latest amount)
      recurringKeys.add(key);
      recurring += monthlyEquivalent(i.amount, i.frequency);
    } else if (i.date >= cutoff && i.date <= today) {
      oneOff += i.amount;
    }
  }
  return Math.round((recurring + oneOff / 3) * 100);
}

export function affordability(rentCents, monthlyIncomeCents) {
  if (!(monthlyIncomeCents > 0) || !(rentCents > 0)) return null;
  const pct = rentCents / monthlyIncomeCents;
  const level = pct <= 0.3 ? 'good' : pct <= 0.4 ? 'stretch' : 'risky';
  return { pct, level };
}
