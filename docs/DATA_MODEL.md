# Data model

## Firestore: `rooms/{roomId}`

`roomId` is up to 6 uppercase letters and digits from `generateRoomId`.

| Field | Shape | Written by | Read by |
| --- | --- | --- | --- |
| `createdAt` | `Date` | `app/page.tsx` | Nothing |
| `guestJoin` | UUID, new on every guest page load | Guest, `RTCContext.tsx` | Host |
| `offer` | `{ sdp, type, sessionId, guestJoin }` | Host, `RTCContext.tsx` | Guest |
| `answer` | `{ sdp, type, sessionId }` | Guest, `RTCContext.tsx` | Host |
| `clockSync` | `{ host: boolean, guest: boolean }` | `room-content.tsx` | `room-content.tsx` |
| `captureEvent` | `{ id, captureAt }`, server time in milliseconds | `room-content.tsx` | `useCaptureSync.ts` |
| `retakeEvent` | `{ id, initiatedBy: "host" \| "guest" }` | `room-content.tsx` | `useCaptureSync.ts` |

## Firestore: ICE candidate subcollections

| Collection | Document shape | Written by | Read by |
| --- | --- | --- | --- |
| `rooms/{roomId}/offerCandidates` | `{ candidate, sdpMid, sdpMLineIndex, usernameFragment, sessionId }`, auto ID | Host | Guest |
| `rooms/{roomId}/answerCandidates` | Same shape | Guest | Host |

Only candidates whose `sessionId` matches the current negotiation are applied. Candidate documents are never deleted.

Events are detected by a changed `id`, so every new event needs a fresh `crypto.randomUUID()`.

Photos and strips are never uploaded. They exist only as data URLs in the browser.

## Realtime Database

Used only for `.info/connected` and `.info/serverTimeOffset`. No app data is stored there.

## Security rules

No Firebase rules are in this repository. There is no authentication, so access depends on the rules set in the Firebase console.

## Environment variables

`lib/firebase.ts` reads these from `.env`, which git ignores. Never print or commit their values.

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_DB` (Realtime Database URL)
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`
