# Architecture

## File map

| File | Responsibility |
| --- | --- |
| `app/layout.tsx` | Root layout. Sets the site metadata, including Open Graph and Twitter tags. Wraps every page in `RTCContextProvider` and mounts `ToastContainer` |
| `app/opengraph-image.png`, `app/twitter-image.png` | Link preview images. Copies of `app/favicon.ico`, which is a 512×512 PNG |
| `app/page.tsx` | Home. Creates a room, with a new ID if the first one exists, or joins one by code. Shows the `?error=room-not-found` and `?error=room-full` toasts |
| `app/api/turn/route.ts` | GET route. Asks Cloudflare for short-lived TURN credentials using the server-only token, removes port 53 URLs, and returns `{ iceServers }`. Returns 500 when the env vars are missing and 502 when Cloudflare fails |
| `app/globals.css` | Tailwind import and the tiled page background |
| `app/room/[roomId]/page.tsx` | Server component. Uppercases the ID, checks the room exists, redirects home if not |
| `app/room/[roomId]/_components/room-content.tsx` | Client component that runs the session. It first shows a "Choose your strip" screen with `StripDesignPicker` and a Continue button, then the session: webcams, capture, retake, mute, previews. The picker screen is skipped when photos are restored from `sessionStorage`. Exports `CapturedPair` |
| `app/room/[roomId]/_components/generated-photo.tsx` | Result screen with the printer animation and download link |
| `components/photobooth-strip.tsx` | `generatePhotoboothStrip`, draws the 600x1800 strip on a canvas and returns a PNG data URL. Takes a `design` option (`STRIP_DESIGNS`: classic, mint, strawberry, chick, lavender, peach) that changes colors and decorations but keeps the photo layout. Draws all 4 slots, with a placeholder in empty ones. `readStoredStripDesign` reads the user's choice from localStorage key `photobooth-strip-design` and falls back to `classic`. Not a React component |
| `components/strip-design-picker.tsx` | `StripDesignPicker`, a carousel of strip design previews: the selected design in a large center card, the previous and next designs (wrapping around) in smaller side cards with arrow buttons over them. Arrows, clicking a side card, swiping and the Left and Right arrow keys change the selection. The three cards slide in the direction of travel and fade (`motion/react`, fade only with reduced motion). The other designs sit in an `sr-only` list so every name stays in the DOM. Takes no props: it reads and writes the choice in localStorage itself through `useSyncExternalStore`. Used only on the room's "Choose your strip" screen, which both people see after Create, Join or opening a link, before the camera starts. The strip uses whichever design is saved when the 4th photo arrives. The choice is local to each browser and is never sent to Firebase, so the two participants can pick different designs |
| `components/timer.tsx` | Countdown overlay |
| `components/toast.tsx` | `customToast` wrapper and `TOAST_IDS` |
| `context/RTCContext.tsx` | Peer connection, offer and answer signaling, ICE candidates, reconnection, remote stream, peer status, user role. Exposes `useRTC` with `start`, `stop`, `peerStatus`, `remoteStream`, `remoteMuted`, `setLocalMuted`, `role` and `setRole` |
| `helper/useServerClock.ts` | Estimates server time from the Realtime Database offset |
| `helper/useCaptureSync.ts` | Listens for capture, capture-fail and retake events and runs the countdown |
| `helper/useRoomSeat.ts` | Signs in anonymously, claims whichever of the two seats is free in the Realtime Database, returns that seat as the role, and sends a visitor who finds both taken to `/?error=room-full` |
| `helper/utils.ts` | `generateRoomId` and `captureScreenshot` |
| `lib/firebase.ts` | Firebase setup. Exports `db` (Firestore, forced long polling), `rtdb` (Realtime Database) and `auth` (Firebase Auth, for anonymous sign-in before claiming a seat) |
| `database.rules.json`, `firestore.rules` | Security rules for the Realtime Database and Firestore. See `docs/DATA_MODEL.md` |
| `firebase.json` | Firebase CLI config. Points `firebase deploy` at the two rules files |

`notes.txt`, `notes02.txt`, `notes03-ui adjustments.txt` and `pagebackup.txt` are old planning notes. Nothing imports them.

## Joining a room

Both people are equal participants. The two seats are called `host` and `guest`. The UI names them only in the status toast (see "Status toast"). Otherwise they only decide which tab sends the WebRTC offer (`host`) and which answers (`guest`), and they key `clockSync` and `captures`.

