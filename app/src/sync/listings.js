// Community rentals: free listings posted by landlords and renters inside the app.
// Listings and photos live in the app's free Supabase project; posters manage a listing with a secret code
// kept on their device.
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { secureGet, secureSet } from '@/device/secureStore';

const BUCKET = 'listing-photos';
const MINE_KEY = 'family_budget_my_listings_v1';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` };

async function rpc(fn, args) {
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
  } catch {
    throw new Error('No internet connection. Try again when you are online.');
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message || `Server error (${res.status})`);
  return body;
}

export const photoUrl = (path) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

function newPhotoName() {
  const id = crypto.randomUUID ? crypto.randomUUID() : randomCode().toLowerCase();
  return `u/${id}.jpg`;
}

// ---------- My listings (codes stay on this device) ----------
export function getMine() {
  try { return JSON.parse(secureGet(MINE_KEY)) || []; } catch { return []; }
}
function setMine(list) {
  try { secureSet(MINE_KEY, JSON.stringify(list)); } catch {}
}
const codeFor = (id) => getMine().find((m) => m.id === id)?.code;
export const isMine = (id) => !!codeFor(id);

// ---------- Photos ----------
// Shrink to at most 1280px on the long side and save as JPEG, so uploads stay small and fast.
export async function resizePhoto(file, max = 1280, quality = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That file is not a photo we can read.'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    let blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));
    if (blob && blob.size > 650000) blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.6));
    if (!blob) throw new Error('Could not prepare that photo.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadPhoto(blob) {
  const name = newPhotoName();
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${name}`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
      body: blob,
    });
  } catch {
    throw new Error('No internet connection. Photos could not be uploaded.');
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message || `Photo upload failed (${res.status})`);
  }
  return name;
}

// ---------- Housekeeping ----------
// Lets the server tidy up (expired listings, unused photos). It runs at most every 30 minutes no matter
// how many phones ask, so one quiet ping per app session is enough. Failures are ignored.
let pinged = false;
function pingMaintenance() {
  if (pinged) return;
  pinged = true;
  fetch(`${SUPABASE_URL}/functions/v1/maintenance`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
}

// ---------- Listings ----------
export async function searchListings({ lat, lon, radius = 15, maxPriceCents = null, minBeds = 0 }) {
  pingMaintenance();
  return rpc('rl_search', { p_lat: lat, p_lon: lon, p_radius: radius, p_max_price: maxPriceCents || null, p_min_beds: minBeds || 0, p_limit: 60 });
}

export async function createListing(data) {
  const code = randomCode();
  const { id } = await rpc('rl_create', { p_code: code, p_data: data });
  setMine([{ id, code, created: new Date().toISOString() }, ...getMine()]);
  return id;
}

export async function updateListing(id, data) {
  return rpc('rl_update', { p_id: id, p_code: codeFor(id), p_data: data });
}

export async function renewListing(id) {
  return rpc('rl_renew', { p_id: id, p_code: codeFor(id) });
}

export async function deleteListing(id) {
  await rpc('rl_delete', { p_id: id, p_code: codeFor(id) });
  setMine(getMine().filter((m) => m.id !== id));
}

export async function fetchMine() {
  const mine = getMine();
  if (!mine.length) return [];
  return rpc('rl_get', { p_items: mine.map(({ id, code }) => ({ id, code })) });
}

export async function reportListing(id, reason) {
  return rpc('rl_report', { p_id: id, p_reason: reason });
}
