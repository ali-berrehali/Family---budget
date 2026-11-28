export function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d, days) {
  const x = new Date(d);
  x.setDate(x.getDate() + days);
  return x;
}

export function parseISODate(iso) {
  const [y, m, day] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, day ?? 1);
}

export function formatWeekday(d) {
  return d.toLocaleDateString(undefined, { weekday: 'long' });
}

export function getWeekStart(now, weekStartsOn) {
  const day = now.getDay();
  const daysSince = (day - weekStartsOn + 7) % 7;
  return addDays(startOfDay(now), -daysSince);
}

export function getWeekEnd(now, weekStartsOn) {
  const start = getWeekStart(now, weekStartsOn);
  return addDays(start, 6);
}

export function isWithinInclusive(d, start, end) {
  const t = startOfDay(d).getTime();
  return t >= startOfDay(start).getTime() && t <= startOfDay(end).getTime();
}

// Advance a date by one recurring period.
export function addPeriod(d, frequency) {
  const x = new Date(d);
  if (frequency === 'weekly') x.setDate(x.getDate() + 7);
  else if (frequency === 'biweekly') x.setDate(x.getDate() + 14);
  else if (frequency === 'yearly') x.setFullYear(x.getFullYear() + 1);
  else x.setMonth(x.getMonth() + 1);
  return x;
}

// Next due date on or after today, starting from an anchor date.
export function nextOccurrence(anchorISO, frequency, now = new Date()) {
  let d = parseISODate(anchorISO);
  const today = startOfDay(now).getTime();
  let guard = 0;
  while (startOfDay(d).getTime() < today && guard++ < 1000) d = addPeriod(d, frequency);
  return d;
}

export function monthlyEquivalent(amount, frequency) {
  if (frequency === 'weekly') return (amount * 52) / 12;
  if (frequency === 'biweekly') return (amount * 26) / 12;
  if (frequency === 'yearly') return amount / 12;
  return amount;
}
