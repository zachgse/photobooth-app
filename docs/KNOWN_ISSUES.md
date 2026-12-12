# Known issues

Found by reading the code on 2026-12-12. None were reproduced in a live two-person session. Do not fix them as a side effect of another task. Remove an entry once it is fixed.

## Behavior

- **No TURN server.** Users behind strict NATs may not connect.
- **Candidate cleanup is capped at 500 documents.** One Firestore batch deletes at most 500 documents. A room that already holds more fails one cleanup with a console error, and the connection still proceeds. `context/RTCContext.tsx`

## Setup

- **Firebase rules are deployed by hand.** `database.rules.json` and `firestore.rules` hold the rules, but there is no `firebase.json` or deploy script. Changing a file does nothing until it is pasted into the Firebase console, so the files and the console can drift apart. See `docs/DATA_MODEL.md`.

## Lint baseline

`npm run lint` reports 1 error and 5 warnings. `npm run build` and `npx tsc --noEmit` pass.

- Error: `react-hooks/set-state-in-effect` in the `images.length === 4` effect, which calls `handleGenerate`, of `app/room/[roomId]/_components/room-content.tsx`
- Warnings: missing `roomRef` hook dependency (2), `<img>` usage (2), unused `accentColor` (1)

New work must not add to this list.
