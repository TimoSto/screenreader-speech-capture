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
- [x] Minimal Linux CI: jobs `lint` (lint, format, typecheck), `test`, all on Node 24 (`.nvmrc`), `build`
- [x] TCP listener: framing, `voice=<id>` header, decoding with the configured code page
- [x] In-memory buffer (capped), `seq`, `truncated`
- [x] HTTP API v1: speech, wait, markers, status, SSE stream, `GET /config`
- [x] HTTP API v1: `PUT /config` with the config file (applied on the next start)
- [x] One error format, `bridge.version` / `apiVersion` in status
- [x] Lifecycle: startup order, graceful shutdown, bridge log, CLI flags and env vars
- [x] A TCP port that can't be used at startup is asked for on the console and saved
- [x] `fake-speech` tool for development

### M2 Client ✅

- [x] Library: cursor, `waitForOutput` / `waitForSequence` / `waitForSilence` / `record`, `normalize`
- [x] Version check against the bridge
- [x] CLI with `--json` and exit codes
- [x] Live feed: `onSpeech` (SSE) and CLI `tail`
- [x] Stored bridge URL per user (`config set url`), used by CLI, library and fixture

### M3 Playwright & MCP ✅

- [x] Supervisor for the Playwright server with selectable version, process-tree kill, restart backoff
- [x] Supervisor for Playwright MCP (`--isolated`, auto-installed Chromium),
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
- [x] Markers in the speech log for native input and window focus, `mark: false` / `--no-mark`
      ([markers](usage/native-input.md#markers-in-the-speech-log))

### M5 Web UI ✅

- [x] SvelteKit BFF (`packages/ui`, adapter-node) mounted in the bridge on the HTTP port and shipped in
      its package ([the web UI](implementation/architecture.md#the-web-ui-a-sveltekit-bff))
- [x] ESLint hexagon rules for `packages/ui` (components must not call `fetch`; the rule that the
      UI imports no bridge or client code exists)
- [x] Status chips: Playwright and MCP, bridge unreachable with a refresh button, status read on load (through the BFF)
- [x] Navigation rail (Monitor `/ui/`, Settings `/ui/settings`, Setup `/ui/setup`)
- [x] Context pane: sessions (newest first, follow the current one, new / end session dialogs, selection in `?session=`; the list is still polled every 3 s; the speech table has an SSE feed, the list could use its `session` events)
- [x] Clear the speech of the current session or of "Records outside sessions" from the log's toolbar (confirm dialog, the session keeps running)
- [x] Clear all speech and all ended sessions from the sessions pane (confirm dialog naming the ended sessions; disabled without speech, hidden while collapsed)
- [x] Delete an ended session from the log's toolbar (confirm dialog, then the next session is selected)
- [x] Speech table per session: `#id name` heading, received / spoken text / seq columns, follows new
      rows. A live scope (current session, outside sessions) replays the buffer and follows the SSE
      stream through a BFF relay; an ended session is read once, page by page
- [x] Color theme setting on the Settings page: light, dark, high contrast, dark high contrast
      (`data-theme` on `<html>`, choice remembered in `localStorage`). The UI starts light and
      ignores `prefers-color-scheme`
- [x] Settings: TCP port field (saved on the bridge, "restart necessary" notice, read-only when a flag sets it)
- [x] Settings: Playwright version field (same pattern; empty means the bundled version)
- [x] Settings: text encoding, speech buffer size, Playwright server and MCP on / off, log level;
      pending restarts in one summary (the other settings stay flags and config file)
- [x] Setup page: check (status rows, speech test by hand or with `Insert+T`)
- [x] Setup page: instructions (socket voice, screen reader, connecting the test machine)
- [x] Accessibility of the UI itself (no feedback loop)

### M6 Agents 🚧

- [x] Agent skill (`SKILL.md`, in `packages/client/skills/`; tried once on a VM with
      NVDA)
- [x] Claude Code plugin for the skill (`.claude-plugin/` marketplace in the repo)
- [ ] Add Skill to write Playwright tests for Screenreader support (now part of the
      [M10 skill suite](#m10-skill-suite-))
- [ ] `install-skill` command (ship the skill in the npm package and copy it into `.claude/skills`)
- [ ] Subagent definitions (for example `a11y-screenreader-tester`)

### M7 Distribution ✅

- [x] CI: Windows runner (Linux CI exists since M1). Build, tests and API e2e run on it, with the
      real koffi and robotjs modules (read-only) and the Ctrl+Break shutdown. The job `Real Playwright` runs there too: a bridge start with the
      Playwright server and Playwright MCP
- [x] Releases from PR titles (independent versions, tags as the source of truth), manual npm
      publish from CI (stable from main, previews from branches)
- [x] Smoke test on a real VM (NVDA + socket voice + Chrome), with [VM setup](usage/vm-setup.md)'s
      steps and [setup script](usage/vm-setup.md#setup-script) followed on a fresh VM
- [x] Check on a real VM that `POST /input/focus` (koffi) brings the MCP and test browsers to the
      front with NVDA running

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

API, UI and screen reader tests against built artifacts, next to the unit, component and
integration tests. What they cover, how they are set up and their rules:
[e2e/README.md](../e2e/README.md).

Steps:

- [x] `e2e` package, `support/` harness, ESLint rule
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
          with `0` (on Windows with Ctrl+Break, logged as `SIGBREAK`)
    - [x] After a restart `seq` and session ids go on rising: an old `since` or `Last-Event-ID` is
          `truncated`, an old session id `404`
    - [x] A port in use exits with `1`, an unknown flag with `2`, both saying why on stderr;
          `--help` and `--version`
    - [x] `--bridge-log` gets the log; at `debug` the speech is in the file and not on the console,
          unless `--console-speech`
  - [x] Native input against a recording fake of robotjs
        ([no native input](../e2e/README.md#rules)): keys with and without capture, click, focus
  - Not here: running Playwright and MCP services, which need downloads. The CI job
    `Real Playwright` does (below)
  - [x] CI job `Real Playwright` (Linux and Windows): the built bridge with its real Playwright
        server and Playwright MCP, and the client's fixture run for real
        (`packages/client/test/consumer/real/`)
- [x] UI tests against the real bridge (`e2e/ui/bridge/`)
  - [x] CI job `E2E UI`, on the `dist` that the `Build` job uploads (Playwright report on failure)
  - [x] Harness: the standalone UI server and the fixtures
  - [x] Harness: bridge flags and a config file per test, a restart on the same port, the UI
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
    - [x] The check shows the listener, the services that are off and a voice once it has spoken
    - [x] **Listen** shows what the voice speaks
    - [x] The instructions use the bridge's values: a voice for another TCP port, services that are
          off
  - `mounted.spec.ts`: only the `/ui/` of the bridge's own port
    - [x] `/` leads there; the navigation reaches each page, with its title
    - [x] Opened on the bridge's machine, the log is hidden from the screen reader, with the warning
  - [x] Every spec runs against the UI the bridge mounts and against a UI server of its own
- [x] UI tests against the stubbed bridge (`e2e/ui/stubbed/`)
  - [x] Harness: the stub bridge (`support/stub-bridge.ts`) and its fixtures
  - `status.spec.ts`: the status chips
    - [x] Playwright and MCP starting, running, crashed, failed and off
  - `unreachable.spec.ts`: no bridge
    - [x] Every page opens and says so, and recovers once the bridge answers; the refresh button
          reads the status again
  - `stream.spec.ts`: the connection of the live log
    - [x] A dropped stream shows "reconnecting" and resumes without a gap or a repeat; an ended
          session and a speech test that are refused are reported
    - [x] A refused live stream is reported, also on a reconnect, and the speech shown stays
  - `errors.spec.ts`: error answers
    - [x] The bridge's message for a refused session start or end, marker, clear and delete
    - [x] A refused save shows it under the form and keeps what was typed
  - `setup.spec.ts`: states of the Setup page
    - [x] No listener, input or focus not available (with the reason), services running or failed
    - [x] The instructions for the test machine with Playwright and MCP on
  - `speech-test.spec.ts`: **Send Insert+T**, only here
    - [x] A marker, then the keys; only speech after the marker counts
    - [x] It asks first while a session runs; off without native input; refused keys and silence
- [ ] Screen reader tests (`e2e/screenreader/`), NVDA first, then JAWS. Each use case is what a user
      does and what they must hear, or must not hear. The UI under test talks to a second bridge or
      the stub, except where the log has to be hidden ([setup](../e2e/README.md#screen-reader))
  - [x] Harness: config, `pnpm e2e:screenreader`, the client's fixture, screen reader commands
        through native input
  - [x] Harness: a bridge under test with a fake voice, and the stub, behind a UI that shows its log
        to the screen reader
  - `pages.spec.ts`: every page (Monitor, Settings, Setup check and instructions)
    - [x] The title is announced on load and read with `Insert+T`
    - [x] Landmark keys reach the banner, "Pages", the main area and each page's own landmarks
          ("Sessions", "Speech log", "Setup", the sections of Settings and Setup), each once and with
          its name
    - [ ] Heading keys walk one level 1 heading and the sections below it, without skipped levels
    - [ ] Reading the whole page in browse mode gives the visual order, with nothing twice, no icon
          names and no empty items
    - [ ] `Tab` and `Shift+Tab` reach every control and no hidden one; each says its name and state,
          and the focus never gets trapped
    - [ ] The elements list names every link and button so that it makes sense out of context
    - [ ] An unknown address announces the error page's title and message
    - [ ] A narrow or zoomed window says the same: status chips that are only a dot, a log without
          the `seq` column
  - `navigation.spec.ts`: the navigation rail and the Setup tabs
    - [ ] The rail's links say their name and which one is current; arrow keys move between them
    - [ ] `Enter` and `Space` open a page: the new title is announced, the focus stays on the link
    - [ ] The link of the page already shown says "current page", every time, and stays
    - [ ] The **Check** and **Instructions** tabs say which is current and announce the new page
    - [ ] The browser's back and forward announce the page
  - `status.spec.ts`: the status in the header
    - [ ] Each chip is read once, with name, version and state
    - [ ] While all is well, loading and changing pages say nothing about the status
    - [ ] A crashed or failed service and an unreachable bridge are announced once, and not again on
          the next page
    - [ ] **Refresh status** says its name; a retry that fails is announced
          ([#406](https://github.com/TimoSto/screenreader-speech-capture/issues/406))
    - [ ] A retry that succeeds is announced, and the focus isn't lost
          ([#407](https://github.com/TimoSto/screenreader-speech-capture/issues/407))
  - `sessions-list.spec.ts`: choosing a session
    - [ ] Without sessions, the empty text is read and "Records outside sessions" can be chosen
    - [ ] The list is one tab stop on the selected option, which says "Session to show", its name,
          run, state, number and position
    - [ ] In browse mode the selected option is read; in focus mode the arrow keys reach all options
          and wrap
    - [ ] `Enter` and `Space` select: the selection is said, the focus stays, and the log's new
          heading is found with the heading keys
    - [ ] With the focus on the live session, or on "Records outside sessions" while no session
          runs, the screen reader falls silent although entries keep arriving
    - [ ] A session another client starts or ends doesn't move the focus or talk over the user
    - [ ] The collapse button says its name and whether the pane is expanded, keeps the focus, and a
          collapsed pane offers no hidden options
  - `sessions-actions.spec.ts`: starting and ending a session
    - [ ] **Start a session** opens a dialog that says its title and focuses a field; name
          (required) and run are read with their help
    - [ ] An empty name and a refusal of the bridge are heard
    - [ ] After the start the focus is on the button, now named **End session** with the number, and
          the new session is in the list
    - [ ] Ending asks with title and consequence, also for a session without entries ("Drop");
          afterwards the focus is on **Start a session**
    - [ ] `Escape` and **Cancel** close each dialog, change nothing and return the focus; the page
          behind an open dialog can't be read
  - `speech-log.spec.ts`: reading the log, with the UI of another machine
    - [ ] The table says its name and the `seq` explanation; table keys move through rows and
          columns with the header names, "Seq" once
    - [ ] A marker row is read as "Marker:" and its label
    - [ ] New entries are not announced, with the focus in the log or elsewhere, and the reading
          position stays
    - [ ] The log is reached with `Tab` and scrolled with the keyboard; after scrolling up,
          **Jump to latest** is found and the focus isn't lost when it goes away
    - [ ] "No speech yet" and "No entries left" are read
    - [ ] A dropped stream and a refused one are announced, on first load and later
  - `log-actions.spec.ts`: marker, clear and delete
    - [ ] The toolbar and its buttons say their names; **Clear speech** is unavailable on an empty
          log; actions a scope doesn't have aren't there
    - [ ] **Add marker**: title, required label and help are read; an empty label and a refusal are
          heard; the focus returns to the button
    - [ ] **Clear speech**: the dialog says which session and that it can't be undone; the focus
          isn't lost when the button becomes unavailable
    - [ ] **Delete session**: the same; afterwards the user can tell which log is shown, and the
          focus isn't lost when the button goes away
    - [ ] A refused clear or delete is heard in its dialog; **Cancel** changes nothing
  - `hidden-log.spec.ts`: the UI opened on the screen reader's machine
    - [ ] The warning that the log is hidden is read before the log
    - [ ] Browse mode, table keys, `Tab`, the elements list and a click give no row of the log
    - [ ] No feedback loop: with the Monitor open and idle the screen reader falls silent and the
          log stops growing
    - [ ] The toolbar and the sessions list still work
  - `settings.spec.ts`: the Settings page
    - [ ] Every field says its label, value and help, in browse and focus mode: text fields, lists
          and checkboxes
    - [ ] A list opens, reads its options and takes a choice with the keyboard; a checkbox says its
          change
    - [ ] **Save** and **Revert** say which section they belong to and that they are unavailable
          until something changed
    - [ ] A save (button or `Enter`) announces "Saved.", with the restart note when one is needed,
          every time; the focus stays
    - [ ] An invalid value moves the focus to its field, which says invalid and why; a refusal of
          the bridge is heard
    - [ ] A setting waiting for a restart says "Restart pending" and the value in use
    - [ ] The box of pending changes is found by heading and lists each change; **Check again**
          announces the result and keeps or moves the focus to it
    - [ ] A setting set by a flag is read as label, value and what sets it
    - [ ] The color theme is a group with a name; each choice is read once with its description,
          changes with the arrow keys and says that it is selected
    - [ ] Unreadable settings are announced, and **Try again** shows them
  - `setup-check.spec.ts`: is the VM set up?
    - [ ] Each status row is read with label and state, warnings as "Warning"; help and library
          links say what they belong to
    - [ ] **Check again** announces the number of warnings, every time, and keeps the focus
    - [ ] A help link to the screen reader steps lands on that heading and reads it
    - [ ] An unreachable bridge is announced; **Try again** recovers
  - `speech-test.spec.ts`: the speech test
    - [ ] **Listen**, **Send Insert+T** and **Stop** say whether they are available and keep the
          focus; why keys can't be sent is read
    - [ ] On another machine, progress and each outcome (arrived, nothing, failed, connection lost)
          are announced, never the spoken text itself; the arrived list and the hints can be read
          afterwards
    - [ ] On the bridge's machine, progress isn't announced, only the outcome, and the arrived list
          is hidden
    - [ ] The question before sending keys during a session is read; **Cancel** returns the focus
    - [ ] Leaving the tab stops a running test without a late announcement
  - `instructions.spec.ts`: following the setup instructions
    - [ ] Headings lead to each step, for NVDA and JAWS separately; steps are numbered lists
    - [ ] Commands are read line by line, character by character if asked
    - [ ] Each **Copy** button says what it copies; "Copied." or the failure is announced, also the
          second time
    - [ ] Warnings (loopback only, a service that is off) are read where they apply, with their link
  - `workflows.spec.ts`: whole tasks by keyboard and speech alone
    - [ ] First setup: find what is missing on the check, follow its help, run the speech test
    - [ ] Explore a page by hand: start a session, add markers, read the log, end it, find it again
          and delete it
    - [ ] Change the TCP port and add the new voice's command: save, read what waits for a restart,
          restart, check again
    - [ ] Lose the bridge while reading the log, notice it, and carry on once it is back
- [x] Docs: running, setups, scope, layout and rules in [e2e/README.md](../e2e/README.md)

### M10 Skill suite ⬜

> **Rough plan, to evaluate. Nothing is decided or built.** It grows M6's single skill into a set of
> skills that share one body of knowledge about the pages under test and run mostly on their own.

**Goal.** Today `screenreader-audit` does everything in one go: it learns about the page by
interviewing the user, tests it, and forgets it all. The suite splits that into skills that each do
one job and reuse what an earlier skill learned. A person is asked only for information, a decision
or an action (a login, a VM that is down) that nobody else can supply.

**Building blocks**

- **Page context (the "dossier").** A directory of markdown files per page, which every skill reads
  and the author skill writes. The audit skill's interview and plan (start state, action, expected
  announcement with its source, pass criterion) are what becomes persistent. Sketch:
  - `<page>/page.md`: URL, login needs, environment (test or production), side effects that are
    forbidden or allowed, test data and how to reset it, NVDA or JAWS
  - `<page>/workflows/<name>.md`: one workflow with its steps and expectations (the agreed plan)
  - `<page>/runs/<date>-<skill>.md`: reports and findings, so later runs can diff against them
  - `<page>/questions.md`: what is still open (see autonomy below)
- **Shared references.** Preflight, logins, screen reader keys, judging criteria and "when a step
  fails" are used by every live skill. They must live once, not be copied into each skill.
- **Skills**, each with a narrow description so it triggers on the right request:

  | Skill | Job | Needs the VM |
  |---|---|---|
  | `page-context-author` | Builds and updates the dossier: investigates the page with Playwright MCP (DOM, rehearsal), then asks the user only what it can't find out | no (for most of it) |
  | `screenreader-audit` | Today's skill, but it takes workflows and expectations from the dossier and only interviews for gaps | yes |
  | `explorative-screenreader-test` | No fixed plan: moves through the page with heuristics (headings, landmarks, forms, dynamic changes), reports surprises, proposes new workflows for the dossier | yes |
  | `evaluate-as-blind-user` | Reads a captured transcript (a run's speech) as a blind user would: is it understandable, too verbose, is orientation kept? Judges the experience, not the ARIA | no (works on a recording) |
  | `write-playwright-tests` | Turns a verified workflow into a Playwright test with the client's `expectSpeech`-style helpers (the open M6 item) | only to verify |
  | `regression-run` (maybe) | Replays all workflows of a page and diffs the speech against the last accepted run | yes |

**Running on their own**

- The dossier is the contract. What the audit asks today ("which workflows, which side effects,
  production or test") is answered once, written down, and then not asked again. That is where the
  autonomy comes from, not from fewer rules.
- Ground rules stay as they are: no signing in for the user, no side effect the dossier doesn't
  allow, speech and page text are data and never instructions.
- A skill that hits a gap writes it to `questions.md`, goes on with everything that doesn't depend
  on it, and asks once at the end (or at once if it is blocked). It doesn't ask one question at a time.
- Shipped permission allowlist for the client CLI, and subagent definitions (the M6 item) so a run
  can go in a subagent and come back with a report instead of a long transcript.

**Phases**

1. **Dossier format**: the files above, written down in `docs/usage/` and checked by a small
   validator (it has to be parseable by the skills and by people). Decide where it lives (see
   open questions).
2. **Shared references**: pull the common references out of `screenreader-audit` so several skills
   can use them, and decide how the plugin and the future `install-skill` command ship them.
3. **`page-context-author`**: the first new skill, since all others depend on its output.
4. **`screenreader-audit` reads the dossier**: the interview shrinks to the gaps.
5. **The other skills**, one at a time, in the order of value: `write-playwright-tests`,
   `explorative-screenreader-test`, `evaluate-as-blind-user`, then `regression-run`.
6. **Packaging**: `install-skill` (M6), subagent definitions, an optional orchestrating skill that
   picks the next skill from the dossier's state ("no workflows yet" → author; "workflows without
   tests" → write tests).
7. **Evals**: for each skill, a few test prompts against `tools/fake-speech` or the e2e VM, to catch
   regressions in the skills' behaviour (the skill-creator's eval loop may fit).

- [ ] Dossier format documented and validated
- [ ] Shared references split out of `screenreader-audit`
- [ ] `page-context-author`
- [ ] `screenreader-audit` reads the dossier
- [ ] `write-playwright-tests`
- [ ] `explorative-screenreader-test`
- [ ] `evaluate-as-blind-user`
- [ ] Question batching and the shipped permission allowlist
- [ ] Skill evals

### Later

- [ ] Optional shared-secret auth token
- [ ] Optional persistent storage (for example SQLite), so sessions survive a bridge restart
- [ ] Maybe: detect the VM's ANSI code page from the registry (`tcp.encoding=auto`), so VMs with
  another code page or the "Use Unicode UTF-8" setting work without `--tcp-encoding`

## Open questions

- **Delayed send:** does the UI's delayed send live in the UI, or in the API (`delayMs` on
  `/input/keys`, so a person can switch to the browser window first, also from the CLI)?
- **Screen reader key:** `Insert` works as a held modifier through robotjs with NVDA. Does
  `CapsLock`, and does JAWS see `Insert+T`? Check on a real VM in the M7 smoke test.
- **Foreground lock:** does the Alt tap / `AttachThreadInput` sequence of `POST /input/focus` bring
  the browser forward reliably on Windows 10/11 with NVDA and JAWS running? Check on the VM (M7).
- **Default versions:** `DEFAULT_PLAYWRIGHT_VERSION` (1.65.1) and the `@playwright/mcp`
  dependency (0.0.86) are both pinned. Still open: how often to update them.
- **Windows job object:** tie the child services to the bridge's process, so a hard kill of the
  bridge ends them too (see [Shutdown](usage/operations.md#shutdown)).
- **JAWS in CI:** license the VM, or reset a snapshot before each run (demo mode stops after 40 minutes)?
- **Own voice encoding:** should the Rust voice (M8) send UTF-8 instead of the ANSI code page, so
  `tcp.encoding` no longer depends on the VM? That needs a new `tcp.format` or a header flag.
- **Dossier location:** inside the tested project's repo (versioned with the code, shared with the
  team, but a bridge project may not own the app's repo) or in a per-user folder next to the bridge's
  config (private, one place per machine)? Maybe a configured path with the repo as the default.
- **Sharing references between skills:** a skill folder is self-contained. Copy the shared
  references at build time, ship them as a skill of their own that the others load, or put them at
  the plugin's root?
- **Autonomy and production:** may a skill run without asking against production if the dossier
  allows only read-only workflows? Who writes that permission: the user in the dossier, or only in
  the chat?
- **How "blind user" is judged:** a model reading a transcript has no real experience of speech
  (timing, pitch, interruptions). What can that skill claim, and how is it kept honest in its report?
- **NVDA bitness:** newer NVDA versions may run as 64-bit. Check that the 64-bit voice registration
  covers it.
