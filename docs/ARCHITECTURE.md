# Architecture

## File map

| File | Responsibility |
| --- | --- |
| `app/layout.tsx` | Root layout. Wraps every page in `RTCContextProvider` and mounts `ToastContainer` |
| `app/page.tsx` | Home. Creates a room as host, with a new ID if the first one exists, or joins one by code as guest. Shows the `?error=room-not-found` and `?error=room-full` toasts |
| `app/globals.css` | Tailwind import and the tiled page background |
| `app/room/[roomId]/page.tsx` | Server component. Uppercases the ID, checks the room exists, redirects home if not |
| `app/room/[roomId]/_components/room-content.tsx` | Client component that runs the session: webcams, capture, retake, mute, previews. Exports `CapturedPair` |
| `app/room/[roomId]/_components/generated-photo.tsx` | Result screen with the printer animation and download link |
| `components/photobooth-strip.tsx` | `generatePhotoboothStrip`, draws the 600x1800 strip on a canvas and returns a PNG data URL. Not a React component |
| `components/timer.tsx` | Countdown overlay |
| `components/toast.tsx` | `customToast` wrapper and `TOAST_IDS` |
| `context/RTCContext.tsx` | Peer connection, offer and answer signaling, ICE candidates, reconnection, remote stream, peer status, user role. Exposes `useRTC` with `start`, `stop`, `peerStatus`, `remoteStream`, `role` and `setRole` |
| `helper/useServerClock.ts` | Estimates server time from the Realtime Database offset |
| `helper/useCaptureSync.ts` | Listens for capture, capture-fail and retake events and runs the countdown |
| `helper/useRoomSeat.ts` | Claims the given host or guest seat in the Realtime Database, returns the role once claimed, and sends a visitor who finds the seat taken to `/?error=room-full` |
| `helper/utils.ts` | `generateRoomId` and `captureScreenshot` |
| `lib/firebase.ts` | Firebase setup. Exports `db` (Firestore, forced long polling) and `rtdb` (Realtime Database) |
| `lib/firebase-admin.ts` | Server-only Firebase Admin setup from the service account variables. Exports `adminDb` (Firestore) and `adminRtdb` (Realtime Database) |
| `app/api/rooms/[roomId]/host/route.ts` | `POST { token, clientId }`. Checks the SHA-256 of `token` against `hostTokenHash`, then claims `rooms/{roomId}/host` for `clientId`. Returns 200, 400, 403, 404, 409 or 500 |

`notes.txt`, `notes02.txt`, `notes03-ui adjustments.txt` and `pagebackup.txt` are old planning notes. Nothing imports them.

## Joining a room

1. The host clicks Start. `app/page.tsx` creates `rooms/{roomId}`, stores the SHA-256 hash of a random host token as `hostTokenHash`, saves the token in `localStorage` under `photobooth-host-token-{roomId}` and opens `/room/{roomId}`.
2. The guest enters the code. The room is checked, the role is set to `guest` and the same page opens.
3. On mount, `room-content.tsx` decides the role. If the URL has `?host=TOKEN`, it saves the token to `localStorage` and removes the query from the address bar. It then hashes the stored token and compares it with `hostTokenHash` in the room document. A match means `host`. Anything else, including a room without `hostTokenHash`, means `guest`. A host shows a Copy host link button that copies `/room/{roomId}?host=TOKEN`, to open on another browser or device.
4. Every tab must claim a seat before connecting, and the seat it gets is its role. For the guest seat, `useRoomSeat` runs a transaction on `rooms/{roomId}/guest` in the Realtime Database. For the host seat, it posts the host token and client ID to `/api/rooms/{roomId}/host`. The route checks the token on the server and runs the same transaction with the Admin SDK. Clients cannot set the host seat themselves, only remove it. A claim succeeds if the seat is empty or already holds this tab's client ID. A tab tries only the seat for its role. `onDisconnect` frees the seat when the tab closes, and the tab claims it again if it empties while the tab still holds it. A visitor who finds that seat taken is sent to `/?error=room-full`. Nothing that depends on the role, such as `start`, the `clockSync` write or a retake, runs until a seat is claimed.

Once a seat is claimed, `room-content.tsx` copies the role into `RTCContextProvider` state with `setRole`. The role set on the home page is not used to pick a seat.

## WebRTC connection

Signaling goes through the room document in Firestore. Media goes peer to peer, using Google STUN servers and no TURN server.

1. `react-webcam` calls `handleUserMedia` once the camera is ready, which stores the stream. An effect then calls `start(roomId, role, stream)` and calls `stop()` on unmount.
2. The guest writes a new `guestJoin` id each time it starts, then listens for an `offer` addressed to that id.
3. The host listens to the room. Whenever `guestJoin` is new, it starts a negotiation: a fresh peer connection and `sessionId`, an `offer` carrying both ids, and listeners for the matching `answer` and `answerCandidates`.
4. The guest answers each offer with a new `sessionId` on a fresh peer connection, and listens for `offerCandidates` of that session.
5. Each side writes ICE candidates as separate documents tagged with the `sessionId`. Remote candidates are buffered until the remote description is set.
6. `ontrack` sets `remoteStream`, and `room-content.tsx` attaches it to the remote `<video>`.

