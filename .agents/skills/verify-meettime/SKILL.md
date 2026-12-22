---
name: verify-meettime
description: "Formally verify Meettime's client state machine (dataset loading, retries, stale responses, localStorage ownership, share links, blocked storage, and cross-tab sync) with TLC. Use before or after editing src/domain/app-state.ts, src/App.tsx, src/effects/storage.ts, or src/effects/dataset.ts."
---

# Verify Meettime Client State Machine

Model-checks every reachable interleaving of schedule loading, retries, late responses, user selection edits, share links, blocked browser storage, and cross-tab storage events in [`specs/MeettimeClient.tla`](../../../specs/MeettimeClient.tla) using TLC (`tla2tools.jar` `v1.8.0`).

Read every result with the `/statechart` skill: it prints each violated rule as its shortest path in plain words, and draws the full Mermaid state diagram when every rule passes.

## Verified Properties

1. **`SavedSelectionOnlyChangesOnUserEdit`**
   - **Rule:** Client-initiated writes to `localStorage` happen only when the user edits subjects in a `storage`-owned session while storage is writable.
   - **Harm prevented:** Hydrating a new term's schedule, recovering from a load error, or pruning unknown subject codes would silently erase a student's saved subjects from a previous term.

2. **`ShareLinkNeverMutatesStorage`**
   - **Rule:** While a tab is opened from a `?s=` share link (`home = "link"`), no client action ever writes to `localStorage`.
   - **Harm prevented:** Opening a friend's shared schedule link would overwrite the student's own saved subjects.

3. **`LateOrFailedResponseNeverClobbersReady`**
   - **Rule:** Once a valid schedule dataset is loaded (`load = "Ready"`), no stale response, late failure, or duplicate callback leaves `"Ready"` or replaces the loaded dataset.
   - **Harm prevented:** A slow earlier request settling after a retry succeeds would blank the heatmap or show a broken error banner over working data.

4. **`StorageFailurePreservesInMemorySelection`**
   - **Rule:** When `localStorage` throws (`SecurityError` or quota failure), user edits still update the in-memory selection and never mutate stored state.
   - **Harm prevented:** Students in private browsing or locked-down browsers would lose their picked subjects on every click or crash the page.

5. **`OtherTabSyncRespectsHome`**
   - **Rule:** Receiving a cross-tab `storage` event re-reads live `localStorage` and updates the in-memory selection if and only if `home = "storage"`, leaving it untouched when `home = "link"`.
   - **Harm prevented:** Editing subjects in another tab would hijack a shared-link view, fail to sync across normal tabs, or apply a stale `event.newValue` after a local edit.

6. **`StorageSelectionConverges`**
   - **Rule:** Whenever a `storage`-owned session has writable storage and no undelivered cross-tab `storage` event, the in-memory selection equals `localStorage`.
   - **Harm prevented:** Interleaving a local edit with a cross-tab `storage` event would leave memory and `localStorage` permanently diverged.

7. **Structural invariants, safety and action properties:** `TypeOK`, `LinkUrlMatchesSelection` (URL `?s=` matches selection in link mode), `ReadyDatasetConsistent`, and deadlock freedom (`NoDeadlock`).

## Coverage Map & Sync Baseline

- **Sync baseline commit:** `44c7fec299b42cdcba28c27f4a53859dbd2b8cd7` (pre-commit working tree on branch `fix/ci-oxc-ui-sdk-tla`; stamp the Wave 3 commit hash here once committed, and advance it only after confirming the spec matches the code at the new commit).
- **Files and functions modeled 1-to-1:**
  - `src/domain/app-state.ts`: `createInitialState`, `visibleSelectedCodes`, `loadSucceeded`, `loadFailed`, `retryLoad`, `toggleSubject`, `clearSubjects`, `otherTabStorageUpdated`.
  - `src/App.tsx`: `createBootState`, `runSelectionEffects`, `dispatch`, the `fetchSchedule` effect (`AbortController` + `loadSucceeded`/`loadFailed`), and the `window` `'storage'` listener (`handleStorage` re-reading live `readStoredSelectedCodes()` on `SELECTED_SUBJECTS_KEY` and `event.key === null`).
  - `src/effects/storage.ts`: `readStoredSelectedCodes`, `writeStoredSelectedCodes`, `decodeSelectedCodesJson`, `readUrlSelectedCodes`, `syncSelectionUrl`.
  - `src/effects/dataset.ts`: `fetchSchedule` (modeled as async success or failure per `requestId`).

