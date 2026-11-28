export function createPageUrl(pageName) {
  const [name, query] = pageName.split('?');
  const path = name === 'Home' ? '/' : '/' + name.toLowerCase();
  return query ? `${path}?${query}` : path;
}
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const toISODate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toCents = (n) => Math.round((Number(n) || 0) * 100);
