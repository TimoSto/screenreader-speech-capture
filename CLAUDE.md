# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A bridge that runs on a Windows VM next to JAWS/NVDA. A third-party SAPI 5 voice
(`text-to-socket-engine`) sends the screen reader's speech to a TCP port (default 4449); the bridge
records it and exposes it over an HTTP API + SSE (default 5151) for automated tests and AI agents.
The docs in `docs/` describe the full planned design (UI, client, the Playwright supervisor, native
input); much of it is **not implemented yet**. Check `docs/ROADMAP.md` for what exists — currently
`packages/bridge`, `packages/shared` and `tools/fake-speech` are real (M1 capture core), and
`packages/client` has the M2 library, version check, CLI and SSE live feed (`onSpeech` / `tail`).
The bridge also supervises the Playwright server (M3: `SupervisedService` in the
application supervises, its run state is the domain's `ServiceRun`, on the processes of `adapters/out/process`, `adapters/out/playwright`
installs (per version, with npm) and runs the configured Playwright version; Playwright MCP was
removed, see `docs/implementation/decisions.md`). Native input (M4) is real too: `NativeInputService` + `InputInjector` port in the
bridge (robotjs adapter, optional dependency, `DisabledInputInjector` fallback), `NativeInput` in
the client. M5 is done: `packages/ui` is a SvelteKit BFF (adapter-node) that the bridge mounts on
its HTTP port and ships in `dist/ui` (`adapters/in/web-ui/ui-mount.ts`); the Monitor (sessions and
live log), Settings and Setup pages exist; the rest of `docs/usage/web-ui.md` is under "Later" in
the roadmap.

## Commands

pnpm monorepo, Node >= 24.13.1 (CI uses `.nvmrc`).

```bash
pnpm install
pnpm dev                 # bridge in watch mode, on loopback without Playwright
pnpm dev:full            # the same with the bridge's own defaults (all interfaces, Playwright)
pnpm dev:ui              # the UI's Vite dev server; its BFF calls the bridge on 127.0.0.1:5151
                         # (override with SR_BRIDGE_API_URL in the shell or packages/ui/.env.local)
pnpm test                # all Vitest projects (packages/*/vitest.config.ts, tools/*/vitest.config.ts)
pnpm test packages/bridge/src/domain/config/merge.test.ts # single test file (no `--`: that runs everything)
pnpm test -t "name of test"                           # filter by test name
pnpm test:coverage       # pnpm test with v8 coverage into coverage/ (reported, no thresholds)
pnpm e2e:api             # e2e/api against the built bridge (`pnpm build` first; not in `pnpm test`)
pnpm e2e:ui              # e2e/ui (Playwright) against the built UI and bridge (`pnpm build` first)
pnpm e2e:screenreader    # e2e/screenreader against a VM with NVDA (e2e/README.md); sends real keys
                         # to that VM, not part of CI
pnpm e2e:screenreader:ui # the same in Playwright's UI mode (still sends keys to the VM)
pnpm lint                # ESLint on everything (type-checked + architecture rules), one package after another; for CI
pnpm lint:quick          # the same with a cache: use this one; can miss cross-file errors (CI finds them)
pnpm format:check        # prettier (singleQuote, printWidth 100, trailingComma all)
pnpm typecheck           # tsc --noEmit in every package
pnpm build               # tsdown bundles the bridge CLI to packages/bridge/dist/cli.mjs
pnpm fake-speech --port 4449   # stands in for the SAPI socket voice; no Windows needed
```

While working, run only what the change touches: single test files, `pnpm lint:quick`. Before a
commit, run the full set once: `pnpm lint:quick`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`
and `pnpm test`. Don't run the full `pnpm lint` locally: it needs about 1.5 GB of memory, and CI runs it
and catches what `lint:quick` misses. For a change to Markdown only, `pnpm test` is enough (some tests read the
skills and `docs/usage`; Prettier and ESLint skip `*.md`). Don't repeat full runs back to back: they
load a laptop heavily.

Dependencies are pinned to exact versions. Never use version ranges (`^`, `~`, `>=`, `*`, …) in
any `package.json`; `.npmrc` sets `save-exact=true` so `pnpm add` writes exact versions. Internal
packages use `workspace:*`. The one exception: a published package's `peerDependencies` may declare a
range (now only the client's `@playwright/test`); its `devDependencies` entry stays exact
(`docs/implementation/decisions.md#playwright-is-a-peer-dependency-with-a-range`).