## Bounds, Assumptions, and Out of Scope

- **Model bounds (`specs/MeettimeClient.cfg`):** `MaxRequests = 2` (initial load plus one retry), `DatasetCodes = {"CSCI"}` (one valid subject in the dataset), `StaleCode = "OLD"` (one prior-term subject absent from the dataset), and at most one undelivered cross-tab `storage` event at a time.
- **Assumptions:**
  - Each pure transition in `src/domain/app-state.ts` paired with `runSelectionEffects` in `src/App.tsx` executes atomically on the browser main thread.
  - `storageBlocked` stays constant for the lifetime of a modeled session (either writable or throwing on every read/write).
  - External tabs write only valid decoded selections (`{}` or `DatasetCodes`); corrupt JSON is decoded to `[]` by `decodeSelectedCodesJson` before reaching `otherTabStorageUpdated`.
  - **Over-approximation (`ClearSubjects`):** The model enables `ClearSubjects` whenever `selectionCodes # {}` (including `{StaleCode}` when no visible subject is selected), whereas the UI hides "Clear all" when `visibleSelectedCodes` is empty. Because the model explores a strict superset of UI transitions, every verified safety and action property also holds on the UI.
- **Not covered:**
  - Overlay exclusivity (`picker` / `settings` / `help`) and keyboard shortcuts (`Mod+K`) — verified by unit tests (`src/domain/app-state.spec.ts`), Playwright (`tests/page.e2e.ts`), and Bombadil (`tests/bombadil.spec.ts`).
  - Theme, display preferences, clipboard writes, schedule aggregation, and atomic `public/schedule.json` writes — verified by Vitest unit suites.
  - Mid-session transitions between writable and blocked `localStorage` (e.g., filling quota halfway through a session).

## Run the Check

Run TLC with the pinned `tla2tools.jar` (`v1.8.0`, SHA-256 verified and cached in `~/.cache/tla2tools/`):

```sh
bun run verify:tla
```

`scripts/verify-tla.ts` honors `JAVA` and `TLA2TOOLS` environment variables if set, and otherwise locates `java` on `PATH` or via `mise`.

After running `bun run verify:tla`, inspect the spec with `/statechart` (using `specs/MeettimeClient.tla`, `specs/MeettimeClient.cfg`, and `specs/MeettimeClient.view.mjs`) to view shortest counterexample traces or the full Mermaid statechart.

## Triaging a Failure

1. **Read the counterexample** through `/statechart` so each step is in plain English.
2. **Replay the trace against the real code** (write a Vitest case in `src/domain/app-state.spec.ts` or a Playwright repro in `tests/page.e2e.ts`, one step per action).
   - If the real code reproduces the violation, it is a **real bug** — fix the code, keep the regression test, and do not weaken the spec or property.
   - If the real code forbids a step the spec allowed (or allows a step the spec forbade), it is a **modeling drift** — update `specs/MeettimeClient.tla` to match the real code and re-run `bun run verify:tla`.
3. **Updating after an intentional behavior change:**
   - Update `specs/MeettimeClient.tla`, `specs/MeettimeClient.cfg`, and `specs/MeettimeClient.view.mjs` together with the code change.
   - Keep the distinct state count small enough for fast CI (`< 5s`) and full `/statechart` rendering.
   - Re-run `bun run verify:tla` and `/statechart`, verify a scratch break still triggers the affected rule, and update the sync baseline commit above once committed.
