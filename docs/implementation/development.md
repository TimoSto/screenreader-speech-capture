# Development

How to build, run and test the project without (and with) a Windows VM.

## Try it without Windows

See speech arrive on any machine, with a fake voice instead of a screen reader. You need Git,
Node.js of the version in `.nvmrc` and [pnpm](https://pnpm.io/installation). The bridge itself
runs on Node 24.13.1 or later, but some build tools need a newer one.

```bash
git clone https://github.com/TimoSto/screenreader-speech-capture.git
cd screenreader-speech-capture
pnpm install
pnpm build
node packages/bridge/dist/cli.mjs --http-host 127.0.0.1 --no-playwright
```

In a second terminal, in the same folder:

```bash
pnpm fake-speech --voice dev "heading, level 1, Checkout" "Submit, button"
node packages/client/dist/cli.mjs tail --since 0     # Ctrl+C ends it
```

`tail` prints the two phrases, each after its `seq` number, and the web UI at
<http://localhost:5151/ui/> shows them too. No screen reader is involved, and the flags leave out
Playwright. `--http-host 127.0.0.1` keeps the unauthenticated API off your network. Where
native input loads on your machine, the input endpoints and the CLI's `press` and `click` send
**real keys and clicks to your desktop**.

## Everyday commands

```bash
pnpm install
pnpm dev          # bridge (watch) on loopback, without Playwright; see below
pnpm dev:full     # bridge (watch) with its own defaults: all interfaces, Playwright
pnpm dev:ui       # the web UI's Vite dev server; its BFF calls the bridge at http://127.0.0.1:5151 (SR_BRIDGE_API_URL)
pnpm test         # unit + integration tests
pnpm test:coverage # the same with coverage: coverage/index.html (see Coverage below)
pnpm e2e:api      # API e2e tests against the built bridge (run `pnpm build` first)
pnpm e2e:ui       # Playwright tests of the built UI with the built bridge (run `pnpm build` first)
pnpm e2e:screenreader # the UI heard by a screen reader on a VM, by hand (e2e/README.md)
pnpm lint         # ESLint on everything, without a cache, one package after another
pnpm lint:quick   # the same with a cache, while working; can miss errors (see below)
pnpm format:check # Prettier
pnpm typecheck    # tsc / svelte-check in every package
pnpm build        # builds the UI first, then the bridge (which copies the UI build into `dist/ui`) and the client, each with `dist/THIRD_PARTY_NOTICES.md`; the client build also writes its .d.ts and fails if publint/attw find a broken package
pnpm openapi      # regenerates docs/usage/openapi.yaml from packages/shared (schemas + openapi/spec.ts)
```

`lint:quick` checks only the files that changed since its last run. The type-checked and the
architecture rules also depend on other files and on the rules' own code, so it can pass where
`pnpm lint` fails (a call whose function became async in another file, for example). CI runs
`pnpm lint` and catches those, so `lint:quick` is enough before a commit: the full run needs about
1.5 GB of memory.

`pnpm lint` runs the `lint:part:*` scripts one after another, also when one fails: the type-checked
rules load the TypeScript program of each package, and a single process would keep them all (about
2.1 GB, for about 5 s less). `lint:part:rest` is everything the other parts don't name, so a new folder is
linted without a change here. A package that gets its own part is also ignored in `lint:part:rest`.

`format`, `format:check` and `typecheck` keep caches too, in `node_modules/.cache` (the UI's in
`.svelte-kit`). These can be relied on: Prettier looks at one file at a time, and TypeScript follows
the imports. Only an upgrade of `prettier-plugin-svelte` goes unnoticed: delete
`node_modules/.cache/prettier` after one. Prettier run without `--cache` deletes its cache, so the
next check takes longer. CI starts without caches. `typecheck` goes through the packages one by one,
to keep the load low.

`pnpm dev` passes `--http-host 127.0.0.1 --no-playwright`, which keeps the
unauthenticated API off your network. A flag you add wins (`pnpm dev --http-host 0.0.0.0`); as no
flag turns Playwright back on, use `pnpm dev:full` for it
([Security](../usage/security.md)). These flags also win over your config file, and
`--save-config` would save them. With either script, native input can be on and act on your desktop
([Try it without Windows](#try-it-without-windows)).

`pnpm dev` serves no web UI. To work on the UI, run `pnpm dev:ui` in a second terminal next to the
bridge and open <http://localhost:5173/ui/>. The bridge's own `/ui/` needs the built bridge
(`pnpm build`, then `packages/bridge/dist/cli.mjs`), as in [Try it without Windows](#try-it-without-windows).

To develop the UI against a bridge on the VM, copy `packages/ui/.env.example` to `packages/ui/.env.local`
(gitignored) and set `SR_BRIDGE_API_URL=http://<vm-ip>:5151`. Only `pnpm dev:ui` reads it, and a variable
set in the shell wins. The BFF's server-side calls go through the bridge's [Host check](../usage/security.md#host-and-origin),
so use the VM's IP address or its own host name; any other name needs `--allowed-hosts` on the bridge.

You don't need Windows or a screen reader for most of the work. A fake speech sender stands in for the
SAPI voice:

```bash
pnpm fake-speech --port 4449      # behaves like text-to-socket-engine (header line, CRLF lines)
# or by hand:
printf 'voice=dev\r\nSubmit, button\r\nEdit, Name, blank\r\n' | nc 127.0.0.1 4449
```

Where `@jitsi/robotjs` can't be loaded, the bridge starts with a `DisabledInputInjector`: the input
endpoints answer `409 INPUT_DISABLED`, everything else works. Tests inject a recording
`InputInjector` (`RecordingInputInjector` in `packages/bridge/test/fakes.ts`); the test helper
`start` does so by itself. A test that calls `startBridge` directly and reaches input must pass one,
or it types on the machine it runs on.

**Writing docs:** each fact has one home. Other docs mention it in one line and link there
(troubleshooting and limitations are such collections of links). The README only introduces the
project and links into `docs/`.

**Testing strategy**

- **Domain / application:** unit tests against in-memory fakes of the driven ports (fake clock,
  the real `SpeechLog`, fake input injector), with no sockets or processes involved.
- **Bridge integration:** `packages/bridge/test/*.test.ts` start a real bridge (real TCP and HTTP
  sockets, temporary config dir) through `test/helpers.ts`. `startBridge` takes `replacements`
  and `runtime` (`composition/options.ts`): fake clock, recording input injector and window system, short SSE
  ping, a temp Playwright dir. Test bridges run with Playwright off (`testOverrides`); the
  service tests pass `playwrightLaunch` to run `test/fixtures/fake-service.mjs`
  instead, so nothing is installed. The robotjs adapter is tested with a fake robotjs module here.
  The real native modules (koffi bindings, robotjs) are checked by `*.windows.test.ts` files next to
  the adapters. They run only on Windows (`describe.runIf`), read-only: nothing is typed, clicked or
  moved.
- **Driven ports:** `packages/bridge/test/port-contracts.test.ts` holds what the ports promise (the
  clock, config store, input injector, process runner, port listener, window system, process
  tree, host check, operator prompt) once, and runs it against the production
  adapter and the fake in `test/fakes.ts`, so a fake can't drift from the bridge. A new promise of a
  port gets a test there.
- **Contract:** `adapters/in/http/dto/contract.test.ts` checks every DTO mapper's output against
  the schemas in `shared`; `shared/src/openapi/openapi.test.ts` fails when `openapi.yaml` drifts.
  The spec's endpoints are bound to the bridge's routes (`bridge/test/request-contract.test.ts`) and
  to the calls of the client and the UI server (`client/test/route-spec.test.ts`,
  `ui/src/lib/server/bridge-route-spec.test.ts`): each call goes to an endpoint of the spec and
  reads its answer with a schema its 2xx responses name
  ([decision](decisions.md#the-routes-are-declared-in-the-spec-and-checked-by-tests)).
  `client/test/model-contract.test.ts` links the two models: a bridge model value, mapped to its DTO
  by the bridge and back by the client, must give the client value with the same facts, and the
  types that describe the same thing (speech entry, session, service status, windows) must have the
  same fields, dates as strings
  ([decision](decisions.md#the-clients-model-is-data-shaped)).
- **Client:** unit tests use `packages/client/test/fakes.ts` (a fake bridge and a virtual clock), so
  the cursor, waits, reconnects and timeouts run without sockets or real time.
  `test/bridge.test.ts` runs the library against a real bridge through the bridge's test helpers,
  and every CLI `--json` output is checked against its schema (`test/cli-output.ts`). The
  coordinate maths (`clickPoint`, `contentCornerPoint`) is unit-tested.
  What the `BridgeApi` port promises is written once (`test/bridge-api-contract.ts`) and runs
  against the HTTP adapter on a real bridge and against the fake, so the fake can't drift from the
  bridge: a new promise of the port gets a test there.
- **UI**: `lib/core` logic is unit-tested in node (`*.test.ts`). Components are tested in real Chromium with Vitest browser mode and `vitest-browser-svelte` (`*.svelte.test.ts` next to each component, in its own folder), because they use `@material/web` custom elements that jsdom does not run faithfully. They get plain props, no store or adapter. The stores (`*.svelte.test.ts`, also in Chromium, as they use runes) get fake ports. The adapters run in node against a stubbed `fetch` (`src/test/fetch.ts`) or a fake `EventSource`, the BFF's `routes/api/**` handlers (`+server.test.ts` next to each) against a fake `BridgeApi` (`src/test/route.ts`). Install the browser once with `pnpm --filter @screenreader-speech-capture/ui exec playwright install chromium`. The bridge's `test/web-ui.test.ts` checks that the built UI is mounted. End-to-end tests of the UI against a bridge
  fed by a fake socket voice are E2E tests (below).
- **Documentation:** `tools/docs-accessibility` checks the pages written for people for skipped heading levels,
  images without alt text and mermaid diagrams without `accTitle` or `accDescr`
  ([the goal](../../ACCESSIBILITY.md#what-we-aim-for)).
- **E2E** _(partly done, [M9](../ROADMAP.md#m9-e2e-tests-))_: the built bridge and UI, tested from
  outside; not part of `pnpm test`. See [e2e/README.md](../../e2e/README.md).
- **Smoke test on a real VM:** NVDA + socket voice + Chrome, checking one focus announcement and one
  native screen reader command (`Insert+T`).

### The load of a test run

`pnpm test` is set up to leave a laptop usable (`vitest.shared.ts`, spread into every project):

- **Node tests share their workers** (`isolate: false`). A worker per file doubled their CPU time,
  loading the same modules again. So a test file must clean up what it changes globally (stubbed
  globals and environment variables, fake timers), in an `afterEach` or `afterAll` so a failing test
  does too: the next file runs in the same process.
- **A file that calls `vi.mock` runs isolated**, because an earlier file may already have loaded the
  module. List it in `mocking` (`packages/client/vitest.config.ts`,
  `packages/ui/vitest.node.config.ts`); another package first needs such a project of its own.
- **At most half the CPU threads** are used locally. `pnpm test --maxWorkers=<n>` overrides it; CI
  keeps Vitest's default.
- **The component tests run after the node tests** (`groupOrder`), not beside them. They stay
  isolated: in a shared page they fail.
- **The component tests use two workers** locally (`browserWorkerLimit`). Each worker is a Chromium
  renderer that grows during the run. On a laptop with 8 threads, two instead of four lowered the
  peak of `pnpm test` from about 1.6 to 1.2 GB, for about 12 s more.

### Coverage

`pnpm test:coverage` runs every Vitest project with the v8 provider (the component tests' Chromium
included) and writes `coverage/` (`index.html`, `coverage-summary.json`); the settings are in the
root `vitest.config.ts`. It covers the `src` of every package and tool, except the UI's route pages
(`routes/**/*.svelte`), which only the e2e tests load. Coverage is reported, not enforced: there are
no thresholds, so a change never fails on its percentage. CI's `Test` job shows a table per package
in its summary (`pnpm coverage:summary`, `tools/coverage-summary`) and uploads the HTML report as
the `coverage-report` artifact.

## Recipes

Checklists for the common changes. Each step links to where its rule lives.

**A new endpoint, or a new field** (for example `GET /markers/latest`, #217):

1. `packages/shared`: the DTO as a valibot schema (`XSchema`, list it in `schemas.ts`; a request
   body is a `v.strictObject`; a field added to an existing answer is `v.optional`, an existing one keeps
   its type, enum and limits, and new fields get a line in `freeze.test.ts`
   ([frozen](decisions.md#the-answers-of-the-api-are-frozen)); a new parameter or request field is
   optional on an existing endpoint and gets one in `freeze-requests.test.ts`
   ([why](decisions.md#the-requests-of-the-api-only-get-wider))), limits in `rules/limits.ts`, the path and its prose in `openapi/spec.ts`;
   bump the minor `API_VERSION` (`api-version.ts`). Run `pnpm openapi`
   ([contract](decisions.md#the-api-contract-is-valibot-schemas)).
2. Bridge, inside out: the rule in `domain/` (often `SpeechLog`), the method on an in-port in
   `application/ports/in/`, its service, then the route in `adapters/in/http/routes/` and the mapper
   in `adapters/in/http/dto/` (covered by `contract.test.ts`). A new in-port also goes into
   `HttpApiPorts` (`adapters/in/http/http-server.ts`), and its service is built in
   `composition/` (`speech.ts`, `native-input.ts`, …) and passed in `ports` to `buildHttp` in `bridge.ts`.
   The route declares the query parameters and body schema it reads, anything else is refused
   ([decision](decisions.md#the-bridge-refuses-what-it-would-ignore)); `request-contract.test.ts`
   compares them with `openapi/spec.ts`. With `typed(schema)` as its `body`, the handler gets the
   body with its types checked (`fieldsOnly(schema)` is only for `PUT /config`, whose types the
   domain checks); ranges and formats are the service's. Expected failures throw an `AppError`
   ([Errors](architecture.md#errors)). A new driven dependency is a new out-port, wired in
   `composition/`.
3. Client: `BridgeApi` (port, its promise tested in `test/bridge-api-contract.ts`) and
   `FetchBridgeApi` (checks the answer with the schema; a new answer field gets a default in
   `mappers.ts`), the service, the in-port (a part of `SpeechCapture`, or `NativeInput`),
   `SpeechCaptureFacade` (`adapters/in/library/`, forwarding by hand) and `index.ts` for new public
   types.
   The method also goes into `FakeBridgeApi` (`test/fakes.ts`). If the web UI shows it, follow "A
   change in the web UI" below.
4. Docs: the row in [HTTP API](../usage/http-api.md#endpoints) with "since API 1.x", the client's
   [functions table](../usage/client-api.md#functions), and a flow if the sequence is new.

**A new CLI command or option:** the command in `adapters/in/cli/commands/` (registered in
`commands/index.ts`), its help lines, and a valibot schema for its `--json` output in `output.ts`
(`out(command, json, text)` accepts only what it describes; `--help --json` derives from it). Test the
output with `test/cli-output.ts`, then the [Commands](../usage/client-cli.md#commands) section.

**A new bridge setting:**

1. `packages/shared`: a rule in `CONFIG_RULES` and a default in `CONFIG_DEFAULTS` (both in
   `rules/config-rules.ts`). The API schemas, the patch schema and the bridge's checks are built
   from the rule. Give it `addedIn: '1.x'`: `Config` is also an answer, so this makes the field
   optional there and adds "Added in API 1.x" to its description. A description of its own goes to
   `sectionOf` in `config.ts`. Bump the minor `API_VERSION` and run `pnpm openapi`.
2. Bridge: the field's type in `ConfigSettings` (`domain/config/types.ts`), the field in
   `toConfigDto` (`adapters/in/http/dto/config.ts`), and a row in `SETTINGS`
   (`adapters/in/cli/options.ts`; the environment variable is derived from the flag).
3. Web UI, if users should edit it there: in `lib/core/settings.ts`, add the path to `SettingPath`,
   define the `Setting` and list it in `SETTINGS`; then add it to a section's form in
   `routes/settings/+page.svelte`. A text that needs checking gets its parser in
   `lib/core/config.ts`. Test it in `settings.test.ts`. Without a field, a saved change still shows
   as waiting for a restart, under its dotted path.
4. Docs: [Configuration](../usage/configuration.md). The setting takes effect on the next start
   ([decision](decisions.md#settings-apply-on-the-next-start)).

**A change in the web UI:** put the code in its [layer](architecture.md#the-layers-of-the-three-packages):
pure logic in `lib/core`, `fetch` and SSE in `lib/adapters`, state in `lib/stores`, the server side
in `lib/server` and `routes/api`. Follow the [web UI conventions](#web-ui-conventions), add node or
component tests ([Testing strategy](#everyday-commands)), and run `pnpm e2e:ui` after `pnpm build`.

To see every layer once, follow the marker button: `routes/+page.svelte` calls
`speechStore.addMarker` (`lib/stores/speech.svelte.ts`), which calls the port in `lib/core/speech.ts`.
`lib/adapters/http-speech-api.ts` implements it with a `POST /api/markers` to the UI's own server,
where `routes/api/markers/+server.ts` checks the body and calls `lib/server/bridge-api.ts`, which
calls the bridge ([why through the UI's server](architecture.md#the-web-ui-a-sveltekit-bff)).
`lib/composition.ts` builds the adapters and stores. A new route's answer type goes into
`RouteAnswers` (`lib/core/routes.ts`).

**A change to an agent skill:** the skills are in `packages/client/skills/` and are not part of the
npm package ([decision](decisions.md#the-agent-skill-is-a-claude-code-plugin-from-this-repo)). What
several skills need is in `skills/references/`
([decision](decisions.md#skills-share-references-at-the-plugin-root)). The dossier skill is in its
own repository, [dev-skills](https://github.com/TimoSto/dev-skills).

1. Try your change with `claude --plugin-dir packages/client/skills`, which loads the plugin from
   your checkout for that session.
2. Run `pnpm test packages/client/test/skill` (links between the files, and the hook scripts).
3. Title the PR as for the client (`feat(client)` / `fix(client)`). Users get the change from
   `main`, without waiting for that release.

## The public API and the --json output are pinned

Two tests in `packages/client/test/` keep a removed export or field from shipping as a minor
release. Both compare against files in `packages/client/api/`, which they write themselves:

- `public-api.test.ts` reads `src/index.ts` and `src/playwright.ts` with the TypeScript compiler
  (no build needed) and lists every export with the fields, methods and types of what it exports
  (`index.api.txt`, `playwright.api.txt`). Types that are only referenced, not exported, show by
  name only.
- `cli-json-freeze.test.ts` reduces the schemas of `CLI_OUTPUT`, the error and `--help --json` to
  types, required fields and enum values (`cli-output.json`). Descriptions and limits are left out.

If one fails, the change is visible to users. Decide whether it is allowed (a removed or retyped
field is a breaking change: `!` in the PR title; so is a new enum value, except in
[the sets that may grow](../usage/compatibility.md#what-a-minor-version-may-add)), then update the files with
`pnpm test packages/client/test/public-api.test.ts packages/client/test/cli-json-freeze.test.ts -u`.
The diff of `api/` is part of the review. The HTTP API has its own
guards, tables written by hand: `packages/shared/src/openapi/freeze.test.ts` for the answers
([decision](decisions.md#the-answers-of-the-api-are-frozen)), and `freeze-requests.test.ts` next to it
for the requests, with `packages/bridge/test/request-limits.test.ts` for what the bridge enforces
([decision](decisions.md#the-requests-of-the-api-only-get-wider)).

## Conventions

- A contract that an adapter or the composition root drives is a port (`application/ports/in`). One
  that only services use is in `application/contracts` (not a port; ports and adapters may not import
  it). `application/support` holds only helpers.
- A driving port is named verb and object (`ManageSpeech`, `SendNativeInput`).
- The dependencies of a class are `<class name>Deps`.
- An `AbortSignal` is part of the request it ends; a second argument holds only hooks.
- Doc comments say `Throws` for a synchronous method and `Rejects` for one that returns a promise.
- Times in the client library are milliseconds without a unit in the name (`timeout`, `delay`); the
  HTTP API and the bridge's use cases add `Ms` (`delayMs`).
- Private members are ECMAScript `#private`, never TypeScript `private` / `protected` (lint
  refuses them, [decision](decisions.md#private-members-are-ecmascript-private)).
- In the bridge's domain, returned data is `readonly` and "no value" is `null`. `undefined` is for
  lookups that work like a collection's (`SeqQueue`, `findTargetWindow`) and where it means
  something else than `null`.

## Comments

- Comment what the code can't say: why, invariants, ordering and concurrency constraints, platform
  quirks, and the contract of ports and public APIs (errors, edge cases, units, defaults).
- Don't restate a name, a signature or the next line. Where a better name does the job, rename.
- Write plain, simple English in full sentences, for a reader who is new to the code.
- A change to the behaviour changes its comment too.

## Debugging

- **Run one test:** `pnpm test packages/bridge/src/domain/speech-log.test.ts` (no `--`, which would
  run everything), or `pnpm test -t "name of the test"`.
- **See what the bridge does:** `SR_SPEECH_LOG_LEVEL=debug pnpm dev` logs every HTTP request and
  every received line (the lines only to the log file; `SR_SPEECH_CONSOLE_SPEECH=1` puts them on the
  console too). The log file is `screenreader-speech-capture/logs/bridge.log` under `%LOCALAPPDATA%`
  (Windows) or `$XDG_STATE_HOME` / `~/.local/state` ([Logging](../usage/operations.md#logging)).
- **Feed speech by hand:** `pnpm fake-speech --port 4449`, or `nc` as above; watch it with
  `npx @screenreader-speech-capture/client tail` or `curl -N localhost:5151/api/v1/speech/stream`.
- **UI component tests fail to resolve `tslib`:** a stale Vite cache; delete
  `packages/ui/node_modules/.vite`.
- **Against the VM:** run the bridge on the VM, point the client or `pnpm dev:ui` at it
  (`SR_SPEECH_URL`, `SR_BRIDGE_API_URL`), and keep the console of the VM visible: native input needs an
  unlocked desktop ([VM setup](../usage/vm-setup.md#running-on-the-vm)).

## Web UI conventions

For `packages/ui`:

- Server data is seeded into its store while rendering, from the `load` that read it (the status in
  the root layout). Components below get it as props; pages read the stores.
- A re-read of a store is `refresh()`, `reading` says that one is under way, and a component's
  callback for it is `onRefresh`.
- A page owns its `<section class="part">`s and their `<h2>`s; components fill them.
- Every dialog is an `ActionDialog`.
- Font sizes and corner radii with a token use it (`lib/styles/token-usage.test.ts` checks); a muted
  note has the global class `note`.
- A component test checks accessibility with `expectNoAxeViolations` (`src/test/axe.ts`), which
  goes through every theme. Test data comes from the factories in `src/test/`.
- Relative imports end in `.js`, in tests too (SvelteKit's `./$types` excepted).

## Third-party notices

The published packages bundle code and fonts of other packages, whose licences require their texts
to ship along ([decision](decisions.md#the-packages-list-the-licences-of-what-they-bundle)). So the
builds write `dist/THIRD_PARTY_NOTICES.md` (`tools/notices`, called from the `build:done` hook of
each `tsdown.config.ts`):

- **Client and the bridge's `cli.mjs`:** every package the bundle's modules come from.
- **The bridge's `dist/ui`:** the licence reports of the UI's Vite builds (`build.license` in
  `packages/ui/vite.config.ts`, client and server), plus the UI's `dependencies`, which bring the
  fonts in through CSS, where Vite's reports don't look. The reports themselves don't ship.

A package without a licence file or SPDX expression fails the build. If its repository's licence is
in another package of the same report, name that package in the `sameLicenceAs` argument of
`readViteLicenses` in `packages/bridge/tsdown.config.ts` (as for `@lit-labs/ssr-dom-shim`, which
takes `lit`'s); otherwise don't bundle it.

## CI & releases

- **CI** (`.github/workflows/ci.yml`) runs on every push, and on the pull requests of forks
  (`main` is protected and only changes through PRs), and again before
  [publishing](#releases), on Linux unless a job says otherwise:
  - `Lint`: `pnpm lint`, `format:check` and `typecheck`,
  - `Test`: `pnpm test:coverage`, the UI's component tests in Chromium and the client's tests
    against a real bridge included; the coverage table goes to the job summary and the HTML report
    is uploaded ([Coverage](#coverage)),
  - `Build`: `pnpm build`,
  - `E2E API`: the API e2e tests against the bridge that the `Build` job built (its `dist`, passed
    on as an artifact),
  - `E2E UI`: the UI e2e tests in Chromium against the same artifact; the Playwright report is
    uploaded when they fail,
  - `Bridge on Node 24.13.1`: the bridge accepts older Node versions than the tooling (`.nvmrc`)
    needs, so the bridge and shared tests and the API e2e tests against the built bridge also run on
    the oldest version its `engines` accepts. A new floor changes `engines`, the tsdown `target` and
    the job's version,
  - `Windows` (on Windows, the bridge's platform): builds, then runs the bridge, client and shared
    tests and the API e2e tests, which include the real Windows shutdown (Ctrl+Break, see
    [shutdown](../usage/operations.md#shutdown)) and the `*.windows.test.ts` tests of the native
    adapters. The UI and tool tests run only in `Test`: the UI runs in the
    browser, the same on every platform, and its component tests often failed on the Windows runner,
  - `Peer range`: the packed client installed into a test project
    (`packages/client/test/consumer`) with the oldest and the current `@playwright/test` it accepts,
    type-checked and its tests listed. No test runs, so a new floor also needs one real run against a
    bridge with that `--playwright-version`. A Playwright upgrade changes the client's and the
    example's `devDependencies`, `DEFAULT_PLAYWRIGHT_VERSION` and the job's second version
    (`packages/client/test/package.test.ts` checks that they agree),
  - `Real Playwright` (Linux and Windows): the one job that installs, starts and proxies the real
    Playwright server. It starts the built bridge with it, waits until
    it runs (`consumer/wait-ready.mjs`; the first start downloads them, cached afterwards) and runs
    the packed client's fixture (`consumer/real/real.spec.ts`): headless, `speechCaptureFocus:
false`, speech from a socket like the voice's, and a page through `/playwright`. It runs the current Playwright only; a new peer-range
    floor still needs one manual run against a bridge with that `--playwright-version`,
  - `Client on Node`: the client accepts older Node versions than the bridge and the tooling, so
    the same packed client is installed and type-checked on the latest release of each line from its
    `engines` floor on, and its library and CLI run against a real bridge
    (`packages/client/test/consumer/smoke.mjs`). A new floor changes `engines`, the tsdown `target`
    and the job's versions,
  - `Packed bridge` (Linux and Windows): `publint --strict` on the bridge, then `pnpm pack-smoke`
    (`tools/pack-smoke`): packs it, installs the tarball with `npm install -g` into a temporary
    prefix outside the workspace, checks `bin`, runs `--version`, starts it on loopback without
    services and requests `/api/v1/status`, `/ui/`, `/ui/settings` and `/ui/setup`. The Publish
    workflow runs the same check on the bridge's tarball before staging it,
  - `Determine versions` (not for forks): shows what [publishing](#releases) the branch would
    release,
- The **smoke test on a real VM** (NVDA + socket voice + Chrome) runs by hand before a release
  until there is a VM that CI can use.
- **Releases** are published by hand with the `Publish` workflow (see [Releases](#releases)).

## Releases

The bridge (`@screenreader-speech-capture/bridge`) and the client (`@screenreader-speech-capture/client`)
are **versioned independently** (see [Versioning](../usage/http-api.md#versioning)). Their versions come
from the commit titles. PRs are squash-merged, so the commit title is the **PR title**.

**PR titles** follow [Conventional Commits](https://www.conventionalcommits.org/):
`type(scope[,scope…])[!]: description`. The `PR title` check fails on any other format.

| Title                                                        | Effect on each package in the scope                                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `feat(bridge): …`                                            | minor                                                                                                                     |
| `fix(client): …`, `perf(…): …`                               | patch                                                                                                                     |
| `<any type>(…)!: …`                                          | major (breaking change), also from 0.x: the first `!` releases `1.0.0` (or the next [usable version](#unusable-versions)) |
| `refactor`, `docs`, `test`, `chore`, `ci`, `build`, `revert` | no release                                                                                                                |

- Scopes: `bridge` and `client` select the packages. `shared`, `fake-speech`, `release`, `ui` and `deps`
  are allowed but release nothing (`packages/ui` ships in the bridge, so a UI change that should
  be released names `bridge`). `fix(bridge,client): …` releases both.
- A releasing title (`feat`, `fix`, `perf` or `!`) must name at least one package, unless it names
  only tooling scopes that no package ships (`release`, `fake-speech`): `fix(release): …` is allowed
  and releases nothing (`unshippedScopes` in `tools/release/release.config.json`). A change in
  `packages/shared` names the packages it affects, since `shared` is bundled into both.
- The check fails if a named package has no changes (in its directory or in `packages/shared`).
  It warns if the `src` of a package, of its extra directories (`packages/ui` for the bridge) or of
  `packages/shared` changed (tests excluded) but the title doesn't name the package, and if a
  package's runtime `dependencies` changed under a title that releases nothing (`chore(deps)`) or
  doesn't name the package.

**Versions** live only in git tags (`<npm name>@<version>`, e.g. `@screenreader-speech-capture/bridge@0.1.0`).
Every package.json says `0.0.0-dev`. Two `Determine versions` jobs show versions in their
summaries: the one in CI runs on every push and shows what publishing that branch would release
(previews), the one in the `PR title` workflow runs on every PR (again when its title is edited)
and shows the stable versions publishing `main` would release once the PR is merged: the
unreleased commits on the base branch plus the PR title.

**Publishing** is manual and has two steps:

1. **Stage:** run **Actions → Publish → Run workflow**, pick the branch and the **package**
   (`both` by default, or only `bridge` / `client`). The workflow first runs all of
   [CI](#ci--releases) on that commit and stops if a job fails. Then it builds the packages and
   **stages** them on npm (`npm stage publish`, trusted publishing, no token). Anyone with write
   access can do this. Nothing is installable yet.
2. **Approve:** the maintainer approves each staged package with 2FA, on npmjs.com (package →
   **Staged Packages** → **Approve**) or with `npm stage list <package>` and
   `npm stage approve <stage-id>`. CI can't do this step, so nobody else can release.
   `npm stage reject <stage-id>` discards a staged package.

What the Publish workflow stages:

- **From `main`: stable versions.** For each package, it takes the highest tag and the commit titles
  since then that name the package. The highest bump wins, and no releasing title means nothing to
  publish. The first stable version after a preview tag is its base (`0.0.1-preview.5` + fix →
  `0.0.1`, + feat → `0.1.0`). It stages with npm dist-tag `latest`, pushes the tag (which reserves
  the version) and creates a **draft** GitHub release. After approving on npm, run **Actions →
  Finalize releases**: it publishes every draft release whose version is live on npm. If you
  reject a staged version, delete its draft and tag (`gh release delete <tag> --cleanup-tag`) so
  the next publish reuses the version.
- **From any other branch: previews** of every package whose directory or `packages/shared`
  changed since the merge base with `main`. The version is the next version (from the commit titles
  on the branch, or a patch if none releases anything) plus `-<branch>.<run number>`, e.g.
  `0.1.0-feat-markers-x.42` for branch `feat/Markers_X`. It stages with npm dist-tag
  `preview-<branch>` and creates no tag and no GitHub release. Once approved, the newest preview of
  a branch installs with `pnpm add -D @screenreader-speech-capture/client@preview-feat-markers-x`.

**The setup script's link:** `docs/usage/vm-setup.md` downloads `scripts/setup-vm.ps1` at a bridge
release tag. When a release changed the script, update the tag there (the link, the command and the
`-BridgeVersion` example) in a `docs:` PR. The summary of **Finalize releases** says when it is due.

Each step skips work that is already done, so **Re-run failed jobs** finishes a publish that
failed halfway. It keeps the versions the run has already determined: after a change that affects
them, start a new run.

The **GitHub releases are the changelog**: one per package and stable version, with the commit
titles grouped into breaking changes, features and fixes, followed by the commands to install or update to
that version (`tools/release/src/install-steps.ts`). There is no `CHANGELOG.md`. Run
`pnpm release:determine-version` for a local dry run (it needs the tags),
`PR_TITLE='feat(bridge): …' pnpm release:determine-version` for the versions on merging a PR with
that title, and `PR_TITLE='feat(bridge): …' pnpm release:check-title` to check a title.

**One-time setup** of a new package:

1. Create the package, which a trusted publisher needs: stage any version by hand
   (`npm stage publish --access public --tag bootstrap`, npm ≥ 11.15). npm then publishes a
   placeholder version of its own, `0.0.0-stage`, which can't be published by hand. Leave your
   version staged until the first release is approved, then reject it (`npm stage reject <stage-id>`):
   rejecting a package's only staged version removes the package again.
2. Allow the workflow to stage it, and nothing else, so it can't publish directly:
   `npm trust github <package> --repo TimoSto/screenreader-speech-capture --file publish.yml --allow-stage-publish`
   (npm ≥ 11.15; or on npmjs.com, **Settings → Trusted Publisher**, without an environment).
   npm expects the first publish through it within 2 days.
3. Tag the commit the first release notes should start after as `<package>@0.0.0` and push the tag.
   `Determine versions` fails for a package without a tag.

### Unusable versions

npm never accepts a version number again once it was published, even after it was removed
(`E409 Cannot stage previously published version`). Such versions have no git tag, so they are
listed per package as `unusableVersions` in `tools/release/release.config.json`, and a stable
release that would get one takes the next free patch. No package has one now. Add a version there
when you remove it from npm.
