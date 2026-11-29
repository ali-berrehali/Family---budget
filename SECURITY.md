# Security notes

Last reviewed: 2026-11-29.

## How data is protected

- **Your budget stays on your phone.** Everything is kept in the browser's local storage. Nothing leaves the phone unless you turn on Family sharing or post a rental.
- **Family sharing** uses a random 16-character family code (80 bits of randomness, made with the browser's secure random generator). The server stores only a SHA-256 hash of the code. Tables cannot be read or written directly with the public key (row level security is on with no policies); every request goes through database functions that require the code. Anyone who has the code can read and change the family's data, so share it only with family. If it leaks, Family sharing > "Make a new code" replaces it at once (other phones then join again with the new code).
- **Limits on the server**: at most 10 new families per network per day (2,000 overall), 1,000 records per push, 200 KB per record, 60,000 records per family, 3,000 pushes per family per hour, and only the app's own record types are accepted.
- **Community rentals**: listings are managed with a secret edit code kept on the poster's phone (only its hash is stored). Up to 3 new listings per network per day, 300 overall, 60 edits per network per hour, 30 reports per network per day; 3 reports from different networks hide a listing. Listings expire after 30 days. Phone and email are checked on the server, and every photo must be a real upload.
- **Photos**: JPEG or WebP only, at most 700 KB, uploaded under random names. Uploads are capped at 150 an hour, 800 a day and 3,000 in total, so abuse cannot fill the free storage. The `maintenance` edge function deletes photos that no current listing uses.
- **Network identity** for these limits comes from Cloudflare's `cf-connecting-ip` header, which callers cannot fake.
- **Bank linking (Plaid, not switched on yet)**: Plaid access tokens never reach the phone. They are encrypted with AES-256-GCM on the server; the phone keeps only a random reference whose hash is stored.
- **Web page**: a Content Security Policy only allows the app itself, its Supabase project, OpenStreetMap search, bank logos and Plaid. User-posted text is always shown as text (React escapes it).
- The Supabase publishable key in the app is meant to be public. No secret keys are in the repository or the app.

## Known limits

- The app lock (Face ID / fingerprint) hides the screen; it does not encrypt the data stored on the phone.
- The Android signing key is kept in the GitHub Actions cache. Add repository secrets `ANDROID_KEYSTORE_B64` and `ANDROID_KEYSTORE_PASSWORD` so the key cannot be lost or evicted (a lost key means phones must uninstall before updating).
- Network-based limits can be spread over many networks by a determined abuser; the global caps are the backstop.
