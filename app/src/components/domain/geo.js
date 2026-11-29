// Free location helpers: OpenStreetMap geocoding (Nominatim), straight-line distance,
// Google Maps commute links, and a simple "best match" score for rentals.

const NOMINATIM = 'https://nominatim.openstreetmap.org';
const CACHE_KEY = 'family_budget_geocode_v1';

// Nominatim allows about one request per second, so calls go through a queue.
let queue = Promise.resolve();
let last = 0;
function throttled(fn) {
  const run = queue.then(async () => {
    const wait = Math.max(0, last + 1100 - Date.now());
    if (wait) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); } catch { return {}; }
}
function writeCache(key, value) {
  try {
    const c = readCache();
    c[key] = value;
    const keys = Object.keys(c);
    if (keys.length > 200) delete c[keys[0]];
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch { /* storage full or blocked */ }
}

function stateAbbr(addr = {}) {
  const iso = addr['ISO3166-2-lvl4'] || '';
  return iso.startsWith('US-') ? iso.slice(3) : '';
}

function shortPlace(addr = {}) {
  const city = addr.city || addr.town || addr.village || addr.hamlet || addr.suburb || addr.county || '';
  const st = stateAbbr(addr);
  return { city, state: st, zip: (addr.postcode || '').slice(0, 5) };
}

// Address text -> { lat, lon, label, zip, city, state } or null when nothing matched.
export async function geocode(query) {
  const q = (query || '').trim();
  if (!q) return null;
  const key = 'q:' + q.toLowerCase();
  const cached = readCache()[key];
  if (cached) return cached;
  const url = `${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=1&countrycodes=us&q=${encodeURIComponent(q)}`;
  const res = await throttled(() => fetch(url, { headers: { Accept: 'application/json' } }));
  if (!res.ok) throw new Error('Location lookup failed. Try again in a moment.');
  const [hit] = await res.json();
  if (!hit) return null;
  const out = { lat: +hit.lat, lon: +hit.lon, label: hit.display_name, ...shortPlace(hit.address) };
  writeCache(key, out);
  return out;
}

// Coordinates -> { zip, city, state, label }.
export async function reverseGeocode(lat, lon) {
  const key = `r:${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = readCache()[key];
  if (cached) return cached;
  const url = `${NOMINATIM}/reverse?format=jsonv2&addressdetails=1&zoom=16&lat=${lat}&lon=${lon}`;
  const res = await throttled(() => fetch(url, { headers: { Accept: 'application/json' } }));
  if (!res.ok) throw new Error('Location lookup failed. Try again in a moment.');
  const hit = await res.json();
  if (!hit || hit.error) return null;
  const out = { ...shortPlace(hit.address), label: hit.display_name };
  writeCache(key, out);
  return out;
}

export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('This device cannot share its location.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission was denied. You can type a city or ZIP instead.' : 'Could not get your location. Try again or type a city or ZIP.')),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  });
}

// Straight-line distance in miles.
export function milesBetween(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 3958.8;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatMiles(mi) {
  if (mi == null) return '—';
  return mi < 10 ? `${mi.toFixed(1)} mi` : `${Math.round(mi)} mi`;
}

// Rough drive time from straight-line miles (roads add ~30%, ~30 mph average in town).
export function estimateDriveMinutes(mi) {
  if (mi == null) return null;
  return Math.max(2, Math.round(((mi * 1.3) / 30) * 60));
}

export function directionsUrl(from, to, mode = 'driving') {
  const p = (x) => (x.lat != null ? `${x.lat},${x.lon}` : x.address);
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(p(from))}&destination=${encodeURIComponent(p(to))}&travelmode=${mode}`;
}

// How often you go to a place decides how much its distance counts.
export const PLACE_FREQ = {
  daily: { label: 'Daily', weight: 3 },
  weekly: { label: 'Weekly', weight: 1 },
  sometimes: { label: 'Sometimes', weight: 0.3 },
};

export const PLACE_PRESETS = ['Work', 'School', 'Groceries', 'Gym', 'Family', 'Doctor', 'Daycare', 'Church'];

// Weighted center of the places that matter: the best spot to start a search.
export function weightedCenter(places) {
  const pts = places.filter((p) => p.lat != null);
  if (!pts.length) return null;
  let w = 0, lat = 0, lon = 0;
  for (const p of pts) {
    const k = PLACE_FREQ[p.freq]?.weight ?? 1;
    w += k; lat += p.lat * k; lon += p.lon * k;
  }
  return { lat: lat / w, lon: lon / w };
}

// Weighted average distance from a home to the places that matter.
export function avgMilesToPlaces(home, places) {
  let w = 0, sum = 0;
  for (const p of places) {
    const mi = milesBetween(home, p);
    if (mi == null) continue;
    const k = PLACE_FREQ[p.freq]?.weight ?? 1;
    w += k; sum += mi * k;
  }
  return w ? sum / w : null;
}

// 0 to 100. Half price (within the 30% budget scores 80+, cheaper scores higher; 33% over scores 0),
// half closeness (0 mi = full, 15+ mi = none).
export function matchScore({ rentCents, budgetCents, avgMiles }) {
  let price = null;
  if (rentCents > 0 && budgetCents > 0) {
    const r = rentCents / budgetCents;
    price = r <= 1 ? 0.8 + 0.2 * (1 - r) : Math.max(0, 0.8 - (r - 1) * 2.4);
  }
  const near = avgMiles == null ? null : Math.max(0, 1 - avgMiles / 15);
  const parts = [price, near].filter((x) => x != null);
  if (!parts.length) return null;
  return Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100);
}
