# Architecture

## File map

| File | Responsibility |
| --- | --- |
| `app/layout.tsx` | Root layout. Wraps every page in `RTCContextProvider` and mounts `ToastContainer` |
| `app/page.tsx` | Home. Creates a room as host or joins one by code as guest. Shows the `?error=room-not-found` toast |
| `app/globals.css` | Tailwind import and the tiled page background |
| `app/room/[roomId]/page.tsx` | Server component. Uppercases the ID, checks the room exists, redirects home if not |
| `app/room/[roomId]/_components/room-content.tsx` | Client component that runs the session: webcams, capture, retake, mute, previews. Exports `CapturedPair` |
| `app/room/[roomId]/_components/generated-photo.tsx` | Result screen with the printer animation and download link |
| `components/photobooth-strip.tsx` | `generatePhotoboothStrip`, draws the 600x1800 strip on a canvas and returns a PNG data URL. Not a React component |
| `components/timer.tsx` | Countdown overlay |
| `components/toast.tsx` | `customToast` wrapper and `TOAST_IDS` |
| `context/RTCContext.tsx` | Peer connection, offer and answer signaling, remote stream, user role. Exposes `useRTC` |
| `helper/useServerClock.ts` | Estimates server time from the Realtime Database offset |
| `helper/useCaptureSync.ts` | Listens for capture and retake events and runs the countdown |
| `helper/utils.ts` | `generateRoomId` and `captureScreenshot` |
| `lib/firebase.ts` | Firebase setup. Exports `db` (Firestore, forced long polling) and `rtdb` (Realtime Database) |

`notes.txt`, `notes02.txt`, `notes03-ui adjustments.txt` and `pagebackup.txt` are old planning notes. Nothing imports them.

## Joining a room

1. The host clicks Start. `app/page.tsx` creates `rooms/{roomId}`, sets the role to `host` and opens `/room/{roomId}`.
2. The guest enters the code. The room is checked, the role is set to `guest` and the same page opens.
3. Someone who opens the room URL directly has a `null` role, which `room-content.tsx` treats as `guest`.

The role lives only in React state, so it must survive navigation through `RTCContextProvider` in the root layout. A page reload clears it.

## WebRTC connection

Signaling goes through the room document in Firestore. Media goes peer to peer, using Google STUN servers and no TURN server.

1. `react-webcam` calls `handleUserMedia` once the camera is ready, which calls `createConnection(stream)`.
2. The host runs `handleOffer`: writes `offer` and `offerCandidates`, then listens for the answer.
3. The guest runs `handleAnswer`: reads `offer` once, writes `answer` and `answerCandidates`, then listens for host candidates.
4. `ontrack` sets `remoteStream`, and `room-content.tsx` attaches it to the remote `<video>`.

## Synchronized capture

Both browsers take the photo at the same server time. No image is sent between them: each side captures its own webcam and its copy of the remote video.

1. `useServerClock` reads `.info/connected` and `.info/serverTimeOffset`, and reports `isSynced` after 1.5 seconds without a change.
2. Each side writes its state to `clockSync.{role}`. Buttons appear when both are `true` (`canCapture`).
3. Either user clicks Capture, which writes `captureEvent` with `captureAt` set 4 seconds ahead (`PHOTO_TIME`).
4. `useCaptureSync` sees the new event ID on both sides, counts down and calls `capturePhoto`.
5. `capturePhoto` appends a `CapturedPair` to `images`. It skips silently if either picture is missing.
6. Retake writes `retakeEvent`. The initiator removes its last photo directly, the other side removes it through the listener.
7. At 4 photos, `handleGenerate` builds the strip and `GeneratedPhoto` replaces the session view.

`useCaptureSync` records the event IDs in its first snapshot without acting on them, so old events do not replay on join.

## Things to preserve

- Each user sees themselves on the left, so the two strips are not identical.
- Both videos are mirrored. The local one uses the `mirrored` prop. The remote one uses `-scale-x-100` on screen and a canvas flip in `captureScreenshot`. Change the two remote ones together.
- The local `Webcam` stays `muted` to prevent echo. The mute button turns off the outgoing audio track instead.
- `useCaptureSync` keeps callbacks in refs so its Firestore listener does not resubscribe on every render.
