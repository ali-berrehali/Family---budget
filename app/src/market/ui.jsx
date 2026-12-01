// Shared Family Market UI: header (language toggle + location), search bar, offer cards,
// skeletons, disclosure and section previews. All Market pages use these so the design stays
// consistent and every screen gets loading / empty / error states for free.
// Uses the app's existing primitives (Card, PageHeader, Empty, Button, Chip, Sheet, IconTile)
// and tokens (bg-card, border-line, text-accent) — Market adapts to the phone's chosen design.
import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Globe, MapPin, Search, Heart, Copy, Clock, ExternalLink, Info, ChevronRight, RefreshCw, WifiOff,
  Tv, CookingPot, Laptop, Armchair, Baby, Sparkles, Shirt, Dumbbell, Plane, Building2, Store,
  ShoppingBag, FlaskConical, BadgeCheck, Check, Ticket, Gift, Share2,
} from 'lucide-react';
import { PageHeader, Card, Empty, Button, Chip, Sheet, SectionTitle } from '@/components/ui';
import { IconTile } from '@/components/icons';
import { formatMoney } from '@/components/domain/money';
import { getPrefs, setPrefs, usePrefs } from '@/device/prefs';
import { AFFILIATE, LOCATIONS, locationByCountry } from './config';
import { marketLang, marketDir, t as translate } from './i18n';
import { earnsCommission, outboundUrl } from './offers';
import { networkById, networkForUrl, tagForNetwork, validTag, validAmazonTag } from './affiliate';
import { hotDeals, rankOffers } from './engine';
import { couponStatus, isExpiringSoon, copyCouponCode, expiringFavorites } from './coupons';
import { rewardProgress, isRewardExpiringSoon } from './rewards';
import { useMarketOffers, useUsedCoupons, useClaimedRewards } from './data';
import { isFavorite, toggleFavorite, useFavorites } from './favorites';
import { dealLink, previewDealLink, shareOffer } from './share';

// Per-screen hook: translated strings + document direction while on a Market screen.
// Restores the previous dir/lang when the screen unmounts (leaving Market).
export function useMarketScreen() {
  const prefs = usePrefs();
  const lang = marketLang(prefs);
  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);
  useEffect(() => {
    const root = document.documentElement;
    const prevDir = root.getAttribute('dir') || 'ltr';
    const prevLang = root.getAttribute('lang') || 'en';
    root.setAttribute('dir', marketDir(lang));
    root.setAttribute('lang', lang);
    return () => {
      root.setAttribute('dir', prevDir);
      root.setAttribute('lang', prevLang);
    };
  }, [lang]);
  return {
    lang,
    t,
    setLang: (l) => setPrefs({ marketLang: l }),
    location: prefs.marketLocation || { country: 'US', currency: 'USD' },
    setLocation: (loc) => setPrefs({ marketLocation: loc }),
  };
}

export function DemoBadge({ t }) {
  return <span data-testid="demo-badge" className="mk-demo-badge"><FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />{t('preview.badge')}</span>;
}

export function Disclosure({ t, compact }) {
  return (
    <div data-testid="market-disclosure" className="flex gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-xs text-gray-400">
      <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <p>
        {t('disclosure.text')}
        {compact ? <> <Link to="/market?c=about" className="text-accent">{t('disclosure.how')}</Link></> : null}
      </p>
    </div>
  );
}

// Amazon Associates disclosure (Phase 5). Shown next to every Amazon link — on Amazon
// cards, Amazon deal details, the Amazon section and the home Amazon preview — whenever
// that screen actually shows an Amazon link. The text adapts: with a tag configured it
// says a commission may be earned; without one it says plainly that no commission is
// earned yet. Plain readable text, no Amazon link without a disclosure near it.
export function AmazonDisclosure({ t }) {
  const tagged = validAmazonTag(AFFILIATE.amazonTag);
  return (
    <div data-testid="amazon-disclosure" className="flex gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-xs text-gray-400">
      <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <p>{tagged ? t('amazon.disclosure') : t('amazon.noTag')}</p>
    </div>
  );
}

