# Security and sync report (2026-11-29)

Final review before release. Tests live in `app/tests/` and run on every change in
`.github/workflows/security-tests.yml`. Reference run: https://github.com/ali-berrehali/Family---budget/actions/runs/46268075117
(177 checks, 0 failures: 168 web/backend including the live Supabase project and live site, 9 on an Android 11 emulator).

## Found and fixed

| Issue | Severity | Fix |
| --- | --- | --- |
| Allowance, chore payouts and bill payments were duplicated when several phones caught up offline and then synced (3 phones: 12 allowance payments instead of 4, kid balance $130 instead of $45) | High | Deterministic ids (`allow~kid~date`, `chore~id`, `bill~paid~due`), kid balance computed from transactions |
| Kid balance stored as one number written by every phone | Medium | Computed from transactions; old value kept as `opening_balance` |
| Any family member could replace the family code | Medium | Owner key (hash on server) required by `fb_change_code`; old code revoked at once; old 2-arg function revoked |
| Sensitive data stored in plain text on the phone | Medium | AES-256-GCM: Android Keystore key (`app/native/android/SecureKeyPlugin.java`), non-extractable WebCrypto key elsewhere; Android backups off |
| Bank edge function answered requests with no Origin (revealed it was not configured) | Low | Origin required before anything else |
| react-router 6.30.6 advisories GHSA-wrjc-x8rr-h8h6, GHSA-337j-9hxr-rhxg (6.0 to 7.17) | Moderate (not reachable: HashRouter, no SSR, constant links) | Upgraded to 7.18.5; `npm audit --omit=dev` = 0 |
| APK signing key only in the Actions cache | High (operational) | Encrypted export + offline backup; build uses `ANDROID_KEYSTORE_B64` / `ANDROID_KEYSTORE_PASSWORD` secrets and reports the key source |

## Remaining risks

See "Known limits" in `SECURITY.md`: anyone holding the family code can read/change that family's data (by design;
the owner can rotate it), owner phone lost means the code can no longer be rotated, last-write-wins on the same
record edited offline on two phones, the browser/iPhone key lives in the same browser profile as the data,
network limits can be spread over many networks (global caps are the backstop), dev-only npm advisories (esbuild, glob).
