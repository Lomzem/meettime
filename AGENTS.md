- Explanatory text, prose, or copy are **banned** from the UI.
- Subtitles and subheadings are **banned** from the UI.
- You **must** structure the project to have one directory per feature.
- You **must** structure the project to have **deep modules**.

| Rule                                                                                                                      | Enforced by                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Keep SvelteKit feature directories, public `index.ts` facades, DAG boundaries, and zero React files/packages              | `bun run check:structure` (`scripts/verify-structure.ts`)                                     |
| Use semantic design tokens and UI primitive variants instead of raw colors, arbitrary values, inline styles, or restyling | `bun run lint` (`eslint.config.mjs` + `@shadcn/lint`)                                         |
| Use Effect-TS instead of `try`/`catch` or `throw` (including inside Svelte template handlers)                             | `bun run lint` & `bun run lint:rules` (`.oxlintrc.json`, `eslint.config.mjs`)                 |
| Use Svelte 5 runes without `$effect` or legacy `$:` reactive statements                                                   | `svelte.config.js` (`runes: true`), `bun run check`, `bun run lint`, `bun run lint:rules`     |
| Preserve `CLS === 0` across viewports, delayed fonts/data, and level toggles                                              | `bun run test:e2e` (`tests/page.e2e.ts`) & `bun run test:bombadil` (`tests/bombadil.spec.ts`) |
| Keep client load, dual-key storage, and cross-tab sync transitions sound                                                  | `bun run verify:tla` (`specs/MeettimeClient.tla`)                                             |
| Keep `specs/MeettimeClient.tla` synchronized with covered client state files                                              | `bun run verify:tla-sync` (`scripts/verify-tla-sync.ts`)                                      |

Use `bun` for all scripts, build UI on `$lib/components/ui` wrappers over `@ui-sdk/svelte`, and run the `verify-meettime` skill before or after changing `src/lib/features/session/*`, `src/lib/features/schedule/dataset.ts`, or `src/routes/+page.svelte`.
