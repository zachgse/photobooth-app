# Known issues

Found by reading the code on 2026-12-12. None were reproduced in a live two-person session. Do not fix them as a side effect of another task. Remove an entry once it is fixed.

## Behavior

- **TURN fails quietly.** If the Cloudflare env vars are missing or wrong, `/api/turn` fails and the app falls back to STUN only, with no message in the UI. Users behind strict NATs then may not connect. Look for `TURN CONFIG ERROR` or `TURN CREDENTIALS ERROR` in the server logs.

## Setup

- **Firebase rules deploy separately.** Changing `database.rules.json` or `firestore.rules` does nothing until someone runs the deploy command in `docs/DATA_MODEL.md`. Rules edited in the console are overwritten by the next deploy. Anonymous sign-in is a console setting that no file in the repo controls.

## Lint baseline

`npm run lint` reports 0 errors and 5 warnings. `npm run build` and `npx tsc --noEmit` pass.

- Warnings: missing `roomRef` hook dependency (2), `<img>` usage (2), unused `accentColor` (1)

New work must not add to this list.
