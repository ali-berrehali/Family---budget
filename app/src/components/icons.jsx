// One icon language for the whole app: line icons (lucide) inside soft, tinted rounded tiles.
import React from 'react';
import {
  ShoppingCart, Fuel, Baby, ShoppingBag, Receipt, Wallet, Home, Zap, Smartphone, Wifi, Car, ShieldCheck, Tv, Droplets,
  Dumbbell, GraduationCap, HeartPulse, CreditCard, Music, Flame, Trash2, Landmark,
} from 'lucide-react';

// Tints: [icon color, tile background]. Background works on dark and light themes.
export const TINTS = {
  teal: ['#2dd4bf', 'rgba(45,212,191,.14)'],
  emerald: ['#34d399', 'rgba(52,211,153,.14)'],
  amber: ['#fbbf24', 'rgba(251,191,36,.14)'],
  orange: ['#fb923c', 'rgba(251,146,60,.14)'],
  rose: ['#fb7185', 'rgba(251,113,133,.14)'],
  pink: ['#f472b6', 'rgba(244,114,182,.14)'],
  violet: ['#a78bfa', 'rgba(167,139,250,.16)'],
  indigo: ['#818cf8', 'rgba(129,140,248,.16)'],
  sky: ['#38bdf8', 'rgba(56,189,248,.14)'],
  blue: ['#60a5fa', 'rgba(96,165,250,.14)'],
  lime: ['#a3e635', 'rgba(163,230,53,.14)'],
  slate: ['#94a3b8', 'rgba(148,163,184,.14)'],
};

export function IconTile({ icon: Icon, tint = 'teal', size = 40, radius = 'rounded-xl', className = '' }) {
  const [fg, bg] = TINTS[tint] || TINTS.teal;
  return (
    <span className={`icon-tile ${radius} flex items-center justify-center shrink-0 ${className}`} style={{ width: size, height: size, background: bg }} aria-hidden="true">
      <Icon style={{ color: fg, width: size * 0.5, height: size * 0.5 }} strokeWidth={2} />
    </span>
  );
}

export const CATEGORY_ICONS = {
  groceries: { icon: ShoppingCart, tint: 'emerald' },
  gas: { icon: Fuel, tint: 'amber' },
  kids: { icon: Baby, tint: 'pink' },
  bills: { icon: Receipt, tint: 'sky' },
  other: { icon: ShoppingBag, tint: 'violet' },
  income: { icon: Wallet, tint: 'teal' },
};

export function CategoryIcon({ id, size = 36 }) {
  const c = CATEGORY_ICONS[id] || CATEGORY_ICONS.other;
  return <IconTile icon={c.icon} tint={c.tint} size={size} />;
}

// Small inline icon for chips and labels.
export function CategoryGlyph({ id, className = 'w-4 h-4' }) {
  const c = CATEGORY_ICONS[id] || CATEGORY_ICONS.other;
  return <c.icon className={className} style={{ color: TINTS[c.tint][0] }} aria-hidden="true" />;
}

// A recognizable icon for a bill from its name.
const BILL_RULES = [
  [/rent|mortgage|hoa|apartment|lease/i, Home, 'indigo'],
  [/electric|power|energy|edison|duke|pg&e|coned/i, Zap, 'amber'],
  [/gas bill|natural gas|heating|propane/i, Flame, 'orange'],
  [/water|sewer/i, Droplets, 'sky'],
  [/trash|waste|garbage/i, Trash2, 'slate'],
  [/phone|mobile|verizon|t-mobile|at&t|cricket|mint/i, Smartphone, 'blue'],
  [/internet|wifi|comcast|xfinity|spectrum|fios|cable/i, Wifi, 'violet'],
  [/insurance|geico|progressive|allstate|state farm/i, ShieldCheck, 'emerald'],
  [/car|auto|vehicle|toyota|honda|ford/i, Car, 'rose'],
  [/netflix|hulu|disney|hbo|max|prime video|youtube|paramount|peacock|tv/i, Tv, 'rose'],
  [/spotify|music|pandora|sirius/i, Music, 'lime'],
  [/gym|fitness|planet|peloton/i, Dumbbell, 'orange'],
  [/school|tuition|student|daycare|childcare/i, GraduationCap, 'pink'],
  [/health|medical|doctor|dental|pharmacy/i, HeartPulse, 'rose'],
  [/card|credit|loan|amex|visa|discover/i, CreditCard, 'slate'],
  [/bank|savings|transfer/i, Landmark, 'teal'],
];

export function billIcon(name = '') {
  for (const [re, icon, tint] of BILL_RULES) if (re.test(name)) return { icon, tint };
  return { icon: Receipt, tint: 'sky' };
}

export function BillIcon({ name, size = 40 }) {
  const b = billIcon(name);
  return <IconTile icon={b.icon} tint={b.tint} size={size} />;
}
