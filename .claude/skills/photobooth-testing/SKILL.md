---
name: photobooth-testing
description: How to verify and test this photobooth app, covering lint, types, build, unit tests and two-browser manual checks. Use when checking a change or writing tests in this project.
---

# Photobooth testing

## Checks

Run these in order for every change.

1. `npx next typegen`
2. `npx tsc --noEmit`
3. `npm run lint`
4. `npm test`, if any test files exist
5. `npm run build`

Lint already fails with the problems listed in `docs/KNOWN_ISSUES.md`. Only new problems count against a change. Skip the build if a dev server is running and say so in the report.

## Unit tests

Vitest 4 runs with jsdom and React Testing Library, configured in `vitest.config.mts`. Stay on version 4 while `@types/node` is on 20, since Vitest 5 does not support it.

- Place a test next to its source file as `name.test.ts` or `name.test.tsx`.
- Run all tests with `npm test`, or one file with `npx vitest run <file>`. Do not use watch mode.
- Import `test`, `expect`, `vi` and others from `vitest`. Globals are off, so call `afterEach(cleanup)` in files that render more than once.
- Mock `@/lib/firebase`, `firebase/firestore` and `firebase/database`. Tests must never reach the real Firebase project.
- Use fake timers for countdown and clock tests.
- `async` server components such as `app/room/[roomId]/page.tsx` are not supported by Vitest. Cover them manually.

Best places to start:

| Target | Worth testing |
| --- | --- |
| `helper/utils.ts` | Room ID format, `captureScreenshot` with no video |
| `helper/useServerClock.ts` | Sync after the settle time, reset on disconnect |
| `helper/useCaptureSync.ts` | Ignores old events on join, captures once per event, retake only affects the other user |
| `components/timer.tsx` | Number shown, then "Smile!" at 1 |

jsdom has no WebRTC, camera or real canvas. Do not build large mocks for them. Use a manual check.

## Manual check

A full session needs two browsers with cameras, and it writes to the real Firebase project. Do not start one yourself. List the steps that matter for the change:

1. Host creates a room and guest joins with the code.
2. Both see and hear each other, and neither hears themselves.
3. Capture counts down together and adds one photo on both sides.
4. Retake removes the last photo on both sides.
5. Mute stops the other side from hearing the user.
6. After 4 photos, both get a strip and can download it.
7. An unknown room code shows an error on the home page.
8. The layout works at mobile and desktop widths.
