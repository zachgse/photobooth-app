# Conventions

Match the file you are editing first. These are the patterns used across the project.

## Syntax

- 4-space indentation in app code. `app/layout.tsx`, `lib/firebase.ts` and config files use 2.
- Double quotes and semicolons.
- No new code comments.
- Components use `import React from "react"` with `React.useState<Type>()`, `React.useRef` and `React.useEffect`. Hooks in `helper/` use named imports such as `useEffect`.
- Pages and route components are `export default function`. Shared components, hooks and helpers are named exports.
- Event handlers are `const` arrow functions inside the component.
- Props and data shapes are `interface`. Unions such as `Role` are `type`.
- Use the `@/` alias for new imports across folders, and `./` within a folder.

## Placement

| Kind | Location | File name |
| --- | --- | --- |
| Component used by one route | `_components/` in that route | `kebab-case.tsx` |
| Shared component | `components/` | `kebab-case.tsx` |
| Hook | `helper/` | `useCamelCase.ts` |
| Small pure helper | `helper/utils.ts` | |
| Context | `context/` | `NameContext.tsx` |

## Patterns

- Style with Tailwind classes, and use `clsx` for conditional ones. `md:` is the main breakpoint.
- Show messages through `customToast` with an ID from `TOAST_IDS`, never `react-toastify` directly.
- Use icons from `react-icons` and animation from `motion/react`.
- Check `snapshot.exists()` or use optional chaining on Firestore data.
- Return the unsubscribe function from effects that open a listener.
- Read context as `const context = useRTC()` and access it with `context?.`, since it can be `null`.
- Log failures with `console.error`.