// Generic affiliate disclosure (Phase 6): the same promise as AmazonDisclosure, for any
// registered network, naming the network. Amazon keeps its Phase 5 wording (and
// data-testid) through AmazonDisclosure above; other networks get the generic text with
// the network name. A network with no tag configured says plainly that no commission is
// earned yet. Returns nothing for an unknown network id.
export function AffiliateDisclosure({ t, networkId }) {
  const network = networkById(networkId);
  if (!network) return null;
  if (network.id === 'amazon') return <AmazonDisclosure t={t} />;
  const tagged = validTag(tagForNetwork(network, AFFILIATE), network);
  return (
    <div data-testid="affiliate-disclosure" className="flex gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-xs text-gray-400">
      <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <p>{tagged ? t('affiliate.disclosure', { network: network.name }) : t('affiliate.noTag', { network: network.name })}</p>
    </div>
  );
}

// Disclosure for a list of shown offers (Phase 6): the single network they belong to,
// or the general disclosure when they span several networks. Nothing when no offer
// links to a registered network — so a screen with no affiliate links shows no
// affiliate disclosure at all.
export function AffiliateDisclosureForOffers({ offers, t }) {
  const networks = [...new Set((offers || []).map((o) => networkForUrl(o.url)?.id).filter(Boolean))];
  if (!networks.length) return null;
  if (networks.length === 1) return <AffiliateDisclosure t={t} networkId={networks[0]} />;
  return <AffiliateGeneralDisclosure t={t} />;
}

// General affiliate disclosure (Phase 6): shown on the Market home page. It states the
// affiliate relationship in general terms, without naming a network — the per-network
// disclosure next to each link names the network itself.
export function AffiliateGeneralDisclosure({ t }) {
  return (
    <div data-testid="affiliate-disclosure-general" className="flex gap-2 rounded-xl border border-line bg-card px-3 py-2.5 text-xs text-gray-400">
      <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
      <p>{t('affiliate.general')}</p>
    </div>
  );
}

// Local placeholder art: CSS gradient + category icon. Zero network requests, no external images.
const PC_ICONS = {
  electronics: Tv, 'home-kitchen': CookingPot, computers: Laptop, furniture: Armchair,
  'baby-kids': Baby, beauty: Sparkles, fashion: Shirt, sports: Dumbbell, travel: Plane,
  'real-estate': Building2,
};
export function ProductArt({ productCategory, className = 'h-24' }) {
  const Icon = PC_ICONS[productCategory] || ShoppingBag;
  return (
    <div className={`mk-product-art ${className}`} role="img" aria-label="Product image placeholder">
      <Icon className="w-10 h-10" aria-hidden="true" />
    </div>
  );
}

const when = (iso, lang) => new Date(iso).toLocaleString(lang === 'ar' ? 'ar' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// ---------- Coupons (Phase 4) ----------
// Verification badge. "Verified" is shown ONLY when the source confirmed the code works
// AND that confirmation is fresh (< 24h) — couponStatus() enforces both conditions, so
// this component never has to decide on its own. An unverified coupon is labelled as such,
// never badged as verified.
export function CouponStatusBadge({ o, t, lang }) {
  const status = couponStatus(o);
  const soon = isExpiringSoon(o);
  return (
    <span className="flex flex-wrap items-center gap-1.5" data-testid="coupon-status">
      {status === 'verified' ? (
        <span className="mk-badge-verified" data-testid="coupon-verified">
          <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" /> {t('coupons.verified')}
        </span>
      ) : (
        <span className="mk-badge-unverified" data-testid="coupon-unverified">
          {t('coupons.notVerified')}
        </span>
      )}
      {soon && (
        <span className="mk-badge-soon" data-testid="coupon-expiring-soon">
          <Clock className="w-3.5 h-3.5" aria-hidden="true" /> {t('coupons.expiresSoon')}
        </span>
      )}
      {status === 'verified' && o.verifiedAt && (
        <span className="text-[11px] text-gray-500">{t('coupons.verifiedText', { time: when(o.verifiedAt, lang) })}</span>
      )}
      {status === 'unverified' && <span className="text-[11px] text-gray-500">{t('coupons.notVerifiedText')}</span>}
    </span>
  );
}

// One-tap copy of the coupon code + "used" state + redemption instructions. Used by
// OfferCard and DealDetails so a coupon behaves the same everywhere. Copy feedback and
// expiry are announced to screen readers (role="status", aria-live polite).
export function CouponCodeBlock({ o, t, lang, showInstructions }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const { isUsed, markUsed } = useUsedCoupons();
  const used = isUsed(o.id);
  const onCopy = async () => {
    const ok = await copyCouponCode(o.code);
    setCopied(ok);
    setCopyFailed(!ok);
  };
  return (
    <div className="space-y-1.5">
      <CouponStatusBadge o={o} t={t} lang={lang} />
      <div className="flex items-center gap-2">
        <button
          onClick={onCopy}
          className="flex items-center gap-2 rounded-lg border border-dashed border-amber-400/60 px-3 py-1.5 text-sm font-mono"
          aria-label={`${t('coupons.copy')} ${o.code}`}
          data-testid="coupon-copy"
        >
          <span className={used ? 'mk-coupon-used-code' : ''}>{o.code}</span>
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="font-sans text-xs text-gray-400">{copied ? t('coupons.copied') : t('coupons.copy')}</span>
        </button>
        {used ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400" data-testid="coupon-used">
            <Check className="w-3.5 h-3.5" aria-hidden="true" /> {t('coupons.used')}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => markUsed(o.id)}
            className="text-xs font-semibold text-gray-300 underline underline-offset-2"
            data-testid="coupon-mark-used"
          >
            {t('coupons.markUsed')}
          </button>
        )}
      </div>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? t('coupons.copied') : copyFailed ? t('coupons.copyFailed') : ''}
      </span>
      {copyFailed && <p className="text-xs text-amber-400">{t('coupons.copyFailed')}</p>}
      {used && <p className="text-xs text-gray-500">{t('coupons.usedNote')}</p>}
      {showInstructions && <p className="text-xs text-gray-400">{t('coupons.instructions', { merchant: o.merchant })}</p>}
    </div>
  );
}

