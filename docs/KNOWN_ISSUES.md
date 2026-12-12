# Known issues

Found by reading the code on 2026-12-12. None were reproduced in a live two-person session. Do not fix them as a side effect of another task. Remove an entry once it is fixed.

## Behavior

- **Photos are lost on reload.** A user who reloads starts again at 0 photos while the partner keeps theirs, so the counts and strips no longer match.
- **ICE candidate documents pile up.** The `offerCandidates` and `answerCandidates` subcollections are never cleaned, so they grow with every negotiation.
- **Anyone with the room URL becomes the guest.** A third visitor writes a new `guestJoin` and takes over the connection from the current guest.
- **Photo counts can drift apart.** If one side fails to capture, it skips the photo while the other side keeps it. `app/room/[roomId]/_components/room-content.tsx:93`
- **No TURN server.** Users behind strict NATs may not connect.
- **Room IDs are not checked for collisions.** A repeated ID overwrites the existing room. `app/page.tsx:22`

## Setup

- **`env.example` has the wrong prefix.** It lists `NEXT_APP_FIREBASE_*`, but the code reads `NEXT_PUBLIC_FIREBASE_*`.

## Lint baseline

`npm run lint` reports 1 error and 7 warnings. `npm run build` and `npx tsc --noEmit` pass.

- Error: `react-hooks/set-state-in-effect` in the `images.length === 4` effect of `app/room/[roomId]/_components/room-content.tsx`
- Warnings: hook dependencies (4), `<img>` usage (2), unused `accentColor` (1)

New work must not add to this list.
