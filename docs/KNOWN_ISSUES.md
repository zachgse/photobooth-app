# Known issues

Found by reading the code on 2026-12-12. None were reproduced in a live two-person session. Do not fix them as a side effect of another task. Remove an entry once it is fixed.

## Behavior

- **No TURN server.** Users behind strict NATs may not connect.
- **Candidate cleanup is capped at 500 documents.** One Firestore batch deletes at most 500 documents. A room that already holds more fails one cleanup with a console error, and the connection still proceeds. `context/RTCContext.tsx`
- **Anyone can empty the host seat.** Rules must let clients delete `rooms/{roomId}/host` for `onDisconnect` to work, so anyone can remove it. The host tab then claims it again through the server route, so no one else can take it. Anyone given the host link can take the host seat, by design. A host who loses the link and clears the browser cannot host that room again. `app/api/rooms/[roomId]/host/route.ts`
- **Rooms created before the host token have no host.** Without `hostTokenHash`, every visitor resolves to guest.

## Setup

- **Firebase rules are not in the repository.** Firestore must allow `delete` on `rooms/*/offerCandidates` and `rooms/*/answerCandidates`. The Realtime Database must allow reads on `rooms/*/host` but only deletes from clients, and reads and writes on `rooms/*/guest`. Firestore must block client changes to `hostTokenHash`. See `docs/DATA_MODEL.md`. Until these rules are set, anyone can still write the host seat directly. If they are denied, candidate cleanup fails with console errors, or no tab can claim a seat and the room never connects.

## Lint baseline

`npm run lint` reports 1 error and 5 warnings. `npm run build` and `npx tsc --noEmit` pass.

- Error: `react-hooks/set-state-in-effect` in the `images.length === 4` effect, which calls `handleGenerate`, of `app/room/[roomId]/_components/room-content.tsx`
- Warnings: missing `roomRef` hook dependency (2), `<img>` usage (2), unused `accentColor` (1)

New work must not add to this list.
