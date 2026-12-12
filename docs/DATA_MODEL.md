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
| `captures` | Map of `captureEvent.id` to `{ host?: true, guest?: true, result?: "ok" \| "failed" \| "retaken", seen?: { host?: true, guest?: true }, updatedAt }` | `room-content.tsx`: `reportSuccess`, `reportFailure`, `retakeCapture`, `acknowledgeResult`, `handleCapture` | `useCaptureSync.ts` |

How a `captures` entry changes:

- `result` is set once, in a transaction. The only later change is from `ok` to `retaken`, which also clears `seen`.
- Each side sets `seen.{role}` once it applies the current result, and the second side deletes the entry.
- Every write sets `updatedAt` to the server timestamp. `handleCapture` deletes undecided and `failed` entries whose `updatedAt` is missing or more than 10 minutes old. It deletes `ok` and `retaken` entries only after 24 hours (`SESSION_TTL`). A tab ignores its stored photos after the same 24 hours, so no tab still needs those entries.

`retakeEvent` and the other legacy fields (`captureConfirm`, `captureFailEvent`) are no longer written or read. Old room documents may still hold them.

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
| `photobooth-saved-at-{roomId}` | Time in milliseconds of the last save of photos or pending photos. Stored data older than 24 hours, or with an invalid value, is not restored. A missing key counts as fresh, and the next save stamps it. When expired, the pending list and this key are removed |
| `photobooth-pending-{roomId}` | JSON array of `CapturedPair` still waiting for an outcome in `captures`, restored after a reload with a fresh timeout |

## localStorage

Per browser, keyed by room. Never removed.

| Key | Value |
| --- | --- |
| `photobooth-host-token-{roomId}` | Host token. Saved when the room is created or a host link is opened |

## Realtime Database

Used for `.info/connected` and `.info/serverTimeOffset`, and for the room seats.

| Path | Value | Written by |
| --- | --- | --- |
| `rooms/{roomId}/host` | Client ID of the host tab that holds the seat. Removed by `onDisconnect` or when the host leaves | Set by `app/api/rooms/[roomId]/host/route.ts`, removed by `helper/useRoomSeat.ts` |
| `rooms/{roomId}/guest` | Client ID of the guest tab that holds the seat. Removed by `onDisconnect` or when the guest leaves | `helper/useRoomSeat.ts` |

## Security rules

No Firebase rules are in this repository. There is no authentication, so access depends on the rules set in the Firebase console.

The host check depends on these rules. Without them, anyone can still write the host seat or replace `hostTokenHash`.

- Realtime Database: `rooms/$roomId/host` allows `.read` to everyone and `.write` only when `!newData.exists()`. Clients can release the seat, but only the server route can set it. `rooms/$roomId/guest` stays open for reads and writes.
- Firestore: an update to `rooms/{roomId}` must not change `hostTokenHash`, for example `allow update: if !request.resource.data.diff(resource.data).affectedKeys().hasAny(['hostTokenHash']);`, combined with the access the app already needs.

The Admin SDK in the route bypasses these rules.

## Environment variables

`lib/firebase.ts` and `lib/firebase-admin.ts` read these from `.env`, which git ignores. Never print or commit their values.

- `NEXT_PUBLIC_FIREBASE_API_KEY`
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_DB` (Realtime Database URL)
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID`
- `FIREBASE_ADMIN_CLIENT_EMAIL` (server only, `client_email` of a service account key)
- `FIREBASE_ADMIN_PRIVATE_KEY` (server only, `private_key` of the same key with its `\n` escapes, in double quotes)
