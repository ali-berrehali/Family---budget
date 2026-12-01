// Family Market data adapter. Thin layer over loadOffers / visibleOffers: the offer rules in
// offers.js still apply (no invented prices, stale >24h hidden, expired hidden). This module
// never imports demo.js — demo content can only enter through the preview route (see demo.js).
import { useEffect, useState } from 'react';
import { loadOffers } from './sources.js';
import { visibleOffers } from './offers.js';

// Loads real offers for one section (or all). Returns { loading, offers, configured, failed }.
// `reload` is an opaque counter: bump it to fetch again (used by the "Try again" button).
export function useMarketOffers({ category, reload = 0 } = {}) {
  const [state, setState] = useState({ loading: true, offers: [], configured: false, failed: 0 });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    loadOffers({ category })
      .then((r) => alive && setState({ loading: false, ...r }))
      .catch(() => alive && setState({ loading: false, offers: [], configured: false, failed: 1 }));
    return () => { alive = false; };
  }, [category, reload]);
  return state;
}

// One real offer by id (loads all, then finds it — there is no per-offer endpoint yet).
export function useMarketDeal(id) {
  const [state, setState] = useState({ loading: true, offer: null, failed: 0 });
  useEffect(() => {
    let alive = true;
    loadOffers({})
      .then((r) => alive && setState({ loading: false, offer: (r.offers || []).find((o) => o.id === id) || null, failed: r.failed }))
      .catch(() => alive && setState({ loading: false, offer: null, failed: 1 }));
    return () => { alive = false; };
  }, [id]);
  return state;
}

// Pure search/filter over already-visible offers. Only real offer fields are used:
//  - q: matches title or merchant (case-insensitive)
//  - section: one of the nine market sections
//  - productCategory: offers carry no product-category tag yet, so a chosen product category
//    honestly matches nothing (see docs/FAMILY_MARKET.md, phase 2 decisions)
//  - minPct: discount percent at or above the threshold
//  - minPriceCents / maxPriceCents: on the (fresh) price, in USD cents
//  - merchant: exact merchant name
export function filterOffers(offers, { q, section, productCategory, minPct, minPriceCents, maxPriceCents, merchant } = {}) {
  const list = Array.isArray(offers) ? offers : [];
  const query = (q || '').trim().toLowerCase();
  return list.filter((o) => {
    if (query && !`${o.title} ${o.merchant}`.toLowerCase().includes(query)) return false;
    if (section && o.category !== section) return false;
    if (productCategory) return false;
    if (minPct != null && (o.pctOff || 0) < minPct) return false;
    if (minPriceCents != null && (o.priceCents == null || o.priceCents < minPriceCents)) return false;
    if (maxPriceCents != null && (o.priceCents == null || o.priceCents > maxPriceCents)) return false;
    if (merchant && o.merchant !== merchant) return false;
    return true;
  });
}

export function merchantsOf(offers) {
  return [...new Set((Array.isArray(offers) ? offers : []).map((o) => o.merchant))].sort();
}

export { visibleOffers };
