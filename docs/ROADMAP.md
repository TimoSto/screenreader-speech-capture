# Roadmap

Where the project stands, what comes next, and what is still undecided. Small tasks are tracked as
GitHub issues. This file only tracks milestones.

**Legend:** ✅ done (decided, verified or usable today) · 🚧 in progress · ⬜ todo

## Milestones

### M0 Design ✅

- [x] Identify the SAPI socket voice and document its wire format (`text-to-socket-engine`)
- [x] Design docs: architecture, API, client, native input, UI, operations

### M1 Capture core ✅

- [x] pnpm monorepo, TypeScript, ESLint + Prettier, Vitest, `packages/shared` API contract
- [x] Minimal Linux CI: jobs `lint` (lint, format, typecheck), `test`, all on Node 25 (`.nvmrc`), `build`
- [x] TCP listener: framing, `voice=<id>` header, decoding with the configured code page
- [x] In-memory buffer (capped), `seq`, `truncated`
- [x] HTTP API v1: speech, wait, markers, status, SSE stream, `GET /config`
- [x] HTTP API v1: `PUT /config` with the config file (applied on the next start)
- [x] One error format, `bridge.version` / `apiVersion` in status
- [x] Lifecycle: startup order, graceful shutdown, bridge log, CLI flags and env vars
- [x] `fake-speech` tool for development

### M2 Client ✅

- [x] Library: cursor, `waitForOutput` / `waitForSequence` / `waitForSilence` / `record`, `normalize`
- [x] Version check against the bridge
- [x] CLI with `--json` and exit codes
- [x] Live feed: `onSpeech` (SSE) and CLI `tail`
- [x] Stored bridge URL per user (`config set url`), used by CLI, library and fixture

### M3 Playwright & MCP ✅

- [x] Supervisor for the Playwright server with selectable version, process-tree kill, restart backoff
- [x] Supervisor for Playwright MCP (`--allowed-hosts`, `--isolated`, auto-installed Chromium),
      `mcp` in status (API 1.2)
- [x] Sessions API: `POST /sessions`, `POST /sessions/end`, `GET /sessions`, `sessionId` on
      entries, `session` filter on speech / wait / stream, SSE `session` event, `session` in status
      (API 1.3)
- [x] Client + CLI sessions: `startSession` / `endSession` / `deleteSession` / `sessions`, `onSession`, CLI
      `session start|end|delete|list`, `clear [--session|--outside]`, CLI reads scoped to the current session
- [x] Playwright fixture (`connectOptions`, `headless: false`, one session per test instead of
      clearing, transcript attachment) as the client's `./playwright` subpath export
      (`@playwright/test` an optional peer dependency, external in the bundle)

### M4 Native input ✅

