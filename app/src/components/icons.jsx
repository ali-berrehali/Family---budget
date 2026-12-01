// One icon language for the whole app: raised, glossy 3D tiles with a bold white symbol.
// Clean Air (design "clean") flattens them via CSS: same component, flat soft wash tile
// with a thin line symbol in the tint color (see themes.css). No other design is affected.
import React from 'react';
import {
  ShoppingCart, Fuel, Baby, ShoppingBag, Receipt, Wallet, Home, Zap, Smartphone, Wifi, Car, ShieldCheck, Tv, Droplets,
  Dumbbell, GraduationCap, HeartPulse, CreditCard, Music, Flame, Trash2, Landmark,
} from 'lucide-react';

// Tints: [icon color, tile background] for flat uses, plus a 3D gradient [light top, deep bottom].
// The 3D tiles are saturated with a white symbol, so they read the same on every design, light or dark.
export const TINTS = {
  teal: ['#2dd4bf', 'rgba(45,212,191,.14)', '#5eead4', '#0f766e'],
  emerald: ['#34d399', 'rgba(52,211,153,.14)', '#6ee7b7', '#047857'],
  amber: ['#fbbf24', 'rgba(251,191,36,.14)', '#fcd34d', '#c2410c'],
  orange: ['#fb923c', 'rgba(251,146,60,.14)', '#fdba74', '#c2410c'],
  rose: ['#fb7185', 'rgba(251,113,133,.14)', '#fda4af', '#be123c'],
  pink: ['#f472b6', 'rgba(244,114,182,.14)', '#f9a8d4', '#be185d'],
  violet: ['#a78bfa', 'rgba(167,139,250,.16)', '#c4b5fd', '#6d28d9'],
  indigo: ['#818cf8', 'rgba(129,140,248,.16)', '#a5b4fc', '#4338ca'],
  sky: ['#38bdf8', 'rgba(56,189,248,.14)', '#7dd3fc', '#0369a1'],
  blue: ['#60a5fa', 'rgba(96,165,250,.14)', '#93c5fd', '#1d4ed8'],
  lime: ['#a3e635', 'rgba(163,230,53,.14)', '#bef264', '#4d7c0f'],
  slate: ['#94a3b8', 'rgba(148,163,184,.14)', '#cbd5e1', '#334155'],
};

// A glossy, raised tile: gradient body, light from the top, soft colored shadow, and a white
// two-tone symbol with its own shadow. Sizes scale the symbol, rim and shadow together.
// The tile also carries --tint (symbol color) and --tintbg (flat wash) for designs that
// flatten it (Clean Air); other designs ignore those two variables.
export function IconTile({ icon: Icon, tint = 'teal', size = 44, radius, className = '' }) {
  const t = TINTS[tint] || TINTS.teal;
  const r = radius ? undefined : Math.round(size * 0.3);
  return (
    <span
      className={`icon-3d ${radius || ''} relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size, borderRadius: r, '--c1': t[2], '--c2': t[3], '--glow': t[0], '--tint': t[0], '--tintbg': t[1] }}
      aria-hidden="true"
    >
      <Icon className="icon-3d-glyph" style={{ width: size * 0.54, height: size * 0.54 }} strokeWidth={size < 30 ? 2.4 : 2.1} />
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

export function CategoryIcon({ id, size = 44 }) {
  const c = CATEGORY_ICONS[id] || CATEGORY_ICONS.other;
  return <IconTile icon={c.icon} tint={c.tint} size={size} />;
}

// Small inline tile for chips and labels.
export function CategoryGlyph({ id, size = 22 }) {
  const c = CATEGORY_ICONS[id] || CATEGORY_ICONS.other;
  return <IconTile icon={c.icon} tint={c.tint} size={size} />;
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

export function BillIcon({ name, size = 44 }) {
  const b = billIcon(name);
  return <IconTile icon={b.icon} tint={b.tint} size={size} />;
}
