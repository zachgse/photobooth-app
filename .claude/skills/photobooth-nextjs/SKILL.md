---
name: photobooth-nextjs
description: Next.js 16, WebRTC and Firebase guidance for this photobooth app. Use when writing or changing pages, components, hooks, the RTC context or Firestore code in this project.
---

# Photobooth Next.js

## Check the bundled docs first

This Next.js version differs from older ones. Read the matching guide in `node_modules/next/dist/docs/01-app/` before using a Next.js API.

| Topic | File |
| --- | --- |
| Layouts and pages | `01-getting-started/03-layouts-and-pages.md` |
| Navigation | `01-getting-started/04-linking-and-navigating.md` |
| Server and client components | `01-getting-started/05-server-and-client-components.md` |
| Fetching data | `01-getting-started/06-fetching-data.md` |
| Changing data | `01-getting-started/07-mutating-data.md` |
| Caching | `01-getting-started/08-caching.md` |
| Errors | `01-getting-started/10-error-handling.md` |
| Images | `01-getting-started/12-images.md` |
| Metadata | `01-getting-started/14-metadata-and-og-images.md` |
| Route handlers | `01-getting-started/15-route-handlers.md` |
| Environment variables | `02-guides/environment-variables.md` |
| Functions, components, config | `03-api-reference/` |

## Next.js

- `params` is a `Promise`. Await it, as in `app/room/[roomId]/page.tsx`.
- Keep `page.tsx` on the server when it only loads or checks data, and put interaction in a `_components/` client component.
- Camera, canvas, `window` and `RTCPeerConnection` work only in the browser. Use them in effects or event handlers, not during render.
- `redirect` throws. Do not call it inside a `try` block.
- Variables read in the browser need the `NEXT_PUBLIC_` prefix.

## WebRTC

- Keep peer connection logic in `context/RTCContext.tsx`.
- Add tracks before creating an offer or answer.
- Call `addIceCandidate` only after the remote description is set.
- Check any signaling change from both the host and guest side.

## Firebase

- Import `db` and `rtdb` from `@/lib/firebase`. Never initialize Firebase elsewhere.
- Use `updateDoc` for room changes. `setDoc` replaces the whole document.
- Listeners run on the writer's own browser too. Guard by role or event ID, as in `helper/useCaptureSync.ts`.
- Use `getServerTime()` for anything both users must do together, not `Date.now()`.
- If a room field changes, say so in your report so `docs/DATA_MODEL.md` gets updated.