- [x] `POST /api/v1/input/click`, `POST /api/v1/input/keys` on `@jitsi/robotjs`, as an optional
      dependency with a disabled fallback, so Linux CI and `pnpm dev` keep working
      ([input injector](implementation/architecture.md#native-input-in-the-bridge))
- [x] Error code `INPUT_DISABLED` (no setting, no status field: input is off only when robotjs can't
      load)
- [x] Key-name parsing incl. `Insert` / `CapsLock` as held modifiers
- [x] Client `NativeInput` in-port in screen coordinates
      ([client ports](implementation/architecture.md#native-input-in-the-client)), `setFocus(page)` (coordinate
      calculation), `click`, `pressKeys`. CLI `click`, `press`

### M5 Web UI ⬜

- [x] SvelteKit BFF (`packages/ui`, adapter-node) mounted in the bridge on the HTTP port and shipped in
      its package ([the web UI](implementation/architecture.md#the-web-ui-a-sveltekit-bff))
- [x] ESLint hexagon rules for `packages/ui` (components must not call `fetch`; the rule that the
      UI imports no bridge or client code exists)
- [x] Status bar: Playwright / MCP / session chips, status read on load and on a refresh button (through the BFF)
- [x] Navigation rail (Monitor `/ui/`, Settings `/ui/settings`, Setup `/ui/setup`)
- [ ] Layout and status panel (side sheet; polls `GET /status`, or an SSE `status` event instead
      of polling)
- [x] Context pane: sessions (newest first, follow the current one, new / end session dialogs, selection in `?session=`; the list is still polled every 3 s; the speech table has an SSE feed, the list could use its `session` events)
- [x] Clear the speech of the current session or of "Records outside sessions" from the log's toolbar (confirm dialog, the session keeps running)
- [x] Delete an ended session from the log's toolbar (confirm dialog, then the next session is selected)
- [x] Speech table per session: `#id name` heading, received / spoken text / seq columns, follows new
      rows. A live scope (current session, outside sessions) replays the buffer and follows the SSE
      stream through a BFF relay; an ended session is read once, page by page
- [ ] Live log extras: filter, export, wipe, copy, gap rows, "announce new entries" switch
- [ ] Actions panel: keys, presets, click, delayed send (needs M4)
- [x] Color theme setting on the Settings page: light, dark, high contrast, dark high contrast
      (`data-theme` on `<html>`, choice remembered in `localStorage`). The UI starts light and
      ignores `prefers-color-scheme`
- [x] Settings: TCP port field (saved on the bridge, "restart necessary" notice, read-only when a flag sets it)
- [x] Settings: Playwright version field (same pattern; empty means the bundled version)
- [x] Settings: text encoding, speech buffer size, Playwright server and MCP on / off, log level;
      pending restarts in one summary (the other settings stay flags and config file)
- [ ] Settings: state and version of the services
- [x] Setup page: check (status rows, speech test by hand or with `Insert+T`)
- [x] Setup page: instructions (socket voice, screen reader, connecting the test machine)
- [ ] Accessibility of the UI itself (no feedback loop)

### M6 Agents 🚧

- [x] Agent skill (`SKILL.md`, in `packages/client/skills/`; tried once on a VM with
      NVDA, not yet with JAWS)
- [x] Claude Code plugin for the skill (`.claude-plugin/` marketplace in the repo)
- [ ] `install-skill` command (ship the skill in the npm package and copy it into `.claude/skills`)
- [ ] Subagent definitions (for example `a11y-screenreader-tester`)

### M7 Distribution 🚧

- [ ] CI: Windows runner (Linux CI exists since M1)
- [x] Releases from PR titles (independent versions, tags as the source of truth), manual npm
      publish from CI (stable from main, previews from branches)
- [ ] Smoke test on a real VM (NVDA + socket voice + Chrome). It also verifies
      [VM setup](usage/vm-setup.md), which is not yet checked on a real VM. It also checks that
      `POST /input/focus` (koffi) brings the MCP and test browsers to the front with NVDA running

### M8 Own SAPI voice (Rust) ⬜

Replaces the third-party C++ [`text-to-socket-engine`](usage/vm-setup.md#socket-voice-setup) with our
own SAPI 5 voice written in Rust.

- [ ] SAPI 5 TTS engine as a COM DLL (`ISpTTSEngine`, `ISpObjectWithToken`), 32-bit and 64-bit
      builds
- [ ] Same wire format as `text-to-socket-engine` (header line, CRLF lines), so the bridge's
      `text-to-socket` parser works unchanged
- [ ] Host and port configurable per voice (default 4449), matching the bridge's `tcp.port`
- [ ] German voice (language `407`) next to the English one (`409`), so screen readers set to
      German offer it
- [ ] Register / unregister and add / remove voice commands (administrator prompt)
- [ ] If the bridge supervises a voice helper: child services as a keyed map instead of one field
      per service (`ChildService.section`, `StatusServiceDeps`, status DTO)
- [ ] Windows CI build of both DLLs, shipped with the bridge; update
      [vm-setup.md](usage/vm-setup.md#socket-voice-setup)

### M9 E2E tests 🚧

Three kinds of tests against built artifacts, next to the unit, component and integration tests
([testing](implementation/development.md)). The bridge's integration tests start it in-process
from source with test seams; these run what ships and know it only from outside.

| Kind          | Runner     | Under test                       | Speech comes from                  | Runs in |
| ------------- | ---------- | -------------------------------- | ---------------------------------- | ------- |
| API           | Vitest     | `packages/bridge/dist/cli.mjs`   | fake voice over TCP                | CI      |
| UI            | Playwright | the SvelteKit build              | fake voice, or a stubbed bridge    | CI      |
| Screen reader | Playwright | the UI, heard by a screen reader | real screen reader on a Windows VM | by hand |

All three live in one private workspace package, so they share the harness and stay out of the
hexagon packages:

```
e2e/                              listed in pnpm-workspace.yaml
  package.json                    scripts api, ui, screenreader, typecheck
  tsconfig.json
  vitest.config.ts                API tests; not a project of the root vitest.config.ts
  playwright.ui.config.ts
  playwright.screenreader.config.ts
  .env.example                    SR_SPEECH_URL, E2E_UI_URL (copy to .env.local)
  support/
    process.ts                    starts a built server, waits until it is ready, stops it
    bridge-process.ts             starts the built CLI: free ports, temp config and log
    voice.ts                      fake socket voice (header line, CRLF lines)
    ui-server.ts                  starts the shipped dist/ui/index.js against a bridge URL
    stub-bridge.ts                HTTP + SSE server with scripted answers
  api/*.test.ts
  ui/
    fixtures.ts
    bridge/*.spec.ts              real bridge, fake voice
    stubbed/*.spec.ts             stubbed bridge
  screenreader/*.spec.ts
```

Rules:

- `pnpm e2e:api`, `pnpm e2e:ui` and `pnpm e2e:screenreader` at the root, each after `pnpm build`.
  `pnpm test` stays fast and needs no build.
- Black box: `e2e` imports `shared` (and the client, for the screen reader fixture), never bridge or
  UI source (an ESLint rule).
- Every test starts its own bridge, with `--no-playwright --no-mcp`, loopback hosts, free ports and
  a temp `--config` and `--bridge-log`.
- **No native input in the API and UI tests.** The built CLI has the real injector, so
  `/input/*` would type on the machine that runs the tests. Whatever sends keys (the Setup page's
  `Insert+T`) is tested against the stubbed bridge only.
- API tests cover the shipped CLI in journeys (the list under Steps): every operation outside
  `/input/*` is called at least once, and answers and stream events are checked against the schemas
  in `shared`. The full set of error cases stays in `packages/bridge/test/`.
- UI tests use the real bridge by default. The stub is for what it can't produce on demand: failed or
  starting services, an unreachable bridge, error answers, input. Stub answers are typed and checked
  with the schemas in `shared`, so they can't drift from the contract.
- The UI hides its log from the screen reader when the page is opened from the bridge's own machine
  ([accessibility](usage/web-ui.md#accessibility-of-the-ui-itself)), which is always so for a
  bridge-mounted UI in CI. Tests of the log run the standalone UI server (with `ORIGIN` set to its
  URL); a few specs open the mounted `/ui/` to cover what ships, including the hidden log.
- Screen reader tests use the client's [fixture](usage/client.md#playwright-fixture) with
  `workers: 1`; the browser runs on the VM. `E2E_UI_URL` defaults to `<SR_SPEECH_URL>/ui/`, the UI
  installed on the VM. To test a branch without installing it, run the standalone UI on the test
  machine against the VM's bridge and point `E2E_UI_URL` at an address the VM can reach (the log is
  then not hidden).
- Screen reader tests don't end, clear or delete sessions and don't save settings: the bridge behind
  the UI is the one recording the test.
- Assertions on speech check accessible names, not role words, which depend on the screen reader
  and its language. NVDA first.

Steps:

- [ ] `e2e` package, `support/` harness, ESLint rule
- [x] API tests (`e2e/api/`)
  - [x] CI job `E2E API`, on the `dist` that the `Build` job uploads
  - [x] Harness: extra flags and a prepared config file
  - [x] Harness: an SSE reader (`support/sse.ts`)
  - [x] Harness: environment variables, a restart with the same files, exit code and output
  - `speech.test.ts`: `GET` / `DELETE /speech`
    - [x] Speech of the voice is returned with its `voice`, decoded with the default code page
    - [x] `--tcp-encoding utf-8`; a voice without header and parallel connections keep their
          `voice` and `connectionId`
    - [x] Paging with `since`, `limit` and `hasMore`
    - [x] A full buffer (`buffer.maxEntries` from the config file) drops the oldest: `truncated`
    - [x] `DELETE /speech` empties the buffer, `seq` keeps rising
  - `markers.test.ts`: `POST /markers`, `GET /markers/latest`
    - [x] A marker lies between the speech before and after it, and its `seq` as `since` reads the
          step
    - [x] The newest marker of a label wins, within a session scope; `marker: null` without one
  - `wait.test.ts`: `GET /speech/wait`
    - [x] A pending wait matches speech that arrives later (`contains`)
    - [x] Buffered speech after `since` matches at once, also with `normalize` and `regex`
    - [x] A timeout answers `200`, `matched: false` with the entries seen; markers never match
  - `stream.test.ts`: `GET /speech/stream`
    - [x] `position` first, then live `entry` events with `id` = `seq`
    - [x] A reconnect with `Last-Event-ID` replays what was missed, then goes on live
    - [x] `truncated` when missed entries were dropped
    - [x] `session` events on start and end; `clear` events, whole and of one scope
  - `sessions.test.ts`: `/sessions`, `session=`
    - [x] Start, speak, list, end: entries carry `sessionId`, speech outside has none; the list's
          counts, `currentId` and `outsideEntries`
    - [x] A second client's session replaces the first (`replaced`, `X-SR-Speech-Client`);
          `POST /sessions/end?session=` ends only the current one
    - [x] `id`, `current`, `active` and `none` scope list, wait and stream; `current` without a
          session is `404`
    - [x] `DELETE /speech?session=` clears one scope, the session keeps running
    - [x] `DELETE /sessions` removes an ended session with its entries, `400` for the current one
  - `config.test.ts`: `/config`, `/config/overrides`
    - [x] Defaults, file, environment variables and flags: `GET /config` shows what wins,
          `/config/overrides` names the flag or variable
    - [x] `PUT` writes the file and the running bridge keeps its settings (`view=saved` differs);
          after a restart the saved ones are in use
    - [x] An invalid `PUT` answers `400` with the field and leaves the file unchanged
    - [x] A config file with an unknown setting starts and keeps it on a save; an invalid value
          stops the start with exit code `2`
  - `status.test.ts`: `GET /status`
    - [x] Versions (package and API), `ready`, listener, buffer, current session, `input` present;
          Playwright and MCP `stopped`
    - [x] A connected voice appears in `tcp.connections`, with `lastSpeechAt`, and leaves it
  - `http.test.ts`: rules of every request
    - [x] The API version header on answers, errors and the stream
    - [x] The error format: unknown endpoint (`404`), unknown query parameter or body field and a
          body that isn't JSON (`400` with the field)
    - [x] A foreign `Host` (sent with `node:http`, `fetch` can't) or `Origin` is `403`;
          `--allowed-hosts` admits a name
    - [x] `/playwright` and `/playwright-mcp` answer `503` while disabled
  - `lifecycle.test.ts`: the process
    - [x] `SIGTERM` answers a pending wait with `503`, ends streams, closes both ports and exits
          with `0` (not on Windows)
    - [x] After a restart `seq` and session ids go on rising: an old `since` or `Last-Event-ID` is
          `truncated`, an old session id `404`
    - [x] A port in use exits with `1`, an unknown flag with `2`, both saying why on stderr;
          `--help` and `--version`
    - [x] `--bridge-log` gets the log; at `debug` the speech is in the file and not on the console,
          unless `--console-speech`
  - Not here: `/input/*` (see the rule above) and running Playwright and MCP services, which need
    downloads
- [ ] UI tests against the real bridge (`e2e/ui/bridge/`)
  - [x] CI job `E2E UI`, on the `dist` that the `Build` job uploads (Playwright report on failure)
  - [x] Harness: the standalone UI server and the fixtures
  - [ ] Harness: bridge flags and a config file per test, a restart on the same port, the UI
        mounted by the bridge
  - `monitor.spec.ts`: the live log
    - [x] The monitor shows what the voice speaks
    - [x] Speech and markers recorded before the page opened; an ended session longer than one
          page of the API
    - [x] Add a marker, clear the speech, delete an ended session; a clear through the API empties
          the log
  - `sessions.spec.ts`: the sessions pane
    - [x] Start and end a session in the UI; the speech of each lands in its log
    - [x] A session of another client appears and is followed; a selected session stays, also after
          a reload
  - `settings.spec.ts`: the Settings page
    - [x] Save writes the config file; what waits for a restart stays marked after a reload, also
          settings saved through the API, and is gone after the restart
    - [x] A setting a flag sets is text, not a field; the color theme stays after a reload
  - `setup.spec.ts`: the Setup page
    - [ ] The check shows the listener, the services that are off and a voice once it has spoken
    - [ ] **Listen** shows what the voice speaks
    - [ ] The instructions use the bridge's values: a voice for another TCP port, services that are
          off
  - `mounted.spec.ts`: what ships, the `/ui/` of the bridge's own port
    - [ ] `/` leads there; the navigation reaches each page, with its title
    - [ ] A change (start a session, save a setting) gets through to the bridge
    - [ ] Opened on the bridge's machine, the log is hidden from the screen reader, with the warning
- [ ] UI tests against the stubbed bridge (`e2e/ui/stubbed/`)
  - [ ] Harness: the stub bridge (`support/stub-bridge.ts`) and its fixtures
  - `status.spec.ts`: the status chips
    - [ ] Playwright and MCP starting, running, crashed and failed; the refresh button reads again
  - `unreachable.spec.ts`: no bridge
    - [ ] Every page opens and says so, and recovers once the bridge answers
  - `stream.spec.ts`: the connection of the live log
    - [ ] A dropped stream shows "reconnecting" and resumes without a gap or a repeat; a refused
          one is reported
  - `errors.spec.ts`: error answers
    - [ ] The bridge's message for a refused session start or end, marker, clear and delete
    - [ ] A refused save shows it under the form and keeps what was typed
  - `setup.spec.ts`: states of the Setup page
    - [ ] No listener, input or focus not available (with the reason), services running or failed
    - [ ] The instructions for the test machine with Playwright and MCP on
  - `speech-test.spec.ts`: **Send Insert+T**, only here
    - [ ] A marker, then the keys; only speech after the marker counts
    - [ ] It asks first while a session runs; off without native input; refused keys and silence
- [ ] Screen reader tests: landmarks and headings, page title on navigation, status bar, sessions
      list, settings form, the hidden-log warning
- [ ] Docs: how to run them in [development.md](implementation/development.md), the layout in
      [architecture.md](implementation/architecture.md)

### Later

- [ ] Optional shared-secret auth token
- [ ] Optional persistent storage (for example SQLite), so sessions survive a bridge restart
- [ ] Maybe: detect the VM's ANSI code page from the registry (`tcp.encoding=auto`), so VMs with
  another code page or the "Use Unicode UTF-8" setting work without `--tcp-encoding`

## Open questions

- **Delayed send:** does the UI's delayed send live in the UI, or in the API (`delayMs` on
  `/input/keys`, so a person can switch to the browser window first, also from the CLI)?
- **Screen reader key:** do `Insert` and `CapsLock` work as held modifiers through robotjs, so NVDA
  and JAWS see `Insert+T`? Check on a real VM in the M7 smoke test.
- **Foreground lock:** does the Alt tap / `AttachThreadInput` sequence of `POST /input/focus` bring
  the browser forward reliably on Windows 10/11 with NVDA and JAWS running? Check on the VM (M7).
- **Default versions:** `DEFAULT_PLAYWRIGHT_VERSION` (1.65.1) and the `@playwright/mcp`
  dependency (0.0.86) are both pinned. Still open: how often to update them.
- **Windows job object:** tie the child services to the bridge's process, so a hard kill of the
  bridge ends them too (see [Shutdown](usage/operations.md#shutdown)).
- **JAWS in CI:** license the VM, or reset a snapshot before each run (demo mode stops after 40 minutes)?
- **Own voice encoding:** should the Rust voice (M8) send UTF-8 instead of the ANSI code page, so
  `tcp.encoding` no longer depends on the VM? That needs a new `tcp.format` or a header flag.
- **E2E of changing actions with a screen reader:** how to test the session dialogs, clear, delete
  and settings (M9) without changing the bridge that records the test? Likely a second bridge as the
  one under test.
- **NVDA bitness:** newer NVDA versions may run as 64-bit. Check that the 64-bit voice registration
  covers it.
