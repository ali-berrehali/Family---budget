export function clampMin0(cents) {
  return Math.max(0, cents);
}

export function formatMoney(cents, symbol = '$') {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const remainder = abs % 100;
  return `${sign}${symbol}${dollars.toLocaleString()}.${remainder.toString().padStart(2, '0')}`;
}