1. Someone clicks Start. `app/page.tsx` creates `rooms/{roomId}` with `createdAt` and opens `/room/{roomId}`.
2. The other person enters the code. The room is checked and the same page opens.
3. Every tab must claim a seat before connecting, and the seat it gets is its role. `useRoomSeat` signs in anonymously with Firebase Auth if the browser has no user yet. It then runs a transaction on the seat in the Realtime Database and writes `{ clientId, uid }`. A claim succeeds if the seat is empty or already holds this tab's client ID. The tab first tries the seat it held last, stored in `sessionStorage` under `photobooth-seat-{roomId}`, and otherwise `host` then `guest`. If both seats are taken, it sends the visitor to `/?error=room-full`. `onDisconnect` frees the seat when the tab closes, and the tab claims it again if it empties while the tab still holds it. Only the signed-in user whose `uid` the seat holds can remove it. Nothing that depends on the role, such as `start`, the `clockSync` write or a retake, runs until a seat is claimed. Once it is, every participant sees the "You have joined the session" toast.

Once a seat is claimed, `room-content.tsx` copies the role into `RTCContextProvider` state with `setRole`.

## WebRTC connection

Signaling goes through the room document in Firestore. Media goes peer to peer when possible, and through Cloudflare's TURN relay when a direct path fails.

1. The `Webcam` mounts only after the user clicks Continue on the strip picker screen, or straight away when photos were restored. `react-webcam` calls `handleUserMedia` once the camera is ready, which stores the stream. An effect then calls `start(roomId, role, stream)` and calls `stop()` on unmount.
2. `start` fetches `/api/turn` once and uses the result for every peer connection in that session. If the fetch fails or returns no servers, it falls back to Google STUN only and shows a warning toast that connecting may fail on some networks. The server logs `TURN CONFIG ERROR` or `TURN CREDENTIALS ERROR` with the cause. Signaling starts after the fetch, and is skipped if `stop()` or a newer `start` ran in the meantime.
3. The guest writes a new `guestJoin` id each time it starts, then listens for an `offer` addressed to that id.
4. The host listens to the room. Whenever `guestJoin` is new, it starts a negotiation: a fresh peer connection and `sessionId`, an `offer` carrying both ids, and listeners for the matching `answer` and `answerCandidates`.
5. The guest answers each offer with a new `sessionId` on a fresh peer connection, and listens for `offerCandidates` of that session.
6. Each side writes ICE candidates as separate documents tagged with the `sessionId`. Remote candidates are buffered until the remote description is set.
7. `ontrack` sets `remoteStream`, and `room-content.tsx` attaches it to the remote `<video>`.
8. Every peer connection also opens a `status` data channel. Both sides create it with `negotiated: true, id: 0`, so it needs no extra signaling. It carries the mute state as JSON `{ muted }`. See "Mute indicator".

Starting a negotiation closes the previous peer connection and unsubscribes its listeners. The host then deletes all old candidate documents before it creates the new offer. A counter drops a negotiation that a newer one has replaced while it waits. When a connection becomes `disconnected` or `failed`, each side deletes its own candidates for that session.

## Reconnection

- Guest reloads: it keeps its seat through the client ID in `sessionStorage`, writes a new `guestJoin`, and the host negotiates again.
- Either side reloads: its photos come back from `sessionStorage`, including photos still waiting for an outcome. `useCaptureSync` passes the outcomes already in `captures` from its first snapshot, so a restored photo whose capture is already decided is kept or dropped at once. Restored photos render only after hydration (`isHydrated` from `useSyncExternalStore`), so the first client render matches the server HTML.
- Host reloads: it keeps its seat through the client ID in `sessionStorage`, and it negotiates with the `guestJoin` already in the room.
- A participant leaves and someone else joins: the newcomer takes the free seat, whichever it is.
- Network drop: when the connection state becomes `failed`, the host negotiates again with the same guest.

`peerStatus` is `waiting` until the first connection, then `connected` or `disconnected`. While disconnected, `remoteStream` is `null`, the remote video shows the waiting placeholder, the capture buttons hide, and the status toast shows a disconnect warning. When the peers connect again, an "Other user reconnected" toast shows.

## Status toast

`room-content.tsx` shows one status toast (`TOAST_IDS.WAITING`) while `canCapture` is false and no strip is generated. It changes the text in place with `customToast.update`. Once the role is known, it watches the other seat in the Realtime Database (`otherSeated`).

| Who | State | Message |
| --- | --- | --- |
| Anyone | No role yet | Preparing the photobooth |
| Host | Has not clicked Continue | Preparing the photobooth |
| Host | Other seat empty | Waiting for guest |
| Host | Other seat empty, `peerStatus` is `disconnected` | Other user has been disconnected. Waiting for the guest to join (warning) |
| Host | Other seat taken, not connected | Guest is choosing photobooth strip |
| Host | Connected, clocks not synced | Preparing the photobooth |
| Guest | `peerStatus` is `disconnected` | Other user has been disconnected. Waiting for them to reconnect (warning) |
| Guest | Otherwise | Joining photobooth |

"Guest is choosing photobooth strip" is inferred from the seat. It also covers the few seconds of connecting after the guest clicks Continue.

## Mute indicator

