---
name: verify-meettime
description: "Formally verify Meettime's client state machine (dataset loading, retries, stale responses, dual-key localStorage persistence, blocked storage, and cross-tab sync) with TLC. Use before or after editing src/domain/app-state.ts, src/App.tsx, src/effects/storage.ts, or src/effects/dataset.ts."
---

# Verify Meettime Client State Machine

Model-checks every reachable interleaving of schedule loading, retries, late responses, subject and course-level edits, dual-key `localStorage` persistence, blocked browser storage, and cross-tab storage events in [`specs/MeettimeClient.tla`](../../../specs/MeettimeClient.tla) using TLC (`tla2tools.jar` `v1.8.0`).

Read every result with the `/statechart` skill: it prints each violated rule as its shortest path in plain words, and draws the full Mermaid state diagram when every rule passes.

## Verified Properties

1. **`SavedCodesOnlyChangesOnSubjectOrClear`**
   - **Rule:** Client-initiated writes to `meettime-selected-subjects` (`savedCodes`) happen only on `ToggleSubject` or `ClearSubjects` while storage is writable; external tab updates (`IsExternalTabUpdate`) are the only other source of change.
   - **Harm prevented:** Hydrating a new term's schedule, recovering from a load error, pruning unknown subject codes, or toggling course levels would silently erase or overwrite a student's saved subjects.

2. **`SavedLevelsOnlyChangesOnLevelOrClear`**
   - **Rule:** Client-initiated writes to `meettime-selected-levels` (`savedLevels`) happen only on `ToggleLevel`, `ClearLevels`, or `ClearSubjects` while storage is writable; external tab updates (`IsExternalTabUpdate`) are the only other source of change.
   - **Harm prevented:** Toggling subjects or hydrating a schedule would overwrite or clobber another tab's saved course-level filter.

3. **`LateOrFailedResponseNeverClobbersReady`**
   - **Rule:** Once a valid schedule dataset is loaded (`load = "Ready"`), no stale response, late failure, or duplicate callback leaves `"Ready"` or replaces the loaded dataset.
   - **Harm prevented:** A slow earlier request settling after a retry succeeds would blank the heatmap or show a broken error banner over working data.

4. **`StorageFailurePreservesInMemorySelection`**
   - **Rule:** Action property over every step: when `storageBlocked` is true, neither `savedCodes` nor `savedLevels` ever changes, non-`Ready` states never mutate in-memory selections, and `Ready` user toggles/clears update `selectionCodes` and `selectionLevels` accurately.
   - **Harm prevented:** Students in private browsing or locked-down browsers would lose picked subjects or level filters on click or crash the page.

5. **`StorageSelectionConverges`**
   - **Rule:** Whenever storage is writable and no cross-tab `storage` event is pending (`~storageBlocked /\ ~hasPendingStorageEvent`), `selectionCodes = savedCodes` and `selectionLevels = savedLevels`.
   - **Harm prevented:** Interleaving a local edit with a cross-tab `storage` event would leave memory and `localStorage` permanently diverged across either key.

6. **Structural invariants and deadlock freedom:** `TypeOK`, `ReadyDatasetConsistent`, and `NoDeadlock` (TLC default deadlock check).

## Coverage Map & Sync Baseline

- **Sync baseline commit:** `660d4e8001bb0e56d6bbbc02a64af9f184ff1353` (advance only after confirming `specs/MeettimeClient.tla` matches the covered files at the new commit and `bun run verify:tla` passes).
- **Model size:** 1,497 states generated, 336 distinct states, depth 11 (`<= 500` distinct states).
- **Files and functions modeled 1-to-1:**
  - `src/domain/app-state.ts`: `createInitialState`, `visibleSelectedCodes`, `loadSucceeded`, `loadFailed`, `retryLoad`, `toggleSubject`, `toggleLevel`, `clearLevels`, `clearSubjects`, `otherTabStorageUpdated`.
  - `src/App.tsx`: `createBootState`, `runSelectionEffects` (`PersistSelectedCodes` / `PersistSelectedLevels`), `dispatch`, the `fetchSchedule` effect (`AbortController` + `loadSucceeded`/`loadFailed`), and the single `window` `'storage'` listener (`handleStorage` listening on `SELECTED_SUBJECTS_KEY`, `SELECTED_LEVELS_KEY`, and `event.key === null`, re-reading both keys live).
  - `src/effects/storage.ts`: `readStoredSelectedCodes`, `writeStoredSelectedCodes`, `decodeSelectedCodesJson`, `readStoredSelectedLevels`, `writeStoredSelectedLevels`, `decodeSelectedLevelsJson`.
  - `src/effects/dataset.ts`: `fetchSchedule` (modeled as async success or failure per `requestId`).

## Bounds, Assumptions, and Out of Scope

- **Model bounds (`specs/MeettimeClient.cfg`):** `MaxRequests = 2` (initial load plus one retry), `DatasetCodes = {"CSCI"}` (one valid subject in the dataset), `StaleCode = "OLD"` (one prior-term subject absent from the dataset), `DatasetLevels = {"100"}` (one course level), and one pending cross-tab `storage` event flag (`hasPendingStorageEvent`).
- **Assumptions:**
  - Each pure transition in `src/domain/app-state.ts` paired with `runSelectionEffects` in `src/App.tsx` executes atomically on the browser main thread.
  - `storageBlocked` stays constant for the lifetime of a modeled session (either writable or throwing on every read/write).
  - External tabs write only valid decoded values (`{}` or `DatasetCodes` for subjects; subsets of `DatasetLevels` for levels; or clear both keys); corrupt JSON is decoded to `[]` by `decodeSelectedCodesJson` / `decodeSelectedLevelsJson` before reaching `otherTabStorageUpdated`.
  - **Over-approximation (`ClearSubjects`):** The model enables `ClearSubjects` whenever `selectionCodes # {}` (including `{StaleCode}` when no visible subject is selected), whereas the UI hides `Clear` when `visibleSelectedCodes` is empty. Because the model explores a strict superset of UI transitions, every verified safety and action property also holds on the UI.
- **Not covered:**
  - Overlay exclusivity (`picker` / `settings`) and keyboard shortcuts (`Mod+K`) — verified by unit tests (`src/domain/app-state.spec.ts`), Playwright (`tests/page.e2e.ts`), and Bombadil (`tests/bombadil.spec.ts`).
  - Theme, display preferences, schedule aggregation, and atomic `public/schedule.json` writes — verified by Vitest unit suites.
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
   - Keep the distinct state count `<= 500` for fast CI (`< 5s`) and full `/statechart` rendering.
   - Re-run `bun run verify:tla` and `/statechart`, verify a scratch break still triggers the affected rule, and update the sync baseline commit above once committed.
