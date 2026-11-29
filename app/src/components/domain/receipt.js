// Reads a store receipt's text (from on-device OCR) and guesses merchant, total, date and category.

const MONEY = /\$?\s*(\d{1,4}(?:,\d{3})*[.,]\d{2})(?!\d)/g;
const toNum = (s) => parseFloat(s.replace(/,(?=\d{3})/g, '').replace(',', '.'));

const MERCHANT_SKIP = /receipt|welcome|thank|store\s*#|tel|phone|www\.|\.com|^\d|cashier|register|survey|open\s|hours/i;

const CATEGORY_WORDS = {
  groceries: /walmart|kroger|costco|safeway|aldi|publix|target|h-?e-?b\b|whole foods|trader joe|albertsons|food lion|meijer|wegmans|sprouts|giant|stop & shop|winco|market|grocery|supermarket/i,
  gas: /shell|exxon|chevron|\bbp\b|mobil|valero|speedway|circle k|7-?eleven|wawa|sunoco|marathon|citgo|phillips 66|quiktrip|\bqt\b|fuel|gas|unleaded|gallons?/i,
  kids: /toys|kids|children|baby|carter|gymboree|school|daycare/i,
  bills: /electric|water|utility|internet|comcast|xfinity|verizon|at&t|t-mobile|insurance|rent/i,
};

export function guessCategory(text) {
  for (const [cat, re] of Object.entries(CATEGORY_WORDS)) if (re.test(text)) return cat;
  return 'other';
}

function findMerchant(lines) {
  for (const raw of lines.slice(0, 8)) {
    const line = raw.replace(/[^A-Za-z0-9&'.\- ]/g, ' ').replace(/\s+/g, ' ').trim();
    const letters = (line.match(/[A-Za-z]/g) || []).length;
    if (letters < 3 || MERCHANT_SKIP.test(line)) continue;
    return line.length > 32 ? line.slice(0, 32).trim() : line.replace(/\b\w+/g, (w) => (w.length > 3 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w));
  }
  return '';
}

function amountsIn(line) {
  return [...line.matchAll(MONEY)].map((m) => toNum(m[1])).filter((n) => n > 0 && n < 100000);
}

function findTotal(lines) {
  const scored = [];
  lines.forEach((line, i) => {
    const l = line.toLowerCase();
    if (/sub\s*-?\s*total|tax|change|cash\s*back|savings|you saved|discount|tip suggestion/.test(l)) return;
    let score = 0;
    if (/grand\s*total|amount\s*due|balance\s*due|total\s*due|total\s*amount/.test(l)) score = 3;
    else if (/\btotal\b|\btotl\b|\btota1\b/.test(l)) score = 2;
    else if (/\b(visa|mastercard|amex|debit|credit|charged|paid)\b/.test(l)) score = 1;
    if (!score) return;
    const nums = amountsIn(line);
    const next = nums.length ? nums : amountsIn(lines[i + 1] || '');
    if (next.length) scored.push({ score, value: next[next.length - 1], i });
  });
  if (scored.length) {
    scored.sort((a, b) => b.score - a.score || b.value - a.value);
    return scored[0].value;
  }
  const all = lines.flatMap(amountsIn);
  return all.length ? Math.max(...all) : null;
}

function findDate(text, now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  let m = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  let y, mo, d;
  if (m) [, y, mo, d] = m.map(Number);
  else if ((m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) {
    [, mo, d, y] = m.map(Number);
    if (y < 100) y += 2000;
  } else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  // OCR often garbles the year (2026 -> 2626). Month and day are usually right, so assume the most recent such date.
  if (y > now.getFullYear() + 1 || y < now.getFullYear() - 2) {
    y = now.getFullYear();
    if (new Date(`${y}-${pad(mo)}-${pad(d)}T12:00:00`) > now) y -= 1;
  }
  const iso = `${y}-${pad(mo)}-${pad(d)}`;
  const t = new Date(iso + 'T12:00:00');
  if (isNaN(t) || t > new Date(now.getTime() + 86400000) || now - t > 400 * 86400000) return null;
  return iso;
}

export function parseReceipt(text, now = new Date()) {
  const lines = (text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const merchant = findMerchant(lines);
  return {
    merchant,
    total: findTotal(lines),
    date: findDate(text || '', now),
    category: guessCategory(`${merchant}\n${text || ''}`),
  };
}

// Grayscale + stronger contrast + sensible size: helps the reader on phone photos.
export async function prepareReceiptImage(file, max = 1800) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('That file is not a photo we can read.'));
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const data = ctx.getImageData(0, 0, c.width, c.height);
    const p = data.data;
    for (let k = 0; k < p.length; k += 4) {
      const g = 0.299 * p[k] + 0.587 * p[k + 1] + 0.114 * p[k + 2];
      const v = Math.max(0, Math.min(255, (g - 128) * 1.5 + 140));
      p[k] = p[k + 1] = p[k + 2] = v;
    }
    ctx.putImageData(data, 0, 0);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Runs Tesseract on the phone. Files are served by the app itself (public/ocr), so it is free and works offline.
let workerPromise = null;
export async function readReceipt(file, onProgress) {
  const canvas = await prepareReceiptImage(file);
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const base = new URL('ocr/', document.baseURI).href;
      // Android packaging unzips .gz assets, so the app version loads the plain language file.
      const native = !!window.Capacitor?.isNativePlatform?.();
      return createWorker('eng', 1, {
        gzip: !native,
        workerPath: base + 'worker.min.js',
        corePath: base,
        langPath: base.replace(/\/$/, ''),
        logger: (m) => workerPromise.progress?.(m),
      });
    })();
  }
  workerPromise.progress = (m) => {
    if (!onProgress) return;
    if (m.status === 'recognizing text') onProgress(0.3 + m.progress * 0.7, 'Reading receipt…');
    else onProgress(Math.min(0.3, (m.progress || 0) * 0.3), 'Getting ready (first time only)…');
  };
  try {
    const worker = await workerPromise;
    const { data } = await worker.recognize(canvas);
    return { text: data.text, ...parseReceipt(data.text) };
  } catch (e) {
    workerPromise = null;
    throw new Error('Could not read the receipt. Try a sharper, well-lit photo, or enter it by hand.');
  }
}
