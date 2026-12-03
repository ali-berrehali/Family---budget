// Runs on an Android emulator in GitHub Actions against a debug build of the APK. Connects to the app's
// WebView, uses the app, and checks that saved data is encrypted by the Android Keystore plugin, that the raw
// files on the phone contain no readable budget data, that data survives a restart, and that backups are off.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const OUT = process.env.OUT_DIR || '.';
const PKG = 'com.familybudget.app';
const MARK = 'KeystoreMarker4417';
let failed = 0;
const check = (n, ok, d = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${d ? `  (${d})` : ''}`); };
const sh = (c, t = 120000) => execSync(c, { encoding: 'utf8', timeout: t }).trim();
const step = (m) => console.log(`   [${new Date().toISOString().slice(11, 19)}] ${m}`);
setTimeout(() => { console.log('TEST CRASHED: watchdog, no finish after 15 minutes'); process.exit(1); }, 15 * 60000).unref();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Every DevTools call gets a time limit: a call the WebView never answers (Page.captureScreenshot does this when
// the WebView is not drawing frames) must fail fast instead of hanging until the 15-minute watchdog.
const CDP_TIMEOUT = 30000;
// Wakes the screen and brings the app to the front so the WebView draws frames (needed for screenshots).
const toFront = () => { sh('adb shell input keyevent KEYCODE_WAKEUP'); sh('adb shell wm dismiss-keyguard'); sh(`adb shell am start -n ${PKG}/.MainActivity`); };

// Talks to the app's WebView over the Chrome DevTools Protocol (adb-forwarded socket), using Node's WebSocket.
async function connect() {
  for (let i = 0; i < 15; i++) {
    try {
      const pid = sh(`adb shell pidof ${PKG}`).split(/\s+/)[0];
      sh('adb forward --remove-all');
      sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
      step(`connecting to WebView of pid ${pid} (try ${i + 1})`);
      const targets = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(10000) })).json();
      const t = targets.find((x) => x.type === 'page' && /localhost/.test(x.url));
      if (!t) throw new Error('no app page yet');
      const page = await cdp(t.webSocketDebuggerUrl);
      await page.waitFor('document.querySelector("#root *") !== null');
      return { b: { close: async () => page.close() }, page };
    } catch (e) { step(`not ready: ${String(e.message).split('\n')[0].slice(0, 120)}`); if (i === 14) throw e; }
    await sleep(2000);
  }
}
function cdp(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    let id = 0;
    const waiting = new Map();
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && waiting.has(d.id)) { waiting.get(d.id)(d); waiting.delete(d.id); } };
    ws.onerror = () => reject(new Error('websocket error'));
    ws.onclose = () => { for (const [n, done] of waiting) { waiting.delete(n); done({ closed: true }); } };
    const send = (method, params = {}, ms = CDP_TIMEOUT) => new Promise((res, rej) => {
      const n = ++id;
      const timer = setTimeout(() => { waiting.delete(n); rej(new Error(`DevTools call ${method} got no answer in ${ms / 1000}s`)); }, ms);
      waiting.set(n, (d) => { clearTimeout(timer); if (d.closed) rej(new Error(`DevTools connection closed during ${method}`)); else res(d); });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
    const evaluate = async (fn, arg) => {
      const expr = `(${fn.toString()})(${JSON.stringify(arg ?? null)})`;
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'evaluate failed');
      return r.result?.result?.value;
    };
    const page = {
      evaluate,
      async waitFor(expr, ms = 30000) {
        const end = Date.now() + ms;
        while (Date.now() < end) {
          const r = await send('Runtime.evaluate', { expression: `!!(${expr})`, returnByValue: true });
          if (r.result?.result?.value) return;
          await sleep(300);
        }
        throw new Error(`timed out waiting for ${expr}`);
      },
      // Types into an input the way React notices.
      fill: (sel, value) => evaluate(({ sel, value }) => {
        const el = document.querySelector(sel);
        if (!el) throw new Error('no element ' + sel);
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }, { sel, value }),
      click: async (re) => {
        await page.waitFor(`[...document.querySelectorAll('button')].some((b) => ${re}.test(b.textContent.trim()))`);
        await evaluate((src) => { const re = new RegExp(src.slice(1, src.lastIndexOf('/'))); [...document.querySelectorAll('button')].find((b) => re.test(b.textContent.trim())).click(); }, String(re));
        await sleep(500);
      },
      text: (sel) => evaluate((sel) => document.querySelector(sel)?.innerText || '', sel),
      // Screenshots only work while the WebView draws frames: wake the screen, bring the app forward, and retry.
      screenshot: async (file) => {
        for (let i = 1; ; i++) {
          try {
            toFront();
            await sleep(1000);
            const r = await send('Page.captureScreenshot', { format: 'png' }, 20000);
            fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
            return;
          } catch (e) { step(`screenshot try ${i} failed: ${e.message}`); if (i === 3) throw e; }
        }
      },
      close: () => ws.close(),
    };
    ws.onopen = () => resolve(page);
  });
}
const go = (page, hash) => page.evaluate((h) => { location.hash = h; }, hash).then(() => sleep(800));

(async () => {
  console.log(`Android Keystore test on emulator at ${new Date().toISOString()}`);
  console.log('Device:', sh('adb shell getprop ro.product.model'), 'Android', sh('adb shell getprop ro.build.version.release'), 'API', sh('adb shell getprop ro.build.version.sdk'), '\n');

  step('installing APK');
  sh('adb wait-for-device');
  console.log(sh('adb install -r -t app/android/app/build/outputs/apk/debug/app-debug.apk', 300000));
  const flags = sh(`adb shell dumpsys package ${PKG} | grep -m2 -E "flags=|pkgFlags"`);
  fs.writeFileSync(path.join(OUT, 'android-package-flags.txt'), flags + '\n');
  check('App backups are turned off (no ALLOW_BACKUP flag)', !/ALLOW_BACKUP/.test(flags), flags.replace(/\s+/g, ' ').slice(0, 160));

  step('starting app');
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`);
  await sleep(5000);
  let { b, page } = await connect();
  const info = await page.evaluate(() => window.Capacitor.Plugins.SecureKey.info());
  console.log('   SecureKey.info():', JSON.stringify(info));
  check('Keystore plugin is installed and made an AES-256-GCM key', info.algorithm === 'AES-256-GCM' && info.alias === 'family_budget_data_v1');
  console.log(`   Key protection level on this device: ${info.level} (emulators have no secure chip; real phones report "tee" or "strongbox")`);

  step('using the app');
  // Use the app: set up and add an expense with a recognisable name.
  await page.waitFor("document.querySelector('input[placeholder=\"Your name\"]')");
  await page.fill('input[placeholder="Your name"]', 'Sam');
  await page.click(/^Get started$/);
  await page.click(/^(Skip for now|Next)$/);
  await page.click(/^(Skip for now|Next)$/);
  await page.click(/^Go to my budget$/);
  await sleep(800);
  await go(page, '#/addexpense');
  await page.waitFor("document.querySelector('input[aria-label=Amount]')");
  await page.fill('input[aria-label=Amount]', '42.50');
  await page.fill('input[placeholder="Costco, Shell…"]', MARK);
  await page.click(/^Add expense$/);
  await sleep(1500);

  const raw = await page.evaluate(() => localStorage.getItem('family_budget_db_v1'));
  console.log('   Saved value starts with:', raw.slice(0, 48) + '…');
  check('Budget is saved as an encrypted blob', raw.startsWith('enc:v1:') && !raw.includes(MARK));
  const dec = await page.evaluate((r) => window.Capacitor.Plugins.SecureKey.decrypt({ data: r.slice(7) }), raw);
  check('Only the Keystore key can decrypt it, and it holds the expense', dec.data.includes(MARK));
  const webKey = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('family-budget-secure', 1); r.onupgradeneeded = () => res('none'); r.onsuccess = () => { try { r.result.transaction('keys').objectStore('keys').get('data-key').onsuccess = (e) => res(e.target.result ? 'present' : 'none'); } catch { res('none'); } }; }));
  check('No browser key is used on Android (Keystore engine is active)', webKey === 'none', webKey);
  await go(page, '#/accountsettings');
  await page.waitFor("document.querySelector('[data-testid=encryption-status]')");
  const status = await page.text('[data-testid=encryption-status]');
  console.log('   Settings shows:', status.replace(/\n/g, ' | '));
  check('Settings says the data is encrypted with the Android Keystore', /Android Keystore/.test(status));
  await page.screenshot(path.join(OUT, 'android-settings-encryption.png'));
  await b.close();

  // Raw files on the phone (what a backup or file copy would get).
  const dump = execSync(`adb exec-out "run-as ${PKG} sh -c 'find app_webview -type f -exec cat {} +'"`, { maxBuffer: 200 * 1024 * 1024 });
  const utf16 = Buffer.from(MARK, 'utf16le');
  console.log(`   Raw app_webview files read: ${Math.round(dump.length / 1024)} KB`);
  check('Raw storage files contain the encrypted blob (right files were read)', dump.includes(Buffer.from('enc:v1:')) || dump.includes(Buffer.from('enc:v1:', 'utf16le')));
  check('Raw storage files do not contain the expense text', !dump.includes(Buffer.from(MARK)) && !dump.includes(utf16));

  // Restart the app: data is decrypted again from the Keystore.
  sh(`adb shell am force-stop ${PKG}`);
  sh(`adb shell am start -W -n ${PKG}/.MainActivity`);
  ({ b, page } = await connect());
  await go(page, '#/transactions');
  await sleep(1000);
  const text = await page.text('#root');
  check('After a restart the expense is still there', text.includes(MARK));
  await page.screenshot(path.join(OUT, 'android-after-restart.png'));
  await b.close();

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('TEST CRASHED', e); process.exit(1); });
