// Favorites, kept in memory only for this visit.
// Phase 2 deliberately does NOT persist favorites: the market must add no saved keys and must
// not touch budget data (see docs/FAMILY_MARKET.md). Persistence is the already-planned Phase 5
// work (saved deals and alerts, per phone, in the existing secure store).
import { useSyncExternalStore } from 'react';

let favs = new Set();
let snapshot = [];
const listeners = new Set();
// The snapshot must be a cached array: useSyncExternalStore re-renders forever if
// getSnapshot returns a new reference on every call.
const notify = () => { snapshot = [...favs]; listeners.forEach((l) => l()); };

export function isFavorite(id) { return favs.has(id); }
export function toggleFavorite(id) {
  const next = new Set(favs);
  if (next.has(id)) next.delete(id); else next.add(id);
  favs = next;
  notify();
  return favs.has(id);
}
export function useFavorites() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => snapshot,
  );
}
export function favoriteOffers(offers) {
  return (Array.isArray(offers) ? offers : []).filter((o) => favs.has(o.id));
}
// Test helper: clears the in-memory set (not used by the app itself).
export function _resetFavorites() { favs = new Set(); notify(); }
