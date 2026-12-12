# Known issues

Found by reading the code on 2026-12-12. None were reproduced in a live two-person session. Do not fix them as a side effect of another task. Remove an entry once it is fixed.

## Behavior

- **No TURN server.** Users behind strict NATs may not connect.
- **Candidate cleanup is capped at 500 documents.** One Firestore batch deletes at most 500 documents. A room that already holds more fails one cleanup with a console error, and the connection still proceeds. `context/RTCContext.tsx`

## Setup

- **Firebase rules are not in the repository.** Firestore must allow `delete` on `rooms/*/offerCandidates` and `rooms/*/answerCandidates`. Anonymous sign-in must be enabled in Firebase Authentication. The Realtime Database must allow reads on `rooms/*/host` and `rooms/*/guest`, and writes only to take an empty seat or to change or release a seat held by the same `uid`. See `docs/DATA_MODEL.md`. Until these rules are set, anyone can empty or take over a seat. If they are denied, candidate cleanup fails with console errors, or no tab can claim a seat and the room never connects.

## Lint baseline

`npm run lint` reports 1 error and 5 warnings. `npm run build` and `npx tsc --noEmit` pass.

- Error: `react-hooks/set-state-in-effect` in the `images.length === 4` effect, which calls `handleGenerate`, of `app/room/[roomId]/_components/room-content.tsx`
- Warnings: missing `roomRef` hook dependency (2), `<img>` usage (2), unused `accentColor` (1)

New work must not add to this list.
