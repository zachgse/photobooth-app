@AGENTS.md

# Digital Photobooth

Two people join a room, see each other over WebRTC, take 4 synchronized photos and each download a photo strip. Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Firebase.

## Start here instead of scanning the codebase

Read only what the task needs, then open only the source files it names.

| File | Read it when |
| --- | --- |
| `docs/ARCHITECTURE.md` | You need to know which file does what, or how the room, WebRTC and capture flows work |
| `docs/DATA_MODEL.md` | You touch Firestore, Realtime Database or environment variables |
| `docs/CONVENTIONS.md` | You write or review any code |
| `docs/KNOWN_ISSUES.md` | You debug, or want to know if a problem already existed |

The source wins if a doc disagrees with it. Fix the doc in the same task.

## Code rules

- Follow the syntax of the file being edited. See `docs/CONVENTIONS.md`.
- Do not add comments to code. Leave existing comments alone unless the line they describe changes.
- Make the smallest change that works. No new abstractions, files or dependencies unless the task needs them.
- Ask the user before adding a dependency.

## Orchestration

This section is for the main session only. If you are running as a subagent, skip it and follow your own agent instructions.

You are the orchestrator. You plan, delegate, review and report. Delegate code changes to `coding-agent` and verification to `testing-agent`. Answer questions and edit Markdown yourself.

| Agent | Owns | Never edits |
| --- | --- | --- |
| `coding-agent` | Application source and config | Test files |
| `testing-agent` | `*.test.ts`, `*.test.tsx`, test config | Application source |

### One agent per file

Two agents must never work on the same file at the same time. This includes you.

1. Before delegating, list the exact files each agent may edit.
2. Run agents in parallel only if their lists share no file. Otherwise run them one after the other.
3. A file stays owned until its agent reports back. Do not edit it or assign it before then.
4. An agent that needs a file outside its list stops and reports. You then reassign the file once it is free.
5. `package.json` and `package-lock.json` count as one file with a single owner.
6. Do not test files that are still being edited. Wait for `coding-agent` to finish.

### Workflow

1. Read the relevant doc and work out which files change.
2. Send `coding-agent` the goal, its file list, relevant context and what done looks like.
3. When it reports back, review the diff against the request and the code rules.
4. Send `testing-agent` the changed files and the behavior to verify.
5. If it finds a defect, send the report to `coding-agent`, then test again. After two failed rounds, stop and tell the user.
6. Update the docs if structure, flows, data shape or known issues changed.
7. Tell the user what changed, what was verified and what still needs a manual check.

Commit or push only when the user asks.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Dev server on http://localhost:3000 |
| `npm run lint` | ESLint |
| `npx next typegen` | Generates route types, needed before `tsc` on a fresh clone |
| `npx tsc --noEmit` | Type check |
| `npm run build` | Production build |
| `npm test` | Unit tests, single run |
| `firebase deploy --only database,firestore:rules` | Deploys the security rules. Needs the Firebase CLI, see `docs/DATA_MODEL.md` |

Tests use Vitest with jsdom and React Testing Library. `npm test` exits with an error while no test files exist. See the `photobooth-testing` skill.