CI (`.github/workflows/ci.yml`) runs on every push: lint + format:check + typecheck, test (with coverage), build,
e2e:api, e2e:ui.
`main` only changes through squash-merged PRs. The PR title must be a Conventional Commit title
whose scopes name the released packages (`feat(bridge): …`, `fix(bridge,client)!: …`). It decides
the versions, which live only in git tags (package.json versions stay `0.0.0-dev`). Publishing is
manual via the `Publish` workflow (stable from `main`, previews from other branches). CI only
stages on npm; the maintainer approves with 2FA (rules in `docs/implementation/development.md#releases`, code in
`tools/release`).

## Architecture

### Hexagonal packages (bridge, client), enforced by ESLint

`packages/bridge/src/` and `packages/client/src/` share one layout and one rule set (client
details in `docs/implementation/architecture.md`). The bridge:

- `domain/` — pure model (`SpeechLog`: the buffer and the sessions with their rules; speech
  entries, config, text matching, errors). No I/O, imports nothing from outer layers.
- `application/ports/in/` (use cases), `application/ports/out/` (driven ports: clock,
  event loop, config store, logger, ready report, process runner), `application/contracts/` (the interfaces
  between services: supervisor, child service, TCP startup, startup config; not ports, so ports
  and adapters may not import them), `application/services/` (use-case implementations depending
  only on domain + ports), `application/support/` (helpers several services use, and
  `SpeechEvents`, which hands the speech log's changes to the services that follow it; only the
  `SpeechLog` publishes, wired in `composition/`; adapters may not import it).
- `adapters/in/` (tcp, http, service-proxy, web-ui, cli; `HttpServer` hosts the proxy and the UI
  on its port through its `PassThrough` and `UiHandler` interfaces), `adapters/out/` (fs-config, log, clock, terminal,
  process, playwright, input, robotjs, win32, platform, net) and `adapters/common/` (net: addresses both sides use; input: the
  extended-key table robotjs and win32 share; process: `RunCommand` and `ServiceLaunch`, which process and playwright share;
  optional: `loadOptional`, with which robotjs and win32 load their native module; log: `quietOutput`, which demotes noisy lines of the Playwright server).
- The composition root: `main.ts` (a thin `startBridge`) plus `composition/` (logging,
  building the speech core, TCP capture, native input, the HTTP server, the Playwright supervisor). It is the **only** place that knows concrete adapters and services, and it holds no
  rules: the start/stop state machine, with the order of startup and shutdown, is
  `BridgeLifecycleService`.

