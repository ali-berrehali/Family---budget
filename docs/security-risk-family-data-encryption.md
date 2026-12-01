# Security risk: older family data synced to the server is not end-to-end encrypted

Status: documented risk only. Nothing in this note changes the encryption system, and no
family data is migrated. Recorded at the owner's request as an independent risk, separate
from Family Market development.

## What is protected today

- **On the phone**, saved data (budget, family code and owner key, rental edit codes) is
  encrypted with AES-256-GCM (`app/src/device/secureStore.js`). On Android the key is created
  inside the Android Keystore and can never be read out; on iPhone and in the browser it is a
  non-extractable WebCrypto key kept in IndexedDB. See `SECURITY.md`.
- **Plaid access tokens** (bank linking, not switched on yet) are encrypted with AES-256-GCM
  on the server; the phone keeps only a random reference whose hash is stored.

## The gap

**Family data synced to the server is not end-to-end encrypted.** When Family sharing is on,
`app/src/sync/sync.js` sends the family's records to the server with `fb_push` (`p_code`,
`p_rows`) as readable JSON — there is no encryption step in the sync path (the only
cryptography in `sync.js` is secure random generation of the family code and owner key).
The same records come back readable through `fb_pull`.

Access to that data on the server is controlled, but not by encryption:

- The server stores only a SHA-256 hash of the 16-character family code, and every request
  goes through database functions that require the code. Tables cannot be read or written
  directly (row level security is on with no policies).
- As `SECURITY.md` states: "Anyone who has the code can read and change the family's data,
  so share it only with family."

## Impact

- Anyone who obtains the family code — a family member, anyone the code is shared with, or
  anyone who finds a leaked code — can read the family's synced data (budgets, transactions,
  bills, family members) in readable form, and change it.
- The server operator can also read the synced data.
- Rotating the code ("Make a new code", owner only) stops further access with the old code,
  but it does not erase copies of data already read, and it does not encrypt what is stored.
- This applies to all family data synced so far, including data synced before this note was
  written ("older family data").

## What this note does NOT do

- It does not change the current encryption system.
- It does not migrate, re-encrypt, or move any family data.
- It does not affect Family Market: the market does not read or write family budget data.

## Possible future direction (decision for the owner, not implemented)

End-to-end encryption of synced records: encrypt each record on the phone before `fb_push`
and decrypt after `fb_pull`, with a key shared only by the family's phones. That would need
key distribution when a new phone joins and a recovery path if every phone is lost — both
are product decisions, not taken here.