1. The mute button sets `audioTrack.enabled` on the local stream, and an effect in `room-content.tsx` passes `isMuted` to `setLocalMuted`.
2. `setLocalMuted` keeps the value in a ref and sends `{ muted }` on the `status` channel if it is open. When a channel opens, it sends the current value, so the state survives renegotiation and reaches a partner who joins late.
3. A message sets `remoteMuted` only if it comes from the current negotiation. `remoteMuted` resets to `false` on `stop`, at the start of each negotiation, and when the connection becomes `failed`. It is kept on `disconnected`, because the connection can recover on its own without reopening the channel. The remote tile hides the badge anyway while `remoteStream` is `null`.
4. Each video tile shows a `FaMicrophoneSlash` badge in its bottom-left corner: the local tile when `isMuted`, the remote tile when `remoteStream` is set and `remoteMuted` is `true`.

## Synchronized capture

Both browsers take the photo at the same server time. No image is sent between them: each side captures its own webcam and its copy of the remote video.

1. `useServerClock` reads `.info/connected` and `.info/serverTimeOffset`, and reports `isSynced` after 1.5 seconds without a change.
2. Each side writes its state to `clockSync.{role}`. Buttons appear when both are `true` and `peerStatus` is `connected` (`canCapture`).
3. Either user clicks Capture. A transaction writes `captureEvent` with `captureAt` set 3 seconds ahead (`PHOTO_TIME`), and deletes `captures` entries that are no longer needed: undecided or `failed` ones untouched for 10 minutes, and `ok` or `retaken` ones untouched for 24 hours. A tab ignores stored photos older than 24 hours, so a reload a day later starts with an empty strip.
4. `useCaptureSync` sees the new event ID on both sides, counts down 3, 2, 1 and calls `capturePhoto`. `capturePhoto` grabs both frames first, then shows "Smile!" with a short white flash, so the flash is never in the photo. A failed capture shows no flash.
5. Firestore decides each capture's outcome once, in `captures.{captureId}.result`, and both sides follow it.
   - `capturePhoto` builds a `CapturedPair`, tagged with the capture event ID, and keeps it as pending.
   - `reportSuccess` runs a transaction that sets `captures.{id}.{role}`. If the other role is already set, it also sets `result` to `ok`.
   - `captureScreenshot` releases its canvas after reading it and returns nothing when the remote video is not ready (`readyState` below 2) or the canvas gives no JPEG. A local screenshot that is not an image counts as missing too. `generatePhotoboothStrip` also releases its canvas, and rejects a photo that decodes to zero size. This avoids blank photos in in-app browsers such as Messenger's, which run out of canvas memory.
   - If either picture is missing, including when a video has no frame yet, `reportFailure` runs a transaction that sets `result` to `failed`.
   - If no outcome arrives within 5 seconds (`CONFIRM_TIMEOUT`), the side with the pending pair calls `reportFailure`. It retries if the call throws. This covers a partner that reloaded during the countdown or went offline. A pair pending for 24 hours (`SESSION_TTL`) is dropped locally with no write, because its `ok` entry may already be pruned.
   - Both transactions do nothing once `result` is set, so a late success cannot turn `failed` into `ok`.
   - `useCaptureSync` reports each new outcome through `onCaptureResult`. On `ok` the pending pair joins `images`. On `failed` it is dropped and an error toast shows.
   - After applying an outcome, `acknowledgeResult` sets `captures.{id}.seen.{role}` in a transaction, only if the entry still holds that outcome. The second side to acknowledge deletes the entry.
6. Retake is an outcome too. `retakeCapture` changes the last photo's `result` from `ok` to `retaken` and clears `seen`, or recreates the entry as `retaken` if it was already deleted. The initiator removes the photo directly. Both sides then drop it through `onCaptureResult`, show the retake toast and acknowledge again. A photo without a `captureId` is removed locally only.
7. At 4 photos, an effect on `images` builds the strip, ignoring the result if `images` changed meanwhile, and `GeneratedPhoto` replaces the session view.

`useCaptureSync` reports a result again whenever it changes for the same ID, such as `ok` to `retaken`.

`useCaptureSync` does not subscribe until the seat role is known. It records the `captureEvent` ID in its first snapshot without acting on it, so an old capture does not replay on join. It does pass on the outcomes in `captures`, with `initial` set to `true`. This is how a tab that reloaded applies every retake and result it missed. An ID that is not pending or shown is only recorded.

## Things to preserve

- Each user sees themselves on the left, so the two strips are not identical.
- Both videos are mirrored. The local one uses the `mirrored` prop. The remote one uses `-scale-x-100` on screen and a canvas flip in `captureScreenshot`. Change the two remote ones together.
- The local `Webcam` stays `muted` to prevent echo. The mute button turns off the outgoing audio track instead.
- `useCaptureSync` keeps callbacks in refs so its Firestore listener does not resubscribe on every render.
