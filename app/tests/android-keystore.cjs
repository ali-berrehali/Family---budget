// Runs on an Android emulator in GitHub Actions against a debug build of the APK. Connects to the app's
// WebView, uses the app, and checks that saved data is encrypted by the Android Keystore plugin, that the raw
// files on the phone contain no readable budget data, that data survives a restart, and that backups are off.
const { chromium } = require('playwright');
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

async function connect() {
  for (let i = 0; i < 15; i++) {
    try {
      const pid = sh(`adb shell pidof ${PKG}`).split(/\s+/)[0];
      sh('adb forward --remove-all');
      sh(`adb forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
      step(`connecting to WebView of pid ${pid} (try ${i + 1})`);
      const b = await chromium.connectOverCDP('http://127.0.0.1:9222', { timeout: 15000 });
      const page = b.contexts()[0]?.pages()[0];
      if (page) { await page.waitForSelector('#root *', { timeout: 20000 }); return { b, page }; }
      await b.close();
    } catch (e) { step(`not ready: ${e.message.split('\n')[0].slice(0, 120)}`); if (i === 14) throw e; }
    await sleep(2000);
  }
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
  page.setDefaultTimeout(30000);
  // Use the app: set up and add an expense with a recognisable name.
  await page.getByPlaceholder('Your name').fill('Sam');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: /Skip for now|Next/ }).click();
  await page.getByRole('button', { name: /Skip for now|Next/ }).click();
  await page.getByRole('button', { name: 'Go to my budget' }).click();
  await sleep(800);
  await go(page, '#/addexpense');
  await page.getByLabel('Amount').fill('42.50');
  await page.getByPlaceholder('Costco, Shell…').fill(MARK);
  await page.getByRole('button', { name: 'Add expense' }).click();
  await sleep(1500);

  const raw = await page.evaluate(() => localStorage.getItem('family_budget_db_v1'));
  console.log('   Saved value starts with:', raw.slice(0, 48) + '…');
  check('Budget is saved as an encrypted blob', raw.startsWith('enc:v1:') && !raw.includes(MARK));
  const dec = await page.evaluate((r) => window.Capacitor.Plugins.SecureKey.decrypt({ data: r.slice(7) }), raw);
  check('Only the Keystore key can decrypt it, and it holds the expense', dec.data.includes(MARK));
  const webKey = await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('family-budget-secure', 1); r.onupgradeneeded = () => res('none'); r.onsuccess = () => { try { r.result.transaction('keys').objectStore('keys').get('data-key').onsuccess = (e) => res(e.target.result ? 'present' : 'none'); } catch { res('none'); } }; }));
  check('No browser key is used on Android (Keystore engine is active)', webKey === 'none', webKey);
  await go(page, '#/accountsettings');
  const status = await page.getByTestId('encryption-status').innerText();
  console.log('   Settings shows:', status.replace(/\n/g, ' | '));
  check('Settings says the data is encrypted with the Android Keystore', /Android Keystore/.test(status));
  await page.screenshot({ path: path.join(OUT, 'android-settings-encryption.png') });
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
  const text = await page.locator('#root').innerText();
  check('After a restart the expense is still there', text.includes(MARK));
  await page.screenshot({ path: path.join(OUT, 'android-after-restart.png') });
  await b.close();

  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
})().catch((e) => { console.error('TEST CRASHED', e); process.exitCode = 1; });
