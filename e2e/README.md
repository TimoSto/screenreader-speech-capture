# E2E tests

Tests of what ships, from the outside: they start the **built** bridge and UI as processes and know
them only by their ports, HTTP API, web pages, files and console output. The bridge's integration
tests, by contrast, start it in-process from source, with test seams
([testing](../docs/implementation/development.md)).

| Kind                                                 | Runner     | Under test                       | Speech comes from       | Runs in |
| ---------------------------------------------------- | ---------- | -------------------------------- | ----------------------- | ------- |
| [API](#api-tests)                                    | Vitest     | `packages/bridge/dist/cli.mjs`   | fake voice over TCP     | CI      |
| [UI, real bridge](#ui-real-bridge)                   | Playwright | the SvelteKit build and bridge   | fake voice over TCP     | CI      |
| [UI, stubbed bridge](#ui-stubbed-bridge) *(planned)* | Playwright | the SvelteKit build              | the stub's answers      | CI      |
| Screen reader *(planned)*                            | Playwright | the UI, heard by a screen reader | a screen reader on a VM | by hand |

*(planned)* marks what is not built yet: [M9](../docs/ROADMAP.md#m9-e2e-tests-) lists the single
tests and which of them exist.

## Running

```bash
pnpm build        # always first: the tests run the built artifacts
pnpm e2e:api      # API tests
pnpm e2e:ui       # UI tests in Chromium

pnpm e2e:api status      # the files whose path contains "status"
pnpm e2e:ui sessions

# once, before the first UI run:
pnpm --filter @screenreader-speech-capture/e2e exec playwright install chromium
```

`pnpm test` doesn't include them, so it stays fast and needs no build. A failed UI test leaves a
trace in `test-results/`, which
`pnpm --filter @screenreader-speech-capture/e2e exec playwright show-trace <trace.zip>` opens. In CI
the jobs `E2E API` and `E2E UI` run against the `dist` that the `Build` job uploads; a failed
`E2E UI` job keeps the Playwright report as an artifact.

## Test setups

Every test has processes of its own, on free loopback ports with their own files, so tests run in
parallel and leave nothing behind.

### API tests

```mermaid
flowchart LR
  subgraph vitest["Vitest: api/*.test.ts"]
    test["test"]
    voice["fake voice<br/>support/voice.ts"]
  end
  subgraph process["child process"]
    bridge["built bridge<br/>dist/cli.mjs"]
  end
  files[("temp folder<br/>config.json, bridge.log")]

  test -- "starts and stops it, passes flags and env,<br/>reads stdout, stderr and the exit code" --> bridge
  voice -- "TCP: voice= header, CRLF lines" --> bridge
  test -- "HTTP /api/v1 and SSE" --> bridge
  bridge --- files
  test -. "prepares and reads" .-> files
```

`support/bridge-process.ts` starts the CLI with `--no-playwright --no-mcp`, loopback hosts, port `0`
for both listeners, and a temporary `--config` and `--bridge-log`. It drops the shell's
`SR_SPEECH_*` variables, and reads the two ports from the bridge's start summary, which also tells
that the bridge is ready.

### UI, real bridge

```mermaid
flowchart LR
  subgraph playwright["Playwright: ui/bridge/*.spec.ts"]
    test["test"]
    browser["Chromium"]
    voice["fake voice<br/>support/voice.ts"]
  end
  subgraph processes["child processes"]
    ui["UI server<br/>dist/ui/index.js"]
    bridge["built bridge<br/>dist/cli.mjs"]
  end

  test -- "clicks and reads the page" --> browser
  browser -- "pages, data and the speech stream" --> ui
  ui -- "HTTP /api/v1 and SSE" --> bridge
  voice -- TCP --> bridge
  test -. "sets up and checks: ui/api.ts, config file" .-> bridge
  browser -. "mounted: the bridge's own /ui/" .-> bridge
```

By default the UI that ships in the bridge package runs as a **server of its own**
(`support/ui-server.ts`, with `ORIGIN` set to its URL), which talks to the test's bridge. With
`test.use({ mounted: true })` the browser opens the `/ui/` that **the bridge mounts** on its HTTP
port instead (the dotted line), and no second server starts.

The difference matters for the speech log. The UI hides it from the screen reader when the page is
opened from the bridge's own machine
([accessibility](../docs/usage/web-ui.md#accessibility-of-the-ui-itself)), which in a test is always
so for the mounted UI. So tests of the log use the standalone server, and `mounted.spec.ts` covers
what ships, the hidden log included.

**Only `mounted.spec.ts` tests the UI the bridge serves.** Every other spec runs against the
standalone server. Both run the same build, but the bridge loads it with code of its own
(`ui-mount.ts`), which tells it the protocol and whether a page is opened on the bridge's machine.

| Through the bridge's `/ui/`                                     | Only on the standalone server                     |
| --------------------------------------------------------------- | ------------------------------------------------- |
| opening every page, without a failed request                    | the log's history, long sessions, adding a marker |
| starting and ending a session, saving a setting                 | sessions of other clients, and the selection      |
| clearing the speech, deleting a session                         | the restart flow, flag-set values and the theme   |
| speech arriving in the log, which is hidden from screen readers | the check, **Listen** and the instructions        |

### UI, stubbed bridge

*(planned, [M9](../docs/ROADMAP.md#m9-e2e-tests-))*

```mermaid
flowchart LR
  subgraph playwright["Playwright: ui/stubbed/*.spec.ts"]
    test["test"]
    browser["Chromium"]
    stub["stub bridge<br/>support/stub-bridge.ts<br/>HTTP + SSE"]
  end
  subgraph processes["child process"]
    ui["UI server<br/>dist/ui/index.js"]
  end

  test -- "clicks and reads the page" --> browser
  browser -- "pages, data and the speech stream" --> ui
  ui -- "HTTP /api/v1 and SSE" --> stub
  test -- "scripts the answers,<br/>checks the requests" --> stub
```

The UI server is the same, but the bridge behind it is a small server in the test that answers what
the test scripts. Its answers are typed and checked with the schemas in `packages/shared`, so they
can't drift from the contract. No bridge process runs, so nothing can type on the machine.

## What we test, and how deeply

E2E tests are the smallest layer. They show that the built parts work together; they don't repeat
the cases the layers below cover.

| Layer              | Where                              | Covers                                                    |
| ------------------ | ---------------------------------- | --------------------------------------------------------- |
| Unit               | next to the source (`*.test.ts`)   | rules and services, against in-memory fakes               |
| Component          | `packages/ui` (`*.svelte.test.ts`) | the UI's states, validation and accessibility             |
| Bridge integration | `packages/bridge/test/`            | the bridge from source over real sockets, all error cases |
| **E2E**            | here                               | the built artifacts, in journeys                          |

### API

The shipped CLI, in journeys:

- every operation of the API outside `/input/*` is called at least once,
- answers are checked against the schemas in `shared`, as are the `entry` and `session` events of
  the stream,
- error cases only where they are a rule of the whole API or of the process (the error format,
  `Host` and `Origin`, exit codes). The full set stays in `packages/bridge/test/`.

| File                | Area                                                       |
| ------------------- | ---------------------------------------------------------- |
| `speech.test.ts`    | capture and decoding, paging, the full buffer, clearing    |
| `markers.test.ts`   | markers and the newest marker of a label                   |
| `wait.test.ts`      | waiting for speech                                         |
| `stream.test.ts`    | the speech stream: live, replay, truncation, events        |
| `sessions.test.ts`  | sessions and the `session=` scopes                         |
| `config.test.ts`    | precedence, saving, restarts, invalid settings             |
| `status.test.ts`    | `GET /status`                                              |
| `http.test.ts`      | rules of every request: version header, errors, access     |
| `lifecycle.test.ts` | the process: shutdown, restart, failed starts, flags, logs |

### UI, real bridge

User journeys through the real server rendering, the UI server's calls to the bridge and its speech
stream. A test checks what the page shows and, for a change, what the bridge's API or config file
holds afterwards. A component's states belong in its component test.

| File               | Area                                                      |
| ------------------ | --------------------------------------------------------- |
| `monitor.spec.ts`  | the live log: history, new speech, marker, clear, delete  |
| `sessions.spec.ts` | the sessions pane: start, end, follow, selection          |
| `settings.spec.ts` | saving, waiting for a restart, set by a flag, the theme   |
| `setup.spec.ts`    | the check, **Listen**, the instructions                   |
| `mounted.spec.ts`  | the `/ui/` of the bridge: navigation, changes, hidden log |

### UI, stubbed bridge

*(planned, [M9](../docs/ROADMAP.md#m9-e2e-tests-))*

The real bridge is the default. The stub is only for what a real one can't produce on demand, and
for everything that sends keys.

| File                  | Area                                            |
| --------------------- | ----------------------------------------------- |
| `status.spec.ts`      | the status chips of starting or failed services |
| `unreachable.spec.ts` | no bridge, and its return                       |
| `stream.spec.ts`      | a dropped or refused speech stream              |
| `errors.spec.ts`      | error answers in dialogs and forms              |
| `setup.spec.ts`       | Setup states a test machine can't produce       |
| `speech-test.spec.ts` | **Send Insert+T**                               |

## Rules

For all tests:

- **Black box.** `e2e` imports `shared` (and the client, for the screen reader fixture
  *(planned)*), never bridge or UI source. An ESLint rule enforces it.
- **Wait for a sign, not for time:** until the bridge has recorded a line, or the page shows a
  state. A fixed pause is only for what gives no sign, such as a `wait` request that has to be
  pending.

For API and UI tests:

- **No native input.** The built bridge has the real input injector, so `/input/*` would type on the
  machine that runs the tests. API and real-bridge tests never call it, and never press what does
  (**Send Insert+T** on the Setup page). That is tested against the stubbed bridge only.
- **A bridge per test.** Nothing is shared between tests, and each stops what it started.

For UI tests:

- Call `open()` (`ui/fixtures.ts`) before clicking or typing: the server renders the page first, and
  what happens before the app has started is lost.
- Find elements by role and accessible name, as a screen reader user would.
- Capture is asynchronous: after the voice speaks, wait for the line before building on it.

For screen reader tests *(planned, [M9](../docs/ROADMAP.md#m9-e2e-tests-))*:

- `pnpm e2e:screenreader` runs them, after `pnpm build`.
- They use the client's [fixture](../docs/usage/client.md#playwright-fixture) with `workers: 1`; the
  browser runs on the VM. `E2E_UI_URL` defaults to `<SR_SPEECH_URL>/ui/`, the UI installed on the
  VM. To test a branch without installing it, run the standalone UI on the test machine against the
  VM's bridge and point `E2E_UI_URL` at an address the VM can reach (the log is then not hidden).
- They don't end, clear or delete sessions and don't save settings: the bridge behind the UI is the
  one recording the test.
- Assertions on speech check accessible names, not role words, which depend on the screen reader and
  its language. NVDA first.

## Layout and harness

One private workspace package, so all kinds of tests share the harness and stay
out of the hexagon packages.

```
e2e/                              listed in pnpm-workspace.yaml
  package.json                    scripts api, ui, typecheck (screenreader: planned)
  tsconfig.json
  vitest.config.ts                API tests; not a project of the root vitest.config.ts
  playwright.ui.config.ts
  playwright.screenreader.config.ts   planned
  .env.example                    planned: SR_SPEECH_URL, E2E_UI_URL (copy to .env.local)
  support/                        used by every kind
    process.ts                    starts a built server, waits until it is ready, stops it
    bridge-process.ts             starts the built CLI: free ports, temp config and log
    voice.ts                      fake socket voice (wire format below the tree)
    sse.ts                        reads a Server-Sent Events stream
    ui-server.ts                  starts the shipped dist/ui/index.js against a bridge URL
    stub-bridge.ts                planned: HTTP + SSE server with scripted answers
  api/
    helpers.ts                    requests of the API, checked against the schemas
    *.test.ts
  ui/
    fixtures.ts                   the Playwright fixtures and open()
    api.ts                        what a UI test sets up and checks through the API
    bridge/*.spec.ts              real bridge, fake voice
    stubbed/*.spec.ts             planned: stubbed bridge
  screenreader/*.spec.ts          planned
```

The fake voice speaks the socket voice's
[wire format](../docs/usage/speech-capture.md#wire-format).

| To                                          | Use                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------- |
| start a bridge in an API test               | `startTestBridge({ args, env, config })` (`api/helpers.ts`)                 |
| run a start that exits by itself            | `runBridge` (`support/bridge-process.ts`)                                   |
| restart on the same files                   | `restartTestBridge` (API), the `restartBridge` fixture (UI, same HTTP port) |
| end the process and read its output and log | `terminate()` and `logFile` of the bridge                                   |
| speak                                       | `speak`, or `connectVoice` to stay connected                                |
| get a bridge and a UI in a UI test          | the `bridge` fixture; `page` opens the UI that talks to it                  |
| give that bridge flags or a config file     | `test.use({ bridgeOptions: { args, config } })`                             |
| open the UI the bridge mounts               | `test.use({ mounted: true })`                                               |
