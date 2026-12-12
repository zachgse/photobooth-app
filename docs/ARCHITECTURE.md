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

`notes.txt`, `notes02.txt`, `notes03-ui adjustments.txt` and `pagebackup.txt` are old planning notes. Nothing imports them.

## Joining a room

1. The host clicks Start. `app/page.tsx` creates `rooms/{roomId}`, stores the SHA-256 hash of a random host token as `hostTokenHash`, saves the token in `localStorage` under `photobooth-host-token-{roomId}` and opens `/room/{roomId}`.
2. The guest enters the code. The room is checked, the role is set to `guest` and the same page opens.
3. On mount, `room-content.tsx` decides the role. If the URL has `?host=TOKEN`, it saves the token to `localStorage` and removes the query from the address bar. It then hashes the stored token and compares it with `hostTokenHash` in the room document. A match means `host`. Anything else, including a room without `hostTokenHash`, means `guest`. A host shows a Copy host link button that copies `/room/{roomId}?host=TOKEN`, to open on another browser or device.
4. Every tab must claim a seat before connecting, and the seat it gets is its role. `useRoomSeat` runs a transaction on `rooms/{roomId}/host` or `rooms/{roomId}/guest` in the Realtime Database. A claim succeeds if the seat is empty or already holds this tab's client ID. A tab tries only the seat for its role. `onDisconnect` frees the seat when the tab closes, and the tab claims it again if it empties while the tab still holds it. A visitor who finds that seat taken is sent to `/?error=room-full`. Nothing that depends on the role, such as `start`, the `clockSync` write or a retake, runs until a seat is claimed.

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
- Either side reloads: its photos come back from `sessionStorage`.
- Host reloads: the stored token makes it host again, and it negotiates with the `guestJoin` already in the room.
- Host reopens the room in a new tab of the same browser: the token in `localStorage` makes it host. On another browser or device, the host opens the copied host link.
- Network drop: when the connection state becomes `failed`, the host negotiates again with the same guest.

`peerStatus` is `waiting` until the first connection, then `connected` or `disconnected`. While disconnected, `remoteStream` is `null`, the remote video shows the waiting placeholder, the capture buttons hide, and `room-content.tsx` shows a warning toast. When the peers connect again, a success toast replaces it.

## Synchronized capture

Both browsers take the photo at the same server time. No image is sent between them: each side captures its own webcam and its copy of the remote video.

1. `useServerClock` reads `.info/connected` and `.info/serverTimeOffset`, and reports `isSynced` after 1.5 seconds without a change.
2. Each side writes its state to `clockSync.{role}`. Buttons appear when both are `true` and `peerStatus` is `connected` (`canCapture`).
3. Either user clicks Capture, which writes `captureEvent` with `captureAt` set 4 seconds ahead (`PHOTO_TIME`).
4. `useCaptureSync` sees the new event ID on both sides, counts down and calls `capturePhoto`.
5. `capturePhoto` appends a `CapturedPair`, tagged with the capture event ID, to `images`. If either picture is missing, including when a video has no frame yet, it writes `captureFailEvent`. Both sides then remove the photo for that capture and show an error toast.
6. Retake writes `retakeEvent`. The initiator removes its last photo directly, the other side removes it through the listener.
7. At 4 photos, `handleGenerate` builds the strip and `GeneratedPhoto` replaces the session view.

`useCaptureSync` records the event IDs in its first snapshot without acting on them, so old events do not replay on join.

## Things to preserve

- Each user sees themselves on the left, so the two strips are not identical.
- Both videos are mirrored. The local one uses the `mirrored` prop. The remote one uses `-scale-x-100` on screen and a canvas flip in `captureScreenshot`. Change the two remote ones together.
- The local `Webcam` stays `muted` to prevent echo. The mute button turns off the outgoing audio track instead.
- `useCaptureSync` keeps callbacks in refs so its Firestore listener does not resubscribe on every render.
