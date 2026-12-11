# Data model

## Firestore: `rooms/{roomId}`

`roomId` is up to 6 uppercase letters and digits from `generateRoomId`.

| Field | Shape | Written by | Read by |
| --- | --- | --- | --- |
| `createdAt` | `Date` | `app/page.tsx` | Nothing |
| `offer` | `{ sdp, type }` | Host, `RTCContext.tsx` | Guest |
| `answer` | `{ sdp, type }` | Guest, `RTCContext.tsx` | Host |
| `offerCandidates` | One ICE candidate, overwritten each time | Host | Guest |
| `answerCandidates` | One ICE candidate, overwritten each time | Guest | Host |
| `clockSync` | `{ host: boolean, guest: boolean }` | `room-content.tsx` | `room-content.tsx` |
| `captureEvent` | `{ id, captureAt }`, server time in milliseconds | `room-content.tsx` | `useCaptureSync.ts` |
| `retakeEvent` | `{ id, initiatedBy: "host" \| "guest" }` | `room-content.tsx` | `useCaptureSync.ts` |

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