The client has the same layers: `ManageClientConfig` / `ClientConfigService` / `FsClientConfigStore`,
`SpeechCapture` / `SpeechCaptureService` / `FetchBridgeApi` (waits read `GET /speech`, then
follow the live feed, and read again before reporting a timeout or silence; they and `onSpeech` (`services/live-feed.ts`) use
the port's `speechFeed`, which `adapters/out/http/resilient-feed.ts` keeps connected with `Last-Event-ID`; `seq` keeps rising across bridge restarts), the CLI as a
driving adapter, and `main.ts` also exporting the pre-wired public API (`index.ts`
re-exports it). Only `main.ts` knows the client's driven adapters; `playwright.ts` and
`bin/cli.ts` wire their driving adapter to it.

`eslint.config.js` enforces the layers with three rules. `architecture/layers` (a local rule in
`tools/architecture/src/layers-rule.js`) resolves every relative and `#lib` import (and `require`, and type-level `import('…')`) and allows only
the folders listed for the file's layer: domain → domain; application → domain, application; ports →
domain, ports; `in`/`out` adapters → domain, ports (driven adapters: out-ports only; `adapters/common`: of the out-ports, only `listener` and `logger`;
the bridge's driving adapters: in-ports and the out-ports `clock`, `logger` and `listener`; the client's: in-ports only),
their own folder, `adapters/common` (plus
`sharedDrivingAdapters`: the files of another driving
adapter one may use; a driven adapter may use no other); only the
composition root and the entry points (`bin/`, the client's `index.ts`/`playwright.ts`) reach
`main.ts`. A path leaving the package is an error, and a file in a folder no layer names may import
nothing of its package: **a new folder needs an entry in the layers of `eslint.config.js`**.
`architecture/no-cycle` (`tools/architecture/src/cycle-rule.js`) forbids value-import cycles
within a package (type imports and `import()` don't count). `no-restricted-imports` handles package names: domain/application may import only `shared/rules`
(no Node built-ins, bare or `node:*`, no npm packages); bridge and client must not import each other; `shared` (except
`platform-paths`, `config-file` and `openapi/`) stays free of Node built-ins. Domain/application (and
`shared/rules`) also may not use the timer globals, `Date.now()` / `new Date()` / `Date()`,
`AbortSignal.timeout`, `Math.random`, `import()`, `import.meta` or the I/O globals (`process`,
`fetch`, `console`, `crypto`, `global`, `globalThis`, …; `innerLayerGlobals`, `innerLayerSyntax`):
time and timers come through the `Clock` port, randomness from the composition root. The bridge's
composition root (`composition/`, `main.ts`) may not use `import()`, `process` (also not as
`node:process`), `global`, `globalThis` or `node:os`: what depends on the machine is decided in an adapter. In the bridge
only `domain/config` may cast to `Config` or `CheckedConfigPatch` (`as` / `<…>`): get one from
`mergeConfig`, `validatePatch` or `settingsOf`. `no-restricted-syntax` is set only in
`syntaxBlocks` (a later block's list replaces an earlier one): a new selector for some folders is a
new block there, carved out of the others, and `architecture.test.ts` fails on any other block
that sets it. Test files (`*.test.ts`) are exempt. `tools/architecture/src/architecture.test.ts` pins every rule with lint cases; extend it
when a rule changes. When adding a feature, add a port and wire it in the composition root
(`main.ts` + `composition/`) rather than reaching across layers.

`packages/ui` has its own layer rules (`uiLayers`: `lib/core` pure, `lib/adapters` the only place for `fetch`/SSE, stores and components never do I/O, `lib/server` is the BFF); see `docs/implementation/architecture.md#the-web-ui-a-sveltekit-bff`.

Relative imports use `.js` extensions (ESM), and type-only imports must use `import type`
(`consistent-type-imports` is an error). Private class members are ECMAScript `#private`: TypeScript
`private` / `protected` (also on constructor parameters) is a lint error.

### Shared contract

`packages/shared` holds only the HTTP API contract (exported from `src/index.ts`, consumed as TS
source; `src/ui-host.ts` adds the names the bridge hands the UI it hosts): the DTOs as **valibot schemas** (`XSchema`, with `XDto = InferOutput<…>`) and `checkDto`
(`validate.ts`), which the client uses to check every answer. The rules the schemas build on are in
`src/rules/` (no dependencies; also the entry `shared/rules`, the only one the cores of bridge and
client import): the child services' paths, the protocol limits and patterns (`limits.ts`: `API_LIMITS`, `CONFIG_LIMITS`), the config rules table (`config-rules.ts`: `CONFIG_RULES`,
from which `config.ts` builds the config schemas and the bridge's domain checks the config), the value
lists (`vocabulary.ts`), and the contract rules used by both sides: `run-seq.ts` (where a run's `seq` starts), `text-match.ts` (`normalizeText`, `createTextTest`;
the bridge's wait and the client's waits), `quiet-window.ts` (`quietDeadline`, `quietEnd`: when a capture or recording of speech ends) and `key-chord.ts` (`parseKeyChord` and the key names;
the bridge's input and the CLI's `press` check and `--help`), plus `error-text.ts` (`toError`,
`errorMessage`, `errorDetail`: not contract, but every core imports them from here; the domains
don't re-export them). A second, Node-only entry
(`@screenreader-speech-capture/shared/platform-paths`, kept out of `index.ts` so the UI can import
the DTOs) holds `appDir`, the per-user config/state/cache folders, so the bridge's `config.json` and
the client's `client.json` agree. A third,
`shared/config-file` (also Node-only), reads and writes those files (BOM, atomic replace). It is private and bundled into published packages by tsdown — never published on its own.
Each hexagon owns its own domain model and maps to/from DTOs in its HTTP adapter
(`adapters/in/http/dto/`, one file per resource; `dto/contract.test.ts` checks their output
against the schemas). The two models are kept in step by `client/test/model-contract.test.ts`
(same fields, dates as strings; bridge model → DTO → client model round trip). The OpenAPI spec lives at `docs/usage/openapi.yaml`: it is
**fully generated** (`pnpm openapi`): `components.schemas` from the schemas (list in
`shared/src/schemas.ts`), everything else (info, paths, parameters, responses, prose) from
`shared/src/openapi/spec.ts`. Never edit the YAML. `shared/src/openapi/openapi.test.ts` fails when the
file drifts. valibot is bundled into bridge and client with `shared` (`deps.onlyBundle`
in each `tsdown.config.ts`).

### Config

Config precedence: CLI flags / `SR_SPEECH_*` env vars (parsed in `adapters/in/cli/options.ts`) win
over the config file (`adapters/out/fs-config`). `PUT /config` validates a patch and persists it;
the running bridge keeps its settings, so every setting takes effect on the next start (`GET`
shows the ones in use).

### Tests

- UI components (`packages/ui/src/lib/components/<Name>/`) have `*.svelte.test.ts` tests that run in Chromium via Vitest browser mode (project `ui-components`, `vitest.components.config.ts`); needs `playwright install chromium` once. Pure logic in `lib/core` uses plain node tests.
- Unit tests sit next to the source (`src/**/*.test.ts`) and use in-memory fakes of driven ports
  (`packages/bridge/test/fakes.ts`).
- Test bridges run with `playwright` disabled (`testOverrides`), so nothing is installed.
  Service tests pass `playwrightLaunch` to run `test/fixtures/fake-service.mjs` instead.
- Integration tests in `packages/bridge/test/` start a real bridge (real TCP + HTTP sockets,
  temp config dir) via helpers in `test/helpers.ts`. The client's `test/bridge.test.ts` reuses
  those helpers; its unit tests use `packages/client/test/fakes.ts` (fake bridge + virtual clock).
  `test/bridge-api-contract.ts` runs the `BridgeApi` port's promises against both the real bridge and
  that fake.

## Docs conventions

`docs/` holds `ROADMAP.md`, the index `README.md` (list every page there) and two folders:
`usage/` (setting up, the HTTP API, client, Playwright, agents, operations: for people who use
the bridge) and `implementation/` (architecture, decisions, development, internals: for
contributors). Each has a `flows/` folder of mermaid sequence diagrams, grouped by topic; every
flow file starts with a contents list linking to its diagrams, and each diagram links to the prose
that is the fact's home (a diagram illustrates, it isn't a second home). When a flow changes, update
its diagram with the prose. Every mermaid diagram starts with an `accTitle` and an `accDescr` (what it
shows, in one to four sentences); no `;` in its text, which breaks rendering. Images need an alt text
that says what they demonstrate, and layouts are described in text, not drawn as ASCII art. Source comments link to docs by repo path (`docs/usage/…md#anchor`).

Each fact has one home in `docs/`; other docs link to it in one line. The one exception: the e2e
tests are documented in `e2e/README.md` (setups, scope, rules; update it with the tests), and
`docs/ROADMAP.md` keeps only their checklist. The root README only introduces the project and links
into `docs/`. Update `docs/ROADMAP.md` checkboxes when a milestone item lands, and
keep `docs/usage/http-api.md` / `docs/usage/openapi.yaml` in sync with HTTP changes (change a schema in
`packages/shared`, or edit `openapi/spec.ts` for paths and prose, then run `pnpm openapi`). The
client CLI's `--json` output is a contract too: one valibot schema per command in
`packages/client/src/adapters/in/cli/output.ts` (`out(command, json, text)` only accepts what it
describes). Tests check every
`--json` output against it (`packages/client/test/cli-output.ts`).

Docs may describe features that don't exist yet. Mark them so a reader who lands on a page can tell:
a page that is entirely design gets a `> **Planned (Mx), not implemented yet.**` note under its
title; a single planned endpoint, function, command, setting or section gets
`*(planned, [Mx](../ROADMAP.md#…))*` (`[Later](../ROADMAP.md#later)` if it belongs to no milestone); the same goes for a planned flow file or diagram. A plain link to a planned page needs no marker (the page has
one). Remove the markers when the milestone lands. Lasting decisions and their reasons go in
`docs/implementation/decisions.md`, not in `architecture.md`.