Starting a negotiation closes the previous peer connection and unsubscribes its listeners. The host then deletes all old candidate documents before it creates the new offer. A counter drops a negotiation that a newer one has replaced while it waits. When a connection becomes `disconnected` or `failed`, each side deletes its own candidates for that session.

## Reconnection

- Guest reloads: it keeps its seat through the client ID in `sessionStorage`, writes a new `guestJoin`, and the host negotiates again.
- Either side reloads: its photos come back from `sessionStorage`, including photos still waiting for an outcome. `useCaptureSync` passes the outcomes already in `captures` from its first snapshot, so a restored photo whose capture is already decided is kept or dropped at once. Restored photos render only after hydration (`isHydrated` from `useSyncExternalStore`), so the first client render matches the server HTML.
- Host reloads: the stored token makes it host again, and it negotiates with the `guestJoin` already in the room.
- Host reopens the room in a new tab of the same browser: the token in `localStorage` makes it host. On another browser or device, the host opens the copied host link.
- Network drop: when the connection state becomes `failed`, the host negotiates again with the same guest.

`peerStatus` is `waiting` until the first connection, then `connected` or `disconnected`. While disconnected, `remoteStream` is `null`, the remote video shows the waiting placeholder, the capture buttons hide, and `room-content.tsx` shows a warning toast. When the peers connect again, a success toast replaces it.

## Synchronized capture

Both browsers take the photo at the same server time. No image is sent between them: each side captures its own webcam and its copy of the remote video.

1. `useServerClock` reads `.info/connected` and `.info/serverTimeOffset`, and reports `isSynced` after 1.5 seconds without a change.
2. Each side writes its state to `clockSync.{role}`. Buttons appear when both are `true` and `peerStatus` is `connected` (`canCapture`).
3. Either user clicks Capture. A transaction writes `captureEvent` with `captureAt` set 4 seconds ahead (`PHOTO_TIME`), and deletes `captures` entries that are no longer needed: undecided or `failed` ones untouched for 10 minutes, and `ok` or `retaken` ones untouched for 24 hours. A tab ignores stored photos older than 24 hours, so a reload a day later starts with an empty strip.
4. `useCaptureSync` sees the new event ID on both sides, counts down and calls `capturePhoto`.
5. Firestore decides each capture's outcome once, in `captures.{captureId}.result`, and both sides follow it.
   - `capturePhoto` builds a `CapturedPair`, tagged with the capture event ID, and keeps it as pending.
   - `reportSuccess` runs a transaction that sets `captures.{id}.{role}`. If the other role is already set, it also sets `result` to `ok`.
   - If either picture is missing, including when a video has no frame yet, `reportFailure` runs a transaction that sets `result` to `failed`.
   - If no outcome arrives within 5 seconds (`CONFIRM_TIMEOUT`), the side with the pending pair calls `reportFailure`. It retries if the call throws. This covers a partner that reloaded during the countdown or went offline. A pair pending for 24 hours (`SESSION_TTL`) is dropped locally with no write, because its `ok` entry may already be pruned.
   - Both transactions do nothing once `result` is set, so a late success cannot turn `failed` into `ok`.
   - `useCaptureSync` reports each new outcome through `onCaptureResult`. On `ok` the pending pair joins `images`. On `failed` it is dropped and an error toast shows.
   - After applying an outcome, `acknowledgeResult` sets `captures.{id}.seen.{role}` in a transaction, only if the entry still holds that outcome. The second side to acknowledge deletes the entry.
6. Retake is an outcome too. `retakeCapture` changes the last photo's `result` from `ok` to `retaken` and clears `seen`, or recreates the entry as `retaken` if it was already deleted. The initiator removes the photo directly. Both sides then drop it through `onCaptureResult`, show the retake toast and acknowledge again. A photo without a `captureId` is removed locally only.
7. At 4 photos, `handleGenerate` builds the strip and `GeneratedPhoto` replaces the session view.

`useCaptureSync` reports a result again whenever it changes for the same ID, such as `ok` to `retaken`.

`useCaptureSync` does not subscribe until the seat role is known. It records the `captureEvent` ID in its first snapshot without acting on it, so an old capture does not replay on join. It does pass on the outcomes in `captures`, with `initial` set to `true`. This is how a tab that reloaded applies every retake and result it missed. An ID that is not pending or shown is only recorded.

## Things to preserve

- Each user sees themselves on the left, so the two strips are not identical.
- Both videos are mirrored. The local one uses the `mirrored` prop. The remote one uses `-scale-x-100` on screen and a canvas flip in `captureScreenshot`. Change the two remote ones together.
- The local `Webcam` stays `muted` to prevent echo. The mute button turns off the outgoing audio track instead.
- `useCaptureSync` keeps callbacks in refs so its Firestore listener does not resubscribe on every render.
