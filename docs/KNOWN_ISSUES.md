# Known issues

Found by reading the code on 2026-12-12. None were reproduced in a live two-person session. Do not fix them as a side effect of another task. Remove an entry once it is fixed.

## Behavior

- **ICE candidates overwrite each other.** `offerCandidates` and `answerCandidates` hold one candidate each, so some can be lost and connections may fail on stricter networks. `context/RTCContext.tsx:61`, `context/RTCContext.tsx:108`
- **The guest reads the offer only once.** If the guest's camera is ready before the host writes the offer, `handleAnswer` fails and does not retry. `context/RTCContext.tsx:104`
- **Reloading breaks the host.** The role resets to `null` and the host is then treated as a guest. `app/room/[roomId]/_components/room-content.tsx:67`
- **Connections are not cleaned up.** Signaling listeners are never unsubscribed and the peer connection is never closed. `context/RTCContext.tsx:79`, `context/RTCContext.tsx:128`
- **Photo counts can drift apart.** If one side fails to capture, it skips the photo while the other side keeps it. `app/room/[roomId]/_components/room-content.tsx:93`
- **No TURN server.** Users behind strict NATs may not connect.
- **Room IDs are not checked for collisions.** A repeated ID overwrites the existing room. `app/page.tsx:22`

## Setup

- **`env.example` has the wrong prefix.** It lists `NEXT_APP_FIREBASE_*`, but the code reads `NEXT_PUBLIC_FIREBASE_*`.

## Lint baseline

`npm run lint` reports 1 error and 9 warnings. `npm run build` and `npx tsc --noEmit` pass.

- Error: `react-hooks/set-state-in-effect` at `app/room/[roomId]/_components/room-content.tsx:209`
- Warnings: hook dependencies (4), `<img>` usage (2), unused `accentColor` (1), unused expressions in `RTCContext.tsx` (2)

New work must not add to this list.
