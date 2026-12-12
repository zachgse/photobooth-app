# Data model

## Firestore: `rooms/{roomId}`

`roomId` is up to 6 uppercase letters and digits from `generateRoomId`.

| Field | Shape | Written by | Read by |
| --- | --- | --- | --- |
| `createdAt` | `Date` | `app/page.tsx` | Nothing |
| `hostTokenHash` | SHA-256 hex of the host token | `app/page.tsx` | `room-content.tsx` |
| `guestJoin` | UUID, new on every guest page load | Guest, `RTCContext.tsx` | Host |
| `offer` | `{ sdp, type, sessionId, guestJoin }` | Host, `RTCContext.tsx` | Guest |
| `answer` | `{ sdp, type, sessionId }` | Guest, `RTCContext.tsx` | Host |
| `clockSync` | `{ host: boolean, guest: boolean }` | `room-content.tsx` | `room-content.tsx` |
| `captureEvent` | `{ id, captureAt }`, server time in milliseconds | `room-content.tsx` | `useCaptureSync.ts` |
| `retakeEvent` | `{ id, initiatedBy: "host" \| "guest" }` | `room-content.tsx` | `useCaptureSync.ts` |
| `captureFailEvent` | `{ id, captureId }`, where `captureId` is the failed `captureEvent.id` | `room-content.tsx`, on the side whose capture failed | `useCaptureSync.ts` |

## Firestore: ICE candidate subcollections

| Collection | Document shape | Written by | Read by |
| --- | --- | --- | --- |
| `rooms/{roomId}/offerCandidates` | `{ candidate, sdpMid, sdpMLineIndex, usernameFragment, sessionId }`, auto ID | Host | Guest |
| `rooms/{roomId}/answerCandidates` | Same shape | Guest | Host |

Only candidates whose `sessionId` matches the current negotiation are applied. Before each negotiation the host deletes every document in both collections. When a connection becomes `disconnected` or `failed`, each side deletes its own documents for that session. Deletes are best effort and log errors.

Events are detected by a changed `id`, so every new event needs a fresh `crypto.randomUUID()`.

Photos and strips are never uploaded. They exist only as data URLs in the browser.

## sessionStorage

Per tab, keyed by room.

| Key | Value |
| --- | --- |
| `photobooth-client-{roomId}` | UUID that identifies this tab for its room seat |
| `photobooth-photos-{roomId}` | JSON array of `CapturedPair`, restored after a reload |

## localStorage

Per browser, keyed by room. Never removed.

| Key | Value |
| --- | --- |
| `photobooth-host-token-{roomId}` | Host token. Saved when the room is created or a host link is opened |

## Realtime Database

Used for `.info/connected` and `.info/serverTimeOffset`, and for the room seats.

| Path | Value | Written by |
| --- | --- | --- |
| `rooms/{roomId}/host` | Client ID of the host tab that holds the seat. Removed by `onDisconnect` or when the host leaves | `helper/useRoomSeat.ts` |
| `rooms/{roomId}/guest` | Client ID of the guest tab that holds the seat. Removed by `onDisconnect` or when the guest leaves | `helper/useRoomSeat.ts` |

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
