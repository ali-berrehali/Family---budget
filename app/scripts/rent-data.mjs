// Downloads Zillow's free Observed Rent Index (ZORI) and saves the latest typical rent per ZIP code and per city
// to public/rent/rents.json, which the app reads in Find a home. Run monthly by .github/workflows/rent-data.yml.
// Zillow publishes these CSVs for public use with attribution: https://www.zillow.com/research/data/
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://files.zillowstatic.com/research/public_csvs/zori';
const SOURCES = {
  zip: `${BASE}/Zip_zori_uc_sfrcondomfr_sm_month.csv`,
  city: `${BASE}/City_zori_uc_sfrcondomfr_sm_month.csv`,
};
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'rent', 'rents.json');

// Small CSV parser (handles quoted fields with commas).
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

// Latest monthly value and the change against 12 months earlier, for each region.
export function summarize(csvText, keyOf) {
  const [head, ...rows] = parseCsv(csvText);
  const dateCols = head.map((h, i) => (/^\d{4}-\d{2}-\d{2}$/.test(h) ? i : -1)).filter((i) => i >= 0);
  const col = (name) => head.indexOf(name);
  const out = {};
  let latest = '';
  for (const r of rows) {
    const key = keyOf(r, col);
    if (!key) continue;
    let li = -1;
    for (let k = dateCols.length - 1; k >= 0; k--) if (r[dateCols[k]]) { li = k; break; }
    if (li < 0) continue;
    const now = parseFloat(r[dateCols[li]]);
    if (!(now > 0)) continue;
    const prev = li >= 12 ? parseFloat(r[dateCols[li - 12]]) : NaN;
    const yoy = prev > 0 ? Math.round(((now - prev) / prev) * 1000) / 10 : null;
    out[key] = [Math.round(now), yoy];
    if (head[dateCols[li]] > latest) latest = head[dateCols[li]];
  }
  return { data: out, latest };
}

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'family-budget-rent-data' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

async function main() {
  const [zipCsv, cityCsv] = await Promise.all([get(SOURCES.zip), get(SOURCES.city)]);
  const zip = summarize(zipCsv, (r, c) => (/^\d{5}$/.test(r[c('RegionName')].padStart(5, '0')) ? r[c('RegionName')].padStart(5, '0') : null));
  const city = summarize(cityCsv, (r, c) => {
    const name = (r[c('RegionName')] || '').trim().toLowerCase();
    const st = (r[c('State')] || '').trim().toUpperCase();
    return name && st ? `${name}|${st}` : null;
  });
  const zipCount = Object.keys(zip.data).length, cityCount = Object.keys(city.data).length;
  // Refuse to overwrite good data with a broken download.
  if (zipCount < 1000 || cityCount < 500) throw new Error(`Too few regions (zip ${zipCount}, city ${cityCount}); keeping the old file.`);
  const month = [zip.latest, city.latest].sort().pop().slice(0, 7);
  const body = { source: 'Zillow Observed Rent Index (ZORI), all home types', month, zip: zip.data, city: city.data };
  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, JSON.stringify(body));
  console.log(`Saved ${zipCount} ZIP codes and ${cityCount} cities for ${month} to ${OUT}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
