# Known issues

Found by reading the code on 2026-12-12. None were reproduced in a live two-person session. Do not fix them as a side effect of another task. Remove an entry once it is fixed.

## Behavior

- **No TURN server.** Users behind strict NATs may not connect.
- **Candidate cleanup is capped at 500 documents.** One Firestore batch deletes at most 500 documents. A room that already holds more fails one cleanup with a console error, and the connection still proceeds. `context/RTCContext.tsx`

## Setup

- **Firebase rules deploy separately.** Changing `database.rules.json` or `firestore.rules` does nothing until someone runs the deploy command in `docs/DATA_MODEL.md`. Rules edited in the console are overwritten by the next deploy. Anonymous sign-in is a console setting that no file in the repo controls.

## Lint baseline

`npm run lint` reports 1 error and 5 warnings. `npm run build` and `npx tsc --noEmit` pass.

- Error: `react-hooks/set-state-in-effect` in the `images.length === 4` effect, which calls `handleGenerate`, of `app/room/[roomId]/_components/room-content.tsx`
- Warnings: missing `roomRef` hook dependency (2), `<img>` usage (2), unused `accentColor` (1)

New work must not add to this list.
