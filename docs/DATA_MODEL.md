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
| `photobooth-seat-{roomId}` | `host` or `guest`, the seat this tab last claimed. Tried first on the next claim |
| `photobooth-photos-{roomId}` | JSON array of `CapturedPair`, restored after a reload |
| `photobooth-saved-at-{roomId}` | Time in milliseconds of the last save of photos or pending photos. Stored data older than 24 hours, or with an invalid value, is not restored. A missing key counts as fresh, and the next save stamps it. When expired, the pending list and this key are removed |
| `photobooth-pending-{roomId}` | JSON array of `CapturedPair` still waiting for an outcome in `captures`, restored after a reload with a fresh timeout |

## Realtime Database

Used for `.info/connected` and `.info/serverTimeOffset`, and for the room seats.

| Path | Value | Written by |
| --- | --- | --- |
| `rooms/{roomId}/host` | `{ clientId, uid }`: client ID of the tab in the first seat (the one that sends the WebRTC offer), and the anonymous Firebase Auth `uid` allowed to remove it. Removed by `onDisconnect` or when that tab leaves | `helper/useRoomSeat.ts` |
| `rooms/{roomId}/guest` | Same shape, for the second seat | `helper/useRoomSeat.ts` |

`room-content.tsx` also reads the other participant's seat to choose the status toast text.

## Security rules

The rules are in `database.rules.json` (Realtime Database) and `firestore.rules` (Firestore) at the repository root. `firebase.json` points the Firebase CLI at both files. They take effect only once deployed:

1. Install the CLI once with `npm install -g firebase-tools`, then run `firebase login`.
2. Run `firebase use --add` once and pick the project. This writes `.firebaserc`.
3. Run `firebase deploy --only database,firestore:rules`.

Edit the files, not the console, because a deploy overwrites rules changed in the console. Every tab signs in with Firebase Anonymous Auth, which must be enabled in the console under Authentication, Sign-in method, with sign-up allowed under Authentication, Settings, User actions.

- Realtime Database: only `rooms/$roomId/host` and `rooms/$roomId/guest` are open. Anyone can read them. A signed-in tab can take an empty seat for its own `uid`, and only that `uid` can rewrite or release it, which keeps `onDisconnect` working. A seat must hold `clientId` (a string of at most 64 characters) and `uid`. Every other path is denied. `.info` reads are always allowed.
- Firestore: anyone can read a room by ID, but listing and deleting rooms are denied. A new room needs an ID of 1 to 6 uppercase letters or digits and may hold only `createdAt`. Updates are open, because both participants write signaling and capture fields. The candidate subcollections allow read, create and delete for the cleanup before each negotiation. Firestore does not require sign-in, because the home page checks a room before the tab signs in.

Old room documents may still hold `hostTokenHash`. Nothing reads it.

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

`app/api/turn/route.ts` reads these server-only variables. Never prefix them with `NEXT_PUBLIC_`, which would expose the token to the browser. Create the key in the Cloudflare dashboard under Realtime, TURN Server.

- `CLOUDFLARE_TURN_KEY_ID`
- `CLOUDFLARE_TURN_API_TOKEN`