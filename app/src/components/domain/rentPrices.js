// Typical rent for an area, from free Zillow rent data refreshed monthly (public/rent/rents.json,
// written by scripts/rent-data.mjs). The Android app reads the live site's copy so it stays current
// without a new APK; the copy bundled with the app is the fallback.
import { Capacitor } from '@capacitor/core';

export const LIVE_RENT_URL = 'https://ali-berrehali.github.io/Family---budget/rent/rents.json';
let cache = null;

export function rentDataUrls() {
  const local = `${import.meta.env.BASE_URL || './'}rent/rents.json`;
  return Capacitor.isNativePlatform() ? [LIVE_RENT_URL, local] : [local];
}

export async function loadRentData() {
  if (cache) return cache;
  for (const url of rentDataUrls()) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.zip && data.city) return (cache = data);
    } catch {
      /* try the next copy */
    }
  }
  return null;
}

// loc comes from parseLocation(): { zip } or { city, state }.
export function lookupRent(data, loc) {
  if (!data || !loc) return null;
  let hit = null, area = '';
  if (loc.zip && data.zip[loc.zip]) { hit = data.zip[loc.zip]; area = `ZIP ${loc.zip}`; }
  else if (loc.city && loc.state) {
    const v = data.city[`${loc.city.toLowerCase()}|${loc.state}`];
    if (v) { hit = v; area = `${loc.city}, ${loc.state}`; }
  }
  if (!hit) return null;
  return { typicalCents: hit[0] * 100, yoy: hit[1], area, month: data.month };
}

// How a rent compares with the area's typical rent.
export function compareToTypical(rentCents, typicalCents) {
  if (!(rentCents > 0) || !(typicalCents > 0)) return null;
  const diff = (rentCents - typicalCents) / typicalCents;
  const pct = Math.round(Math.abs(diff) * 100);
  const level = diff <= -0.1 ? 'below' : diff >= 0.1 ? 'above' : 'typical';
  return { level, pct, diff };
}

export function monthLabel(month) {
  if (!/^\d{4}-\d{2}$/.test(month || '')) return '';
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
