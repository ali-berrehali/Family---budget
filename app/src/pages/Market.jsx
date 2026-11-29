// Family Market: deals, coupons, affiliate offers, rewards and property deals in one place.
// Offers only appear from configured, real sources (see src/market/sources.js). Until then every section shows an
// honest empty state. Property deals reuse the existing Find a home board instead of keeping a second copy.
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Flame, Percent, Ticket, Zap, ShoppingCart, Handshake, Gift, Building2, Store, Info, ExternalLink, Copy, ChevronRight, Camera, Scale, Clock,
} from 'lucide-react';
import { PageHeader, Card, Empty } from '@/components/ui';
import { IconTile } from '@/components/icons';
import { formatMoney } from '@/components/domain/money';
import { AFFILIATE, CATEGORIES, categoryById } from '@/market/config';
import { earnsCommission, outboundUrl } from '@/market/offers';
import { loadOffers } from '@/market/sources';

const ICONS = { deals: Flame, discounts: Percent, coupons: Ticket, flash: Zap, amazon: ShoppingCart, affiliate: Handshake, rewards: Gift, property: Building2, merchants: Store };

const when = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Disclosure({ compact }) {
  return (
    <div data-testid="market-disclosure" className="flex gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-xs text-gray-400">
      <Info className="w-4 h-4 shrink-0 mt-0.5" />
      <p>
        Some links may earn Family Budget a small commission, at no extra cost to you. We only show deals from real sources, with the time each price was checked.
        {compact ? <> <Link to="/market?c=about" className="text-accent">How deals work</Link></> : null}
      </p>
    </div>
  );
}

function OfferCard({ o }) {
  const [copied, setCopied] = useState(false);
  const href = outboundUrl(o, AFFILIATE);
  const paid = earnsCommission(o, AFFILIATE);
  return (
    <Card data-testid="offer">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{o.title}</p>
          <p className="text-xs text-gray-400 mt-0.5">{o.merchant} · from {o.source.name}{paid ? ' · Affiliate link' : ''}</p>
        </div>
        {o.pctOff ? <span className="shrink-0 rounded-lg bg-emerald-500/15 text-emerald-400 text-xs font-bold px-2 py-1">{o.pctOff}% off</span> : null}
      </div>
      {o.priceCents != null && (
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-xl font-bold">{formatMoney(o.priceCents, '$')}</span>
          {o.listPriceCents != null && <span className="text-sm text-gray-500 line-through">{formatMoney(o.listPriceCents, '$')}</span>}
          <span className="text-[11px] text-gray-500">Price checked {when(o.priceCheckedAt)}</span>
        </div>
      )}
      {o.code && (
        <button
          onClick={() => navigator.clipboard?.writeText(o.code).then(() => setCopied(true)).catch(() => {})}
          className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-amber-400/60 px-3 py-1.5 text-sm font-mono"
        >
          {o.code} <Copy className="w-3.5 h-3.5" /> <span className="font-sans text-xs text-gray-400">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      )}
      {o.expiresAt && <p className="mt-2 text-xs text-amber-400 flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> Ends {when(o.expiresAt)}</p>}
      {href && (
        <a href={href} target="_blank" rel="sponsored noopener noreferrer" className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-teal-500 py-2 text-sm font-semibold text-white">
          View deal <ExternalLink className="w-4 h-4" />
        </a>
      )}
    </Card>
  );
}

function PropertyDeals() {
  const links = [
    { label: 'Find a home', text: 'Browse homes for rent posted by owners, with photos.', icon: Building2, to: '/locationinsights?tab=rentals', tint: 'indigo' },
    { label: 'Post a rental', text: 'List your place for free.', icon: Camera, to: '/locationinsights?tab=rentals&post=1', tint: 'pink' },
    { label: 'What can we afford?', text: 'See which rent fits your budget.', icon: Scale, to: '/locationinsights?tab=rentals', tint: 'emerald' },
  ];
  return (
    <div className="space-y-2" data-testid="property-links">
      <p className="text-sm text-gray-400 px-1">Property deals come from the Find a home board, so every listing lives in one place.</p>
      {links.map((l) => (
        <Link key={l.label} to={l.to} className="flex items-center gap-3 rounded-2xl bg-card border border-line p-3">
          <IconTile icon={l.icon} tint={l.tint} size={38} />
          <div className="flex-1 min-w-0">
            <p className="font-medium">{l.label}</p>
            <p className="text-xs text-gray-400">{l.text}</p>
          </div>
          <ChevronRight className="w-5 h-5 text-gray-500" />
        </Link>
      ))}
    </div>
  );
}

function About() {
  return (
    <div className="px-4 space-y-3" data-testid="market-about">
      <Card className="space-y-2 text-sm text-gray-300">
        <p className="font-semibold text-white">How Family Market works</p>
        <p>Every deal comes from a named source, such as a store or an affiliate network, and shows the time its price was checked.</p>
        <p>Prices older than 24 hours are hidden, and deals disappear when they end. We never invent prices, discounts or coupon codes.</p>
        <p>Some links are affiliate links. If you buy through one, the store may pay Family Budget a small commission. You pay the same price.</p>
        <p>As an Amazon Associate, Family Budget would earn from qualifying purchases once its Amazon account is active.</p>
        <p>Family Market does not see your budget, bank accounts or family data. Opening a deal takes you to the store's own site.</p>
      </Card>
    </div>
  );
}

function CategoryView({ cat }) {
  const [state, setState] = useState({ loading: true, offers: [], configured: false, failed: 0 });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    loadOffers({ category: cat.id }).then((r) => alive && setState({ loading: false, ...r })).catch(() => alive && setState({ loading: false, offers: [], configured: false, failed: 1 }));
    return () => { alive = false; };
  }, [cat.id]);

  if (cat.id === 'property') return <div className="px-4"><PropertyDeals /></div>;
  return (
    <div className="px-4 space-y-3">
      <Disclosure compact />
      {state.loading ? (
        <p className="text-sm text-gray-400 text-center py-8">Loading…</p>
      ) : state.offers.length ? (
        state.offers.map((o) => <OfferCard key={o.id} o={o} />)
      ) : (
        <Card data-testid="market-empty">
          <Empty
            icon={ICONS[cat.id]}
            title="No verified deals yet"
            text={state.failed
              ? "We couldn't reach our deal sources. Check your connection and try again."
              : `${cat.blurb} Deals will appear here once they come from a real, checked source. We never show made-up prices.`}
          />
        </Card>
      )}
    </div>
  );
}

export default function Market() {
  const [params] = useSearchParams();
  const c = params.get('c');
  if (c === 'about') return <div><PageHeader title="How deals work" subtitle="Family Market" /><About /></div>;
  const cat = categoryById(c);
  if (cat) return <div><PageHeader title={cat.label} subtitle="Family Market" /><CategoryView cat={cat} /></div>;

  return (
    <div>
      <PageHeader title="Family Market" subtitle="Deals, coupons and rewards" />
      <div className="px-4 space-y-4">
        <Disclosure compact />
        <div className="grid grid-cols-3 gap-2" data-testid="market-categories">
          {CATEGORIES.map((k) => (
            <Link key={k.id} to={`/market?c=${k.id}`} className="flex flex-col items-start gap-2 rounded-2xl bg-card border border-line p-3 active:scale-[.98] transition">
              <IconTile icon={ICONS[k.id]} tint={k.tint} size={34} radius="rounded-lg" />
              <span className="text-[13px] font-medium leading-tight text-gray-100">{k.short}</span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
