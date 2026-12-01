// The app's look ("design"). Each design only changes colors, fonts and corner shapes;
// every screen keeps the same layout and features. Chosen per phone, not shared with the family.
export const DESIGNS = [
  { id: 'classic', name: 'Classic', desc: 'The original teal on navy', theme: 'dark', swatches: ['#0a0e27', '#151b3d', '#14b8a6'], meta: { dark: '#0a0e27', light: '#f4f6fb' } },
  { id: 'mint', name: 'Fresh Mint', desc: 'Light, calm and airy', theme: 'light', swatches: ['#f4f8f7', '#ffffff', '#14b8a6'], meta: { dark: '#081412', light: '#f4f8f7' } },
  { id: 'gold', name: 'Graphite & Gold', desc: 'Premium dark with gold', theme: 'dark', swatches: ['#0d0d0f', '#16161a', '#e2b65a'], meta: { dark: '#0d0d0f', light: '#f8f6f1' } },
  { id: 'family', name: 'Playful Family', desc: 'Friendly pastel colors', theme: 'light', swatches: ['#f3f1fb', '#4f3fe0', '#ffe2d1'], meta: { dark: '#16132b', light: '#f3f1fb' } },
  { id: 'trust', name: 'Classic Trust', desc: 'Navy and white, bank style', theme: 'light', swatches: ['#0b2545', '#ffffff', '#1f5eff'], meta: { dark: '#08162a', light: '#f4f6f9' } },
  { id: 'clean', name: 'Clean Air', desc: 'Light, airy, minimal — thin icons, soft white cards', theme: 'light', swatches: ['#f2f5f7', '#ffffff', '#14b8a6'], meta: { dark: '#0b1220', light: '#f2f5f7' } },
];

export const designById = (id) => DESIGNS.find((d) => d.id === id) || DESIGNS[0];