// In-app expiry alert (Phase 4): saved (favorited) coupons ending within 48h, shown when
// the market opens. In-app only — no push infrastructure. Favorites are session-only
// (Phase 2), so this only ever lists coupons saved on this visit. Renders nothing when
// there is nothing expiring soon.
export function CouponExpiryAlert({ t, lang }) {
  const favIds = useFavorites();
  const { loading, offers } = useMarketOffers({});
  if (loading) return null;
  const expiring = expiringFavorites(offers, favIds);
  if (!expiring.length) return null;
  return (
    <Card data-testid="coupon-expiry-alert" className="border-amber-400/50">
      <div className="flex items-start gap-2">
        <Ticket className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm">{t('coupons.expiringAlert')}</p>
          <p className="text-xs text-gray-400">{t('coupons.expiringAlertText')}</p>
          <ul className="mt-2 space-y-1">
            {expiring.map((o) => (
              <li key={o.id} className="text-sm flex items-center justify-between gap-2">
                <Link to={`/market/deal/${o.id}`} className="min-w-0 truncate text-accent">{o.title}</Link>
                <span className="text-amber-400 whitespace-nowrap text-xs">
                  {t('deal.expires')} {new Date(o.expiresAt).toLocaleDateString(lang === 'ar' ? 'ar' : 'en-US', { month: 'short', day: 'numeric' })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

// ---------- Rewards (Phase 7) ----------
// The reward's value, in its own units: points are points, cashback is US dollars,
// bonus is bonus units (see app/src/market/rewards.js). Never a price, never invented.
export function rewardValueText(o, t) {
  if (o.rewardType === 'cashback') return `${formatMoney(o.rewardValue * 100, '$')} ${t('rewards.typeCashback')}`;
  if (o.rewardType === 'bonus') return `${o.rewardValue} ${t('rewards.typeBonus')}`;
  return `${o.rewardValue} ${t('rewards.points')}`;
}

export function RewardTypeBadge({ o, t }) {
  const label = o.rewardType === 'cashback' ? t('rewards.typeCashback') : o.rewardType === 'bonus' ? t('rewards.typeBonus') : t('rewards.typePoints');
  return (
    <span className="mk-badge-gold" data-testid="reward-type">
      <Gift className="w-3.5 h-3.5" aria-hidden="true" /> {label}
    </span>
  );
}

// Progress bar — rendered ONLY when the source provided a real { current, target } pair.
// rewardProgress() returns null otherwise, and this component then renders nothing: no
// bar, no percentage, no invented progress. The bar is a real progressbar for screen
// readers (aria-valuenow), with the "40 of 100 points" text next to it.
export function RewardProgress({ o, t }) {
  const p = rewardProgress(o);
  if (!p) return null;
  const isCash = o.rewardType === 'cashback';
  const cur = isCash ? formatMoney(p.current * 100, '$') : p.current;
  const tgt = isCash ? formatMoney(p.target * 100, '$') : p.target;
  const unit = isCash ? '' : o.rewardType === 'bonus' ? ` ${t('rewards.typeBonus')}` : ` ${t('rewards.points')}`;
  return (
    <div data-testid="reward-progress">
      <div
        className="mk-progress"
        role="progressbar"
        aria-valuenow={p.pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${t('rewards.progressOf', { current: cur, target: tgt })}${unit}`}
      >
        <div className="mk-progress-fill" style={{ width: `${p.pct}%` }} />
      </div>
      <p className="text-xs text-gray-400 mt-1">{t('rewards.progressOf', { current: cur, target: tgt })}{unit}</p>
    </div>
  );
}

// Claim a reward: one tap marks it claimed on this phone AND opens the redemption
// instructions (copy the code if there is one, visit the store, follow the merchant's
// steps). Undo removes the claimed mark. Claim state is announced to screen readers
// (role="status", aria-live polite). The claim is per-phone only — redeeming happens
// at the merchant, never in this app.
export function RewardClaimBlock({ o, t, lang, showInstructions }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const { isClaimed, markClaimed, unmarkClaimed } = useClaimedRewards();
  const claimed = isClaimed(o.id);
  const soon = isRewardExpiringSoon(o);
  const onCopy = async () => {
    const ok = await copyCouponCode(o.code);
    setCopied(ok);
    setCopyFailed(!ok);
  };
  return (
    <div className="space-y-1.5">
      <span className="flex flex-wrap items-center gap-1.5" data-testid="reward-status">
        <RewardTypeBadge o={o} t={t} />
        {soon && (
          <span className="mk-badge-soon" data-testid="reward-expiring-soon">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" /> {t('rewards.expiresSoon')}
          </span>
        )}
        {claimed && (
          <span className="mk-badge-claimed" data-testid="reward-claimed">
            <Check className="w-3.5 h-3.5" aria-hidden="true" /> {t('rewards.claimed')}
          </span>
        )}
      </span>
      <RewardProgress o={o} t={t} />
      {claimed ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-400">{t('rewards.claimedNote')}</span>
          <button
            type="button"
            onClick={() => unmarkClaimed(o.id)}
            className="text-xs font-semibold text-gray-300 underline underline-offset-2"
            data-testid="reward-unclaim"
          >
            {t('rewards.unclaim')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => markClaimed(o.id)}
          className="flex items-center gap-1.5 rounded-lg bg-teal-500 px-3 py-1.5 text-sm font-semibold text-white"
          data-testid="reward-claim"
        >
          <Gift className="w-4 h-4" aria-hidden="true" /> {t('rewards.claim')}
        </button>
      )}
      {claimed && o.code && (
        <button
          onClick={onCopy}
          className="flex items-center gap-2 rounded-lg border border-dashed border-amber-400/60 px-3 py-1.5 text-sm font-mono"
          aria-label={`${t('coupons.copy')} ${o.code}`}
          data-testid="reward-copy"
        >
          <span>{o.code}</span>
          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="font-sans text-xs text-gray-400">{copied ? t('coupons.copied') : t('coupons.copy')}</span>
        </button>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {claimed ? t('rewards.claimed') : copyFailed ? t('coupons.copyFailed') : ''}
      </span>
      {copyFailed && <p className="text-xs text-amber-400">{t('coupons.copyFailed')}</p>}
      {claimed && showInstructions && <p className="text-xs text-gray-400">{t('rewards.instructions', { merchant: o.merchant })}</p>}
    </div>
  );
}

// ---------- Merchants (Phase 8) ----------
// Verified badge. "Verified" is shown ONLY when a configured source confirmed the
// merchant AND that confirmation is fresh (< 24h) — merchants.js enforces both
// conditions, so this component never has to decide on its own. An unverified merchant
// is labelled as such, never badged as verified.
export function MerchantVerifiedBadge({ m, t, lang }) {
  if (!m.verified) {
    return (
      <span className="mk-badge-unverified" data-testid="merchant-unverified">
        {t('merchants.notVerified')}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="mk-badge-verified" data-testid="merchant-verified">
        <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" /> {t('merchants.verified')}
      </span>
      {m.verifiedAt && (
        <span className="text-[11px] text-gray-500">{t('merchants.verifiedText', { time: when(m.verifiedAt, lang) })}</span>
      )}
    </span>
  );
}

// One merchant in the directory: name, live offer count, categories, website (derived
// from the merchant's own offer URLs — never invented) and verification badge. The
// whole card links to the merchant page (or `to`, for the preview route). Demo entries
// carry the demo badge.
export function MerchantCard({ m, t, lang, to }) {
  return (
    <Card data-testid="merchant" className="mk-card mk-fade-up">
      <Link to={to || `/market/merchant/${encodeURIComponent(m.merchant)}`} className="flex items-start gap-3" aria-label={m.merchant}>
        <IconTile icon={Store} tint="sky" size={38} />
        <div className="flex-1 min-w-0">
          <p className="font-semibold leading-snug">{m.merchant}</p>
          <p className="text-xs text-gray-400 mt-0.5">
            {t('merchants.offers', { count: m.offerCount })}
            {m.categories.length ? ` · ${m.categories.map((c) => t(`section.${c}`)).join(' · ')}` : ''}
          </p>
          {m.website && <p className="text-xs text-gray-500 mt-0.5 truncate">{m.website}</p>}
        </div>
        <ChevronRight className="w-5 h-5 text-gray-500 shrink-0" aria-hidden="true" />
      </Link>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <MerchantVerifiedBadge m={m} t={t} lang={lang} />
        {m.demo ? <DemoBadge t={t} /> : null}
      </div>
    </Card>
  );
}

export function OfferCard({ o, t, lang }) {
  useFavorites(); // re-render this card when favorites change
  const href = outboundUrl(o, AFFILIATE);
  const paid = earnsCommission(o, AFFILIATE);
  const fav = isFavorite(o.id);
  const network = networkForUrl(o.url);
  return (
    <Card data-testid="offer" className="mk-card mk-fade-up">
      <ProductArt productCategory={o.productCategory} />
      <div className="flex items-start justify-between gap-2 mt-3">
        <div className="min-w-0">
          <p className="font-semibold leading-snug">{o.title}</p>
          <p className="text-xs text-gray-400 mt-0.5">{o.merchant} · {t('deal.source')}: {o.source.name}{paid ? ' · Affiliate link' : ''}</p>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {o.pctOff ? <span className="mk-badge-gold">{o.pctOff}% {t('deal.off')}</span> : null}
          <button
            type="button"
            onClick={() => toggleFavorite(o.id)}
            className="w-9 h-9 rounded-full bg-primary border border-line flex items-center justify-center"
            aria-label={fav ? t('favorites.saved') : t('favorites.save')}
            aria-pressed={fav}
          >
            <Heart className={`w-4 h-4 ${fav ? 'text-rose-400 fill-rose-400' : 'text-gray-400'}`} aria-hidden="true" />
          </button>
        </div>
      </div>
      {o.demo ? <div className="mt-2"><DemoBadge t={t} /></div> : null}
      {o.category === 'property' && o.area && (
        <p className="mt-2 text-xs text-gray-400 flex items-center gap-1" data-testid="property-area">
          <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> {t('property.area')}: {o.area}
        </p>
      )}
      {o.priceCents != null && (
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-xl font-bold mk-price">{formatMoney(o.priceCents, '$')}</span>
          {o.listPriceCents != null && <span className="text-sm text-gray-500 line-through">{formatMoney(o.listPriceCents, '$')}</span>}
          <span className="text-[11px] text-gray-500">{t('deal.checked')} {when(o.priceCheckedAt, lang)}</span>
        </div>
      )}
      {o.category === 'rewards' && (
        <p className="mt-2 text-xl font-bold mk-price" data-testid="reward-value">{rewardValueText(o, t)}</p>
      )}
      {o.category === 'rewards' && (
        <div className="mt-2"><RewardClaimBlock o={o} t={t} lang={lang} /></div>
      )}
      {o.category === 'coupons' && o.code && (
        <div className="mt-2"><CouponCodeBlock o={o} t={t} lang={lang} /></div>
      )}
      {o.expiresAt && <p className="mt-2 text-xs text-amber-400 flex items-center gap-1"><Clock className="w-3.5 h-3.5" aria-hidden="true" /> {t('deal.expires')} {when(o.expiresAt, lang)}</p>}
      {href && (
        <a href={href} target="_blank" rel="sponsored noopener noreferrer" aria-label={t('deal.visitStoreLabel', { merchant: o.merchant })} className="mt-3 flex items-center justify-center gap-1.5 rounded-lg bg-teal-500 py-2 text-sm font-semibold text-white">
          {t('deal.visitStore')} <ExternalLink className="w-4 h-4" aria-hidden="true" />
        </a>
      )}
      {network && <div className="mt-2"><AffiliateDisclosure t={t} networkId={network.id} /></div>}
    </Card>
  );
}

// Share an offer (Phase 10): Web Share API when present, copy-link fallback when
// absent. The shared link is the internal Market link only — no tracking, no new
// external previews. Demo offers share their preview link (their real deal link
// would open a "not available" page). The result is shown on the button and
// announced to screen readers (role="status", aria-live polite).
export function ShareOfferButton({ o, t }) {
  const [state, setState] = useState('idle'); // idle | shared | copied | failed
  const url = o.demo ? previewDealLink(o.id) : dealLink(o.id);
  const onShare = async () => {
    setState(await shareOffer({ title: o.title, text: o.title, url }));
  };
  const label =
    state === 'shared' ? t('share.shared') :
    state === 'copied' ? t('share.copied') :
    state === 'failed' ? t('share.failed') : t('share.share');
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={onShare}
        className="flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-gray-100"
        aria-label={t('share.share')}
        data-testid="market-share"
      >
        <Share2 className="w-4 h-4" aria-hidden="true" />
        {label}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {state === 'idle' ? '' : label}
      </span>
    </span>
  );
}

// Full deal details: image area, prices, coupon, expiration, merchant, disclosure, Visit Store.
export function DealDetails({ o, t, lang }) {
  useFavorites();
  const href = outboundUrl(o, AFFILIATE);
  const paid = earnsCommission(o, AFFILIATE);
  const fav = isFavorite(o.id);
  const network = networkForUrl(o.url);
  return (
    <div className="px-4 space-y-3" data-testid="market-deal">
      <ProductArt productCategory={o.productCategory} className="h-44" />
      <Card className="mk-card space-y-3">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-lg font-bold leading-snug">{o.title}</h2>
          <button
            type="button"
            onClick={() => toggleFavorite(o.id)}
            className="w-10 h-10 rounded-full bg-primary border border-line flex items-center justify-center shrink-0"
            aria-label={fav ? t('favorites.saved') : t('favorites.save')}
            aria-pressed={fav}
          >
            <Heart className={`w-5 h-5 ${fav ? 'text-rose-400 fill-rose-400' : 'text-gray-400'}`} aria-hidden="true" />
          </button>
        </div>
        {o.demo ? <DemoBadge t={t} /> : null}
        <p className="text-sm text-gray-400">{t('deal.merchant')}: {o.merchant} · {t('deal.source')}: {o.source.name}{paid ? ' · Affiliate link' : ''}</p>
        <ShareOfferButton o={o} t={t} />
        {o.category === 'property' && o.area && (
          <p className="text-sm text-gray-400 flex items-center gap-1.5" data-testid="property-area">
            <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('property.area')}: {o.area}
          </p>
        )}
        {o.priceCents != null && (
          <div className="flex items-baseline gap-3">
            <span className="text-3xl font-bold mk-price">{formatMoney(o.priceCents, '$')}</span>
            {o.listPriceCents != null && (
              <span className="text-base text-gray-500 line-through">{t('deal.originalPrice')} {formatMoney(o.listPriceCents, '$')}</span>
            )}
            {o.pctOff ? <span className="mk-badge-gold">{o.pctOff}% {t('deal.off')}</span> : null}
          </div>
        )}
        {o.priceCheckedAt && <p className="text-xs text-gray-500">{t('deal.checked')} {when(o.priceCheckedAt, lang)}</p>}
        {o.category === 'rewards' && (
          <div className="space-y-1.5">
            <p className="text-3xl font-bold mk-price" data-testid="reward-value">{rewardValueText(o, t)}</p>
            <RewardClaimBlock o={o} t={t} lang={lang} showInstructions />
          </div>
        )}
        {o.category === 'coupons' && o.code && (
          <div className="space-y-1.5">
            <p className="text-sm text-gray-400">{t('deal.couponCode')}</p>
            <CouponCodeBlock o={o} t={t} lang={lang} showInstructions />
          </div>
        )}
        {o.expiresAt && <p className="text-sm text-amber-400 flex items-center gap-1.5"><Clock className="w-4 h-4" aria-hidden="true" /> {t('deal.expires')} {when(o.expiresAt, lang)}</p>}
        <Disclosure t={t} />
        {href && (
          <a href={href} target="_blank" rel="sponsored noopener noreferrer" aria-label={t('deal.visitStoreLabel', { merchant: o.merchant })} className="flex items-center justify-center gap-1.5 rounded-xl bg-teal-500 py-3 text-base font-semibold text-white">
            {t('deal.visitStore')} <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </a>
        )}
        {network && <AffiliateDisclosure t={t} networkId={network.id} />}
      </Card>
    </div>
  );
}

export function OfferSkeleton() {
  return (
    <Card data-testid="market-loading" className="mk-card" aria-hidden="true">
      <div className="mk-skeleton h-24" />
      <div className="mk-skeleton h-4 mt-3 w-3/4" />
      <div className="mk-skeleton h-3 mt-2 w-1/2" />
      <div className="mk-skeleton h-8 mt-3" />
    </Card>
  );
}

export function OfferSkeletonList({ count = 3 }) {
  return <div className="space-y-3">{Array.from({ length: count }, (_, i) => <OfferSkeleton key={i} />)}</div>;
}

// Status row for a Market screen (Phase 3 engine): manual refresh + last-checked time +
// offline / error / stale note. The note lives in a role="status" region (aria-live polite)
// so screen readers announce updates. One row per screen, never per section; `compact`
// renders nothing while everything is fine (used inside home sections).
export function MarketStatus({ status, lastCheckedAt, refreshing, onRefresh, t, lang, compact }) {
  const when = (iso) => (iso ? new Date(iso).toLocaleString(lang === 'ar' ? 'ar' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
  const note =
    refreshing ? t('engine.refreshing') :
    status === 'offline' ? (lastCheckedAt ? t('engine.offlineText', { time: when(lastCheckedAt) }) : t('engine.offlineEmpty')) :
    status === 'error' ? t('states.error') :
    status === 'stale' ? t('engine.staleNote') :
    lastCheckedAt ? t('engine.lastChecked', { time: when(lastCheckedAt) }) : '';
  if (compact && !refreshing && status !== 'offline' && status !== 'error' && status !== 'stale') return null;
  return (
    <div className="mk-status" data-testid="market-status">
      <button
        type="button"
        onClick={onRefresh}
        className="flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-sm shrink-0"
        aria-label={t('engine.refresh')}
        data-testid="market-refresh"
      >
        <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
        {t('engine.refresh')}
      </button>
      <span role="status" aria-live="polite" className="text-xs text-gray-400 min-w-0">
        {status === 'offline' ? <WifiOff className="w-3.5 h-3.5 inline-block me-1" aria-hidden="true" /> : null}
        {note}
      </span>
    </div>
  );
}

// Honest empty state for a section with no configured source (or a failed source + retry).
export function MarketEmpty({ icon, title, text, failed, offline, onRetry, t }) {
  if (offline) {
    return (
      <Card data-testid="market-offline">
        <Empty icon={icon} title={t('engine.offline')} text={t('engine.offlineEmpty')} action={<Button variant="soft" onClick={onRetry}>{t('states.retry')}</Button>} />
      </Card>
    );
  }
  if (failed) {
    return (
      <Card data-testid="market-error">
        <Empty icon={icon} title={t('states.error')} text="" action={<Button variant="soft" onClick={onRetry}>{t('states.retry')}</Button>} />
      </Card>
    );
  }
  return (
    <Card data-testid="market-empty">
      <Empty icon={icon} title={title || t('states.empty')} text={text || t('states.emptySection')} />
    </Card>
  );
}

// One home section: title + up to 3 offers (or skeleton / honest empty state) + See all link.
// sort: 'ranked' (engine order: biggest discount, freshest check, ending soonest) or 'hot'
// (verified discounts of at least 20%, same order). reloadKey lets the home refresh all
// sections at once; the local tick retries just this section.
export function SectionPreview({ categoryId, title, icon: Icon, t, lang, to, limit = 3, sort = 'ranked', reloadKey = 0 }) {
  const [tick, setTick] = useState(0);
  const { loading, offers, failed, status, lastCheckedAt, refreshing, refresh } = useMarketOffers({ category: categoryId, reload: tick + reloadKey });
  const shown = sort === 'hot' ? hotDeals(offers, limit) : rankOffers(offers).slice(0, limit);
  return (
    <section aria-label={title}>
      <SectionTitle action={<Link to={to} className="text-sm text-accent flex items-center gap-0.5">{t('market.seeAll')} <ChevronRight className="w-4 h-4" aria-hidden="true" /></Link>}>{title}</SectionTitle>
      <MarketStatus status={status} lastCheckedAt={lastCheckedAt} refreshing={refreshing} onRefresh={refresh} t={t} lang={lang} compact />
      {loading ? (
        <OfferSkeletonList count={2} />
      ) : offers.length ? (
        <div className="space-y-3">
          {shown.map((o) => <OfferCard key={o.id} o={o} t={t} lang={lang} />)}
          {categoryId === 'amazon' && <AmazonDisclosure t={t} />}
        </div>
      ) : (
        <MarketEmpty icon={Icon} t={t} failed={failed > 0} offline={status === 'offline'} onRetry={() => setTick((x) => x + 1)} />
      )}
    </section>
  );
}

// "Market" section on the app Home (Phase 10): the engine's top live deals,
// surfaced here only, with a "See all" link to #/market. The honest empty state
// comes from SectionPreview — with no sources configured it shows no offers, never
// fake ones. The section follows the Market language the user chose (default
// English, the same as the rest of Home); useMarketScreen sets the document
// direction from that preference while Home is shown, exactly as on Market screens.
export function HomeMarketSection() {
  const { lang, t } = useMarketScreen();
  return (
    <div data-testid="home-market">
      <SectionPreview categoryId="deals" title={t('integration.homeSection')} icon={ShoppingBag} t={t} lang={lang} to="/market" limit={3} />
    </div>
  );
}

export function MarketSearchBar({ t, initial = '', onSubmit }) {
  const [q, setQ] = useState(initial);
  const navigate = useNavigate();
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (onSubmit) onSubmit(q);
        else navigate(`/market/search?q=${encodeURIComponent(q.trim())}`);
      }}
      className="flex items-center gap-2 rounded-xl bg-card border border-line px-3 py-2.5"
    >
      <Search className="w-5 h-5 text-gray-400 shrink-0" aria-hidden="true" />
      <label htmlFor="market-search" className="sr-only">{t('market.search')}</label>
      <input
        id="market-search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('market.searchPlaceholder')}
        className="flex-1 min-w-0 bg-transparent text-white placeholder-gray-500 focus:outline-none"
        autoComplete="off"
      />
    </form>
  );
}

export function LocationSheet({ open, onClose, t, location, setLocation }) {
  return (
    <Sheet open={open} onClose={onClose} title={t('market.location')}>
      <div className="space-y-2" data-testid="market-location-sheet">
        {LOCATIONS.map((l) => {
          const active = location.country === l.country;
          return (
            <button
              key={l.country}
              type="button"
              onClick={() => { setLocation({ country: l.country, currency: l.currency }); onClose(); }}
              className={`w-full flex items-center justify-between rounded-xl border px-3 py-3 text-start ${active ? 'border-accent bg-accent/10' : 'border-line bg-primary'}`}
              aria-pressed={active}
            >
              <span>
                <span className="block font-medium">{l.label} ({l.country})</span>
                <span className="block text-xs text-gray-400">{t('market.currency')}: {l.currency}</span>
              </span>
              {active ? <span className="text-accent text-sm font-bold">✓</span> : null}
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

// Market header: back button + title + language toggle + location button.
export function MarketHeader({ title, subtitle, t, lang, setLang, location, onLocation }) {
  return (
    <PageHeader
      title={title}
      subtitle={subtitle}
      right={(
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onLocation}
            className="h-10 px-2.5 rounded-full bg-card border border-line flex items-center gap-1 text-sm"
            aria-label={t('market.location')}
            data-testid="market-location-button"
          >
            <MapPin className="w-4 h-4 text-gray-300" aria-hidden="true" />
            <span className="font-medium">{location.country}</span>
          </button>
          <button
            type="button"
            onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
            className="h-10 px-3 rounded-full bg-card border border-line flex items-center gap-1.5 text-sm font-semibold"
            aria-label={t('market.language')}
            data-testid="market-lang-toggle"
          >
            <Globe className="w-4 h-4 text-gray-300" aria-hidden="true" />
            {lang === 'ar' ? 'EN' : 'عربي'}
          </button>
        </div>
      )}
    />
  );
}

export function getMarketLocation() {
  const p = getPrefs();
  return p.marketLocation || { country: 'US', currency: 'USD' };
}

export { locationByCountry };
