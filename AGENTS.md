## Project Rules

- Always use `bun`.
- Reach for `effect` for typed errors, schema decoding, and IO boundaries. Use Context7 to find idiomatic Effect v4 patterns.
- When changing client state, loading, storage, or share-link behavior (`src/domain/app-state.ts`, `src/App.tsx`, `src/effects/storage.ts`, `src/effects/dataset.ts`), use the project-local `verify-meettime` skill to keep the TLA+ model and code in sync.

## UI Rules

- Always reach for official `shadcn` (`--base ui-sdk`) primitives before implementing UI manually.

## UI Workflow

To verify correctness of UI use this subagent workflow:

- One agent (implementation agent) implements UI code changes
- Another agent (review agent) reviews the UI with screenshots and Playwright
- The review agent either approves or disapproves with feedback
- If disapprove, send review to implementation agent
- Keep looping until review agent approves

Only use this workflow when the user explicitly requests it.

## Writing Tests

Avoid writing **change-detector tests**. Test observable behavior, contracts, and invariants rather than internal call order or copied implementation details.
